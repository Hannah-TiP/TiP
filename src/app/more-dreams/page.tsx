'use client';

import { useState, useEffect, useRef, useMemo, Suspense } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import Footer from '@/components/Footer';
import PreviewBanner from '@/components/PreviewBanner';
import DraftBadge from '@/components/DraftBadge';
import ActivityCard from '@/components/ActivityCard';
import SelectedFilterChip from '@/components/SelectedFilterChip';
import EntityRatingBadge from '@/components/reviews/EntityRatingBadge';
import { apiClient } from '@/lib/api-client';
import { usePreviewMode } from '@/hooks/usePreviewMode';
import { useSelectedFilter } from '@/hooks/useSelectedFilter';
import { useLanguage } from '@/contexts/LanguageContext';
import { useInfiniteList } from '@/lib/use-infinite-list';
import { getImageUrl, getLocalizedText } from '@/types/common';
import type { Activity } from '@/types/activity';
import type { Restaurant } from '@/types/restaurant';
import type { City } from '@/types/location';
import { NEW_CONCIERGE_CHAT_HREF } from '@/lib/concierge-links';

const MORE_DREAMS_PER_PAGE = 12;

/**
 * Defensive default: if an activity's `kind` is missing/null from the API
 * (should never happen post backend-PR), treat it as a local experience so
 * it still falls into "Activities & Experiences" rather than being silently
 * dropped. Signature journeys (kind=package) now live on their own
 * /signature-journeys page, so anything that isn't a package belongs here.
 */
function isLocalExperience(activity: Activity): boolean {
  return activity.kind !== 'package';
}

