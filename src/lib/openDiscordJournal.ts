import { parseJournalUrl } from '@/lib/discordLinks';

const APP_HANDOFF_PROBE_MS = 1200;

export function isIOS(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent.toLowerCase();
  return (
    /iphone|ipad|ipod/.test(ua) ||
    (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1)
  );
}

/**
 * Opens a Discord journal thread, preferring the native app.
 *
 * iOS resolves discord.com/channels/* as a Universal Link (declared in Discord's
 * apple-app-site-association), so a plain navigation hands off to the installed app
 * and falls back to the web thread with no error dialog. Other platforms get the
 * discord:// scheme with a blur probe, falling back to the canonical web URL.
 */
export function openDiscordJournal(canonicalUrl: string): boolean {
  if (typeof window === 'undefined') return false;
  const parsed = parseJournalUrl(canonicalUrl);
  if (!parsed) return false;

  if (isIOS()) {
    window.location.assign(parsed.canonical);
    return true;
  }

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
