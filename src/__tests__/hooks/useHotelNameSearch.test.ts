import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { useHotelNameSearch } from '@/hooks/useHotelNameSearch';
import { apiClient } from '@/lib/api-client';
import type { Hotel } from '@/types/hotel';

vi.mock('@/lib/api-client', () => ({
  apiClient: {
    getHotels: vi.fn(),
  },
}));

afterEach(() => {
  vi.clearAllMocks();
});

const amanTokyo: Hotel = {
  id: 123,
  slug: 'aman-tokyo',
  status: 'published',
  is_selected: false,
  schema_version: 1,
  name: { en: 'Aman Tokyo', kr: '아만 도쿄' },
};

describe('useHotelNameSearch (SMA-992)', () => {
  it('returns no hotels and skips the API for a blank query', async () => {
    const { result } = renderHook(() => useHotelNameSearch('   ', { language: 'en' }));

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
    expect(result.current.hotels).toEqual([]);
    expect(apiClient.getHotels).not.toHaveBeenCalled();
  });

  it('queries the published-hotel list by trimmed name with the default cap', async () => {
    vi.mocked(apiClient.getHotels).mockResolvedValue({
      items: [amanTokyo],
      hasMore: false,
      total: 1,
      page: 1,
    });

    const { result } = renderHook(() => useHotelNameSearch(' 아만 ', { language: 'kr' }));

    await waitFor(() => {
      expect(result.current.hotels).toEqual([amanTokyo]);
    });
    expect(apiClient.getHotels).toHaveBeenCalledWith({ q: '아만', per_page: 6, language: 'kr' });
  });

  it('clears results when the request fails', async () => {
    vi.mocked(apiClient.getHotels).mockRejectedValue(new Error('boom'));
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const { result } = renderHook(() => useHotelNameSearch('aman', { language: 'en', limit: 3 }));

    await waitFor(() => {
      expect(apiClient.getHotels).toHaveBeenCalledWith({ q: 'aman', per_page: 3, language: 'en' });
    });
    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
    expect(result.current.hotels).toEqual([]);
    spy.mockRestore();
  });
});
