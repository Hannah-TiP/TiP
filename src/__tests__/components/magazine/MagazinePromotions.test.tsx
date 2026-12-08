import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import MagazineIndexIsland from '@/components/magazine/MagazineIndexIsland';
import type { Hotel } from '@/types/hotel';

// SMA-975: magazine "Promotions" tab — lists Selected hotel cards only, with
// an empty state; article facets are hidden on that tab.

const replace = vi.fn();
let searchParams = new URLSearchParams();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
  useSearchParams: () => searchParams,
}));

vi.mock('@/components/Footer', () => ({ default: () => null }));
vi.mock('@/components/HotelCard', () => ({
  default: ({ hotel }: { hotel: Hotel }) => <div data-testid="hotel-card">{hotel.slug}</div>,
}));

vi.mock('@/lib/api-client', () => ({
  apiClient: {
    getMagazineFacets: vi.fn(() => new Promise(() => {})),
    getMagazineArticles: vi.fn(),
    getHotels: vi.fn(),
  },
}));

// The island's article list and the Promotions hotel list both come from this
// hook; the article list stays empty, the hotel list is driven per test.
let hotelItems: Hotel[] = [];
vi.mock('@/lib/use-infinite-list', () => ({
  useInfiniteList: (_fetch: unknown, deps: ReadonlyArray<unknown>) => {
    // MagazinePromotions passes [lang]; the article list passes a longer deps array.
    const items = deps.length === 1 ? hotelItems : [];
    return {
      items,
      total: items.length,
      hasMore: false,
      isLoading: false,
      isLoadingMore: false,
      sentinelRef: () => {},
    };
  },
}));

afterEach(() => {
  cleanup();
  hotelItems = [];
  searchParams = new URLSearchParams();
  replace.mockClear();
});

const selectedHotel: Hotel = {
  id: 1,
  slug: 'aman-tokyo',
  status: 'published',
  is_selected: true,
  schema_version: 1,
};

describe('Magazine Promotions tab (SMA-975)', () => {
  it('renders a Promotions tab after the type tabs', () => {
    render(<MagazineIndexIsland initialArticles={[]} />);
    const tab = screen.getByTestId('magazine-type-tab-promotions');
    expect(tab.textContent).toBe('Promotions');
    expect(tab.getAttribute('aria-selected')).toBe('false');
  });

  it('switching to Promotions lists selected hotels and syncs ?type=promotions', () => {
    hotelItems = [selectedHotel];
    render(<MagazineIndexIsland initialArticles={[]} />);

    fireEvent.click(screen.getByTestId('magazine-type-tab-promotions'));

    expect(screen.getByTestId('magazine-promotions-grid').textContent).toContain('aman-tokyo');
    expect(screen.queryByTestId('magazine-grid')).toBeNull();
    // Article facets don't apply to hotels.
    expect(screen.queryByText('Country')).toBeNull();
    expect(replace).toHaveBeenLastCalledWith('/magazine?type=promotions', { scroll: false });
  });

  it('shows the empty state when no hotels are selected', () => {
    searchParams = new URLSearchParams('type=promotions');
    render(<MagazineIndexIsland initialArticles={[]} />);

    expect(screen.getByTestId('magazine-type-tab-promotions').getAttribute('aria-selected')).toBe(
      'true',
    );
    expect(screen.getByTestId('magazine-promotions-empty').textContent).toContain(
      'No promotions at the moment',
    );
  });
});
