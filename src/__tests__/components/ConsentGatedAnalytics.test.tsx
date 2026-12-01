import type { ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ConsentGatedAnalytics, { GA_MEASUREMENT_ID } from '@/components/ConsentGatedAnalytics';
import CookieConsentBanner from '@/components/CookieConsentBanner';

// next/script injects tags at runtime; render a marker instead so the test can
// see whether the GA scripts would be requested at all.
vi.mock('next/script', () => ({
  default: ({ id, src, children }: { id?: string; src?: string; children?: ReactNode }) => (
    <div data-testid={`script-${id}`} data-src={src}>
      {children}
    </div>
  ),
}));

const STORAGE_KEY = 'tip-cookie-consent';
const store: Record<string, string> = {};
const mockLocalStorage = {
  getItem: vi.fn((key: string) => store[key] ?? null),
  setItem: vi.fn((key: string, value: string) => {
    store[key] = value;
  }),
  removeItem: vi.fn((key: string) => {
    delete store[key];
  }),
  clear: vi.fn(() => {
    for (const key of Object.keys(store)) delete store[key];
  }),
  get length() {
    return Object.keys(store).length;
  },
  key: vi.fn((index: number) => Object.keys(store)[index] ?? null),
};

function storeConsent(analytics: boolean) {
  store[STORAGE_KEY] = JSON.stringify({
    analytics,
    marketing: false,
    timestamp: '2026-12-01T00:00:00.000Z',
  });
}

const disableFlag = () =>
  (window as unknown as Record<string, boolean>)[`ga-disable-${GA_MEASUREMENT_ID}`];

beforeEach(() => {
  Object.defineProperty(window, 'localStorage', { value: mockLocalStorage, writable: true });
  mockLocalStorage.clear();
});

afterEach(() => {
  cleanup();
  document.cookie = '_ga=; Max-Age=0; path=/';
});

describe('ConsentGatedAnalytics (SMA-920)', () => {
  it('requests no GA script before the visitor has chosen', () => {
    render(<ConsentGatedAnalytics />);
    expect(screen.queryByTestId('script-ga-gtag-src')).toBeNull();
    expect(screen.queryByTestId('script-google-analytics')).toBeNull();
    expect(disableFlag()).toBe(true);
  });

  it('loads GA once analytics consent is stored', () => {
    storeConsent(true);
    render(<ConsentGatedAnalytics />);
    expect(screen.getByTestId('script-ga-gtag-src').getAttribute('data-src')).toBe(
      `https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`,
    );
    expect(screen.getByTestId('script-google-analytics').textContent).toContain(GA_MEASUREMENT_ID);
    expect(disableFlag()).toBe(false);
  });

  it('keeps GA off and clears _ga cookies when analytics was declined', () => {
    document.cookie = '_ga=GA1.1.123.456; path=/';
    storeConsent(false);
    render(<ConsentGatedAnalytics />);
    expect(screen.queryByTestId('script-ga-gtag-src')).toBeNull();
    expect(document.cookie).not.toContain('_ga=');
  });

  it('Accept All on the banner loads GA without a reload', () => {
    render(
      <>
        <CookieConsentBanner />
        <ConsentGatedAnalytics />
      </>,
    );
    expect(screen.queryByTestId('script-ga-gtag-src')).toBeNull();
    act(() => {
      fireEvent.click(screen.getByTestId('cookie-accept-all'));
    });
    expect(screen.getByTestId('script-ga-gtag-src')).toBeTruthy();
  });

  it('Reject All on the banner stores a decline and never loads GA', () => {
    render(
      <>
        <CookieConsentBanner />
        <ConsentGatedAnalytics />
      </>,
    );
    act(() => {
      fireEvent.click(screen.getByTestId('cookie-reject-all'));
    });
    expect(JSON.parse(store[STORAGE_KEY])).toMatchObject({ analytics: false, marketing: false });
    expect(screen.queryByTestId('cookie-consent-banner')).toBeNull();
    expect(screen.queryByTestId('script-ga-gtag-src')).toBeNull();
  });
});
