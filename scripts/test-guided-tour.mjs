#!/usr/bin/env node
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createElement, isValidElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

process.env.NODE_ENV = 'test';
process.env.PIN_SALT = process.env.PIN_SALT || 'test-salt-secret-12345';
process.env.SESSION_SECRET = process.env.SESSION_SECRET || 'test-secret-at-least-32-chars-long-for-testing!!';
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://placeholder.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY = '';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'placeholder-anon-key';

const {
  ZC_GUIDED_TOUR_STEPS,
  computeTooltipPosition,
  getTourMemberBucketId,
  resolveStepSelector,
} = await import('../src/lib/guidedTourSteps.ts');
const { getTourTabWrapTarget, GuidedTour, GuidedTourTooltipCard } = await import('../src/components/GuidedTour.tsx');
const { StatusBucket } = await import('../src/components/StatusBucket.tsx');
const { UnifiedOnboardingCard } = await import('../src/components/UnifiedOnboardingCard.tsx');
const { RosterIntro } = await import('../src/components/RosterIntro.tsx');
const { MyScheduleModal } = await import('../src/components/MyScheduleModal.tsx');
const {
  getGuidedTourCompletionKey,
  hasCompletedGuidedTour,
  markGuidedTourCompleted,
  shouldAutoStartGuidedTour,
} = await import('../src/lib/guidedTourProgress.ts');

// 1. Step copywriting & metadata integrity
assert.ok(ZC_GUIDED_TOUR_STEPS.length >= 6, 'Guided tour defines a complete multi-step walkthrough');
const seenIds = new Set();
for (const step of ZC_GUIDED_TOUR_STEPS) {
  assert.ok(step.id.length > 0, 'Step id must be non-empty');
  assert.ok(!seenIds.has(step.id), `Duplicate step id: ${step.id}`);
  seenIds.add(step.id);
  assert.ok(step.title.trim().length > 0, `Step ${step.id} must have a title`);
  assert.ok(step.description.trim().length > 20, `Step ${step.id} must have feature copywriting`);
  assert.ok(step.target.trim().length > 0, `Step ${step.id} must declare a target selector`);
  assert.doesNotMatch(step.title, /—| -- /, `Step ${step.id} title must not contain em dashes`);
  assert.doesNotMatch(step.description, /—| -- /, `Step ${step.id} description must not contain em dashes`);
  assert.doesNotMatch(
    `${step.title} ${step.description}`,
    /\b(seamless|unlock|elevate|empower|revolutionary|cutting-edge|next-level|effortless)\b/i,
    `Step ${step.id} copywriting avoids generic buzzwords`
  );
}

const fullCopy = ZC_GUIDED_TOUR_STEPS.map((s) => `${s.title} ${s.description}`).join(' ');
for (const keyword of ['Overdue', 'Sleep Shield', 'Starred', 'Nag in Journal', 'Details', 'My Sleep', '48 hours', 'Web Push']) {
  assert.ok(fullCopy.includes(keyword), `Guided tour copywriting covers ${keyword}`);
}

// 2. Responsive target selector resolution
const clockStep = ZC_GUIDED_TOUR_STEPS.find((s) => s.id === 'shared-clock');
assert.ok(clockStep);
assert.equal(resolveStepSelector(clockStep, 390), '[data-tour="tour-header-brand"]');
assert.equal(resolveStepSelector(clockStep, 1280), '[data-tour="tour-clock-shield"]');

// 3. Tooltip positioning and viewport clamping
const centered = computeTooltipPosition(null, { width: 352, height: 240 }, { width: 1280, height: 800 });
assert.equal(centered.actualPlacement, 'center');
assert.ok(centered.left >= 12 && centered.top >= 12);

