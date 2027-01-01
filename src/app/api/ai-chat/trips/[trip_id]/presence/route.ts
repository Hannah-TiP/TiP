import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { languageHeader } from '@/lib/proxy-language';
import { clientPlatformHeader } from '@/lib/client-platform';

const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:8000';

/** SMA-1113: report the customer's typing/read state, get the concierge team's. */
export async function POST(request: NextRequest, context: { params: Promise<unknown> }) {
  try {
    const session = await auth();
    const accessToken = session?.accessToken;

    if (!accessToken) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const { trip_id } = (await context.params) as { trip_id: string };

    if (!trip_id) {
      return NextResponse.json({ success: false, message: 'Missing trip_id' }, { status: 400 });
    }

    const response = await fetch(`${API_BASE_URL}/api/v2/ai-chat/trips/${trip_id}/presence`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...clientPlatformHeader(),
        'Content-Type': 'application/json',
        ...languageHeader(request),
      },
      body: JSON.stringify(await request.json()),
    });

    const data = await response.json();

    if (!response.ok) {
      return NextResponse.json(
        { success: false, message: data.message || 'Failed to update chat presence' },
        { status: response.status },
      );
    }

    return NextResponse.json(data);
  } catch (error) {
    console.error('Chat presence error:', error);
    return NextResponse.json({ success: false, message: 'Internal server error' }, { status: 500 });
  }
}
