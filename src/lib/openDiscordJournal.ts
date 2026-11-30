import { parseJournalUrl } from '@/lib/discordLinks';

const APP_HANDOFF_PROBE_MS = 1200;

/**
 * Opens a Discord journal thread, preferring the native app.
 *
 * Attempt Discord's app URL scheme on every platform. Scripted HTTPS navigation is
 * not a reliable Universal Link handoff on iOS; use the canonical HTTPS thread if the
 * app does not take focus within the probe window.
 */
export function openDiscordJournal(canonicalUrl: string): boolean {
  if (typeof window === 'undefined') return false;
  const parsed = parseJournalUrl(canonicalUrl);
  if (!parsed) return false;

  let handedOff = false;
  const markHandoff = () => {
    handedOff = true;
  };
  const onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') markHandoff();
  };
  const cleanup = () => {
    window.removeEventListener('blur', markHandoff);
    document.removeEventListener('visibilitychange', onVisibilityChange);
  };

  window.addEventListener('blur', markHandoff);
  document.addEventListener('visibilitychange', onVisibilityChange);

  const anchor = document.createElement('a');
  anchor.href = parsed.appUrl;
  anchor.rel = 'noopener noreferrer';
  anchor.click();

  window.setTimeout(() => {
    cleanup();
    if (handedOff || document.visibilityState !== 'visible') return;
    // A timer callback has no reliable user activation (notably for SW messages),
    // so use a same-tab HTTPS fallback instead of a popup that may be blocked.
    window.location.assign(parsed.canonical);
  }, APP_HANDOFF_PROBE_MS);

  return true;
}
