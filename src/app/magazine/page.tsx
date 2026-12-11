import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { Suspense } from 'react';
import type { Lang } from '@/contexts/LanguageContext';
import { resolveServerLanguage } from '@/lib/detect-language';
import { getMagazineFacetsServer, getMagazineIndexFirstPage } from '@/lib/seo/magazine-fetch';
import { buildMagazineIndexMetadata } from '@/lib/seo/magazine-index-metadata';
import MagazineIndexIsland from '@/components/magazine/MagazineIndexIsland';

async function resolveRequestLang(): Promise<Lang> {
  const acceptLanguage = (await headers()).get('accept-language');
  return resolveServerLanguage(acceptLanguage);
}

interface MagazineIndexPageProps {
  searchParams: Promise<{ q?: string | string[] }>;
}

export async function generateMetadata({
  searchParams,
}: MagazineIndexPageProps): Promise<Metadata> {
  const lang = await resolveRequestLang();
  const { q } = await searchParams;
  const isSearch = (Array.isArray(q) ? q.join('') : (q ?? '')).trim() !== '';
  return buildMagazineIndexMetadata(lang, { isSearch });
}

/**
 * Server-component shell for the magazine index. Server-fetches the unfiltered
 * first page and the facet options (Themes links) for crawlable initial HTML,
 * then hands off to the client filter island (wrapped in Suspense for
 * `useSearchParams`).
 */
export default async function MagazineIndexPage() {
  const lang = await resolveRequestLang();
  const [initialArticles, initialFacets] = await Promise.all([
    getMagazineIndexFirstPage(lang),
    getMagazineFacetsServer(),
  ]);

  return (
    <Suspense>
      <MagazineIndexIsland initialArticles={initialArticles} initialFacets={initialFacets} />
    </Suspense>
  );
}
