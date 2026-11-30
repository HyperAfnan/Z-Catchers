/**
 * Notification action definitions for Web Push.
 *
 * Chrome renders at most two actions and iOS Safari renders one, so the primary
 * action is always first. Keep the ids in sync with public/sw.js notificationclick.
 */
export type PushKind = 'wind_down' | 'bedtime_hit' | 'community_nag' | 'wake_nag' | 'strike' | 'test';

export interface PushAction {
  action: 'in_bed' | 'open_journal';
  title: string;
}

const IN_BED: PushAction = { action: 'in_bed', title: "🛌 I'm in Bed" };
const OPEN_MY_JOURNAL: PushAction = { action: 'open_journal', title: '📖 Open My Journal' };
const NAG_IN_DISCORD: PushAction = { action: 'open_journal', title: '💬 Nag in Discord' };

export function pushActionsFor(kind: PushKind): PushAction[] {
  switch (kind) {
    case 'wind_down':
    case 'bedtime_hit':
      return [IN_BED, OPEN_MY_JOURNAL];
    case 'community_nag':
      return [NAG_IN_DISCORD];
    case 'wake_nag':
    case 'strike':
    case 'test':
      return [OPEN_MY_JOURNAL];
  }
}
