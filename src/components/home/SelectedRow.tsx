'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useLanguage } from '@/contexts/LanguageContext';

/** Cards visible at once on desktop (md+); the arrows page by this many. */
export const SELECTED_ROW_PAGE_SIZE = 4;

// Tailwind `gap-6` between cards, in px — one page scroll = 4 cards + 4 gaps.
const CARD_GAP_PX = 24;

interface SelectedRowProps<T> {
  title: string;
  items: T[];
  getKey: (item: T) => string | number;
  renderItem: (item: T) => ReactNode;
  /** "View all" destination (the list page filtered to Selected items). */
  viewAllHref: string;
  testId?: string;
}

/**
 * One horizontally scrolling row of the home "Selected" section (SMA-1085).
 *
 * Desktop (md+): exactly {@link SELECTED_ROW_PAGE_SIZE} cards visible, with
 * previous/next arrow buttons that scroll by one page; the arrows disable at
 * the start/end and are not rendered at all when everything fits.
 * Mobile: native horizontal swipe with CSS scroll-snap and a peek of the next
 * card; no arrows. Renders nothing when `items` is empty. Items keep API order.
 */
export default function SelectedRow<T>({
  title,
  items,
  getKey,
  renderItem,
  viewAllHref,
  testId,
}: SelectedRowProps<T>) {
  const { t } = useLanguage();
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(true);

  const updateEdges = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    // 1px tolerance: fractional card widths leave sub-pixel remainders.
    setAtStart(el.scrollLeft <= 1);
    setAtEnd(el.scrollLeft + el.clientWidth >= el.scrollWidth - 1);
  }, []);

  useEffect(() => {
    updateEdges();
    window.addEventListener('resize', updateEdges);
    return () => window.removeEventListener('resize', updateEdges);
  }, [updateEdges, items.length]);

  const scrollByPage = (direction: 1 | -1) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: direction * (el.clientWidth + CARD_GAP_PX), behavior: 'smooth' });
  };

  if (items.length === 0) return null;

  const showArrows = items.length > SELECTED_ROW_PAGE_SIZE;
  const arrowClass =
    'flex h-9 w-9 items-center justify-center rounded-full border border-gray-border bg-white text-green-dark transition-colors hover:border-green-dark disabled:cursor-default disabled:opacity-30 disabled:hover:border-gray-border';

  return (
    <div className="mt-12" data-testid={testId}>
      <div className="mb-6 flex items-center justify-between gap-4">
        <h3 className="text-[11px] font-semibold uppercase tracking-[4px] text-green-dark">
          {title}
        </h3>
        <div className="flex items-center gap-4">
          {showArrows && (
            <div className="hidden items-center gap-2 md:flex">
              <button
                type="button"
                className={arrowClass}
                aria-label={t('home.selected_prev')}
                disabled={atStart}
                onClick={() => scrollByPage(-1)}
                data-testid={testId ? `${testId}-prev` : undefined}
              >
                <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M15 19l-7-7 7-7"
                  />
                </svg>
              </button>
              <button
                type="button"
                className={arrowClass}
                aria-label={t('home.selected_next')}
                disabled={atEnd}
                onClick={() => scrollByPage(1)}
                data-testid={testId ? `${testId}-next` : undefined}
              >
                <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M9 5l7 7-7 7"
                  />
                </svg>
              </button>
            </div>
          )}
          <Link
            href={viewAllHref}
            className="text-[13px] font-medium text-gold underline-offset-4 hover:underline"
            data-testid={testId ? `${testId}-view-all` : undefined}
          >
            {t('home.selected_view_all')}
          </Link>
        </div>
      </div>
      <div
        ref={scrollerRef}
        onScroll={updateEdges}
        data-testid={testId ? `${testId}-scroller` : undefined}
        className="-mx-1 flex snap-x snap-mandatory gap-6 overflow-x-auto scroll-smooth px-1 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {items.map((item) => (
          <div
            key={getKey(item)}
            className="w-[80%] shrink-0 snap-start sm:w-[45%] md:w-[calc((100%-72px)/4)]"
          >
            {renderItem(item)}
          </div>
        ))}
      </div>
    </div>
  );
}
