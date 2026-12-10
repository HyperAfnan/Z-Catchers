'use client';

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { DateTime } from 'luxon';
import {
  Moon,
  Play,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Star,
  Sun,
  X,
} from 'lucide-react';
import type { Member } from '@/lib/db';
import { computeMemberState, hasRosterSleepShield, type MemberState } from '@/lib/sleepEngine';
import { formatGmtOffset } from '@/lib/timezone';
import { Header } from '@/components/Header';
import { FoxMascot } from '@/components/FoxMascot';
import { PinnedSelfActionBar } from '@/components/PinnedSelfActionBar';
import { RosterIntro } from '@/components/RosterIntro';
import { BottomNav, type MobileNavTab } from '@/components/BottomNav';
import { OverdueStatusBucket, StatusBucket } from '@/components/StatusBucket';
import { MemberCard } from '@/components/MemberCard';
import { ResponsiveDialog } from '@/components/ResponsiveDialog';
import { GuidedTour } from '@/components/GuidedTour';
import { ZC_GUIDED_TOUR_STEPS } from '@/lib/guidedTourSteps';

type RosterFilter = 'all' | 'buddies';
type PreviewSheet = 'sleep' | 'push' | 'profile' | null;

function localTimeOffsetFromNow(
  nowUtc: DateTime,
  zone: string,
  deltaMinutes: number
): string {
  return nowUtc.setZone(zone).plus({ minutes: deltaMinutes }).toFormat('HH:mm');
}

