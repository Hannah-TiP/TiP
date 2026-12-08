/* eslint-disable @next/next/no-img-element, @typescript-eslint/no-unused-vars */
import type { AnchorHTMLAttributes, ImgHTMLAttributes } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ActivityCard from '@/components/ActivityCard';
import CardTag from '@/components/CardTag';
import HotelCard from '@/components/HotelCard';
import type { Activity } from '@/types/activity';
import type { Hotel } from '@/types/hotel';

// SMA-975: a Selected item shows "Promotion +" in the card's tag slot; an
// unselected item keeps its usual tag.

vi.mock('next/image', () => ({
  default: ({
    fill: _fill,
    sizes: _sizes,
    ...props
  }: ImgHTMLAttributes<HTMLImageElement> & { fill?: boolean; sizes?: string }) => (
    <img {...props} alt={props.alt} />
  ),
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

vi.mock('@/components/WishlistButton', () => ({ default: () => null }));
vi.mock('@/components/reviews/EntityRatingBadge', () => ({ default: () => null }));

afterEach(() => cleanup());

function hotel(isSelected: boolean): Hotel {
  return {
    id: 1,
    slug: 'aman-tokyo',
    status: 'published',
    star_rating: '5',
    name: { en: 'Aman Tokyo', kr: '아만 도쿄' },
    is_selected: isSelected,
    schema_version: 1,
  };
}

function activity(isSelected: boolean): Activity {
  return {
    id: 2,
    slug: 'louvre-tour',
    category: 'museum',
    status: 'published',
    name: { en: 'Louvre Tour', kr: null },
    is_selected: isSelected,
    schema_version: 1,
  };
}

describe('Promotion + card label (SMA-975)', () => {
  it('HotelCard shows "Promotion +" instead of the star tag when selected', () => {
    render(<HotelCard hotel={hotel(true)} />);
    expect(screen.getByText('Promotion +')).toBeTruthy();
    expect(screen.queryByText('5 STAR')).toBeNull();
  });

  it('HotelCard keeps the star tag and no "Promotion +" when not selected', () => {
    render(<HotelCard hotel={hotel(false)} />);
    expect(screen.getByText('5 STAR')).toBeTruthy();
    expect(screen.queryByText('Promotion +')).toBeNull();
  });

  it('ActivityCard shows "Promotion +" only when selected', () => {
    render(<ActivityCard activity={activity(true)} />);
    expect(screen.getByText('Promotion +')).toBeTruthy();
    expect(screen.queryByText('MUSEUM')).toBeNull();
    cleanup();

    render(<ActivityCard activity={activity(false)} />);
    expect(screen.getByText('MUSEUM')).toBeTruthy();
    expect(screen.queryByText('Promotion +')).toBeNull();
  });

  it('CardTag shows "Promotion +" even when the item has no usual tag', () => {
    render(<CardTag selected label={null} />);
    expect(screen.getByText('Promotion +')).toBeTruthy();
  });

  it('CardTag renders nothing for an unselected item without a tag', () => {
    const { container } = render(<CardTag selected={false} label={null} />);
    expect(container.innerHTML).toBe('');
  });
});
