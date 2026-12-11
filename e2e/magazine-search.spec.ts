import { test, expect, type Page, type Route } from '@playwright/test';
import { gotoPage } from './support/navigation';

/**
 * SMA-993: the /magazine search box + collapsible Themes.
 *
 * The browser-side magazine routes are mocked so these run without a backend
 * (PR smoke). The `**` glob also matches the query string, so `?q=` / `?tag=`
 * requests still hit the mocks. SSR-only assertions that need real facet data
 * (collapsed theme links in the server HTML) live in the `live` block, which
 * self-skips unless E2E_MAGAZINE_LIVE=1 (local stack with seeded articles).
 */

const THEMES = Array.from({ length: 14 }, (_, i) => ({
  en: `Theme ${i + 1}`,
  kr: `테마 ${i + 1}`,
}));

function article(id: number, title: string) {
  return {
    id,
    type: 'destination',
    slug: `mock-${id}`,
    status: 'published',
    title: { en: title },
    summary: { en: `${title} summary` },
    hero_image: null,
    tags: [],
    schema_version: 1,
    published_at: '2026-11-20T00:00:00Z',
  };
}

function page200(items: ReturnType<typeof article>[]) {
  return {
    code: 0,
    data: {
      items,
      total: items.length,
      per_page: 12,
      current_page: 1,
      last_page: 1,
      has_more: false,
    },
  };
}

async function mockMagazine(page: Page, seenQueries: string[] = []) {
  await page.route('**/api/magazine/facets**', (route: Route) =>
    route.fulfill({
      json: { code: 0, data: { countries: [], cities: [], brands: [], tags: THEMES } },
    }),
  );
  await page.route('**/api/magazine/articles**', (route: Route) => {
    const url = new URL(route.request().url());
    const q = url.searchParams.get('q') ?? '';
    seenQueries.push(url.search);
    if (q.toLowerCase() === 'aman') {
      return route.fulfill({ json: page200([article(1, 'Aman Tokyo: An Urban Sanctuary')]) });
    }
    if (q) return route.fulfill({ json: page200([]) });
    return route.fulfill({ json: page200([article(2, 'Paris in Spring')]) });
  });
}

const visible = { visible: true } as const;

test.describe('/magazine search box (SMA-993)', () => {
  test('sits under the title and above the type tabs', async ({ page }) => {
    await mockMagazine(page);
    await gotoPage(page, '/magazine');
    const input = page.getByTestId('magazine-search-input').filter(visible);
    await expect(input).toBeVisible();
    const h1Box = await page.locator('h1').filter(visible).boundingBox();
    const inputBox = await input.boundingBox();
    const tabsBox = await page.getByRole('tablist').filter(visible).boundingBox();
    expect(inputBox!.y).toBeGreaterThan(h1Box!.y);
    expect(tabsBox!.y).toBeGreaterThan(inputBox!.y);
  });

  test('searches with the active tab, shows no-results, and clears', async ({ page }) => {
    const seen: string[] = [];
    await mockMagazine(page, seen);
    await gotoPage(page, '/magazine');

    await page.getByTestId('magazine-type-tab-destinations').filter(visible).click();
    const input = page.getByTestId('magazine-search-input').filter(visible);
    await input.fill('aman');
    await input.press('Enter');
    await expect(page).toHaveURL(/q=aman/);
    await expect(page).toHaveURL(/type=destinations/);
    await expect(
      page.getByRole('heading', { name: 'Aman Tokyo: An Urban Sanctuary' }).filter(visible),
    ).toBeVisible();
    expect(seen.some((s) => s.includes('q=aman') && s.includes('type=destination'))).toBe(true);

    await input.fill('zzzz-nothing');
    await input.press('Enter');
    await expect(page.getByTestId('magazine-search-empty')).toBeVisible();

    await page.getByTestId('magazine-search-clear').filter(visible).click();
    await expect(input).toHaveValue('');
    await expect(page).not.toHaveURL(/q=/);
    await expect(page.getByTestId('magazine-search-empty')).toHaveCount(0);
  });

  test('a ?q= view is noindex and canonical to /magazine', async ({ request }) => {
    const html = await (await request.get('/magazine?q=aman')).text();
    expect(html).toMatch(/<meta name="robots" content="noindex, follow"/);
    expect(html).toMatch(/<link rel="canonical" href="[^"]*\/magazine"/);

    const plain = await (await request.get('/magazine')).text();
    expect(plain).not.toMatch(/<meta name="robots" content="noindex/);
  });
});

test.describe('/magazine themes collapse (SMA-993)', () => {
  test('shows 10 themes, toggles View All Themes / Show Less', async ({ page }) => {
    await mockMagazine(page);
    await gotoPage(page, '/magazine');
    // On a deployed URL the page server-renders the real themes before the
    // browser refetch swaps in the mocked ones, and a few server-rendered
    // (hidden) chips can linger. Scope to the mocked chips so the counts
    // don't depend on the deployed backend's data.
    const chips = page
      .locator('[data-testid="magazine-tag-chip"]')
      .filter({ hasText: /^Theme \d+$/ });
    await expect(chips.filter(visible)).toHaveCount(10);
    // Collapsed chips stay in the DOM as real links.
    await expect(chips).toHaveCount(14);
    await expect(chips.nth(13)).toHaveAttribute('href', '/magazine?tag=Theme+14');

    const toggle = page.getByTestId('magazine-themes-toggle').filter(visible);
    await expect(toggle).toHaveText('View All Themes');
    await toggle.click();
    await expect(chips.filter(visible)).toHaveCount(14);
    await expect(toggle).toHaveText('Show Less');
    await toggle.click();
    await expect(chips.filter(visible)).toHaveCount(10);
  });
});

test.describe('live stack (SMA-993)', () => {
  test.skip(!process.env.E2E_MAGAZINE_LIVE, 'Set E2E_MAGAZINE_LIVE=1 with a seeded local backend');

  test('server HTML carries every theme link, collapsed ones included', async ({ request }) => {
    const html = await (await request.get('/magazine')).text();
    const links = html.match(/<a[^>]*data-testid="magazine-tag-chip"[^>]*>/g) ?? [];
    expect(links.length).toBeGreaterThan(10);
    expect(links.every((a) => /href="\/magazine\?tag=/.test(a))).toBe(true);
    expect(links.filter((a) => /data-collapsed="true"/.test(a)).length).toBe(links.length - 10);
  });

  test('real search for "aman" and "아만" returns results', async ({ page }) => {
    await gotoPage(page, '/magazine?q=aman');
    await expect(
      page
        .getByTestId('magazine-grid')
        .filter(visible)
        .getByText(/Aman Tokyo/),
    ).toBeVisible();
    await gotoPage(page, `/magazine?q=${encodeURIComponent('아만')}`);
    await expect(page.getByTestId('magazine-grid').filter(visible).locator('a')).not.toHaveCount(0);
  });
});
