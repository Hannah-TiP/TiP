import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SelectedRow from '@/components/home/SelectedRow';

// SMA-1085: one scrolling row of the home "Selected" section — 4 cards per
// page on desktop with prev/next arrows, swipe on mobile, "View all" link.

interface Item {
  id: number;
}

const items = (n: number): Item[] => Array.from({ length: n }, (_, i) => ({ id: i + 1 }));

// jsdom does no layout: fake a scroller 1000px wide whose content is
// `scrollWidth` wide, and let tests move `scrollLeft`.
let scrollWidth = 0;
const clientWidth = 1000;
const scrollBy = vi.fn();

beforeEach(() => {
  scrollWidth = 0;
  scrollBy.mockReset();
  Object.defineProperty(HTMLElement.prototype, 'scrollWidth', {
    configurable: true,
    get: () => scrollWidth,
  });
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get: () => clientWidth,
  });
  Object.defineProperty(HTMLElement.prototype, 'scrollBy', {
    configurable: true,
    value: scrollBy,
  });
});

afterEach(() => {
  cleanup();
  // Restore jsdom defaults so other suites are unaffected.
  delete (HTMLElement.prototype as unknown as Record<string, unknown>).scrollWidth;
  delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth;
  delete (HTMLElement.prototype as unknown as Record<string, unknown>).scrollBy;
});

function renderRow(list: Item[]) {
  return render(
    <SelectedRow
      title="Hotels"
      items={list}
      getKey={(item) => item.id}
      renderItem={(item) => <div data-testid="card">card-{item.id}</div>}
      viewAllHref="/dream-hotels?selected=true"
      testId="row"
    />,
  );
}

describe('SelectedRow (SMA-1085)', () => {
  it('renders nothing when there are no items', () => {
    const { container } = renderRow([]);
    expect(container.innerHTML).toBe('');
  });

  it('renders every item in API order with a View all link', () => {
    renderRow(items(7));
    expect(screen.getAllByTestId('card').map((c) => c.textContent)).toEqual([
      'card-1',
      'card-2',
      'card-3',
      'card-4',
      'card-5',
      'card-6',
      'card-7',
    ]);
    const viewAll = screen.getByTestId('row-view-all');
    expect(viewAll.getAttribute('href')).toBe('/dream-hotels?selected=true');
    expect(viewAll.textContent).toBe('View all');
  });

  it('has no arrows when everything fits on one page (≤4 items)', () => {
    renderRow(items(4));
    expect(screen.queryByTestId('row-prev')).toBeNull();
    expect(screen.queryByTestId('row-next')).toBeNull();
    expect(screen.getByTestId('row-view-all')).toBeTruthy();
  });

  it('shows labelled arrows for >4 items: prev disabled at the start, next enabled', () => {
    scrollWidth = 2048;
    renderRow(items(8));
    const prev = screen.getByRole('button', { name: 'Show previous' });
    const next = screen.getByRole('button', { name: 'Show next' });
    expect((prev as HTMLButtonElement).disabled).toBe(true);
    expect((next as HTMLButtonElement).disabled).toBe(false);
  });

  it('next scrolls by one page (4 cards + gaps); arrows track the scroll position', () => {
    scrollWidth = 2048;
    renderRow(items(8));
    const scroller = screen.getByTestId('row-scroller');
    const prev = screen.getByTestId('row-prev') as HTMLButtonElement;
    const next = screen.getByTestId('row-next') as HTMLButtonElement;

    fireEvent.click(next);
    expect(scrollBy).toHaveBeenCalledWith({ left: 1024, behavior: 'smooth' });

    // Middle: both enabled.
    scroller.scrollLeft = 500;
    fireEvent.scroll(scroller);
    expect(prev.disabled).toBe(false);
    expect(next.disabled).toBe(false);

    // End: next disabled.
    scroller.scrollLeft = 1048;
    fireEvent.scroll(scroller);
    expect(prev.disabled).toBe(false);
    expect(next.disabled).toBe(true);

    fireEvent.click(prev);
    expect(scrollBy).toHaveBeenLastCalledWith({ left: -1024, behavior: 'smooth' });
  });
});