const bottomNavTarget = { top: 760, left: 130, width: 120, height: 56 };
const mobileAbove = computeTooltipPosition(bottomNavTarget, { width: 352, height: 230 }, { width: 390, height: 844 }, 'bottom');
assert.equal(mobileAbove.actualPlacement, 'top', 'Flips tooltip above bottom-pinned mobile targets');
assert.ok(mobileAbove.left >= 12 && mobileAbove.left + 352 <= 390 - 12, 'Clamps horizontally on 390px phone');
assert.ok(mobileAbove.top >= 12, 'Clamps top margin inside viewport');

const edgeRightTarget = { top: 120, left: 1320, width: 100, height: 44 };
const desktopClamped = computeTooltipPosition(edgeRightTarget, { width: 352, height: 240 }, { width: 1440, height: 900 }, 'bottom');
assert.ok(desktopClamped.left + 352 <= 1440 - 12, 'Clamps right edge inside 1440px viewport');
assert.ok(desktopClamped.arrowOffset >= 24 && desktopClamped.arrowOffset <= 352 - 24);

for (const [placement, target] of [
  ['top', { top: 800, left: 300, width: 40, height: 40 }],
  ['bottom', { top: -1000, left: 300, width: 40, height: 40 }],
  ['right', { top: 240, left: -500, width: 40, height: 40 }],
  ['left', { top: 240, left: 900, width: 40, height: 40 }],
]) {
  const positioned = computeTooltipPosition(target, { width: 280, height: 200 }, { width: 800, height: 600 }, placement);
  assert.equal(positioned.actualPlacement, placement, `Honors available ${placement} placement`);
  assert.ok(positioned.top >= 12 && positioned.top <= 600 - 200 - 12, `${placement} placement clamps vertical coordinates`);
  assert.ok(positioned.left >= 12 && positioned.left <= 800 - 280 - 12, `${placement} placement clamps horizontal coordinates`);
}

const oversizedCentered = computeTooltipPosition(null, { width: 500, height: 1000 }, { width: 320, height: 240 });
assert.equal(oversizedCentered.top, 12, 'Oversized centered tooltip starts at the viewport margin');
assert.equal(oversizedCentered.left, 12, 'Oversized centered tooltip starts at the viewport margin');

// 4. GuidedTour component rendering across closed, first, middle, and final steps
const closedMarkup = renderToStaticMarkup(
  createElement(GuidedTour, {
    steps: ZC_GUIDED_TOUR_STEPS,
    isOpen: false,
    currentStepIndex: 0,
    onStepChange() {},
    onSkip() {},
    onComplete() {},
  })
);
assert.equal(closedMarkup, '');

const firstStepMarkup = renderToStaticMarkup(
  createElement(GuidedTour, {
    steps: ZC_GUIDED_TOUR_STEPS,
    isOpen: true,
    currentStepIndex: 0,
    onStepChange() {},
    onSkip() {},
    onComplete() {},
  })
);
assert.match(firstStepMarkup, /role="dialog"/);
assert.match(firstStepMarkup, /max-height:/, 'Tooltip height is constrained to the viewport');
assert.match(firstStepMarkup, /overflow-y-auto/, 'Long tooltip copy can scroll');
assert.match(firstStepMarkup, /Step 1 of 8/);
assert.match(firstStepMarkup, /Live bedtime roster/);
assert.match(firstStepMarkup, />Skip</);
assert.match(firstStepMarkup, /<button[^>]*disabled=""[^>]*>[\s\S]*Prev/);
assert.match(firstStepMarkup, />Next</);
assert.equal((firstStepMarkup.match(/min-h-\[44px\] min-w-\[44px\]/g) ?? []).length, 3);
assert.doesNotMatch(firstStepMarkup, /#FFFFFF|#000000|blue-500|indigo-600/i);

const positionedTooltipProps = {
  activeStep: ZC_GUIDED_TOUR_STEPS[0],
  safeIndex: 0,
  stepCount: ZC_GUIDED_TOUR_STEPS.length,
  isFirstStep: true,
  isLastStep: false,
  position: { top: 120, left: 100, actualPlacement: 'bottom', arrowOffset: 160 },
  viewportHeight: 800,
  titleId: 'positioned-tooltip-title',
  descId: 'positioned-tooltip-description',
  tooltipRef: null,
  onStepChange() {},
  onSkip() {},
  onComplete() {},
};
const positionedTooltipMarkup = renderToStaticMarkup(
  createElement(GuidedTourTooltipCard, positionedTooltipProps)
);
assert.match(positionedTooltipMarkup, /data-tour-caret="true"/, 'A non-center placement renders a caret');

function findElementPath(node, propName, path = []) {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findElementPath(child, propName, path);
      if (found) return found;
    }
    return null;
  }
  if (!isValidElement(node)) return null;
  const nextPath = [...path, node];
  if (node.props?.[propName]) return nextPath;
  return findElementPath(node.props?.children, propName, nextPath);
}

