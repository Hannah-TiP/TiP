import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { languageHeader } from '@/lib/proxy-language';
import { clientPlatformHeader } from '@/lib/client-platform';

const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:8000';

// SMA-970: a live Server-Sent Events relay — never cache or prerender it.
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Streaming twin of `POST ./messages` (SMA-967 backend): same body, auth and
 * `Language` forwarding, but the backend's `text/event-stream` body is piped
 * through as it arrives so Jenny's reply renders while she writes it.
 * A request the backend rejects up front gets its normal JSON error.
 */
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

    const response = await fetch(
      `${API_BASE_URL}/api/v2/ai-chat/trips/${trip_id}/messages/stream`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          ...clientPlatformHeader(),
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
          // Forward, never invent (SMA-260/469).
          ...languageHeader(request),
        },
        body: JSON.stringify({
          content,
          message_type,
          media_url,
          widget_response,
          sent_at,
          include_draft,
          attachment,
          product_inquiry,
        }),
        // A client that navigates away stops reading; the backend still
        // finishes and saves the turn.
        signal: request.signal,
      },
    );

    if (!response.ok || !response.body) {
      const data: { message?: string } = await response.json().catch(() => ({}));
      return NextResponse.json(
        { success: false, message: data.message || 'Failed to send message' },
        { status: response.ok ? 502 : response.status },
      );
    }

    return new Response(response.body, {
      status: response.status,
      headers: {
        'Content-Type': 'text/event-stream',
        // no-transform keeps Next's gzip from buffering the events.
        'Cache-Control': 'no-cache, no-transform',
        // nginx: relay events as they come, don't buffer them.
        'X-Accel-Buffering': 'no',
      },
    });
  } catch (error) {
    console.error('Stream message error:', error);
    return NextResponse.json({ success: false, message: 'Internal server error' }, { status: 500 });
  }
}
