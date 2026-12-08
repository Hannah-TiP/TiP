'use client';

import { useCallback } from 'react';
import HotelCard from '@/components/HotelCard';
import { useLanguage } from '@/contexts/LanguageContext';
import { apiClient } from '@/lib/api-client';
import { useInfiniteList } from '@/lib/use-infinite-list';
import type { Hotel } from '@/types/hotel';

// Matches the backend hotels per_page cap.
const PROMOTIONS_PER_PAGE = 50;

/**
 * Magazine "Promotions" tab (SMA-975): the Selected hotels as plain hotel
 * cards — no promotion details — with an empty state.
 */
export default function MagazinePromotions() {
  const { t, lang } = useLanguage();

  const fetchPage = useCallback(
    (page: number) =>
      apiClient.getHotels({
        selected: true,
        language: lang,
        page,
        per_page: PROMOTIONS_PER_PAGE,
      }),
    [lang],
  );

  const {
    items: hotels,
    isLoading,
    isLoadingMore,
    sentinelRef,
  } = useInfiniteList<Hotel>(fetchPage, [lang]);

  if (isLoading && hotels.length === 0) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="h-12 w-12 animate-spin rounded-full border-4 border-green-dark border-t-transparent" />
      </div>
    );
  }

  if (hotels.length === 0) {
    return (
      <div className="py-20 text-center" data-testid="magazine-promotions-empty">
        <p className="text-gray-text">{t('magazine.promotions_empty')}</p>
      </div>
    );
  }

  return (
    <>
      <div
        className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3"
        data-testid="magazine-promotions-grid"
      >
        {hotels.map((hotel) => (
          <HotelCard key={hotel.id} hotel={hotel} sizes="(max-width: 768px) 100vw, 33vw" />
        ))}
      </div>
      <div ref={sentinelRef} aria-hidden="true" />
      {isLoadingMore && (
        <div className="flex items-center justify-center gap-3 pt-10 text-[13px] text-gray-text">
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-green-dark border-t-transparent" />
          {t('magazine.loading_more')}
        </div>
      )}
    </>
  );
}
