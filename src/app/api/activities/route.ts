import { NextRequest, NextResponse } from 'next/server';

const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:8000';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const backendSearchParams = new URLSearchParams();
    const cityId = searchParams.get('city_id');
    const category = searchParams.get('category');
    const kind = searchParams.get('kind');
    const selected = searchParams.get('selected');
    const language = searchParams.get('language') || 'en';
    const includeDraft = searchParams.get('include_draft');
    const page = searchParams.get('page');
    const perPage = searchParams.get('per_page');

    if (cityId) backendSearchParams.set('city_id', cityId);
    if (category) backendSearchParams.set('category', category);
    if (kind === 'local_experience' || kind === 'package') {
      backendSearchParams.set('kind', kind);
    }
    if (selected === 'true' || selected === 'false') backendSearchParams.set('selected', selected);
    if (includeDraft === 'true') backendSearchParams.set('include_draft', 'true');
    if (page) backendSearchParams.set('page', page);
    if (perPage) backendSearchParams.set('per_page', perPage);

    const query = backendSearchParams.toString();
    const backendUrl = `${API_BASE_URL}/api/v2/activities${query ? `?${query}` : ''}`;

    const response = await fetch(backendUrl, {
      headers: {
        'Content-Type': 'application/json',
        lang: language,
      },
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({
        message: 'Failed to fetch activities',
      }));
      return NextResponse.json(
        { message: error.message || 'Failed to fetch activities' },
        { status: response.status },
      );
    }

    const data = await response.json();
    return NextResponse.json(data);
  } catch (error) {
    console.error('Activities API error:', error);
    return NextResponse.json({ message: 'Internal server error' }, { status: 500 });
  }
}
