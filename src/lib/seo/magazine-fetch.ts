import { cache } from 'react';
import type { Lang } from '@/contexts/LanguageContext';
import type { PaginatedData } from '@/types/common';
import type {
  MagazineArticle,
  MagazineArticleDetail,
  MagazineArticleType,
  MagazineFacetOptions,
} from '@/types/magazine';

const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:8000';

/**
 * Server-side fetch of the unfiltered first page of published magazine articles
 * for the index page's crawlable initial HTML. Returns `[]` on any failure so
 * the page still renders (the client island re-fetches on mount / filter
 * change). `lang` is mapped to the backend `Language` header.
 */
export const getMagazineIndexFirstPage = cache(
  async (lang: Lang, perPage = 12): Promise<MagazineArticle[]> => {
    try {
      const response = await fetch(
        `${API_BASE_URL}/api/v2/magazine/articles?page=1&per_page=${perPage}`,
        { headers: { 'Content-Type': 'application/json', Language: lang } },
      );
      if (!response.ok) return [];
      const payload = (await response.json()) as { data?: PaginatedData<MagazineArticle> };
      return payload.data?.items ?? [];
    } catch (error) {
      console.error('Magazine index server fetch failed:', error);
      return [];
    }
  },
);

/**
 * Server-side fetch of the magazine filter options (SMA-993) so the Themes
 * links ship as real `<a href>` elements in the initial HTML — including the
 * ones collapsed behind "View All Themes". Returns `null` on any failure; the
 * client island falls back to its own fetch.
 */
export const getMagazineFacetsServer = cache(async (): Promise<MagazineFacetOptions | null> => {
  try {
    const response = await fetch(`${API_BASE_URL}/api/v2/magazine/facets`, {
      headers: { 'Content-Type': 'application/json' },
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as { data?: MagazineFacetOptions };
    return payload.data ?? null;
  } catch (error) {
    console.error('Magazine facets server fetch failed:', error);
    return null;
  }
});

/**
 * Server-side fetch of a published magazine article's full `seo_render` payload.
 *
 * Wrapped in React `cache()` so `generateMetadata` and the page component share
 * ONE backend request per render. Returns `null` on a 404 / non-published
 * article / any failure — both callers (metadata + JSON-LD/page) handle `null`
 * gracefully (no 500; the page maps it to `notFound()`).
 *
 * `lang` is mapped to the backend `Language` header so the response collapses
 * MultiLanguageStrings to the requested locale (matching every other server
 * fetch). The backend expects the SINGULAR type enum — callers MUST map the
 * plural URL segment before calling this.
 */
export const getMagazineArticleServer = cache(
  async (
    typeEnum: MagazineArticleType,
    slug: string,
    lang: Lang,
  ): Promise<MagazineArticleDetail | null> => {
    try {
      const response = await fetch(
        `${API_BASE_URL}/api/v2/magazine/articles/${typeEnum}/${encodeURIComponent(slug)}`,
        {
          headers: {
            'Content-Type': 'application/json',
            Language: lang,
          },
        },
      );

      if (!response.ok) return null;

      const payload = (await response.json()) as { data?: MagazineArticleDetail };
      return payload.data ?? null;
    } catch (error) {
      console.error('Magazine article server fetch failed:', error);
      return null;
    }
  },
);
