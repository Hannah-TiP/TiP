'use client';

import Image from 'next/image';
import Link from 'next/link';
import CardTag from '@/components/CardTag';
import DraftBadge from '@/components/DraftBadge';
import WishlistButton from '@/components/WishlistButton';
import EntityRatingBadge from '@/components/reviews/EntityRatingBadge';
import { getLocalizedText } from '@/types/common';
import { getHotelImages, type Hotel } from '@/types/hotel';

function getHotelTag(hotel: Hotel): string {
  if (!hotel.star_rating) return 'HOTEL';
  return `${hotel.star_rating} STAR`;
}

interface HotelCardProps {
  hotel: Hotel;
  sizes?: string;
}

/**
 * Hotel listing card (Dream Hotels grid, home Selected section, magazine
 * Promotions tab). Selected hotels show "Promotion +" in the tag slot.
 */
export default function HotelCard({
  hotel,
  sizes = '(max-width: 768px) 100vw, 25vw',
}: HotelCardProps) {
  return (
    <Link
      href={`/hotel/${hotel.slug}`}
      data-testid="hotel-card"
      className={`group overflow-hidden rounded-xl bg-white shadow-sm transition-all hover:shadow-lg ${
        hotel.status === 'draft' ? 'ring-2 ring-amber-400' : ''
      }`}
    >
      <div className="relative h-56 overflow-hidden">
        <Image
          src={getHotelImages(hotel)[0]}
          alt={getLocalizedText(hotel.name)}
          fill
          sizes={sizes}
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
        />
        <CardTag selected={hotel.is_selected} label={getHotelTag(hotel)} testId="hotel-card-tag" />
        <DraftBadge status={hotel.status} />
        <div className="absolute right-3 top-3 z-10">
          <WishlistButton hotelId={hotel.id} size="sm" />
        </div>
      </div>
      <div className="p-5">
        <h3 className="font-primary text-[18px] font-semibold text-green-dark">
          {getLocalizedText(hotel.name)}
        </h3>
        <p className="mt-1 text-[13px] text-gray-text">{getLocalizedText(hotel.address)}</p>
        <EntityRatingBadge entityType="hotel" entityId={hotel.id} className="mt-2" />
      </div>
    </Link>
  );
}