const positionedTooltipTree = GuidedTourTooltipCard(positionedTooltipProps);
const renderedCaretPath = findElementPath(positionedTooltipTree, 'data-tour-caret');
const scrollRegionPath = findElementPath(positionedTooltipTree, 'data-tour-scroll-region');
assert.ok(renderedCaretPath, 'The positioned React tree contains a caret element');
assert.ok(scrollRegionPath, 'The positioned React tree contains its scrollable region');
assert.ok(
  !renderedCaretPath.includes(scrollRegionPath.at(-1)),
  'The actual caret element is outside the scrollable content region'
);

const firstFocusable = {};
const middleFocusable = {};
const lastFocusable = {};
const tooltipRoot = {
  contains(element) {
    return element === tooltipRoot || element === firstFocusable || element === middleFocusable || element === lastFocusable;
  },
};
const focusables = [firstFocusable, middleFocusable, lastFocusable];
assert.equal(getTourTabWrapTarget(tooltipRoot, tooltipRoot, focusables, true), lastFocusable, 'Shift+Tab from the dialog root wraps to the last control');
assert.equal(getTourTabWrapTarget(tooltipRoot, tooltipRoot, focusables, false), firstFocusable, 'Tab from the dialog root enters the first control');
assert.equal(getTourTabWrapTarget(tooltipRoot, firstFocusable, focusables, true), lastFocusable, 'Shift+Tab from the first control wraps to the last');
assert.equal(getTourTabWrapTarget(tooltipRoot, lastFocusable, focusables, false), firstFocusable, 'Tab from the last control wraps to the first');
assert.equal(getTourTabWrapTarget(tooltipRoot, middleFocusable, focusables, false), null, 'Interior Tab navigation follows normal document order');
assert.equal(getTourTabWrapTarget(tooltipRoot, {}, focusables, true), lastFocusable, 'Shift+Tab entering from outside is trapped');
assert.equal(getTourTabWrapTarget(tooltipRoot, tooltipRoot, [], true), null, 'Empty focusable lists are handled safely');

const temporaryExpandedBucket = renderToStaticMarkup(
  createElement(StatusBucket, {
    id: 'awake',
    title: 'Awake',
    count: 1,
    defaultExpanded: false,
    temporaryExpanded: true,
    children: createElement('span', null, 'Tour target member'),
  })
);
assert.match(temporaryExpandedBucket, /aria-expanded="true"/);
assert.match(temporaryExpandedBucket, /Tour target member/, 'Temporary tour expansion reveals the bucket contents');
const normallyCollapsedBucket = renderToStaticMarkup(
  createElement(StatusBucket, {
    id: 'awake',
    title: 'Awake',
    count: 1,
    defaultExpanded: false,
    children: createElement('span', null, 'Tour target member'),
  })
);
assert.match(normallyCollapsedBucket, /aria-expanded="false"/);
assert.doesNotMatch(normallyCollapsedBucket, /Tour target member/, 'Saved collapsed state remains the default without a tour override');

const testBuckets = {
  overdue: [],
  windingDown: [{ member: { id: 'selected-member' } }],
  awake: [],
  sleeping: [],
};
assert.equal(getTourMemberBucketId('selected-member', testBuckets), 'winding-down');
assert.equal(getTourMemberBucketId('missing-member', testBuckets), null);
assert.equal(getTourMemberBucketId(null, testBuckets), null);

