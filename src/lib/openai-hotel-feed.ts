import { getImageUrl, getLocalizedText } from '@/types/common';
import type { Hotel } from '@/types/hotel';
import type { City, Country, Region } from '@/types/location';

const COLUMNS = [
  'hotel_id',
  'name',
  'description',
  'url',
  'images',
  'location.address.addr1',
  'location.address.city',
  'location.address.country_code',
  'location.coordinates.latitude',
  'location.coordinates.longitude',
  'star_rating',
  'is_ads_eligible',
];

function clean(value: string, max: number): string {
  return value
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function validHttps(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      value.length <= 2048
    );
  } catch {
    return false;
  }
}

function cell(value: string | number): string {
  return '"' + String(value).replace(/"/g, '""') + '"';
}

export function buildHotelFeed(
  hotels: Hotel[],
  cities: City[],
  regions: Region[],
  countries: Country[],
  approvedIds: Set<number>,
  origin: string,
): string {
  const cityById = new Map(cities.map((city) => [city.id, city]));
  const regionById = new Map(regions.map((region) => [region.id, region]));
  const countryById = new Map(countries.map((country) => [country.id, country]));
  const hotelById = new Map(hotels.map((hotel) => [hotel.id, hotel]));
  const rows: string[] = [];

  if (approvedIds.size === 0) throw new Error('No approved hotel IDs');
  for (const id of Array.from(approvedIds).sort((a, b) => a - b)) {
    const hotel = hotelById.get(id);
    if (!hotel || hotel.status !== 'published' || !hotel.slug) {
      throw new Error('Approved hotel is not published or missing');
    }

    const city = hotel.city_id == null ? undefined : cityById.get(hotel.city_id);
    const region = city ? regionById.get(city.region_id) : undefined;
    const country = region ? countryById.get(region.country_id) : undefined;
    const cityName = clean(getLocalizedText(city?.name, 'en'), 100);
    const countryCode = country?.iso_code?.trim().toUpperCase() ?? '';
    const name = clean(getLocalizedText(hotel.name, 'en'), 150);
    const description = clean(getLocalizedText(hotel.overview, 'en'), 5000);
    const address = clean(getLocalizedText(hotel.address, 'en'), 200);
    const url = new URL('/hotel/' + encodeURIComponent(hotel.slug), origin).href;
    const imageUrls = Array.from(
      new Set((hotel.images ?? []).map(getImageUrl).filter(validHttps)),
    ).slice(0, 20);
    const geo = hotel.geo;

    if (
      !name ||
      !description ||
      !cityName ||
      !/^[A-Z]{2}$/.test(countryCode) ||
      !validHttps(url) ||
      imageUrls.length === 0 ||
      !geo ||
      !Number.isFinite(geo.lat) ||
      !Number.isFinite(geo.lng) ||
      Math.abs(geo.lat) > 90 ||
      Math.abs(geo.lng) > 180
    ) {
      throw new Error('Approved hotel has incomplete feed data');
    }

    const images = JSON.stringify(
      imageUrls.map((imageUrl, index) =>
        index === 0 ? { url: imageUrl, tags: ['featured'] } : { url: imageUrl },
      ),
    );
    rows.push(
      [
        id,
        name,
        description,
        url,
        images,
        address,
        cityName,
        countryCode,
        geo.lat,
        geo.lng,
        hotel.star_rating ?? '',
        'true',
      ]
        .map(cell)
        .join(','),
    );
  }

  return [COLUMNS.join(','), ...rows].join('\r\n') + '\r\n';
}
