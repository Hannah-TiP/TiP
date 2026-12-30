'use client';

import { useEffect, useState } from 'react';
import ActivityCard from '@/components/ActivityCard';
import HotelCard from '@/components/HotelCard';
import SelectedRow from '@/components/home/SelectedRow';
import { useLanguage } from '@/contexts/LanguageContext';
import { apiClient } from '@/lib/api-client';
import type { Activity } from '@/types/activity';
import type { Hotel } from '@/types/hotel';

// Fetch every selected item (SMA-1085) — the backend returns them in the
// admin-chosen order and the row scrolls. 50 is the hotels endpoint's per_page
// cap (activities allow 100); admins select far fewer than that.
const SELECTED_PER_LIST = 50;

export const SELECTED_HOTELS_HREF = '/dream-hotels?selected=true';
export const SELECTED_ACTIVITIES_HREF = '/more-dreams?selected=true';

/**
 * Home "Selected" section (SMA-975): the admin-selected hotels and activities
 * (`?selected=true`), one scrolling row each (SMA-1085) with a "View all" link to
 * the Selected-filtered list page. Renders nothing until loaded, a row only when
 * it has items, and nothing at all when both lists are empty.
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

        <SelectedRow
          title={t('home.selected_hotels')}
          items={hotels}
          getKey={(hotel) => hotel.id}
          renderItem={(hotel) => <HotelCard hotel={hotel} />}
          viewAllHref={SELECTED_HOTELS_HREF}
          testId="home-selected-hotels"
        />

        <SelectedRow
          title={t('home.selected_activities')}
          items={activities}
          getKey={(activity) => activity.id}
          renderItem={(activity) => <ActivityCard activity={activity} />}
          viewAllHref={SELECTED_ACTIVITIES_HREF}
          testId="home-selected-activities"
        />
      </div>
    </section>
  );
}