function buildPrototypeMembers(nowUtc: DateTime): Member[] {
  const isoNow = nowUtc.toISO() ?? '2026-12-11T00:00:00Z';

  return [
    {
      id: 'proto-aoi',
      discord_username: 'Aoi',
      discord_handle: 'aoi_jp',
      avatar_url: 'https://api.dicebear.com/7.x/bottts/svg?seed=Aoi',
      journal_url: 'https://discord.com/channels/123456789/987654321',
      bedtime_local: localTimeOffsetFromNow(nowUtc, 'Asia/Tokyo', -18),
      wake_time_local: localTimeOffsetFromNow(nowUtc, 'Asia/Tokyo', 462),
      timezone: 'Asia/Tokyo',
      pending_bedtime_local: null,
      pending_wake_time_local: null,
      pending_timezone: null,
      pending_effective_at: null,
      role: 'member',
      is_active: true,
      strikes_used: 1,
      metastrikes_used: 0,
      streak_days: 6,
      nag_assists_count: 2,
      created_at: isoNow,
      updated_at: isoNow,
    },
    {
      id: 'proto-marcus',
      discord_username: 'Marcus',
      discord_handle: 'marcus_ldn',
      avatar_url: 'https://api.dicebear.com/7.x/bottts/svg?seed=Marcus',
      journal_url: 'https://discord.com/channels/123456789/987654323',
      bedtime_local: localTimeOffsetFromNow(nowUtc, 'Europe/London', -4),
      wake_time_local: localTimeOffsetFromNow(nowUtc, 'Europe/London', 476),
      timezone: 'Europe/London',
      pending_bedtime_local: null,
      pending_wake_time_local: null,
      pending_timezone: null,
      pending_effective_at: null,
      role: 'moderator',
      is_moderator: false,
      is_active: true,
      strikes_used: 0,
      metastrikes_used: 1,
      streak_days: 4,
      nag_assists_count: 1,
      created_at: isoNow,
      updated_at: isoNow,
    },
    {
      id: 'proto-arjun',
      discord_username: 'Arjun',
      discord_handle: 'arjun_in',
      avatar_url: 'https://api.dicebear.com/7.x/bottts/svg?seed=Arjun',
      journal_url: 'https://discord.com/channels/123456789/987654324',
      bedtime_local: localTimeOffsetFromNow(nowUtc, 'Asia/Kolkata', 18),
      wake_time_local: localTimeOffsetFromNow(nowUtc, 'Asia/Kolkata', 498),
      timezone: 'Asia/Kolkata',
      pending_bedtime_local: null,
      pending_wake_time_local: null,
      pending_timezone: null,
      pending_effective_at: null,
      role: 'member',
      is_active: true,
      strikes_used: 0,
      metastrikes_used: 0,
      streak_days: 12,
      nag_assists_count: 0,
      created_at: isoNow,
      updated_at: isoNow,
    },
    {
      id: 'proto-you',
      discord_username: 'Meera (You)',
      discord_handle: 'meera_in',
      avatar_url: 'https://api.dicebear.com/7.x/bottts/svg?seed=Meera',
      journal_url: 'https://discord.com/channels/123456789/987654325',
      bedtime_local: localTimeOffsetFromNow(nowUtc, 'Asia/Kolkata', 24),
      wake_time_local: localTimeOffsetFromNow(nowUtc, 'Asia/Kolkata', 504),
      timezone: 'Asia/Kolkata',
      pending_bedtime_local: null,
      pending_wake_time_local: null,
      pending_timezone: null,
      pending_effective_at: null,
      role: 'member',
      is_active: true,
      strikes_used: 1,
      metastrikes_used: 1,
      open_punishment_count: 1,
      streak_days: 5,
      nag_assists_count: 0,
      created_at: isoNow,
      updated_at: isoNow,
    },
    {
      id: 'proto-sarah',
      discord_username: 'SarahK',
      discord_handle: 'sarah_ny',
      avatar_url: 'https://api.dicebear.com/7.x/bottts/svg?seed=SarahK',
      journal_url: 'https://discord.com/channels/123456789/987654322',
      bedtime_local: localTimeOffsetFromNow(nowUtc, 'America/New_York', 300),
      wake_time_local: localTimeOffsetFromNow(nowUtc, 'America/New_York', 780),
      timezone: 'America/New_York',
      pending_bedtime_local: null,
      pending_wake_time_local: null,
      pending_timezone: null,
      pending_effective_at: null,
      role: 'member',
      is_active: true,
      strikes_used: 0,
      metastrikes_used: 0,
      streak_days: 9,
      nag_assists_count: 0,
      created_at: isoNow,
      updated_at: isoNow,
    },
    {
      id: 'proto-kenji',
      discord_username: 'Kenji',
      discord_handle: 'kenji_jp',
      avatar_url: 'https://api.dicebear.com/7.x/bottts/svg?seed=Kenji',
      journal_url: 'https://discord.com/channels/123456789/987654326',
      bedtime_local: localTimeOffsetFromNow(nowUtc, 'Asia/Tokyo', -120),
      wake_time_local: localTimeOffsetFromNow(nowUtc, 'Asia/Tokyo', 360),
      timezone: 'Asia/Tokyo',
      pending_bedtime_local: null,
      pending_wake_time_local: null,
      pending_timezone: null,
      pending_effective_at: null,
      role: 'member',
      is_active: true,
      is_in_bed: true,
      in_bed_at: nowUtc.minus({ minutes: 90 }).toISO(),
      strikes_used: 0,
      metastrikes_used: 0,
      streak_days: 14,
      nag_assists_count: 0,
      created_at: isoNow,
      updated_at: isoNow,
    },
  ];
}

const initialCandidate = DateTime.utc(2026, 12, 11, 0, 0, 0);
const INITIAL_PROTOTYPE_UTC = initialCandidate.isValid ? initialCandidate : DateTime.utc();

