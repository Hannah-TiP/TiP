import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import nextConfig from '../../../next.config';

const read = (p: string) => readFileSync(resolve(__dirname, '../../..', p), 'utf8');

describe('public legal pages (SMA-919 / SMA-920)', () => {
  it.each(['src/app/terms-of-service/page.tsx', 'src/app/privacy-policy/page.tsx'])(
    '%s shows no TODO placeholders',
    (file) => {
      expect(read(file)).not.toMatch(/TODO/);
    },
  );

  it('terms name the operator and contact details', () => {
    const src = read('src/app/terms-of-service/page.tsx');
    expect(src).toContain('주식회사 파리클래스');
    expect(src).toContain('travelmate@travelinyourpocket.com');
    expect(src).toContain('02-6013-7775');
    expect(src).toContain('887-86-03126');
  });

  it('layout no longer loads Google Analytics unconditionally', () => {
    expect(read('src/app/layout.tsx')).not.toContain('googletagmanager');
  });
});

describe('staging noindex (SMA-921)', () => {
  it('sends X-Robots-Tag noindex only for the staging host', async () => {
    const rules = await nextConfig.headers!();
    const robots = rules.filter((r) =>
      r.headers.some((h) => h.key === 'X-Robots-Tag' && h.value.includes('noindex')),
    );
    expect(robots).toHaveLength(1);
    expect(robots[0].has).toEqual([{ type: 'host', value: 'staging.travelinyourpocket.com' }]);
  });
});
