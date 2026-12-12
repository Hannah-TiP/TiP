import { buildHotelFeed } from '@/lib/openai-hotel-feed';
import type { PaginatedData } from '@/types/common';
import type { Hotel } from '@/types/hotel';
import type { City, Country, Region } from '@/types/location';

const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:8000';
const SITE_ORIGIN = 'https://www.travelinyourpocket.com';

async function readData<T>(path: string): Promise<T> {
  const response = await fetch(API_BASE_URL + path, {
    headers: { 'Content-Type': 'application/json', lang: 'en' },
    next: { revalidate: 3600 },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error('Hotel feed upstream request failed');
  const payload = (await response.json()) as { data?: T };
  if (payload.data == null) throw new Error('Hotel feed upstream response missing data');
  return payload.data;
}

async function readHotels(): Promise<Hotel[]> {
  const hotels: Hotel[] = [];
  const ids = new Set<number>();
  let total: number | undefined;
  for (let page = 1; page <= 1000; page++) {
    const data = await readData<PaginatedData<Hotel>>(
      '/api/v2/hotels?page=' + page + '&per_page=50',
    );
    total ??= data.total;
    if (
      !Array.isArray(data.items) ||
      data.current_page !== page ||
      !Number.isInteger(data.total) ||
      data.total !== total ||
      typeof data.has_more !== 'boolean'
    ) {
      throw new Error('Hotel pagination changed during snapshot');
    }
    for (const hotel of data.items) {
      if (ids.has(hotel.id)) throw new Error('Duplicate hotel during snapshot');
      ids.add(hotel.id);
      hotels.push(hotel);
    }
    if (!data.has_more) {
      if (hotels.length !== total) throw new Error('Incomplete hotel snapshot');
      return hotels;
    }
    if (!data.items.length) throw new Error('Incomplete hotel page');
  }
  throw new Error('Hotel feed pagination limit exceeded');
}

async function readRegions(countries: Country[]): Promise<Region[]> {
  const regions: Region[] = [];
  for (let index = 0; index < countries.length; index += 6) {
    const batch = await Promise.all(
      countries
        .slice(index, index + 6)
        .map((country) =>
          readData<Region[]>('/api/v2/locations/countries/' + country.id + '/regions'),
        ),
    );
    for (const group of batch) {
      if (!Array.isArray(group)) throw new Error('Invalid region list');
      regions.push(...group);
    }
  }
  return regions;
}

function unavailable(): Response {
  return new Response('Hotel feed unavailable', {
    status: 503,
    headers: { 'Cache-Control': 'no-store' },
  });
}

/** Full snapshot. Disabled until the pilot and its property allowlist are approved. */
export async function GET(): Promise<Response> {
  if (process.env.OPENAI_HOTEL_FEED_ENABLED !== 'true') return unavailable();

  const rawIds = (process.env.OPENAI_HOTEL_FEED_IDS ?? '').split(',').map((id) => id.trim());
  if (rawIds.some((id) => !/^\d+$/.test(id))) return unavailable();
  const approvedIds = new Set(rawIds.map(Number));
  if (Array.from(approvedIds).some((id) => !Number.isSafeInteger(id) || id <= 0)) {
    return unavailable();
  }

  try {
    const [hotels, cities, countries] = await Promise.all([
      readHotels(),
      readData<City[]>('/api/v2/locations/cities?language=en'),
      readData<Country[]>('/api/v2/locations/countries'),
    ]);
    if (!Array.isArray(cities) || !Array.isArray(countries)) return unavailable();
    const regions = await readRegions(countries);
    const csv = buildHotelFeed(hotels, cities, regions, countries, approvedIds, SITE_ORIGIN);

    return new Response(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Robots-Tag': 'noindex',
      },
    });
  } catch (error) {
    console.error('OpenAI hotel feed failed:', error);
    return unavailable();
  }
}
