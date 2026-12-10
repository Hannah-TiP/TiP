import { describe, expect, it } from 'vitest';
import type { Hotel } from '@/types/hotel';
import type { City, Country, Region } from '@/types/location';
import { buildHotelFeed } from './openai-hotel-feed';

const city: City = {
  id: 1,
  region_id: 2,
  status: true,
  name: { en: 'Paris' },
  slug: 'paris',
  link_services: true,
  schema_version: 1,
};
const region: Region = {
  id: 2,
  country_id: 3,
  status: true,
  name: { en: 'Ile-de-France' },
  slug: 'ile-de-france',
  schema_version: 1,
};
const country: Country = {
  id: 3,
  iso_code: 'FR',
  status: true,
  name: { en: 'France' },
  schema_version: 1,
};
const hotel: Hotel = {
  id: 5,
  city_id: 1,
  slug: 'example',
  status: 'published',
  is_selected: false,
  name: { en: 'Example, "Hotel"' },
  overview: { en: 'A description.' },
  images: [{ original: 'https://example.com/hotel.jpg' }],
  geo: { lat: 48.85, lng: 2.35 },
  schema_version: 1,
};

function build(hotels: Hotel[], ids = new Set([5])) {
  return buildHotelFeed(
    hotels,
    [city],
    [region],
    [country],
    ids,
    'https://www.travelinyourpocket.com',
  );
}

describe('hotel property feed', () => {
  it('exports only approved published hotels and escapes CSV values', () => {
    const csv = build([hotel, { ...hotel, id: 6 }]);
    expect(csv.trim().split('\r\n')).toHaveLength(2);
    expect(csv).toContain('"Example, ""Hotel"""');
    expect(csv).toContain('https://www.travelinyourpocket.com/hotel/example');
    expect(csv).toContain('"Paris","FR","48.85","2.35"');
  });

  it('rejects missing or unpublished approved hotels', () => {
    expect(() => build([])).toThrow();
    expect(() => build([{ ...hotel, status: 'draft' }])).toThrow();
  });

  it('rejects incomplete data and empty allowlists', () => {
    expect(() => build([{ ...hotel, images: [] }])).toThrow();
    expect(() => build([{ ...hotel, geo: null }])).toThrow();
    expect(() => build([hotel], new Set())).toThrow();
  });
});
