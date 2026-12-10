'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Footer from '@/components/Footer';
import { getTripsWithVersions, type TripWithVersion } from '@/lib/trip-utils';
import { useLanguage, type Lang } from '@/contexts/LanguageContext';
import { formatDate as formatDateI18n } from '@/lib/format-date';
import { getStatusLabel, isTravelHistoryStatus } from '@/lib/trip-display';
import { NEW_CONCIERGE_CHAT_HREF } from '@/lib/concierge-links';
import { apiClient } from '@/lib/api-client';

const STATUS_PRIORITY = [
  'draft',
  'waiting-for-proposal',
  'in-progress',
  'waiting-for-payment',
  'paid',
  'ready-to-travel',
  'traveling-now',
] as const;

const STATUS_COLORS: Record<string, string> = {
  draft: 'bg-gray-100 text-gray-600',
  'waiting-for-proposal': 'bg-yellow-100 text-yellow-700',
  'in-progress': 'bg-blue-100 text-blue-700',
  'waiting-for-payment': 'bg-orange-100 text-orange-700',
  paid: 'bg-teal-100 text-teal-700',
  'ready-to-travel': 'bg-green-100 text-green-700',
  'traveling-now': 'bg-emerald-100 text-emerald-700',
  canceled: 'bg-gray-200 text-gray-500',
};

function getNights(startDate?: string, endDate?: string): number | null {
  if (!startDate || !endDate) return null;
  const diff = new Date(endDate).getTime() - new Date(startDate).getTime();
  return Math.round(diff / (1000 * 60 * 60 * 24));
}

const DATE_OPTS: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', year: 'numeric' };

function formatDate(dateStr: string | undefined, lang: Lang): string {
  if (!dateStr) return '\u2014';
  return formatDateI18n(dateStr, lang, DATE_OPTS);
}

function sortByPriority(trips: TripWithVersion[]): TripWithVersion[] {
  return [...trips].sort((a, b) => {
    const ai = STATUS_PRIORITY.indexOf(a.trip.status as (typeof STATUS_PRIORITY)[number]);
    const bi = STATUS_PRIORITY.indexOf(b.trip.status as (typeof STATUS_PRIORITY)[number]);
    return bi - ai;
  });
}

function LoadingSkeleton() {
  return (
    <div className="max-w-7xl mx-auto px-4 md:px-6 mt-8 mb-16 space-y-8 animate-pulse">
      <div className="h-56 bg-gray-200 rounded-2xl" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-48 bg-gray-200 rounded-xl" />
        ))}
      </div>
    </div>
  );
}

function EmptyState() {
  const { t } = useLanguage();
  return (
    <div className="max-w-7xl mx-auto px-4 md:px-6 mt-8 mb-16">
      <div className="text-center py-24">
        <p className="text-5xl mb-6">✈️</p>
        <h2 className="text-2xl font-bold text-gray-900 mb-3">{t('my_page.no_upcoming_trips')}</h2>
        <p className="text-gray-500 mb-8">{t('my_page.no_upcoming_subtitle')}</p>
        <Link
          href={NEW_CONCIERGE_CHAT_HREF}
          prefetch={false}
          className="inline-block px-8 py-3 bg-[#1E3D2F] text-white rounded-full text-sm font-medium hover:bg-[#2a5240] transition-colors"
        >
          {t('my_page.plan_a_trip')}
        </Link>
      </div>
    </div>
  );
}

