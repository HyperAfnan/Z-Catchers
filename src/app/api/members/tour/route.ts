import { NextResponse } from 'next/server';
import { getMemberByIdSafe, updateMemberSafe, type Member } from '@/lib/db';
import {
  getRequestSession,
  isSameOriginMutation,
  ownsDiscordProfile,
  sanitizeMember,
  SessionUnavailableError,
} from '@/lib/auth';

/**
 * POST: Marks the authenticated member's first-login guided tour as completed/dismissed
 * by persisting `first_tour_status = true`.
 *
 * @param request - Incoming same-origin HTTP request with Discord session cookie
 * @returns JSON response with updated tour completion status
 */
export async function POST(request: Request) {
  try {
    if (!isSameOriginMutation(request)) {
      return NextResponse.json({ error: 'Use a same-origin request.' }, { status: 403 });
    }

    let session;
    try {
      session = await getRequestSession(request);
    } catch (err) {
      if (err instanceof SessionUnavailableError) {
        return NextResponse.json({ error: 'Could not verify your session. Try again.' }, { status: 503 });
      }
      throw err;
    }

    if (!session?.memberId || !session?.discordId) {
      return NextResponse.json({ error: 'Sign in with your linked Discord account.' }, { status: 401 });
    }

    const { data: memberData, error: fetchError } = await getMemberByIdSafe(session.memberId, {
      requireFresh: true,
    });

    if (fetchError && fetchError.message !== 'Member not found') {
      return NextResponse.json({ error: 'Could not verify your session. Try again.' }, { status: 503 });
    }
    if (!memberData || !ownsDiscordProfile(session, memberData)) {
      return NextResponse.json({ error: 'Sign in with your linked Discord account.' }, { status: 401 });
    }

    const currentMember = memberData as Member;
    if (currentMember.first_tour_status === true) {
      return NextResponse.json({
        success: true,
        first_tour_status: true,
        member: sanitizeMember(currentMember),
      });
    }

    const { data: updatedMember, error: updateError } = await updateMemberSafe(currentMember.id, {
      first_tour_status: true,
    });

    if (updateError) {
      return NextResponse.json(
        { error: 'Could not save guided tour status. Please try again.' },
        { status: 500 }
      );
    }

    const nextMember = updatedMember ?? { ...currentMember, first_tour_status: true };
    return NextResponse.json({
      success: true,
      first_tour_status: true,
      member: sanitizeMember(nextMember),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
