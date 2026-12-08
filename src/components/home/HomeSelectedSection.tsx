'use client';

import { useEffect, useState } from 'react';
import ActivityCard from '@/components/ActivityCard';
import HotelCard from '@/components/HotelCard';
import { useLanguage } from '@/contexts/LanguageContext';
import { apiClient } from '@/lib/api-client';
import type { Activity } from '@/types/activity';
import type { Hotel } from '@/types/hotel';

// One row of cards per list on desktop (4-col grid).
const SELECTED_PER_LIST = 4;

/**
 * Home "Selected" section (SMA-975): the admin-selected hotels and activities
 * (`?selected=true`). Renders nothing until loaded, and nothing at all when
 * both lists are empty.
 */
export default function HomeSelectedSection() {
  const { t, lang } = useLanguage();
  const [hotels, setHotels] = useState<Hotel[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);

  useEffect(() => {
    let cancelled = false;
    const params = { selected: true, language: lang, page: 1, per_page: SELECTED_PER_LIST };
    // Each list fails independently — one failing must not hide the other.
    apiClient
      .getHotels(params)
      .then((res) => {
        if (!cancelled) setHotels(res.items);
      })
      .catch((error) => console.error('Failed to load selected hotels:', error));
    // Local experiences only, the same rule as More Dreams: packages (kind=package)
    // are Signature Journeys and have their own section.
    apiClient
      .getActivities({ ...params, kind: 'local_experience' })
      .then((res) => {
        if (!cancelled) setActivities(res.items);
      })
      .catch((error) => console.error('Failed to load selected activities:', error));
    return () => {
      cancelled = true;
    };
  }, [lang]);

  if (hotels.length === 0 && activities.length === 0) return null;

  return (
    <section
      data-testid="home-selected-section"
      className="bg-white px-6 py-16 sm:px-10 lg:px-[100px] lg:py-20"
    >
      <div className="mx-auto max-w-7xl">
        <div className="text-center">
          <span className="text-[11px] font-semibold tracking-[4px] text-gold">
            {t('home.selected_overline')}
          </span>
          <h2 className="mt-3 font-primary text-[28px] italic text-green-dark md:text-[36px] lg:text-[42px]">
            {t('home.selected_title')}
          </h2>
        </div>

        {hotels.length > 0 && (
          <div className="mt-12" data-testid="home-selected-hotels">
            <h3 className="mb-6 text-[11px] font-semibold uppercase tracking-[4px] text-green-dark">
              {t('home.selected_hotels')}
            </h3>
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {hotels.map((hotel) => (
                <HotelCard key={hotel.id} hotel={hotel} />
              ))}
            </div>
          </div>
        )}

        {activities.length > 0 && (
          <div className="mt-12" data-testid="home-selected-activities">
            <h3 className="mb-6 text-[11px] font-semibold uppercase tracking-[4px] text-green-dark">
              {t('home.selected_activities')}
            </h3>
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {activities.map((activity) => (
                <ActivityCard key={activity.id} activity={activity} />
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
