/** When to suggest installing the app on the phone's home screen. */

export const SNOOZE_MS = 3 * 24 * 60 * 60 * 1000;
export const DISMISSED_KEY = 'midounu:install-dismissed';

export type InstallOffer = 'prompt' | 'ios' | null;

export function installOffer(s: { standalone: boolean; ios: boolean; canPrompt: boolean; dismissedAt: number | null; now: number }): InstallOffer {
  if (s.standalone) return null;
  if (s.dismissedAt != null && s.now - s.dismissedAt < SNOOZE_MS) return null;
  if (s.canPrompt) return 'prompt';
  if (s.ios) return 'ios';
  return null;
}

/** iPhone/iPad. iPadOS reports a Mac user agent, but a Mac has no touch points. */
export function isIos(userAgent: string, maxTouchPoints: number): boolean {
  if (/iPhone|iPad|iPod/.test(userAgent)) return true;
  return /Macintosh/.test(userAgent) && maxTouchPoints > 1;
}
