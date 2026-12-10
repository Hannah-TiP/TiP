import { defineConfig } from '@playwright/test';
import path from 'node:path';
import { E2E_SEED_LOCAL_STORAGE } from './e2e/storage-seed';

const AUTH_STATE_PATH = path.join(__dirname, 'e2e', '.auth', 'user.json');

const BASE_URL = process.env.E2E_BASE_URL || 'http://localhost:3000';

// Specs that require an authenticated session (run with stored storageState).
const AUTH_REQUIRED_SPECS = [
  '**/concierge-converse.spec.ts',
  '**/concierge-i18n-stepper.spec.ts',
  '**/concierge-screenshots.spec.ts',
  '**/concierge-request-human.spec.ts',
  '**/cancel-trip.spec.ts',
  '**/concierge-human-takeover.spec.ts',
  '**/concierge-responsive.spec.ts',
  '**/concierge-landscape-gate.spec.ts',
  '**/concierge-attachment.spec.ts',
  '**/quotes.spec.ts',
  '**/quote-points-wallet.spec.ts',
  '**/checkout.spec.ts',
  '**/zero-total-quote.spec.ts',
  '**/search-prefill-concierge.spec.ts',
  '**/reviews.spec.ts',
  '**/review-photos.spec.ts',
  '**/sma-55-hotel-benefits.spec.ts',
  '**/redeem-code.spec.ts',
  '**/trip-credits.spec.ts',
  '**/promo-code-credit-history.spec.ts',
  '**/pending-earnings.spec.ts',
  '**/responsive-my-page.spec.ts',
  '**/trip-share.spec.ts',
  '**/destination-search.spec.ts',
  '**/change-password.spec.ts',
  '**/delete-account.spec.ts',
  '**/review-delete-clawback.spec.ts',
  '**/free-night-membership.spec.ts',
  '**/membership-benefits.spec.ts',
  '**/submit-request-kr.spec.ts',
  '**/points-policy.spec.ts',
];

// Auth-free, data-independent specs run on every PR as a fast smoke gate
// (self-hosted frontend build, no backend/auth). Adding or removing a spec
// here is a one-line change. Keep this list to specs that pass headless with
// NO backend running (page.route-mocked or fully static pages).
const PR_SMOKE_SPECS = [
  '**/navigation.spec.ts',
  '**/magazine-article.spec.ts',
  '**/magazine-search.spec.ts',
  '**/dream-hotels-pagination.spec.ts',
  '**/dream-hotels-map-gating.spec.ts',
  '**/more-dreams-sections.spec.ts',
  '**/signature-journeys.spec.ts',
  '**/streaming-reveal-guard.spec.ts',
  '**/signature-journey-detail.spec.ts',
  '**/signature-journey-jsonld.spec.ts',
  '**/search-prefill-redirect.spec.ts',
  '**/signup-existing-email.spec.ts',
  '**/signup-redirect.spec.ts',
  '**/responsive-public-pages.spec.ts',
  '**/landing.spec.ts',
  '**/about.spec.ts',
  '**/health.spec.ts',
  '**/password-toggle.spec.ts',
  '**/mobile-nav.spec.ts',
  '**/responsive-auth-pages.spec.ts',
  '**/google-signin-button.spec.ts',
  '**/auth-redirect.spec.ts',
  '**/sign-in-webview-gating.spec.ts',
  '**/locale-first-paint.spec.ts',
];

// Specs that deliberately test the cookie-consent banner from a blank state.
// They manage localStorage themselves so must NOT get pre-set consent.
const COOKIE_CONSENT_SPECS = ['**/cookie-consent.spec.ts'];

// Pre-seeded localStorage (cookie consent + welcome-offer dismiss) so the
// fixed-position overlays don't intercept pointer events. See storage-seed.ts.
// The origin must match the actual test target — Playwright only applies
// localStorage from the storage state to matching origins, so a hardcoded
// localhost origin is silently ignored when running against a deployed URL.
const COOKIE_CONSENT_STATE = {
  cookies: [] as {
    name: string;
    value: string;
    domain: string;
    path: string;
    expires: number;
    httpOnly: boolean;
    secure: boolean;
    sameSite: 'Strict' | 'Lax' | 'None';
  }[],
  origins: [
    {
      origin: new URL(BASE_URL).origin,
      localStorage: E2E_SEED_LOCAL_STORAGE,
    },
  ],
};

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  retries: 1,
  globalSetup: require.resolve('./e2e/global-setup.ts'),
  use: {
    baseURL: BASE_URL,
    headless: true,
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      testIgnore: [...AUTH_REQUIRED_SPECS, ...COOKIE_CONSENT_SPECS],
      use: { browserName: 'chromium', storageState: COOKIE_CONSENT_STATE },
    },
    {
      name: 'chromium-authed',
      testMatch: AUTH_REQUIRED_SPECS,
      use: {
        browserName: 'chromium',
        storageState: AUTH_STATE_PATH,
      },
    },
    {
      name: 'chromium-cookie-consent',
      testMatch: COOKIE_CONSENT_SPECS,
      use: { browserName: 'chromium' },
    },
    {
      name: 'chromium-pr-smoke',
      testMatch: PR_SMOKE_SPECS,
      use: { browserName: 'chromium', storageState: COOKIE_CONSENT_STATE },
    },
  ],
  // Start local server when not testing against a deployed URL
  // Uses production build (npm start) if .next/ exists, otherwise dev server
  ...(!process.env.E2E_BASE_URL && {
    webServer: {
      command: process.env.CI_MODE ? 'node scripts/start-standalone.mjs' : 'npm run dev',
      port: 3000,
      reuseExistingServer: true,
      timeout: 60_000,
    },
  }),
});
