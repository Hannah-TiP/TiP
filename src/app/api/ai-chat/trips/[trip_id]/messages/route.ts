import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { languageHeader } from '@/lib/proxy-language';
import { clientPlatformHeader } from '@/lib/client-platform';

const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:8000';

export async function GET(request: NextRequest, context: { params: Promise<unknown> }) {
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

    // Pagination cursor (SMA-288): `before=<message_id>` returns the `limit`
    // messages strictly older than that id; omitted -> newest tail window.
    const before = request.nextUrl.searchParams.get('before');
    const limit = request.nextUrl.searchParams.get('limit');
    const query = new URLSearchParams();
    if (before) query.set('before', before);
    if (limit) query.set('limit', limit);
    const queryString = query.toString();

    const response = await fetch(
      `${API_BASE_URL}/api/v2/ai-chat/trips/${trip_id}/messages${queryString ? `?${queryString}` : ''}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          ...clientPlatformHeader(),
          ...languageHeader(request),
        },
      },
    );

    const data = await response.json();

    if (!response.ok) {
      return NextResponse.json(
        { success: false, message: data.message || 'Failed to fetch history' },
        { status: response.status },
      );
    }

    return NextResponse.json(data);
  } catch (error) {
    console.error('Get history error:', error);
    return NextResponse.json({ success: false, message: 'Internal server error' }, { status: 500 });
  }
}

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

    const body = await request.json();
    const {
      content,
      message_type = 'text',
      media_url,
      widget_response,
      sent_at,
      include_draft,
      attachment,
      product_inquiry,
    } = body;

    const response = await fetch(`${API_BASE_URL}/api/v2/ai-chat/trips/${trip_id}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...clientPlatformHeader(),
        'Content-Type': 'application/json',
        // SMA-469: the reply language, hotel carousel names and every other
        // localized tool result follow the site language — forward it, never
        // invent it (SMA-260).
        ...languageHeader(request),
      },
      body: JSON.stringify({
        content,
        message_type,
        media_url,
        widget_response,
        sent_at,
        include_draft,
        // SMA-647: finalized ChatAttachment for `message_type: 'attachment'`.
        attachment,
        product_inquiry,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      return NextResponse.json(
        { success: false, message: data.message || 'Failed to send message' },
        { status: response.status },
      );
    }

    return NextResponse.json(data);
  } catch (error) {
    console.error('Send message error:', error);
    return NextResponse.json({ success: false, message: 'Internal server error' }, { status: 500 });
  }
}
