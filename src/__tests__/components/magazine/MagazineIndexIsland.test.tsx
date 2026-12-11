/* eslint-disable @next/next/no-img-element, @typescript-eslint/no-unused-vars */
import type { AnchorHTMLAttributes, ImgHTMLAttributes } from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import enTranslations from '@/translations/en.json';
import MagazineIndexIsland from '@/components/magazine/MagazineIndexIsland';
import type { CropRect } from '@/types/common';
import type { MagazineArticle, MagazineFacetOptions } from '@/types/magazine';
import { apiClient } from '@/lib/api-client';

vi.mock('next/image', () => ({
  default: ({
    fill: _fill,
    priority: _priority,
    sizes: _sizes,
    ...props
  }: ImgHTMLAttributes<HTMLImageElement> & {
    fill?: boolean;
    priority?: boolean;
    sizes?: string;
  }) => <img {...props} alt={props.alt} />,
}));

vi.mock('next/link', () => ({
  default: ({
    children,
    href,
    ...props
  }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('@/components/Footer', () => ({ default: () => null }));

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    t: (key: string) => (enTranslations as Record<string, string>)[key] ?? key,
    lang: 'en',
    setLang: () => {},
  }),
}));

vi.mock('@/lib/api-client', () => ({
  apiClient: {
    // Never resolves — facets stay null (selects fall back to empty options)
    // and no post-unmount state update fires.
    getMagazineFacets: vi.fn(() => new Promise(() => {})),
    getMagazineArticles: vi.fn(),
  },
}));

// The list under test comes straight from the (mocked) infinite-list hook.
let listItems: MagazineArticle[] = [];
// The latest page fetcher handed to the hook — lets tests assert the filters.
let lastFetchPage: ((page: number) => Promise<unknown>) | null = null;

vi.mock('@/lib/use-infinite-list', () => ({
  useInfiniteList: (fetchPage: (page: number) => Promise<unknown>) => {
    lastFetchPage = fetchPage;
    return {
      items: listItems,
      total: listItems.length,
      hasMore: false,
      isLoading: false,
      isLoadingMore: false,
      sentinelRef: () => {},
    };
  },
}));

afterEach(() => cleanup());

const crop: CropRect = { x: 0.1, y: 0.2, width: 0.5, height: 0.5 };

function buildArticle(id: number, title: string, heroCrop?: CropRect): MagazineArticle {
  return {
    id,
    type: 'destination',
    slug: `article-${id}`,
    status: 'published',
    title: { en: title, kr: null },
    hero_image: { original: `https://cdn.example.com/${id}.jpg`, crop: heroCrop ?? null },
    tags: [],
    schema_version: 1,
    published_at: '2026-01-10T00:00:00Z',
  };
}

describe('MagazineIndexIsland — authored crop honoured on grid cards (SMA-306)', () => {
  it('renders the cropped frame when hero_image.crop is set', () => {
    listItems = [buildArticle(1, 'Cropped Story', crop)];
    render(<MagazineIndexIsland initialArticles={[]} />);
    const grid = screen.getByTestId('magazine-grid');
    const frame = within(grid).getByTestId('cropped-image-frame');
    expect(within(frame).getByAltText('Cropped Story')).toBeTruthy();
  });

  it('renders a plain full-frame image when there is no crop', () => {
    listItems = [buildArticle(2, 'Uncropped Story')];
    render(<MagazineIndexIsland initialArticles={[]} />);
    const grid = screen.getByTestId('magazine-grid');
    expect(within(grid).queryByTestId('cropped-image-frame')).toBeNull();
    expect(within(grid).getByAltText('Uncropped Story')).toBeTruthy();
  });
});

function facetsWithThemes(count: number): MagazineFacetOptions {
  return {
    countries: [],
    cities: [],
    brands: [],
    tags: Array.from({ length: count }, (_, i) => ({ en: `Theme ${i + 1}`, kr: `테마 ${i + 1}` })),
  };
}

async function lastArticlesQuery(): Promise<Record<string, unknown>> {
  const getArticles = vi.mocked(apiClient.getMagazineArticles);
  getArticles.mockResolvedValue({ items: [], hasMore: false, total: 0, page: 1 });
  await lastFetchPage?.(1);
  return getArticles.mock.calls.at(-1)?.[0] as Record<string, unknown>;
}