function HeroCard({ item }: { item: TripWithVersion }) {
  const { t, lang } = useLanguage();
  const title = item.currentVersion?.title?.trim() || t('chat.new_trip');
  const startDate = item.currentVersion?.start_date || undefined;
  const endDate = item.currentVersion?.end_date || undefined;
  const nights = getNights(startDate, endDate);
  const adults = item.currentVersion?.adults ?? 0;
  const kids = item.currentVersion?.kids ?? 0;
  const summary = item.currentVersion?.summary || undefined;
  const isCanceled = item.trip.status === 'canceled';
  const statusLabel = isCanceled
    ? t('my_page.status_canceled')
    : getStatusLabel(item.trip.status, t);
  const statusColor = STATUS_COLORS[item.trip.status] ?? 'bg-gray-100 text-gray-600';

  return (
    <Link href={`/my-page/trip/${item.trip.id}`} className="block group">
      <div
        className={`bg-[#1E3D2F] rounded-2xl overflow-hidden flex flex-col md:flex-row group-hover:ring-2 group-hover:ring-[#C4956A] transition-all ${
          isCanceled ? 'opacity-70 grayscale' : ''
        }`}
      >
        <div className="w-full md:w-[480px] md:flex-shrink-0 relative">
          <div className="w-full h-full min-h-[240px] bg-gradient-to-br from-[#2a5240] to-[#C4956A] flex items-center justify-center">
            <span className="text-white text-2xl font-bold px-6 text-center">{title}</span>
          </div>
        </div>
        <div className="flex-1 p-6 md:p-10 text-white flex flex-col justify-center">
          <div className="flex items-center gap-3 mb-2">
            <p className="text-sm uppercase tracking-widest text-white/60">
              {t('my_page.featured_trip')}
            </p>
            <span className={`text-xs font-semibold px-3 py-1 rounded-full ${statusColor}`}>
              {statusLabel}
            </span>
          </div>
          <h1 className="text-2xl md:text-4xl font-bold mb-4">{title}</h1>
          <div className="flex flex-wrap gap-8 text-sm">
            <div>
              <p className="text-white/50">{t('my_page.dates')}</p>
              <p className="font-semibold">
                {formatDate(startDate, lang)} – {formatDate(endDate, lang)}
              </p>
            </div>
            {nights !== null && (
              <div>
                <p className="text-white/50">{t('my_page.duration')}</p>
                <p className="font-semibold">
                  {nights} {nights === 1 ? t('common.night') : t('common.nights')}
                </p>
              </div>
            )}
            <div>
              <p className="text-white/50">{t('my_page.travelers')}</p>
              <p className="font-semibold">
                {adults} {adults === 1 ? t('common.adult') : t('common.adults')}
                {kids ? `, ${kids} ${kids === 1 ? t('common.kid') : t('common.kids')}` : ''}
              </p>
            </div>
            {summary && (
              <div>
                <p className="text-white/50">{t('my_page.summary')}</p>
                <p className="font-semibold">{summary}</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </Link>
  );
}

function TripCard({ item }: { item: TripWithVersion }) {
  const { lang, t } = useLanguage();
  const title = item.currentVersion?.title?.trim() || t('chat.new_trip');
  const startDate = item.currentVersion?.start_date || undefined;
  const endDate = item.currentVersion?.end_date || undefined;
  const nights = getNights(startDate, endDate);
  const adults = item.currentVersion?.adults ?? 0;
  const kids = item.currentVersion?.kids ?? 0;
  const summary = item.currentVersion?.summary || undefined;
  const isCanceled = item.trip.status === 'canceled';
  const statusLabel = isCanceled
    ? t('my_page.status_canceled')
    : getStatusLabel(item.trip.status, t);
  const statusColor = STATUS_COLORS[item.trip.status] ?? 'bg-gray-100 text-gray-600';

  return (
    <Link href={`/my-page/trip/${item.trip.id}`} className="block group">
      <div
        className={`bg-white rounded-xl border border-gray-200 overflow-hidden hover:shadow-md hover:border-[#C4956A]/40 transition-all ${
          isCanceled ? 'opacity-70 grayscale' : ''
        }`}
      >
        <div className="h-36 relative">
          <div className="w-full h-full bg-gradient-to-br from-[#2a5240] to-[#C4956A]" />
          <span
            className={`absolute top-3 right-3 text-xs font-semibold px-2.5 py-1 rounded-full ${statusColor}`}
          >
            {statusLabel}
          </span>
        </div>
        <div className="p-4">
          <h3 className="font-semibold text-gray-900 mb-1 truncate">{title}</h3>
          <p className="text-sm text-gray-500">
            {formatDate(startDate, lang)} – {formatDate(endDate, lang)}
            {nights !== null && <span className="ml-2 text-gray-400">({nights}N)</span>}
          </p>
          <p className="text-xs text-gray-400 mt-1">
            {adults} {adults === 1 ? 'Adult' : 'Adults'}
            {kids ? `, ${kids} Kids` : ''}
            {summary && <span className="ml-1">· {summary}</span>}
          </p>
        </div>
      </div>
    </Link>
  );
}

/**
 * The customer's concierge chat (SMA-991). The backend opens one at signup
 * (and once for members who had none), so it is here from the first visit —
 * no need to tap 여행 계획하기 first. A bare `/concierge` resumes the
 * last-used conversation, like the header's CONCIERGE item.
 */
function ConciergeChatCard() {
  const { t } = useLanguage();
  return (
    <Link
      href="/concierge"
      prefetch={false}
      data-testid="my-page-concierge-chat"
      className="flex items-center justify-between gap-4 rounded-xl border border-[#C4956A]/40 bg-white px-6 py-5 hover:border-[#C4956A] hover:shadow-sm transition-all"
    >
      <div>
        <h3 className="font-semibold text-gray-900">{t('my_page.concierge_chat_title')}</h3>
        <p className="text-sm text-gray-500">{t('my_page.concierge_chat_hint')}</p>
      </div>
      <span className="shrink-0 rounded-full bg-[#1E3D2F] px-5 py-2 text-sm font-medium text-white">
        {t('my_page.concierge_chat_open')}
      </span>
    </Link>
  );
}

export default function MyPageUpcomingTravels() {
  const { t, lang } = useLanguage();
  const [loading, setLoading] = useState(true);
  const [trips, setTrips] = useState<TripWithVersion[]>([]);
  const [hasChat, setHasChat] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        const [loaded, sessions] = await Promise.all([
          getTripsWithVersions({ language: lang }),
          apiClient.listChatSessions().catch(() => []),
        ]);
        const shown = loaded.filter(({ trip }) => !isTravelHistoryStatus(trip.status));
        setTrips(sortByPriority(shown));
        setHasChat(sessions.length > 0);
      } finally {
        setLoading(false);
      }
    };

    load();
  }, [lang]);

  const featured = trips[0] ?? null;
  const otherTrips = trips.slice(1);

  return (
    <div className="min-h-screen bg-gray-50">
      {loading && <LoadingSkeleton />}
      {!loading && hasChat && (
        <div className="max-w-7xl mx-auto px-4 md:px-6 mt-8">
          <ConciergeChatCard />
        </div>
      )}
      {!loading && trips.length === 0 && <EmptyState />}

      {!loading && featured && (
        <div className="max-w-7xl mx-auto px-4 md:px-6 mt-8 mb-16 space-y-8">
          <HeroCard item={featured} />

          {otherTrips.length > 0 && (
            <div>
              <h2 className="text-xl font-bold text-gray-900 mb-4">
                {t('my_page.other_active_trips')}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {otherTrips.map((item) => (
                  <TripCard key={item.trip.id} item={item} />
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {!loading && (
        <div className="max-w-7xl mx-auto px-4 md:px-6 mb-16">
          <Link
            href="/my-page/shared-trips"
            data-testid="shared-with-me-link"
            className="flex items-center justify-between rounded-xl border border-gray-200 bg-white px-6 py-5 hover:border-[#C4956A]/50 hover:shadow-sm transition-all"
          >
            <div>
              <h3 className="font-semibold text-gray-900">{t('my_page.shared_with_me')}</h3>
              <p className="text-sm text-gray-500">{t('my_page.shared_with_me_hint')}</p>
            </div>
            <span className="text-[#1E3D2F] text-sm font-medium">{t('my_page.view_shared')} →</span>
          </Link>
        </div>
      )}

      <Footer />
    </div>
  );
}
