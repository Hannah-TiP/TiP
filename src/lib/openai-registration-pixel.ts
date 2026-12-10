import { hasMarketingCookieConsent } from '@/hooks/useCookieConsent';

const PENDING_KEY = 'tip-openai-registration-pending';
const PIXEL_ID = 'QSRgiSiPz2HZgj1tXDKgVW';
const SDK_URL = 'https://bzrcdn.openai.com/sdk/oaiq.min.js';
const MAX_AGE_MS = 120_000;

type PixelQueue = ((...args: unknown[]) => void) & { q?: unknown[][] };
type PixelWindow = Window & { oaiq?: PixelQueue };

function enabled(): boolean {
  return process.env.NEXT_PUBLIC_OPENAI_REGISTRATION_PIXEL_ENABLED === 'true';
}

/** Record only a short-lived, non-identifying marker after successful email registration. */
export function queueRegistrationCompleted(): void {
  if (!enabled() || !hasMarketingCookieConsent()) return;
  try {
    sessionStorage.setItem(PENDING_KEY, String(Date.now()));
  } catch {
    // Measurement must never interrupt registration.
  }
}

/** Consume at most once after the post-registration redirect, with consent rechecked. */
export function sendPendingRegistrationCompleted(): void {
  if (!enabled()) return;
  try {
    const raw = sessionStorage.getItem(PENDING_KEY);
    sessionStorage.removeItem(PENDING_KEY);
    if (!raw || !hasMarketingCookieConsent()) return;

    const age = Date.now() - Number(raw);
    if (!Number.isFinite(age) || age < 0 || age > MAX_AGE_MS) return;

    const pixelWindow = window as PixelWindow;
    // Do not interfere with any existing SDK integration.
    if (pixelWindow.oaiq) return;

    const queue: PixelQueue = (...args: unknown[]) => {
      queue.q?.push(args);
    };
    queue.q = [];
    pixelWindow.oaiq = queue;
    const script = document.createElement('script');
    script.async = true;
    script.src = SDK_URL;
    queue('init', { pixelId: PIXEL_ID, debug: false });
    queue('measure', 'registration_completed', { type: 'customer_action' });
    document.head.appendChild(script);
  } catch {
    // Measurement failures must never interrupt onboarding.
  }
}