describe('MagazineIndexIsland — search box (SMA-993)', () => {
  it('renders the search box under the title and above the type tabs', () => {
    listItems = [];
    render(<MagazineIndexIsland initialArticles={[]} />);
    const heading = screen.getByRole('heading', { level: 1 });
    const input = screen.getByTestId('magazine-search-input');
    const tabs = screen.getByRole('tablist');
    expect(input.getAttribute('placeholder')).toBe(
      'Search hotels, destinations, brands, or travel stories...',
    );
    expect(input.getAttribute('name')).toBe('q');
    expect(heading.compareDocumentPosition(input) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(input.compareDocumentPosition(tabs) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('sends q with the active tab on submit, shows no-results, and clears', async () => {
    listItems = [];
    render(<MagazineIndexIsland initialArticles={[]} />);
    fireEvent.click(screen.getByTestId('magazine-type-tab-news'));
    const input = screen.getByTestId('magazine-search-input');
    fireEvent.change(input, { target: { value: '  aman ' } });
    fireEvent.submit(screen.getByTestId('magazine-search'));

    const query = await lastArticlesQuery();
    expect(query.q).toBe('aman');
    expect(query.type).toBe('news');

    expect(screen.getByTestId('magazine-search-empty').textContent).toBe(
      'No stories found for “aman”.',
    );

    fireEvent.click(screen.getByTestId('magazine-search-clear'));
    expect((input as HTMLInputElement).value).toBe('');
    expect(screen.queryByTestId('magazine-search-empty')).toBeNull();
    expect((await lastArticlesQuery()).q).toBe('');
  });

  it('debounces typing into the query', async () => {
    vi.useFakeTimers();
    try {
      listItems = [];
      render(<MagazineIndexIsland initialArticles={[]} />);
      fireEvent.change(screen.getByTestId('magazine-search-input'), {
        target: { value: '몰디브' },
      });
      expect((await lastArticlesQuery()).q).toBe('');
      await act(async () => {
        vi.advanceTimersByTime(350);
      });
      expect((await lastArticlesQuery()).q).toBe('몰디브');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('MagazineIndexIsland — themes collapse (SMA-993)', () => {
  it('renders every theme as a link but hides the ones past the first 10 with CSS', () => {
    listItems = [];
    render(<MagazineIndexIsland initialArticles={[]} initialFacets={facetsWithThemes(14)} />);
    const chips = screen.getAllByTestId('magazine-tag-chip');
    expect(chips).toHaveLength(14);
    chips.forEach((chip, i) => {
      expect(chip.tagName).toBe('A');
      expect(chip.getAttribute('href')).toBe(`/magazine?tag=Theme+${i + 1}`);
      expect(chip.classList.contains('hidden')).toBe(i >= 10);
    });

    const toggle = screen.getByTestId('magazine-themes-toggle');
    expect(toggle.textContent).toBe('View All Themes');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(toggle);
    expect(toggle.textContent).toBe('Show Less');
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    screen
      .getAllByTestId('magazine-tag-chip')
      .forEach((chip) => expect(chip.classList.contains('hidden')).toBe(false));

    fireEvent.click(toggle);
    expect(screen.getAllByTestId('magazine-tag-chip')[12].classList.contains('hidden')).toBe(true);
  });

  it('has no toggle when there are 10 themes or fewer', () => {
    listItems = [];
    render(<MagazineIndexIsland initialArticles={[]} initialFacets={facetsWithThemes(10)} />);
    expect(screen.getAllByTestId('magazine-tag-chip')).toHaveLength(10);
    expect(screen.queryByTestId('magazine-themes-toggle')).toBeNull();
  });

  it('filters in place on a theme click and keeps a collapsed active theme visible', async () => {
    listItems = [];
    render(<MagazineIndexIsland initialArticles={[]} initialFacets={facetsWithThemes(14)} />);
    fireEvent.click(screen.getByTestId('magazine-themes-toggle'));
    fireEvent.click(screen.getByText('Theme 13'));
    expect((await lastArticlesQuery()).tag).toBe('Theme 13');
    fireEvent.click(screen.getByTestId('magazine-themes-toggle'));
    const active = screen.getByText('Theme 13');
    expect(active.getAttribute('aria-current')).toBe('true');
    expect(active.classList.contains('hidden')).toBe(false);
  });
});