const middleStepMarkup = renderToStaticMarkup(
  createElement(GuidedTour, {
    steps: ZC_GUIDED_TOUR_STEPS,
    isOpen: true,
    currentStepIndex: 2,
    onStepChange() {},
    onSkip() {},
    onComplete() {},
  })
);
assert.match(middleStepMarkup, /Step 3 of 8/);
assert.doesNotMatch(middleStepMarkup, /<button[^>]*disabled=""[^>]*>[\s\S]*Prev/);
assert.match(middleStepMarkup, />Next</);

const lastIndex = ZC_GUIDED_TOUR_STEPS.length - 1;
const lastStepMarkup = renderToStaticMarkup(
  createElement(GuidedTour, {
    steps: ZC_GUIDED_TOUR_STEPS,
    isOpen: true,
    currentStepIndex: lastIndex,
    onStepChange() {},
    onSkip() {},
    onComplete() {},
  })
);
assert.match(lastStepMarkup, new RegExp(`Step ${ZC_GUIDED_TOUR_STEPS.length} of ${ZC_GUIDED_TOUR_STEPS.length}`));
assert.match(lastStepMarkup, />Done</);
assert.doesNotMatch(lastStepMarkup, />Next</);

// 5. Account Settings Modal (MyScheduleModal) Guided Tour trigger
const accountUser = {
  id: 'mem_tour_modal_fox',
  discord_username: 'Rowan',
  discord_handle: 'rowan_fox',
  journal_url: 'https://discord.com/channels/123/456',
  bedtime_local: '23:00',
  wake_time_local: '07:00',
  timezone: 'Asia/Kolkata',
  pending_bedtime_local: null,
  pending_wake_time_local: null,
  pending_timezone: null,
  pending_effective_at: null,
  role: 'member',
  is_active: true,
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
};
const accountMarkup = renderToStaticMarkup(
  createElement(MyScheduleModal, {
    isOpen: true,
    initialView: 'profile',
    onClose() {},
    viewerTimezone: 'Asia/Kolkata',
    async onRefreshRoster() {},
    currentUser: accountUser,
    onLogout() {},
    onStartTour() {},
  })
);
assert.match(accountMarkup, /Sleep schedule[\s\S]*Guided tour[\s\S]*Walk through the roster, check-ins, and alerts[\s\S]*Sign out/);

// 6. Member-scoped completion and card-before-tour sequence
const storageRows = new Map();
const memoryStorage = {
  getItem(key) {
    return storageRows.has(key) ? storageRows.get(key) : null;
  },
  setItem(key, value) {
    storageRows.set(key, value);
  },
};
const memberAKey = getGuidedTourCompletionKey('mem/alpha');
assert.equal(memberAKey, 'zcatchers_guided_tour_completed:mem%2Falpha');
assert.equal(hasCompletedGuidedTour('member-a', memoryStorage), false);
markGuidedTourCompleted('member-a', memoryStorage);
assert.equal(hasCompletedGuidedTour('member-a', memoryStorage), true);
assert.equal(hasCompletedGuidedTour('member-b', memoryStorage), false, 'Completion is scoped to a member');

const unavailableStorage = {
  getItem() {
    throw new Error('Storage unavailable');
  },
  setItem() {
    throw new Error('Storage unavailable');
  },
};
assert.equal(hasCompletedGuidedTour('member-a', unavailableStorage), false);
assert.doesNotThrow(() => markGuidedTourCompleted('member-a', unavailableStorage));

assert.equal(shouldAutoStartGuidedTour(false, 'member-a', null), false, 'Tour waits for onboarding card resolution');
assert.equal(shouldAutoStartGuidedTour(true, 'member-a', null), false, 'Tour waits for member progress to load');
assert.equal(
  shouldAutoStartGuidedTour(true, 'member-a', { memberId: 'member-a', completed: false }),
  true,
  'Uncompleted tour starts after onboarding is resolved'
);
assert.equal(
  shouldAutoStartGuidedTour(true, 'member-a', { memberId: 'member-a', completed: true }),
  false,
  'Completed tour does not auto-start'
);
assert.equal(
  shouldAutoStartGuidedTour(true, 'member-a', { memberId: 'member-b', completed: false }),
  false,
  'Stale progress for another member cannot start the tour'
);

