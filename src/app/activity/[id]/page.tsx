'use client';

import { useState, useEffect } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import Footer from '@/components/Footer';
import EntityReviews from '@/components/reviews/EntityReviews';
import { apiClient } from '@/lib/api-client';
import { getImageUrl, getLocalizedText } from '@/types/common';
import type { Activity } from '@/types/activity';
import { useLanguage } from '@/contexts/LanguageContext';
import { productInquiryHref } from '@/lib/concierge-links';

export default function ActivityDetailPage() {
  const { t, lang } = useLanguage();
  const params = useParams();
  const router = useRouter();
  const activitySlug = params.id as string;

  const [activity, setActivity] = useState<Activity | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // A language switch or leaving the page drops the request already in flight.
    let cancelled = false;
    async function loadActivity() {
      try {
        setIsLoading(true);
        const data = await apiClient.getActivityBySlug(activitySlug, lang);
        // SMA-1097: a package linked to a Signature Journey is the same product —
        // open the journey's page. If it isn't available, show the package itself.
        if (data.signature_journey_id) {
          const journey = await apiClient
            .getSignatureJourneyById(data.signature_journey_id, lang)
            .catch(() => null);
          if (cancelled) return;
          if (journey?.status === 'published') {
            router.replace(`/signature-journeys/${journey.slug}`);
            return;
          }
        }
        if (cancelled) return;
        setActivity(data);
        setIsLoading(false);
      } catch (err) {
        if (cancelled) return;
        console.error('Failed to load activity:', err);
        setError(t('detail.error_activity_not_found'));
        setIsLoading(false);
      }
    }

    if (activitySlug) {
      loadActivity();
    }
    return () => {
      cancelled = true;
    };
  }, [activitySlug, lang, t, router]);

  if (isLoading) {
    return (
      <main className="min-h-screen bg-background">
        <div className="flex items-center justify-center py-40">
          <div className="h-12 w-12 animate-spin rounded-full border-4 border-green-dark border-t-transparent"></div>
        </div>
        <Footer />
      </main>
    );
  }

  if (error || !activity) {
    return (
      <main className="min-h-screen bg-background">
        <div className="flex flex-col items-center justify-center py-40">
          <h1 className="font-primary text-[42px] italic text-green-dark">
            {t('detail.activity_not_found_title')}
          </h1>
          <p className="mt-4 text-gray-text">{t('detail.activity_not_found_body')}</p>
          <Link
            href="/more-dreams"
            className="mt-8 rounded-full bg-green-dark px-8 py-3 text-[13px] font-semibold text-white hover:bg-green-dark/90"
          >
            {t('detail.back_to_more_dreams')}
          </Link>
        </div>
        <Footer />
      </main>
    );
  }

  const badge =
    activity.kind === 'package'
      ? t('more_dreams.package_badge')
      : activity.category
        ? activity.category.toUpperCase()
        : t('detail.activity_badge');
  const heroImage = getImageUrl(activity.images?.[0]);
  const name = getLocalizedText(activity.name);
  const description = activity.description ? getLocalizedText(activity.description) : null;
  const address = activity.address ? getLocalizedText(activity.address) : null;
  const openingHours = activity.opening_hours ? getLocalizedText(activity.opening_hours) : null;
  const visitDuration = activity.visit_duration ? getLocalizedText(activity.visit_duration) : null;

  return (
    <main className="min-h-screen bg-background">
      {/* Hero */}
      <section className="relative h-[560px] w-full overflow-hidden">
        <Image
          src={heroImage}
          alt={name}
          fill
          sizes="100vw"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent" />
        <div className="relative z-10 flex h-full flex-col justify-end px-20 pb-16">
          <span className="mb-3 inline-block w-fit rounded-full bg-gold/90 px-4 py-1.5 text-[11px] font-semibold tracking-[2px] text-white">
            {badge}
          </span>
          <h1 className="font-primary text-[56px] font-normal italic leading-none text-white">
            {name}
          </h1>
          {description && (
            <p className="mt-4 max-w-2xl text-[16px] leading-relaxed text-white/70">
              {description}
            </p>
          )}
        </div>
      </section>

      {/* About */}
      <section className="bg-white px-20 py-20">
        <div className="mx-auto flex max-w-7xl items-start gap-16">
          <div className="flex-1">
            <span className="text-[11px] font-semibold tracking-[4px] text-gold">
              {t('detail.about_experience')}
            </span>
            <h2 className="mt-3 font-primary text-[38px] italic leading-snug text-green-dark">
              {name}
            </h2>
            {description && (
              <p className="mt-5 text-[15px] leading-[1.8] text-gray-text">{description}</p>
            )}
            <div className="mt-8 flex gap-12">
              {visitDuration && (
                <div>
                  <p className="font-primary text-[32px] font-semibold text-green-dark">
                    {visitDuration}
                  </p>
                  <p className="text-[12px] text-gray-text">{t('detail.visit_duration')}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Practical Info */}
      <section className="bg-gray-light px-20 py-20">
        <div className="mx-auto max-w-7xl">
          <div className="mb-10 text-center">
            <span className="text-[11px] font-semibold tracking-[4px] text-gold">
              {t('detail.plan_your_visit')}
            </span>
            <h2 className="mt-3 font-primary text-[38px] italic text-green-dark">
              {t('detail.practical_information')}
            </h2>
          </div>
          <div className="grid grid-cols-3 gap-6">
            {address && (
              <div className="rounded-xl bg-white p-8 shadow-sm">
                <span className="text-[11px] font-semibold tracking-[2px] text-gold">
                  {t('detail.address')}
                </span>
                <p className="mt-3 text-[15px] leading-relaxed text-green-dark">{address}</p>
              </div>
            )}
            {openingHours && (
              <div className="rounded-xl bg-white p-8 shadow-sm">
                <span className="text-[11px] font-semibold tracking-[2px] text-gold">
                  {t('detail.opening_hours')}
                </span>
                <p className="mt-3 text-[15px] leading-relaxed text-green-dark">{openingHours}</p>
              </div>
            )}
            {visitDuration && (
              <div className="rounded-xl bg-white p-8 shadow-sm">
                <span className="text-[11px] font-semibold tracking-[2px] text-gold">
                  {t('detail.visit_duration_caps')}
                </span>
                <p className="mt-3 text-[15px] leading-relaxed text-green-dark">{visitDuration}</p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Reviews */}
      <section className="bg-white px-20 py-20">
        <div className="mx-auto max-w-3xl">
          <div className="mb-8 text-center">
            <span className="text-[11px] font-semibold tracking-[4px] text-gold">
              {t('detail.guest_reviews')}
            </span>
            <h2 className="mt-3 font-primary text-[38px] italic text-green-dark">
              {t('detail.what_travelers_say')}
            </h2>
          </div>
          <EntityReviews entityType="activity" entityId={activity.id} />
        </div>
      </section>

      {/* CTA */}
      <section className="bg-[#3D3530] px-20 py-20">
        <div className="mx-auto max-w-2xl text-center">
          <span className="text-[11px] font-semibold tracking-[4px] text-white/50">
            {t('detail.ready_to_explore')}
          </span>
          <h2 className="mt-4 font-primary text-[52px] italic leading-tight text-[#FAF5EF]">
            {t('detail.concierge_awaits')}
          </h2>
          <p className="mt-4 text-[16px] leading-relaxed text-white/60">
            {t('detail.cta_activity_body')}
          </p>
          <div className="mt-8 flex items-center justify-center gap-4">
            <Link
              href={productInquiryHref({ type: 'activity', id: activity.id })}
              prefetch={false}
              className="rounded-full bg-white px-8 py-4 text-[13px] font-semibold text-green-dark transition-opacity hover:opacity-90"
            >
              {t('detail.chat_with_concierge')}
            </Link>
            <Link
              href="/more-dreams"
              className="rounded-full border border-white/30 px-8 py-4 text-[13px] font-semibold text-white transition-colors hover:bg-white/10"
            >
              {t('detail.back_to_more_dreams')}
            </Link>
          </div>
        </div>
      </section>

      <Footer />
    </main>
  );
}
