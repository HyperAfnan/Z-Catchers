import { NextResponse } from 'next/server';
import {
  supabaseAdmin,
  Member,
  fetchAllNotificationLogs,
  hydrateMemberWeekendHours,
  isSupabaseConfigured,
  getInMemorySleepLogs,
} from '@/lib/db';
import { checkCooldownPromotion, calculateSleepStreak, getSleepCycleDate, getCurrentStrikeMonth } from '@/lib/sleepEngine';
import { sanitizeMember, getRequestSession, ownsDiscordProfile } from '@/lib/auth';
import { toValidLuxonZone } from '@/lib/timezone';
import {
  activeStrikeLog,
  resolveMemberStrikeCounts,
  getNightlyStrikeLogsBatch,
  getStrikeLogKey,
  getRecentEligibleStrikeLogsBatch,
  getMonthlyStrikeCountsBatch,
} from '@/lib/strikes';
import { DateTime } from 'luxon';
import { getOpenPunishmentCount, punishmentResponse } from '@/lib/punishments';
import { rosterStrikeLog, sharedRosterMember } from '@/lib/rosterPrivacy';


/**
 * GET: Fetch community roster with hydrated sleep states, streaks, assists, and strike statuses.
 * Uses batched queries for member strike logs and parallel count resolution.
 *
 * @param request - Incoming HTTP request with a current linked Discord session
 * @returns JSON response containing list of processed active members
 */
