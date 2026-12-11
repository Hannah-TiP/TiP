import { test, expect } from '@playwright/test';
import { gotoPage } from './support/navigation';

/**
 * SMA-990: Naver Search Advisor's "HTML tag" ownership check reads
 * `<meta name="naver-site-verification">` from the server-rendered <head>.
 * The tag lives in the root layout metadata, so every page must carry it,
 * in the raw HTML response (crawlers don't run our JS).
 */

const NAVER_TOKEN = 'cc2a5be221feb77d64fa9732ab97f29a161aa8db';

for (const path of ['/', '/magazine']) {
  test(`server HTML of ${path} carries the Naver verification meta tag`, async ({ page }) => {
    const response = await gotoPage(page, path);
    expect(response?.status()).toBe(200);
    const html = await response!.text();
    expect(html).toMatch(
      new RegExp(`<meta name="naver-site-verification" content="${NAVER_TOKEN}"\\s*/?>`),
    );
    await expect(page.locator('head meta[name="naver-site-verification"]')).toHaveAttribute(
      'content',
      NAVER_TOKEN,
    );
  });
}
