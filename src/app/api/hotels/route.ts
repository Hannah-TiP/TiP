import { NextRequest, NextResponse } from 'next/server';

const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:8000';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const backendSearchParams = new URLSearchParams();

    const cityId = searchParams.get('city_id');
    const countryId = searchParams.get('country_id');
    const regionId = searchParams.get('region_id');
    const starRating = searchParams.get('star_rating');
    const q = searchParams.get('q');
    const selected = searchParams.get('selected');
    const sort = searchParams.get('sort');
    const includeDraft = searchParams.get('include_draft');
    const page = searchParams.get('page');
    const perPage = searchParams.get('per_page');

    if (cityId) backendSearchParams.set('city_id', cityId);
    if (countryId) backendSearchParams.set('country_id', countryId);
    if (regionId) backendSearchParams.set('region_id', regionId);
    if (starRating) backendSearchParams.set('star_rating', starRating);
    if (q) backendSearchParams.set('q', q);
    if (selected === 'true' || selected === 'false') backendSearchParams.set('selected', selected);
    if (sort) backendSearchParams.set('sort', sort);
    if (includeDraft === 'true') backendSearchParams.set('include_draft', 'true');
    if (page) backendSearchParams.set('page', page);
    if (perPage) backendSearchParams.set('per_page', perPage);

    const query = backendSearchParams.toString();
    const backendUrl = `${API_BASE_URL}/api/v2/hotels${query ? `?${query}` : ''}`;

    const response = await fetch(backendUrl, {
      headers: {
        'Content-Type': 'application/json',
        lang: searchParams.get('language') || 'en',
      },
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({
        message: 'Failed to fetch hotels',
      }));
      return NextResponse.json(
        { message: error.message || 'Failed to fetch hotels' },
        { status: response.status },
      );
    }

    const data = await response.json();
    return NextResponse.json(data);
  } catch (error) {
    console.error('Hotels API error:', error);
    return NextResponse.json({ message: 'Internal server error' }, { status: 500 });
  }
}