export default function TourPrototypePage() {
  const [hasMounted, setHasMounted] = useState(false);
  const [referenceNow, setReferenceNow] = useState<DateTime<true>>(INITIAL_PROTOTYPE_UTC);
  const [members, setMembers] = useState<Member[]>(() => buildPrototypeMembers(INITIAL_PROTOTYPE_UTC));
  const [starredIds, setStarredIds] = useState<string[]>(['proto-aoi', 'proto-arjun']);
  const [buddyFilter, setBuddyFilter] = useState<RosterFilter>('all');
  const [isPushEnabled, setIsPushEnabled] = useState(false);
  const [previewSheet, setPreviewSheet] = useState<PreviewSheet>(null);
  const [viewerTimezone, setViewerTimezone] = useState('Asia/Kolkata');

  // Guided Tour state (opened after mount so SSR and initial client hydration match cleanly)
  const [isTourOpen, setIsTourOpen] = useState(false);
  const [tourStepIndex, setTourStepIndex] = useState(0);
  const [tourStatusNote, setTourStatusNote] = useState<string | null>(null);

  const rosterContentRef = useRef<HTMLDivElement>(null);
  const rosterFooterRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const liveNow = DateTime.utc();
    setReferenceNow(liveNow);
    setMembers(buildPrototypeMembers(liveNow));
    setIsTourOpen(true);
    setHasMounted(true);
    try {
      const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (detected) setViewerTimezone(detected);
    } catch {
      // Keep Asia/Kolkata fallback
    }
  }, []);

  useLayoutEffect(() => {
    const content = rosterContentRef.current;
    const footer = rosterFooterRef.current;
    if (!content || !footer) return;

    const measure = () => {
      const height = Math.ceil(footer.getBoundingClientRect().height);
      content.style.setProperty('--roster-footer-height', `${height}px`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(footer, { box: 'border-box' });
    return () => observer.disconnect();
  }, []);

  const currentUser = useMemo(
    () => members.find((m) => m.id === 'proto-you') ?? members[0],
    [members]
  );

  const isSleepShieldActive = useMemo(() => {
    return hasRosterSleepShield(currentUser, referenceNow);
  }, [currentUser, referenceNow]);

  const displayedMembers = useMemo(() => {
    if (buddyFilter === 'buddies') {
      return members.filter((m) => starredIds.includes(m.id) || m.id === currentUser.id);
    }
    return members;
  }, [members, buddyFilter, starredIds, currentUser.id]);

  const categorized = useMemo(() => {
    const overdue: Array<{ member: Member; state: MemberState }> = [];
    const windingDown: Array<{ member: Member; state: MemberState }> = [];
    const awake: Array<{ member: Member; state: MemberState }> = [];
    const sleeping: Array<{ member: Member; state: MemberState }> = [];

    for (const member of displayedMembers) {
      const state = computeMemberState(member, viewerTimezone, referenceNow);
      switch (state.bucket) {
        case 'BEDTIME_NOW':
        case 'OVERDUE':
        case 'OVERDUE_BEDTIME':
          overdue.push({ member, state });
          break;
        case 'WINDING_DOWN':
          windingDown.push({ member, state });
          break;
        case 'AWAKE':
          awake.push({ member, state });
          break;
        case 'SLEEPING':
          sleeping.push({ member, state });
          break;
      }
    }

    overdue.sort((a, b) => b.state.diffMinutes - a.state.diffMinutes);
    windingDown.sort((a, b) => b.state.diffMinutes - a.state.diffMinutes);

    return { overdue, windingDown, awake, sleeping };
  }, [displayedMembers, viewerTimezone, referenceNow]);

  const overdueFriends = categorized.overdue.filter(({ member }) => member.id !== currentUser.id).length;
  const windingDownFriends = categorized.windingDown.filter(({ member }) => member.id !== currentUser.id).length;
  const rosterSummary =
    overdueFriends > 0
      ? `${overdueFriends} ${overdueFriends === 1 ? 'friend' : 'friends'} past bedtime`
      : windingDownFriends > 0
      ? `${windingDownFriends} winding down`
      : 'The den is quiet';
  const rosterFox = overdueFriends > 0 ? 'alert' : windingDownFriends > 0 ? 'lantern' : 'sleeping';

  const handleToggleStar = (memberId: string) => {
    setStarredIds((prev) =>
      prev.includes(memberId) ? prev.filter((id) => id !== memberId) : [...prev, memberId]
    );
  };

  const handleCheckIn = async (memberId: string) => {
    const nowIso = DateTime.utc().toISO();
    setMembers((prev) =>
      prev.map((m) =>
        m.id === memberId ? { ...m, is_in_bed: true, is_woke_up: false, in_bed_at: nowIso } : m
      )
    );
    return true;
  };

  const handleWakeUp = async (memberId: string) => {
    const nowIso = DateTime.utc().toISO();
    setMembers((prev) =>
      prev.map((m) =>
        m.id === memberId ? { ...m, is_in_bed: false, is_woke_up: true, last_woke_up_at: nowIso } : m
      )
    );
    return true;
  };

  const handleCancelInBed = async (memberId: string) => {
    setMembers((prev) =>
      prev.map((m) =>
        m.id === memberId ? { ...m, is_in_bed: false, is_woke_up: false, in_bed_at: null } : m
      )
    );
    return true;
  };

  const startTourAt = (stepIndex = 0) => {
    setPreviewSheet(null);
    setBuddyFilter('all');
    setTourStepIndex(stepIndex);
    setTourStatusNote(null);
    setIsTourOpen(true);
  };

  const handleResetDemo = () => {
    const nowUtc = DateTime.utc();
    setReferenceNow(nowUtc);
    setMembers(buildPrototypeMembers(nowUtc));
    setStarredIds(['proto-aoi', 'proto-arjun']);
    setBuddyFilter('all');
    setPreviewSheet(null);
  };

  const activeTab: MobileNavTab = previewSheet === 'sleep' ? 'sleep' : 'roster';

  if (!hasMounted) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-night-bg p-4 text-cream-primary">
        <FoxMascot state="sleeping" size={56} className="mb-3" />
        <h1 className="text-xl font-bold tracking-tight">Z Catchers</h1>
        <p className="mt-1 text-xs text-cream-secondary">Loading guided tour prototype...</p>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen flex-col bg-night-bg text-cream-primary">
      <Header
        viewerTimezone={formatGmtOffset(viewerTimezone)}
        activeTab={activeTab}
        isPushEnabled={isPushEnabled}
        onOpenPush={() => setPreviewSheet('push')}
        isSleepShieldActive={isSleepShieldActive}
        onOpenProfile={() => setPreviewSheet('profile')}
        onOpenMySleep={() => setPreviewSheet('sleep')}
        currentUser={currentUser}
      />

      <div
        ref={rosterContentRef}
        className="roster-content mx-auto w-full max-w-7xl flex-1 px-4 pt-3 sm:px-6 md:pt-5 lg:px-8"
      >
        {/* Guided Tour Prototype Control Bar */}
        <section
          aria-label="Guided tour prototype controls"
          className="mb-4 flex flex-col gap-3 rounded-2xl border border-night-border bg-night-surface p-3 sm:flex-row sm:items-center sm:justify-between md:px-4"
        >
          <div className="min-w-0">
            <p className="text-sm font-bold text-cream-primary">Guided Tour Tooltip Prototype</p>
            <p className="text-xs text-cream-secondary">
              {isTourOpen
                ? `Showing step ${tourStepIndex + 1} of ${ZC_GUIDED_TOUR_STEPS.length}: ${
                    ZC_GUIDED_TOUR_STEPS[tourStepIndex]?.title
                  }`
                : tourStatusNote || 'Tour closed. Explore the dashboard or restart the walkthrough.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-xs font-medium text-cream-secondary">
              <span className="whitespace-nowrap">Step</span>
              <select
                value={tourStepIndex}
                onChange={(e) => startTourAt(Number(e.target.value))}
                className="h-11 min-h-[44px] max-w-full rounded-xl border border-night-border bg-night-elevated px-3 py-2 text-sm leading-tight text-cream-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-status-amber"
              >
                {ZC_GUIDED_TOUR_STEPS.map((step, idx) => (
                  <option key={step.id} value={idx}>
                    {idx + 1}. {step.title}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              onClick={() => startTourAt(0)}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl bg-status-amber px-3 text-sm font-bold text-night-bg transition-colors hover:bg-fox-amber focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cream-primary"
            >
              <Play className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{isTourOpen ? 'Restart tour' : 'Start tour'}</span>
            </button>

            <button
              type="button"
              onClick={handleResetDemo}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl border border-night-border bg-night-elevated px-3 text-sm font-semibold text-cream-primary transition-colors hover:bg-night-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-status-amber"
            >
              <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Reset demo</span>
            </button>
          </div>
        </section>

        {/* Roster Intro + Pinned Quick Check-In Bar */}
        <div className="mb-2 md:flex md:items-center md:justify-between md:gap-6">
          <RosterIntro foxState={rosterFox} summary={rosterSummary} />

          <div
            ref={rosterFooterRef}
            className="roster-footer border-night-border bg-night-surface/95 max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-40 max-md:border-t max-md:backdrop-blur-md md:w-full md:max-w-md md:shrink-0 md:rounded-2xl"
          >
            <div data-tour="tour-quick-checkin">
              <PinnedSelfActionBar
                currentUser={currentUser}
                onCheckIn={handleCheckIn}
                onWakeUp={handleWakeUp}
                onCancelInBed={handleCancelInBed}
                isCheckingIn={false}
              />
            </div>
            <BottomNav
              activeTab={activeTab}
              onChangeTab={(tab) => {
                if (tab === 'roster') {
                  setPreviewSheet(null);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                } else if (tab === 'sleep') {
                  setPreviewSheet('sleep');
                }
              }}
              isModerator={false}
            />
          </div>
        </div>

        {/* All / Starred Filter */}
        <div
          data-tour="tour-roster-filter"
          role="group"
          aria-label="Filter roster"
          className="mb-3 inline-flex rounded-xl border border-night-border bg-night-surface p-0.5"
        >
          {([
            ['all', 'All'],
            ['buddies', 'Starred'],
          ] as const).map(([filter, label]) => (
            <button
              key={filter}
              type="button"
              aria-pressed={buddyFilter === filter}
              onClick={() => setBuddyFilter(filter)}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-[10px] px-3 text-sm font-semibold text-cream-secondary hover:text-cream-primary focus-visible:ring-2 focus-visible:ring-status-amber aria-pressed:bg-status-amber/15 aria-pressed:text-status-amber"
            >
              {filter === 'buddies' && <Star className="h-3.5 w-3.5" aria-hidden="true" />}
              {label}
            </button>
          ))}
        </div>

        {/* Status Buckets */}
        <OverdueStatusBucket
          id="proto-overdue"
          count={categorized.overdue.length}
          accentColor="text-status-coral"
          icon={<ShieldAlert className="h-4 w-4 text-status-coral" aria-hidden="true" />}
          defaultExpanded={true}
          showEmptyState={false}
        >
          {categorized.overdue.map(({ member, state }, index) => (
            <div
              key={member.id}
              data-tour={index === 0 ? 'tour-overdue-card' : undefined}
              className="min-w-0"
            >
              <MemberCard
                member={member}
                state={state}
                currentMemberId={currentUser.id}
                isStarred={starredIds.includes(member.id)}
                onToggleStar={handleToggleStar}
                onCheckIn={handleCheckIn}
                onCancelInBed={handleCancelInBed}
                onWakeUp={handleWakeUp}
                onOpenProfile={() => setPreviewSheet('sleep')}
                onOpenSleepCalendar={() => setPreviewSheet('sleep')}
                onOpenPunishments={() => setPreviewSheet('sleep')}
              />
            </div>
          ))}
        </OverdueStatusBucket>

        <StatusBucket
          id="proto-winding-down"
          title="Winding Down"
          count={categorized.windingDown.length}
          accentColor="text-status-amber"
          icon={<Sparkles className="h-4 w-4 text-status-amber" aria-hidden="true" />}
          defaultExpanded={true}
          showEmptyState={false}
        >
          {categorized.windingDown.map(({ member, state }) => (
            <MemberCard
              key={member.id}
              member={member}
              state={state}
              currentMemberId={currentUser.id}
              isStarred={starredIds.includes(member.id)}
              onToggleStar={handleToggleStar}
              onCheckIn={handleCheckIn}
              onCancelInBed={handleCancelInBed}
              onWakeUp={handleWakeUp}
              onOpenProfile={() => setPreviewSheet('sleep')}
              onOpenSleepCalendar={() => setPreviewSheet('sleep')}
              onOpenPunishments={() => setPreviewSheet('sleep')}
            />
          ))}
        </StatusBucket>

        <StatusBucket
          id="proto-awake"
          title="Awake"
          count={categorized.awake.length}
          accentColor="text-cream-secondary"
          icon={<Sun className="h-4 w-4 text-cream-secondary" aria-hidden="true" />}
          defaultExpanded={false}
        >
          {categorized.awake.map(({ member, state }) => (
            <MemberCard
              key={member.id}
              member={member}
              state={state}
              currentMemberId={currentUser.id}
              isStarred={starredIds.includes(member.id)}
              onToggleStar={handleToggleStar}
              onCheckIn={handleCheckIn}
              onCancelInBed={handleCancelInBed}
              onWakeUp={handleWakeUp}
              onOpenProfile={() => setPreviewSheet('sleep')}
              onOpenSleepCalendar={() => setPreviewSheet('sleep')}
            />
          ))}
        </StatusBucket>

        <StatusBucket
          id="proto-sleeping"
          title="Sleeping"
          count={categorized.sleeping.length}
          accentColor="text-cream-secondary"
          icon={<Moon className="h-4 w-4 text-cream-secondary" aria-hidden="true" />}
          defaultExpanded={false}
          showEmptyState={true}
          emptyMessage="No members currently asleep."
        >
          {categorized.sleeping.map(({ member, state }) => (
            <MemberCard
              key={member.id}
              member={member}
              state={state}
              currentMemberId={currentUser.id}
              isStarred={starredIds.includes(member.id)}
              onToggleStar={handleToggleStar}
              onCheckIn={handleCheckIn}
              onCancelInBed={handleCancelInBed}
              onWakeUp={handleWakeUp}
              onOpenProfile={() => setPreviewSheet('sleep')}
              onOpenSleepCalendar={() => setPreviewSheet('sleep')}
            />
          ))}
        </StatusBucket>
      </div>

      {/* Prototype Dialogs for Header / Nav triggers */}
      {previewSheet && (
        <ResponsiveDialog
          labelledBy="proto-sheet-title"
          onClose={() => setPreviewSheet(null)}
          className="space-y-4 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] md:max-w-md md:p-6"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <FoxMascot state={previewSheet === 'push' ? 'alert' : 'lantern'} size={32} />
              <h2 id="proto-sheet-title" className="text-lg font-bold text-cream-primary">
                {previewSheet === 'sleep'
                  ? 'My Sleep (Prototype Preview)'
                  : previewSheet === 'push'
                  ? 'Notification Settings (Prototype Preview)'
                  : 'Account Settings (Prototype Preview)'}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setPreviewSheet(null)}
              aria-label="Close preview"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-night-border text-cream-secondary hover:bg-night-elevated hover:text-cream-primary"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          {previewSheet === 'sleep' && (
            <div className="space-y-2 text-sm text-cream-secondary">
              <p>
                In the live app, My Sleep opens your monthly sleep log calendar, 7-day bedtime
                timetable, and strike progress toward punishments.
              </p>
              <p className="rounded-xl border border-night-border bg-night-elevated px-3 py-2 text-xs text-cream-primary">
                Sample profile: {currentUser.discord_username} · {currentUser.streak_days} days on
                track · {currentUser.metastrikes_used}/3 monthly Metastrikes used
              </p>
            </div>
          )}

          {previewSheet === 'push' && (
            <div className="space-y-3 text-sm text-cream-secondary">
              <p>
                Configure personal 30-minute wind-down reminders and overdue friend nags for this
                device. Sleep Shield automatically quiets community alerts during your rest window.
              </p>
              <button
                type="button"
                onClick={() => setIsPushEnabled((prev) => !prev)}
                className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-status-amber px-4 text-sm font-bold text-night-bg hover:bg-fox-amber"
              >
                {isPushEnabled ? 'Simulate Alerts Off' : 'Simulate Alerts On'}
              </button>
            </div>
          )}

          {previewSheet === 'profile' && (
            <div className="space-y-2 text-sm text-cream-secondary">
              <p>
                Account settings lets you edit your display name, Discord Journal link, and sleep
                schedule. Updating your bedtime or timezone enters a 48-hour cooldown before taking
                effect.
              </p>
            </div>
          )}

          <button
            type="button"
            onClick={() => setPreviewSheet(null)}
            className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border border-night-border bg-night-elevated px-4 text-sm font-semibold text-cream-primary hover:bg-night-border"
          >
            Close
          </button>
        </ResponsiveDialog>
      )}

      {/* Guided Tour Overlay & Tooltips */}
      <GuidedTour
        steps={ZC_GUIDED_TOUR_STEPS}
        isOpen={isTourOpen}
        currentStepIndex={tourStepIndex}
        onStepChange={(nextIndex) => setTourStepIndex(nextIndex)}
        onSkip={() => {
          setIsTourOpen(false);
          setTourStatusNote(`Tour skipped at step ${tourStepIndex + 1} of ${ZC_GUIDED_TOUR_STEPS.length}.`);
        }}
        onComplete={() => {
          setIsTourOpen(false);
          setTourStatusNote('Tour complete. You can restart it anytime.');
        }}
      />
    </main>
  );
}