function MoreDreamsContent() {
  const { t, lang } = useLanguage();
  const { isPreview } = usePreviewMode();
  // `?selected=true` (home "Selected" → View all, SMA-1085): only admin-selected
  // local experiences, in the backend's admin-chosen order. Restaurants have no
  // Selected flag, so that section is hidden while the filter is on.
  const { selectedOnly, clearSelected } = useSelectedFilter();

  // Filter state
  const [selectedCity, setSelectedCity] = useState<City | null>(null);

  // Dropdown state
  const [openDropdown, setOpenDropdown] = useState<'destination' | null>(null);
  const [citySearch, setCitySearch] = useState('');
  const [cities, setCities] = useState<City[]>([]);
  const [citiesLoading, setCitiesLoading] = useState(true);

  const dropdownRef = useRef<HTMLDivElement>(null);

  const cityId = selectedCity?.id;

  // Activities & Restaurants each get their own server-side-paginated infinite
  // list. The city filter is now a `city_id` query param (NOT a client-side
  // filter); selecting a city changes the dependency arrays below so both lists
  // reset to page 1 and re-fetch.
  const {
    items: localExperiences,
    total: activitiesTotal,
    hasMore: activitiesHasMore,
    isLoading: activitiesLoading,
    isLoadingMore: activitiesLoadingMore,
    sentinelRef: activitiesSentinel,
  } = useInfiniteList<Activity>(
    (page) =>
      apiClient
        .getActivities({
          language: lang,
          kind: 'local_experience',
          include_draft: isPreview,
          city_id: cityId,
          selected: selectedOnly || undefined,
          page,
          per_page: MORE_DREAMS_PER_PAGE,
        })
        // Defensive client-side filter: backend filtering is the source of
        // truth, but if any package items leak into the local_experience
        // bucket, drop them — packages now live on /signature-journeys.
        .then((result) => ({ ...result, items: result.items.filter(isLocalExperience) })),
    [lang, isPreview, cityId, selectedOnly],
  );

  const {
    items: restaurants,
    total: restaurantsTotal,
    hasMore: restaurantsHasMore,
    isLoading: restaurantsLoading,
    isLoadingMore: restaurantsLoadingMore,
    sentinelRef: restaurantsSentinel,
  } = useInfiniteList<Restaurant>(
    (page) =>
      selectedOnly
        ? Promise.resolve({ items: [], hasMore: false, total: 0, page: 1 })
        : apiClient.getRestaurants({
            language: lang,
            include_draft: isPreview,
            city_id: cityId,
            page,
            per_page: MORE_DREAMS_PER_PAGE,
          }),
    [lang, isPreview, cityId, selectedOnly],
  );

  // Load the destination options once on mount. Sourced from the published
  // activity/restaurant catalogs (SMA-247), NOT the global city catalog, so a
  // city ranked beyond that catalog's first page is still offered — and a city
  // with no local experience and no restaurant never is.
  useEffect(() => {
    let cancelled = false;
    apiClient
      .getExperienceDestinations(lang)
      .then((data) => {
        if (!cancelled) setCities(data);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setCitiesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [lang]);

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setOpenDropdown(null);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const isLoading = activitiesLoading || restaurantsLoading;

  const filteredCities = cities.filter((c) =>
    getLocalizedText(c.name).toLowerCase().includes(citySearch.toLowerCase()),
  );

  const cityNameById = useMemo(() => {
    return new Map(cities.map((city) => [city.id, getLocalizedText(city.name)]));
  }, [cities]);

  const hasAnyResults = localExperiences.length > 0 || restaurants.length > 0;

  return (
    <main className={`min-h-screen bg-gray-light ${isPreview ? 'pt-10' : ''}`}>
      <PreviewBanner />

      {/* Hero */}
      <section className="relative h-[720px] w-full overflow-hidden">
        <Image
          src="https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=1920&h=900&fit=crop"
          alt={t('more_dreams.hero_alt')}
          fill
          sizes="100vw"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#1E3D2F]/60 via-[#1E3D2F]/70 to-[#1E3D2F]/90" />

        {/* Hero Content */}
        <div className="relative z-10 flex h-full flex-col items-center justify-center px-6 text-center">
          <span className="mb-4 text-[11px] font-semibold tracking-[4px] text-gold">
            {t('discover.curated_collection')}
          </span>
          <h1 className="font-primary text-[36px] font-normal italic leading-tight text-white break-keep md:text-[48px] lg:text-[64px]">
            {t('more_dreams.hero_title')}
          </h1>
          <p className="mt-4 max-w-xl text-[16px] leading-relaxed text-white/60">
            {t('more_dreams.hero_subtitle')}
          </p>
        </div>
      </section>

      {/* Destination filter */}
      <section className="bg-white px-6 py-10 sm:px-10 lg:px-20" ref={dropdownRef}>
        <div className="flex items-center gap-4">
          <div className="relative flex-1">
            <button
              onClick={() => {
                setOpenDropdown(openDropdown === 'destination' ? null : 'destination');
                setCitySearch('');
              }}
              className={`w-full rounded-lg border bg-white px-5 py-4 text-left transition-colors ${
                openDropdown === 'destination'
                  ? 'border-gold'
                  : 'border-gray-border hover:border-gray-400'
              }`}
            >
              <p className="text-[10px] font-medium uppercase tracking-wider text-gray-400">
                {t('discover.destination_label')}
              </p>
              <p className="text-[14px] font-medium text-green-dark">
                {selectedCity
                  ? getLocalizedText(selectedCity.name)
                  : t('discover.all_destinations')}
              </p>
            </button>
            {openDropdown === 'destination' && (
              <div className="absolute left-0 top-full z-50 mt-2 w-full rounded-xl bg-white shadow-xl">
                <div className="border-b border-gray-100 p-4">
                  <input
                    type="text"
                    placeholder={t('discover.search_destinations')}
                    value={citySearch}
                    onChange={(e) => setCitySearch(e.target.value)}
                    className="w-full rounded-lg bg-gray-50 px-4 py-3 text-[14px] text-green-dark outline-none placeholder:text-gray-400"
                    autoFocus
                  />
                </div>
                <div className="max-h-[280px] overflow-auto p-2">
                  {citiesLoading ? (
                    <div className="flex items-center justify-center py-6">
                      <div className="h-5 w-5 animate-spin rounded-full border-2 border-green-dark border-t-transparent" />
                    </div>
                  ) : (
                    <>
                      <button
                        onClick={() => {
                          setSelectedCity(null);
                          setOpenDropdown(null);
                        }}
                        className={`flex w-full items-center rounded-lg px-3 py-2.5 text-left text-[14px] transition-colors hover:bg-gray-50 ${
                          !selectedCity ? 'font-semibold text-gold' : 'text-green-dark'
                        }`}
                      >
                        {t('discover.all_destinations')}
                      </button>
                      {filteredCities.map((city) => (
                        <button
                          key={city.id}
                          onClick={() => {
                            setSelectedCity(city);
                            setOpenDropdown(null);
                          }}
                          className={`flex w-full items-center rounded-lg px-3 py-2.5 text-left text-[14px] transition-colors hover:bg-gray-50 ${
                            selectedCity?.id === city.id
                              ? 'font-semibold text-gold'
                              : 'text-green-dark'
                          }`}
                        >
                          {getLocalizedText(city.name)}
                        </button>
                      ))}
                      {filteredCities.length === 0 && !citiesLoading && (
                        <p className="px-3 py-4 text-center text-[13px] text-gray-500">
                          {t('discover.no_destinations')}
                        </p>
                      )}
                    </>
                  )}
                </div>
              </div>
            )}
          </div>

          {selectedCity ? (
            <button
              onClick={() => {
                setSelectedCity(null);
                setOpenDropdown(null);
              }}
              className="rounded-lg border border-green-dark px-8 py-4 text-[13px] font-semibold text-green-dark transition-colors hover:bg-green-dark hover:text-white"
            >
              {t('discover.clear')}
            </button>
          ) : (
            <button className="rounded-lg bg-green-dark px-8 py-4 text-[13px] font-semibold text-white">
              {t('discover.search')}
            </button>
          )}
        </div>

        {selectedCity && (
          <p className="mt-3 text-[13px] text-gray-text">
            {t('more_dreams.showing')} {activitiesTotal} {t('more_dreams.activities_and')}{' '}
            {restaurantsTotal} {t('more_dreams.restaurants_in')}{' '}
            {getLocalizedText(selectedCity.name)}
          </p>
        )}

        {selectedOnly && <SelectedFilterChip onClear={clearSelected} />}
      </section>

      {/* Initial loading state — shown only on the very first load (before
          either grid has any items). Subsequent page loads use the per-grid
          "Loading more..." footers. */}
      {isLoading && !hasAnyResults && (
        <section className="bg-gray-light px-6 py-16 sm:px-10 lg:px-20 lg:py-20">
          <div className="flex items-center justify-center py-20">
            <div className="h-12 w-12 animate-spin rounded-full border-4 border-green-dark border-t-transparent"></div>
          </div>
        </section>
      )}

      {/* Empty-everything state — shown only when filter excludes all sections */}
      {!isLoading && !hasAnyResults && (
        <section
          className="bg-gray-light px-6 py-16 sm:px-10 lg:px-20 lg:py-20"
          data-testid="more-dreams-empty"
        >
          <div className="py-20 text-center">
            <p className="text-gray-text">
              {selectedCity || selectedOnly
                ? t('more_dreams.empty_nothing_found')
                : t('more_dreams.empty_no_experiences')}
            </p>
            {(selectedCity || selectedOnly) && (
              <button
                onClick={() => {
                  setSelectedCity(null);
                  if (selectedOnly) clearSelected();
                }}
                className="mt-4 text-[14px] font-medium text-gold underline hover:no-underline"
              >
                {t('discover.clear_filter')}
              </button>
            )}
          </div>
        </section>
      )}

      {/* Activities & Experiences Section — hidden when empty */}
      {localExperiences.length > 0 && (
        <section
          className="bg-gray-light px-6 py-16 sm:px-10 lg:px-20 lg:py-20"
          data-testid="section-activities-experiences"
        >
          <div className="mb-12 text-center">
            <span className="text-[11px] font-semibold tracking-[4px] text-gold">
              {t('more_dreams.experiences_overline')}
            </span>
            <h2 className="mt-3 font-primary text-[28px] italic text-green-dark md:text-[36px] lg:text-[42px]">
              {selectedOnly
                ? t('selected_filter.experiences_title')
                : t('more_dreams.experiences_title')}
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {localExperiences.map((activity) => (
              <ActivityCard
                key={activity.id}
                activity={activity}
                cityName={
                  activity.city_id ? (cityNameById.get(activity.city_id) ?? undefined) : undefined
                }
              />
            ))}
          </div>

          <div ref={activitiesSentinel} data-testid="activities-sentinel" aria-hidden="true" />
          {activitiesLoadingMore && (
            <div
              data-testid="activities-loading-more"
              className="flex items-center justify-center gap-3 pt-10 text-[13px] text-gray-text"
            >
              <div className="h-5 w-5 animate-spin rounded-full border-2 border-green-dark border-t-transparent" />
              {t('discover.loading_more')}
            </div>
          )}
          {!activitiesHasMore && !activitiesLoadingMore && (
            <p
              data-testid="activities-no-more"
              className="pt-10 text-center text-[13px] text-gray-text"
            >
              {t('discover.no_more_results')}
            </p>
          )}
        </section>
      )}

      {/* Restaurants Section */}
      {restaurants.length > 0 && (
        <section
          className="bg-white px-6 py-16 sm:px-10 lg:px-20 lg:py-20"
          data-testid="section-restaurants"
        >
          <div className="mb-12 text-center">
            <span className="text-[11px] font-semibold tracking-[4px] text-gold">
              {t('more_dreams.fine_dining')}
            </span>
            <h2 className="mt-3 font-primary text-[28px] italic text-green-dark md:text-[36px] lg:text-[42px]">
              {t('more_dreams.restaurants_title')}
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {restaurants.map((restaurant) => (
              <Link
                key={restaurant.id}
                href={`/restaurant/${restaurant.slug}`}
                className={`group overflow-hidden rounded-xl bg-white shadow-sm transition-all hover:shadow-lg ${
                  restaurant.status === 'draft' ? 'ring-2 ring-amber-400' : ''
                }`}
              >
                <div className="relative h-56 overflow-hidden">
                  <Image
                    src={getImageUrl(restaurant.images?.[0])}
                    alt={getLocalizedText(restaurant.name)}
                    fill
                    sizes="(max-width: 768px) 100vw, 25vw"
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                  <div className="absolute left-3 top-3 rounded-full bg-white/90 px-3 py-1 text-[10px] font-semibold tracking-wider text-green-dark backdrop-blur-sm">
                    {t('more_dreams.restaurant_badge')}
                  </div>
                  <DraftBadge status={restaurant.status} />
                </div>
                <div className="p-5">
                  <h3 className="font-primary text-[18px] font-semibold text-green-dark">
                    {getLocalizedText(restaurant.name)}
                  </h3>
                  {restaurant.city_id && cityNameById.get(restaurant.city_id) && (
                    <p className="mt-1 text-[13px] text-gray-text">
                      {cityNameById.get(restaurant.city_id)}
                    </p>
                  )}
                  <EntityRatingBadge
                    entityType="restaurant"
                    entityId={restaurant.id}
                    className="mt-2"
                  />
                </div>
              </Link>
            ))}
          </div>

          <div ref={restaurantsSentinel} data-testid="restaurants-sentinel" aria-hidden="true" />
          {restaurantsLoadingMore && (
            <div
              data-testid="restaurants-loading-more"
              className="flex items-center justify-center gap-3 pt-10 text-[13px] text-gray-text"
            >
              <div className="h-5 w-5 animate-spin rounded-full border-2 border-green-dark border-t-transparent" />
              {t('discover.loading_more')}
            </div>
          )}
          {!restaurantsHasMore && !restaurantsLoadingMore && (
            <p
              data-testid="restaurants-no-more"
              className="pt-10 text-center text-[13px] text-gray-text"
            >
              {t('discover.no_more_results')}
            </p>
          )}
        </section>
      )}

      {/* CTA Section */}
      <section className="bg-green-dark px-6 py-16 sm:px-10 lg:px-[100px] lg:py-20">
        <div className="mx-auto max-w-2xl text-center">
          <span className="text-[11px] font-semibold tracking-[4px] text-gold">
            {t('more_dreams.cta_overline')}
          </span>
          <h2 className="mt-3 font-primary text-[28px] italic text-[#FAF5EF] md:text-[36px] lg:text-[42px]">
            {t('more_dreams.cta_title')}
          </h2>
          <p className="mx-auto mt-4 max-w-2xl text-[16px] leading-relaxed text-white/50">
            {t('more_dreams.cta_body')}
          </p>
          <Link
            href={NEW_CONCIERGE_CHAT_HREF}
            prefetch={false}
            className="mt-8 inline-block rounded-lg bg-white px-8 py-4 text-[13px] font-semibold text-green-dark transition-colors hover:bg-white/90"
          >
            {t('more_dreams.cta_button')}
          </Link>
        </div>
      </section>

      <Footer />
    </main>
  );
}

export default function MoreDreamsPage() {
  return (
    <Suspense>
      <MoreDreamsContent />
    </Suspense>
  );
}
