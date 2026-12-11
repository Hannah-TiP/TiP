import { describe, it, expect } from 'vitest';
import { buildMagazineIndexMetadata } from '@/lib/seo/magazine-index-metadata';
import { SITE_ORIGIN } from '@/lib/seo/locale';

describe('buildMagazineIndexMetadata (SMA-993)', () => {
  it('keeps the plain index indexable with a /magazine canonical', () => {
    const meta = buildMagazineIndexMetadata('en');
    expect(meta.alternates?.canonical).toBe(`${SITE_ORIGIN}/magazine`);
    expect(meta.robots).toBeUndefined();
  });

  it('marks ?q= search views noindex,follow and keeps the /magazine canonical', () => {
    const meta = buildMagazineIndexMetadata('kr', { isSearch: true });
    expect(meta.alternates?.canonical).toBe(`${SITE_ORIGIN}/magazine`);
    expect(meta.robots).toEqual({ index: false, follow: true });
  });
});
