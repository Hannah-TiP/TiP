import { test, expect } from '@playwright/test';
import { gotoPage } from './support/navigation';

/**
 * E2E: Kakao + Naver sign-in are hidden from the UI (SMA-948).
 *
 * The Kakao/Naver redirect flow (SMA-114) is still in the code — callbacks,
 * env keys, provider handling — but `VISIBLE_SOCIAL_PROVIDERS` in
 * `src/lib/social-oauth.ts` no longer lists them, so no button renders even
 * where NEXT_PUBLIC_KAKAO_REST_API_KEY / NEXT_PUBLIC_NAVER_CLIENT_ID are set.
 * Re-enabling one means adding it back to that list and restoring the
 * click-through test from git history.
 *
 * Runs under the default `chromium` project (logged out) — middleware
 * bounces authenticated users off /sign-in and /register.
 */

for (const route of ['/sign-in', '/register']) {
  test(`Kakao and Naver sign-in buttons are hidden on ${route}`, async ({ page }) => {
    await gotoPage(page, route);
    // The page's own content has rendered before we assert absence.
    await expect(page.locator('main, form').first()).toBeVisible();
    await expect(page.getByTestId('kakao-signin-button')).toHaveCount(0);
    await expect(page.getByTestId('naver-signin-button')).toHaveCount(0);
  });
}
