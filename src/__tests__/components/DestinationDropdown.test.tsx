import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import DestinationDropdown from '@/components/DestinationDropdown';
import { apiClient } from '@/lib/api-client';
import type { DestinationSuggestion } from '@/types/destination';
import type { Hotel } from '@/types/hotel';

vi.mock('@/lib/api-client', () => ({
  apiClient: {
    searchDestinations: vi.fn(),
    getHotels: vi.fn(),
  },
}));

beforeEach(() => {
  vi.mocked(apiClient.getHotels).mockResolvedValue({
    items: [],
    hasMore: false,
    total: 0,
    page: 1,
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const paris: DestinationSuggestion = {
  id: 1,
  type: 'city',
  name: { en: 'Paris', kr: '파리' },
  slug: 'paris',
  region_name: { en: 'Ile-de-France', kr: '일드프랑스' },
  country_name: { en: 'France', kr: '프랑스' },
};

const france: DestinationSuggestion = {
  id: 2,
  type: 'country',
  name: { en: 'France', kr: '프랑스' },
  iso_code: 'FR',
};

describe('DestinationDropdown', () => {
  it('searches via the shared searchDestinations endpoint (not getCities)', async () => {
    vi.mocked(apiClient.searchDestinations).mockResolvedValue([paris]);

    render(<DestinationDropdown value="" onChange={vi.fn()} onClose={vi.fn()} />);

    const input = await screen.findByPlaceholderText('Search destinations...');
    fireEvent.change(input, { target: { value: 'Paris' } });

    await waitFor(() => {
      expect(apiClient.searchDestinations).toHaveBeenCalledWith(
        'Paris',
        expect.objectContaining({ language: 'en', limit: 10 }),
      );
    });
    expect(await screen.findByText('Paris')).toBeTruthy();
  });

  it('renders the typed 3-level suggestions including non-city types', async () => {
    vi.mocked(apiClient.searchDestinations).mockResolvedValue([france, paris]);

    render(<DestinationDropdown value="" onChange={vi.fn()} onClose={vi.fn()} />);

    fireEvent.change(await screen.findByPlaceholderText('Search destinations...'), {
      target: { value: 'France' },
    });

    // Both a country and a city result render with their type chips.
    expect(await screen.findByText('Country')).toBeTruthy();
    expect(await screen.findByText('City')).toBeTruthy();
    // City shows its country/region subtitle.
    expect(screen.getByText('France · Ile-de-France')).toBeTruthy();
  });

  it('passes the selected destination id, type, and name to onChange', async () => {
    vi.mocked(apiClient.searchDestinations).mockResolvedValue([paris]);
    const onChange = vi.fn();

    render(<DestinationDropdown value="" onChange={onChange} onClose={vi.fn()} />);

    fireEvent.click(await screen.findByText('Paris'));

    expect(onChange).toHaveBeenCalledWith({ id: 1, type: 'city', name: 'Paris' });
  });

  it('propagates a non-city type (country) so the caller can avoid treating it as a city', async () => {
    vi.mocked(apiClient.searchDestinations).mockResolvedValue([france]);
    const onChange = vi.fn();

    render(<DestinationDropdown value="" onChange={onChange} onClose={vi.fn()} />);

    fireEvent.click(await screen.findByText('France'));

    expect(onChange).toHaveBeenCalledWith({ id: 2, type: 'country', name: 'France' });
  });

  it('shows the popular bookable set on the initial empty state', async () => {
    vi.mocked(apiClient.searchDestinations).mockResolvedValue([paris]);

    render(<DestinationDropdown value="" onChange={vi.fn()} onClose={vi.fn()} />);

    // With a blank query the hook fetches the top bookable destinations.
    await waitFor(() => {
      expect(apiClient.searchDestinations).toHaveBeenCalledWith(
        '',
        expect.objectContaining({ language: 'en' }),
      );
    });
    expect(await screen.findByText('Popular destinations')).toBeTruthy();
  });

  describe('SMA-992 hotel suggestions', () => {
    const amanTokyo: Hotel = {
      id: 123,
      slug: 'aman-tokyo',
      status: 'published',
      is_selected: false,
      schema_version: 1,
      name: { en: 'Aman Tokyo', kr: '아만 도쿄' },
      address: { en: 'Otemachi, Tokyo', kr: '도쿄 오테마치' },
    };
    const amanKyoto: Hotel = {
      id: 124,
      slug: 'aman-kyoto',
      status: 'published',
      is_selected: true,
      schema_version: 1,
      name: { en: 'Aman Kyoto', kr: '아만 교토' },
    };

    function mockHotels(items: Hotel[]) {
      vi.mocked(apiClient.getHotels).mockResolvedValue({
        items,
        hasMore: false,
        total: items.length,
        page: 1,
      });
    }

    it('lists matching hotels below the destinations, linking to the hotel page', async () => {
      vi.mocked(apiClient.searchDestinations).mockResolvedValue([paris]);
      mockHotels([amanKyoto, amanTokyo]);

      render(<DestinationDropdown value="" onChange={vi.fn()} onClose={vi.fn()} />);
      fireEvent.change(await screen.findByPlaceholderText('Search destinations...'), {
        target: { value: 'aman' },
      });

      await waitFor(() => {
        expect(apiClient.getHotels).toHaveBeenCalledWith({
          q: 'aman',
          per_page: 6,
          language: 'en',
        });
      });
      const group = await screen.findByTestId('hotel-suggestions');
      expect(screen.getByText('Hotels')).toBeTruthy();
      const links = group.querySelectorAll('a');
      expect(Array.from(links).map((a) => a.getAttribute('href'))).toEqual([
        '/hotel/aman-kyoto',
        '/hotel/aman-tokyo',
      ]);
      // Destinations stay on top: the destination row precedes the hotel group.
      const parisRow = screen.getByText('Paris');
      expect(
        parisRow.compareDocumentPosition(group) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      // Selected hotel carries the Promotion + chip; subtitle is the address.
      expect(screen.getByText('Promotion +')).toBeTruthy();
      expect(screen.getByText('Otemachi, Tokyo')).toBeTruthy();
    });

    it('does not query hotels for a blank query', async () => {
      vi.mocked(apiClient.searchDestinations).mockResolvedValue([paris]);

      render(<DestinationDropdown value="" onChange={vi.fn()} onClose={vi.fn()} />);

      expect(await screen.findByText('Popular destinations')).toBeTruthy();
      expect(apiClient.getHotels).not.toHaveBeenCalled();
      expect(screen.queryByTestId('hotel-suggestions')).toBeNull();
    });

    it('shows hotels without the "no destinations" message when only hotels match', async () => {
      vi.mocked(apiClient.searchDestinations).mockResolvedValue([]);
      mockHotels([amanTokyo]);

      render(<DestinationDropdown value="" onChange={vi.fn()} onClose={vi.fn()} />);
      fireEvent.change(await screen.findByPlaceholderText('Search destinations...'), {
        target: { value: 'aman tokyo' },
      });

      expect(await screen.findByText('Aman Tokyo')).toBeTruthy();
      expect(screen.queryByText('No destinations found')).toBeNull();
    });

    it('closes the dropdown when a hotel is picked', async () => {
      vi.mocked(apiClient.searchDestinations).mockResolvedValue([]);
      mockHotels([amanTokyo]);
      const onClose = vi.fn();
      const onChange = vi.fn();

      render(<DestinationDropdown value="" onChange={onChange} onClose={onClose} />);
      fireEvent.change(await screen.findByPlaceholderText('Search destinations...'), {
        target: { value: 'aman' },
      });
      fireEvent.click(await screen.findByText('Aman Tokyo'));

      expect(onClose).toHaveBeenCalled();
      expect(onChange).not.toHaveBeenCalled();
    });
  });
});
