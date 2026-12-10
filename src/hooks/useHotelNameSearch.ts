'use client';

import { useEffect, useState } from 'react';
import { apiClient } from '@/lib/api-client';
import { useDebounce } from '@/hooks/useDebounce';
import type { Hotel } from '@/types/hotel';

/** SMA-992: how many hotel-name matches the search-box autocomplete shows. */
export const HOTEL_SUGGESTION_LIMIT = 6;

interface UseHotelNameSearchOptions {
  /** Result language — forwarded so KR names come back in KR. */
  language: 'en' | 'kr';
  /** Max results. */
  limit?: number;
}

interface UseHotelNameSearchResult {
  hotels: Hotel[];
  isLoading: boolean;
}

/**
 * SMA-992 — hotel-name typeahead shown below the destination suggestions.
 *
 * Reuses the canonical published-hotel list (`apiClient.getHotels({ q })`),
 * whose `q` filter is already case-insensitive, matches EN + KR names, ignores
 * spacing ("아만도쿄" == "아만 도쿄"), escapes LIKE wildcards, and orders
 * Selected hotels first. A blank query shows no hotels (destinations only).
 */
export function useHotelNameSearch(
  query: string,
  { language, limit = HOTEL_SUGGESTION_LIMIT }: UseHotelNameSearchOptions,
): UseHotelNameSearchResult {
  const debouncedQuery = useDebounce(query, 300);
  const trimmed = debouncedQuery.trim();
  const [hotels, setHotels] = useState<Hotel[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!trimmed) {
      setHotels([]);
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    async function fetchHotels() {
      setIsLoading(true);
      try {
        const result = await apiClient.getHotels({ q: trimmed, per_page: limit, language });
        if (!cancelled) {
          setHotels(result.items);
        }
      } catch (error) {
        console.error('Failed to search hotels:', error);
        if (!cancelled) {
          setHotels([]);
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    fetchHotels();
    return () => {
      cancelled = true;
    };
  }, [trimmed, language, limit]);

  return { hotels, isLoading };
}
