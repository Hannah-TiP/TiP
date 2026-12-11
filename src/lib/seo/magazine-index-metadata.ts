import type { Metadata } from 'next';
import type { Lang } from '@/contexts/LanguageContext';
import { absoluteUrl, krToOgLocale, serverT } from '@/lib/seo/locale';

/**
 * Build the Next.js `Metadata` for the `/magazine` index page. Title +
 * description come from the localized i18n catalog (`magazine.index_*`), the
 * canonical is the absolute `/magazine` URL, and OG/Twitter mirror the same.
 *
 * SMA-993: a search-results view (`?q=`) keeps the `/magazine` canonical AND
 * adds `noindex, follow`, so result pages never become duplicate index entries
 * while crawlers still follow the article links on them.
 */
export function buildMagazineIndexMetadata(
  lang: Lang,
  { isSearch = false }: { isSearch?: boolean } = {},
): Metadata {
  const title = serverT('magazine.index_meta_title', lang);
  const description = serverT('magazine.index_meta_description', lang);
  const canonical = absoluteUrl('/magazine');

  return {
    title,
    description,
    alternates: { canonical },
    ...(isSearch ? { robots: { index: false, follow: true } } : {}),
    openGraph: {
      title,
      description,
      url: canonical,
      type: 'website',
      locale: krToOgLocale(lang),
    },
    twitter: {
      card: 'summary',
      title,
      description,
    },
  };
}