export async function GET(request: Request) {
  try {
    const session = await getRequestSession(request);
    if (!session) return punishmentResponse({ error: 'Sign in with Discord.' }, 401);
    const { data: members, error } = await supabaseAdmin
      .from('members')
      .select('*')
      .eq('is_active', true)
      .order('discord_username', { ascending: true });

    if (error) {
      return punishmentResponse({ error: 'The roster is currently unavailable.' }, 503);
    }

    const viewer = members?.find(member => ownsDiscordProfile(session, member));
    if (!viewer) return punishmentResponse({ error: 'Sign in with Discord.' }, 401);
    const openCount = getOpenPunishmentCount(viewer.id, session.discordId);
    const nowUtc = DateTime.utc();

    // Query recent check-ins for streak calculation and today's status (paginated to avoid PostgREST row cap)
    const sixtyDaysAgo = nowUtc.minus({ days: 60 }).toISODate() || '2026-01-01';
    const twoDaysAgo = nowUtc.minus({ days: 2 }).toISODate() || '2026-01-01';
    const { data: inBedLogs } = await fetchAllNotificationLogs<{ member_id: string; local_date: string; dispatched_at?: string }>(
      'member_id, local_date, dispatched_at', q => q.eq('notification_type', 'IN_BED_EARLY')
        .gte('local_date', sixtyDaysAgo)
    );

    const checkinsByMember = new Map<string, string[]>();
    const checkinTimestampsByMemberAndDate = new Map<string, string>();
    for (const log of (inBedLogs || [])) {
      const dates = checkinsByMember.get(log.member_id) || [];
      dates.push(log.local_date);
      checkinsByMember.set(log.member_id, dates);
      if (log.dispatched_at) {
        checkinTimestampsByMemberAndDate.set(`${log.member_id}_${log.local_date}`, log.dispatched_at);
      }
    }

    // Hydrate active check-in timestamps from durable sleep_logs table (or in-memory cache)
    if (isSupabaseConfigured) {
      try {
        const { data: sleepLogsData } = await supabaseAdmin
          .from('sleep_logs')
          .select('member_id, cycle_date, in_bed_at')
          .gte('cycle_date', twoDaysAgo)
          .not('in_bed_at', 'is', null);
        if (sleepLogsData) {
          for (const s of sleepLogsData) {
            if (s.in_bed_at) {
              checkinTimestampsByMemberAndDate.set(`${s.member_id}_${s.cycle_date}`, s.in_bed_at);
            }
          }
        }
      } catch (err) {
        console.warn('[members] Warning querying sleep_logs for check-in timestamps:', err);
      }
    }

    // Include in-memory sleep_logs for headless tests and offline fallbacks (only if not already populated from durable DB)
    const memLogs = getInMemorySleepLogs();
    for (const s of memLogs) {
      const key = `${s.member_id}_${s.cycle_date}`;
      if (s.in_bed_at && !checkinTimestampsByMemberAndDate.has(key)) {
        checkinTimestampsByMemberAndDate.set(key, s.in_bed_at);
      }
    }

    // Query recent woke-up logs to support manual awake / undo sleep transition
    const { data: wokeUpLogs } = await fetchAllNotificationLogs<{ member_id: string; local_date: string }>(
      'member_id, local_date', q => q.eq('notification_type', 'WOKE_UP')
        .gte('local_date', twoDaysAgo)
    );

    const wokeUpSet = new Set((wokeUpLogs || []).map((l) => `${l.member_id}_${l.local_date}`));

    // Query recent nag assists for today's active count (paginated to avoid PostgREST row cap)
    const { data: nagLogs } = await fetchAllNotificationLogs<{ member_id: string; local_date: string }>(
      'member_id, local_date', q => q.like('notification_type', 'NAG_ASSIST:%')
        .gte('local_date', twoDaysAgo)
    );

    const nagAssistsByMemberAndDate = new Map<string, number>();
    for (const log of (nagLogs || [])) {
      const key = `${log.member_id}_${log.local_date}`;
      nagAssistsByMemberAndDate.set(key, (nagAssistsByMemberAndDate.get(key) || 0) + 1);
    }

    // Display due schedules even if the dispatcher has yet to persist them.
    const memberItems: {
      hydratedMember: Member;
      localDateStr: string;
      is_in_bed: boolean;
      is_woke_up: boolean;
      streak_days: number;
      nag_assists_count: number;
    }[] = [];

    for (const member of (members as Member[]) || []) {
      const { activeMember } = checkCooldownPromotion(member, nowUtc);

      const hydratedMember = hydrateMemberWeekendHours(activeMember);

      // Check-in & streak computation
      const sleeperZone = toValidLuxonZone(hydratedMember.timezone);
      const sleeperNow = nowUtc.setZone(sleeperZone);
      const yesterdayDate = sleeperNow.minus({ days: 1 }).startOf('day').toISODate()!;
      const memberCheckins = checkinsByMember.get(hydratedMember.id) || [];
      const hasOpenYesterdayCheckin =
        memberCheckins.includes(yesterdayDate) && !wokeUpSet.has(`${hydratedMember.id}_${yesterdayDate}`);

      const memberIsInBed = hasOpenYesterdayCheckin || Boolean(hydratedMember.is_in_bed);

      // Hydrate active check-in timestamp before cycle resolution so stalenessLimit uses actual check-in time
      const candidateCheckinCycle = hasOpenYesterdayCheckin ? yesterdayDate : sleeperNow.startOf('day').toISODate()!;
      const recoveredInBedAt =
        checkinTimestampsByMemberAndDate.get(`${hydratedMember.id}_${candidateCheckinCycle}`) ||
        hydratedMember.in_bed_at ||
        null;
      if (memberIsInBed && recoveredInBedAt) {
        hydratedMember.in_bed_at = recoveredInBedAt;
      }

      const localDateStr = getSleepCycleDate(hydratedMember, nowUtc, memberIsInBed);
      const is_woke_up =
        wokeUpSet.has(`${hydratedMember.id}_${localDateStr}`) ||
        Boolean(hydratedMember.last_wake_cycle_date === localDateStr);
      const inBedDt = hydratedMember.in_bed_at ? DateTime.fromISO(hydratedMember.in_bed_at, { zone: 'utc' }) : null;
      const inBedMatchesCycle = Boolean(inBedDt && inBedDt.isValid && getSleepCycleDate(hydratedMember, inBedDt, true) === localDateStr);

      const hasCheckinEvidenceForCycle =
        memberCheckins.includes(localDateStr) ||
        checkinTimestampsByMemberAndDate.has(`${hydratedMember.id}_${localDateStr}`) ||
        (hydratedMember.last_notified_stage === 'IN_BED_EARLY' && hydratedMember.last_notified_cycle_date === localDateStr) ||
        inBedMatchesCycle ||
        (Boolean(hydratedMember.is_in_bed) && !hydratedMember.in_bed_at && !hydratedMember.last_notified_cycle_date);

      const is_in_bed = hasCheckinEvidenceForCycle && !is_woke_up;

      const activeInBedAt = is_in_bed
        ? (checkinTimestampsByMemberAndDate.get(`${hydratedMember.id}_${localDateStr}`) || hydratedMember.in_bed_at || null)
        : null;

      const streak_days = calculateSleepStreak(memberCheckins, sleeperNow);
      const nag_assists_count = nagAssistsByMemberAndDate.get(`${hydratedMember.id}_${localDateStr}`) || 0;

      memberItems.push({
        hydratedMember: {
          ...hydratedMember,
          is_in_bed,
          is_woke_up,
          in_bed_at: activeInBedAt,
          last_wake_cycle_date: hydratedMember.last_wake_cycle_date || (is_woke_up ? localDateStr : null),
        },
        localDateStr,
        is_in_bed,
        is_woke_up,
        streak_days,
        nag_assists_count,
      });
    }

    // Batched resolution: query monthly logged strikes grouped by local member strike month, nightly logs for tonight, and recent strikes
    const membersByMonth = new Map<string, string[]>();
    for (const item of memberItems) {
      const localMonth = getCurrentStrikeMonth(item.hydratedMember, nowUtc);
      const list = membersByMonth.get(localMonth) || [];
      list.push(item.hydratedMember.id);
      membersByMonth.set(localMonth, list);
    }

    const monthlyStrikePromises = Array.from(membersByMonth.entries()).map(([month, ids]) =>
      getMonthlyStrikeCountsBatch(ids, month)
    );

    const [monthlyResults, strikeLogsMap, recentStrikesMap] = await Promise.all([
      Promise.all(monthlyStrikePromises),
      getNightlyStrikeLogsBatch(
        memberItems.map((item) => ({
          targetMemberId: item.hydratedMember.id,
          sleepCycleDate: item.localDateStr,
        }))
      ),
      getRecentEligibleStrikeLogsBatch(
        memberItems.map((item) => item.hydratedMember.id),
        nowUtc,
        new Map(memberItems.map((item) => [item.hydratedMember.id, item.hydratedMember]))
      ),
    ]);

    const monthlyStrikeCountsMap = new Map<string, { strikes: number; metastrikes: number }>();
    for (const batchMap of monthlyResults) {
      for (const [id, counts] of batchMap.entries()) {
        monthlyStrikeCountsMap.set(id, counts);
      }
    }

    const strikeInfos = await Promise.allSettled(
      memberItems.map((item) => {
        const monthly = monthlyStrikeCountsMap.get(item.hydratedMember.id);
        return resolveMemberStrikeCounts(item.hydratedMember, nowUtc, {
          readOnly: true,
          loggedStrikes: monthly?.strikes,
          loggedMetas: monthly?.metastrikes,
        });
      })
    );

    const viewerOpenCount = await openCount;
    const processedMembers: Member[] = memberItems.map((item, index) => {
      const result = strikeInfos[index];
      if (result.status === 'rejected') {
        console.error(`[members] Could not resolve strike counts for ${item.hydratedMember.id}:`, result.reason);
      }
      const strikeInfo = result.status === 'fulfilled' ? result.value : undefined;
      const logKey = getStrikeLogKey(item.hydratedMember.id, item.localDateStr);
      const isOwnProfile = viewer.id === item.hydratedMember.id;
      const tonightLog = rosterStrikeLog(activeStrikeLog(strikeLogsMap.get(logKey)));
      const is_metastrike_active = tonightLog?.record_type === 'metastrike';
      const convertibleLog = rosterStrikeLog(activeStrikeLog(recentStrikesMap.get(item.hydratedMember.id)));

      return {
        ...(isOwnProfile ? sanitizeMember(item.hydratedMember) : sharedRosterMember(item.hydratedMember)),
        is_in_bed: item.is_in_bed,
        is_woke_up: item.is_woke_up,
        streak_days: item.streak_days,
        nag_assists_count: item.nag_assists_count,
        strike_counts_unavailable: !strikeInfo,
        strikes_used: strikeInfo?.strikes_used,
        strikes_count: strikeInfo?.strikes_used,
        metastrikes_used: strikeInfo?.metastrikes_used,
        metastrikes_count: strikeInfo?.metastrikes_used,
        strike_cycle_month: strikeInfo?.strike_cycle_month,
        is_metastrike_active,
        ...(!isOwnProfile && item.is_in_bed && { shared_checkin_cycle_date: item.localDateStr }),
        ...(isOwnProfile && {
          tonight_strike_log: tonightLog,
          convertible_strike_log: convertibleLog,
          open_punishment_count: viewerOpenCount,
        }),
      };
    });

    return punishmentResponse({ members: processedMembers, viewerId: viewer.id });
  } catch {
    return punishmentResponse({ error: 'The roster is currently unavailable.' }, 503);
  }
}

/**
 * POST: Member registration via /api/members (Deprecated).
 * Superseded by Discord OAuth profile claim & onboarding (/api/auth/claim-profile).
 *
 * @returns 410 Gone response instructing clients to authenticate via Discord OAuth
 */
export async function POST() {
  return NextResponse.json(
    {
      error:
        'Registration via /api/members has been deprecated in favor of Discord OAuth onboarding. Please connect your Discord account via /api/auth/discord or /join.',
      deprecated: true,
      auth_url: '/api/auth/discord',
    },
    { status: 410 }
  );
}
