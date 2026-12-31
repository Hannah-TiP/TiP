import { test, expect, type Route } from '@playwright/test';
import { gotoPage } from './support/navigation';

/**
 * Private Packages (/more-dreams, SMA-1097): packages first, then private
 * experiences. Signature Journeys keeps its own /signature-journeys tab.
 * /api/activities is stubbed by ?kind=.
 */

const PACKAGES = [
  { id: 4, slug: 'ritz-carlton-yacht', name: 'The Ritz-Carlton Yacht' },
  { id: 5, slug: 'four-seasons-yachts', name: 'Four Seasons Yachts' },
  { id: 6, slug: 'amangati', name: 'Amangati (Aman Cruise)' },
  {
    id: 7,
    slug: 'fs-private-jet-golf-2026',
    name: '2026 Four Seasons Private Jet Golf Tour',
  },
];

const LOCAL_EXPERIENCES = [
  { id: 101, slug: 'paris-private-boat', name: 'Paris Private Boat Tour' },
  { id: 102, slug: 'kyoto-tea-ceremony', name: 'Kyoto Tea Ceremony' },
];

function activityFixture(item: { id: number; slug: string; name: string }, kind: string) {
  return {
    id: item.id,
    slug: item.slug,
    kind,
    status: 'published',
    name: { en: item.name, kr: item.name },
    images: [
      {
        original:
          'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=600&h=400&fit=crop',
      },
    ],
    schema_version: 1,
  };
}

// The v2 list endpoints return the standard pagination envelope (SMA-73).
function envelope<T>(items: T[]) {
  return {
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

test.describe('/more-dreams — packages first, then experiences', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('**/api/activities**', async (route: Route) => {
      const url = new URL(route.request().url());
      const kind = url.searchParams.get('kind');
      if (kind === 'package') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(envelope(PACKAGES.map((p) => activityFixture(p, 'package')))),
        });
        return;
      }
      if (kind === 'local_experience') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(
            envelope(LOCAL_EXPERIENCES.map((p) => activityFixture(p, 'local_experience'))),
          ),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(envelope([])),
      });
    });

    await page.route('**/api/restaurants**', async (route: Route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(envelope([])),
      });
    });

    // Destinations come from the published-experience endpoint (SMA-247);
    // these tests never open the dropdown, so an empty list is enough — it just
    // must not leak an unstubbed request to the real backend.
    await page.route('**/api/destinations/experiences**', async (route: Route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: [] }),
      });
    });
  });

  test('lists every package above the private experiences', async ({ page }) => {
    await gotoPage(page, '/more-dreams');

    const packages = page.getByTestId('section-packages');
    const experiences = page.getByTestId('section-activities');
    await expect(packages.getByRole('heading', { name: 'Private Packages' })).toBeVisible();
    await expect(experiences.getByRole('heading', { name: 'Private Experiences' })).toBeVisible();
    await expect(packages.getByTestId('activity-card-standard')).toHaveCount(PACKAGES.length);
    await expect(experiences.getByTestId('activity-card-standard')).toHaveCount(
      LOCAL_EXPERIENCES.length,
    );
    expect((await packages.boundingBox())!.y).toBeLessThan((await experiences.boundingBox())!.y);
    await expect(
      page.getByRole('heading', { level: 2, name: /^Signature Journeys$/i }),
    ).toHaveCount(0);
  });
});
