import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import HomeSelectedSection from '@/components/home/HomeSelectedSection';
import { apiClient } from '@/lib/api-client';
import type { Activity } from '@/types/activity';
import type { PaginatedResult } from '@/types/common';
import type { Hotel } from '@/types/hotel';

// SMA-975: home "Selected" section — lists `selected=true` hotels and
// activities, hidden entirely when both lists are empty.

vi.mock('@/lib/api-client', () => ({
  apiClient: { getHotels: vi.fn(), getActivities: vi.fn() },
}));

vi.mock('@/components/HotelCard', () => ({
  default: ({ hotel }: { hotel: Hotel }) => <div data-testid="hotel-card">{hotel.slug}</div>,
}));
vi.mock('@/components/ActivityCard', () => ({
  default: ({ activity }: { activity: Activity }) => (
    <div data-testid="activity-card">{activity.slug}</div>
  ),
}));

function page<T>(items: T[]): PaginatedResult<T> {
  return { items, hasMore: false, total: items.length, page: 1 };
}

const selectedHotel: Hotel = {
  id: 1,
  slug: 'aman-tokyo',
  status: 'published',
  is_selected: true,
  schema_version: 1,
};

const selectedActivity: Activity = {
  id: 2,
  slug: 'louvre-tour',
  status: 'published',
  is_selected: true,
  schema_version: 1,
};

beforeEach(() => vi.clearAllMocks());
afterEach(() => cleanup());

describe('HomeSelectedSection (SMA-975)', () => {
  it('requests only selected hotels and activities', async () => {
    vi.mocked(apiClient.getHotels).mockResolvedValue(page<Hotel>([]));
    vi.mocked(apiClient.getActivities).mockResolvedValue(page<Activity>([]));

    render(<HomeSelectedSection />);

    await waitFor(() => expect(apiClient.getActivities).toHaveBeenCalled());
    expect(apiClient.getHotels).toHaveBeenCalledWith(expect.objectContaining({ selected: true }));
    // Packages and experiences together (SMA-1097): no kind filter.
    expect(vi.mocked(apiClient.getActivities).mock.calls[0][0]).toMatchObject({ selected: true });
    expect(vi.mocked(apiClient.getActivities).mock.calls[0][0]?.kind).toBeUndefined();
  });

  it('renders nothing when both lists are empty', async () => {
    vi.mocked(apiClient.getHotels).mockResolvedValue(page<Hotel>([]));
    vi.mocked(apiClient.getActivities).mockResolvedValue(page<Activity>([]));

    const { container } = render(<HomeSelectedSection />);

    await waitFor(() => expect(apiClient.getActivities).toHaveBeenCalled());
    await Promise.resolve();
    expect(screen.queryByTestId('home-selected-section')).toBeNull();
    expect(container.innerHTML).toBe('');
  });

  it('renders nothing when both requests fail', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(apiClient.getHotels).mockRejectedValue(new Error('down'));
    vi.mocked(apiClient.getActivities).mockRejectedValue(new Error('down'));

    render(<HomeSelectedSection />);

    await waitFor(() => expect(spy).toHaveBeenCalledTimes(2));
    expect(screen.queryByTestId('home-selected-section')).toBeNull();
    spy.mockRestore();
  });

  it('shows the section with hotels and activities when selected items exist', async () => {
    vi.mocked(apiClient.getHotels).mockResolvedValue(page([selectedHotel]));
    vi.mocked(apiClient.getActivities).mockResolvedValue(page([selectedActivity]));

    render(<HomeSelectedSection />);

    expect(await screen.findByTestId('home-selected-section')).toBeTruthy();
    expect(screen.getByText('Selected by TiP')).toBeTruthy();
    expect(screen.getByTestId('home-selected-hotels').textContent).toContain('aman-tokyo');
    expect(screen.getByTestId('home-selected-activities').textContent).toContain('louvre-tour');
  });

  it('shows the section with only the non-empty list', async () => {
    vi.mocked(apiClient.getHotels).mockResolvedValue(page<Hotel>([]));
    vi.mocked(apiClient.getActivities).mockResolvedValue(page([selectedActivity]));

    render(<HomeSelectedSection />);

    expect(await screen.findByTestId('home-selected-activities')).toBeTruthy();
    expect(screen.queryByTestId('home-selected-hotels')).toBeNull();
  });

  it('fetches every selected item (not just 4) and links each row to its Selected list (SMA-1085)', async () => {
    const hotels = Array.from({ length: 6 }, (_, i) => ({
      ...selectedHotel,
      id: i + 1,
      slug: `h-${i + 1}`,
    }));
    vi.mocked(apiClient.getHotels).mockResolvedValue(page(hotels));
    vi.mocked(apiClient.getActivities).mockResolvedValue(page([selectedActivity]));

    render(<HomeSelectedSection />);

    expect(await screen.findByTestId('home-selected-hotels')).toBeTruthy();
    expect(apiClient.getHotels).toHaveBeenCalledWith(expect.objectContaining({ per_page: 50 }));
    expect(apiClient.getActivities).toHaveBeenCalledWith(expect.objectContaining({ per_page: 50 }));
    // API order preserved, all six rendered.
    expect(screen.getAllByTestId('hotel-card').map((c) => c.textContent)).toEqual([
      'h-1',
      'h-2',
      'h-3',
      'h-4',
      'h-5',
      'h-6',
    ]);
    expect(screen.getByTestId('home-selected-hotels-view-all').getAttribute('href')).toBe(
      '/dream-hotels?selected=true',
    );
    expect(screen.getByTestId('home-selected-activities-view-all').getAttribute('href')).toBe(
      '/more-dreams?selected=true',
    );
    // >4 hotels → arrows; 1 activity → none.
    expect(screen.getByTestId('home-selected-hotels-next')).toBeTruthy();
    expect(screen.queryByTestId('home-selected-activities-next')).toBeNull();
  });
});