// 7. Account Settings replay, card-first wiring, and absence of database migration
const latchedOnboardingMarkup = renderToStaticMarkup(
  createElement(UnifiedOnboardingCard, { isResolutionLatched: true })
);
assert.equal(latchedOnboardingMarkup, '', 'The page latch keeps an internally unresolved card hidden');

const rosterIntroMarkup = renderToStaticMarkup(
  createElement(RosterIntro, { foxState: 'lantern', summary: '2 winding down' })
);
assert.match(rosterIntroMarkup, /data-tour="tour-roster-intro"/);
assert.match(rosterIntroMarkup, />Roster<\/h1>/);
assert.match(rosterIntroMarkup, />2 winding down<\/p>/);

const onboardingCardSource = readFileSync(new URL('../src/components/UnifiedOnboardingCard.tsx', import.meta.url), 'utf8');
assert.match(onboardingCardSource, /Continue to guided tour/);
assert.match(onboardingCardSource, /onContinueToTour\(\)/);
assert.match(onboardingCardSource, /onResolved\?\.\(\)/);
assert.match(onboardingCardSource, /const isResolved = isDismissed \|\| isAutomaticallyDismissed/);

const schemaSql = readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8');
assert.doesNotMatch(schemaSql, /first_tour_status/);
assert.equal(existsSync(new URL('../supabase/migrations/20261211_guided_tour_flag.sql', import.meta.url)), false);
assert.equal(existsSync(new URL('../scripts/seed-first-tour-done.mjs', import.meta.url)), false);
assert.equal(existsSync(new URL('../src/app/api/members/tour/route.ts', import.meta.url)), false);

const rosterPrivacySource = readFileSync(new URL('../src/lib/rosterPrivacy.ts', import.meta.url), 'utf8');
assert.doesNotMatch(rosterPrivacySource, /first_tour_status/);

const livePage = readFileSync(new URL('../src/app/page.tsx', import.meta.url), 'utf8');
assert.match(livePage, /shouldAutoStartGuidedTour\(isOnboardingResolved, currentUser\.id, tourProgress\)/);
assert.match(livePage, /onContinueToTour=\{handleContinueToGuidedTour\}/);
assert.match(livePage, /onResolved=\{handleOnboardingResolved\}/);
assert.match(livePage, /isResolutionLatched=\{isOnboardingResolved\}/);
assert.match(livePage, /onStartTour=\{startGuidedTour\}/);
assert.match(livePage, /getTourMemberBucketId\(primaryTourMemberId, categorized\)/);
assert.match(livePage, /temporaryExpanded=\{temporaryTourBucketId === 'awake' \? true : undefined\}/);
assert.match(livePage, /clearPrivateView = useCallback\(\(\) => \{[\s\S]*?autoStartedTourForMemberRef\.current = null;[\s\S]*?setIsTourOpen\(false\);[\s\S]*?setTourStepIndex\(0\);[\s\S]*?setIsOnboardingResolved\(false\);/);
assert.match(livePage, /<UnifiedOnboardingCard\s+key=\{currentUser\?\.id \?\? 'anonymous'\}/, 'Onboarding card internal resolution state resets when member identity changes');
assert.doesNotMatch(livePage, /first_tour_status|\/api\/members\/tour/);
assert.match(livePage, /<RosterIntro\b/);
assert.match(livePage, /<GuidedTour\b/);
assert.match(livePage, /data-tour="tour-quick-checkin"/);
assert.match(livePage, /data-tour="tour-roster-filter"/);

console.log('✅ Guided tour card sequence, local progress, Account Settings replay, and no-migration checks passed.');
