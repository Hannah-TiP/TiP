import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mockAuth = vi.fn();
vi.mock('@/auth', () => ({
  auth: () => mockAuth(),
}));

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

const route = await import('@/app/api/ai-chat/trips/[trip_id]/messages/stream/route');
const { POST } = route;

const API_BASE = process.env.API_BASE_URL || 'http://localhost:8000';

function makeContext(tripId: string) {
  return { params: Promise.resolve({ trip_id: tripId }) };
}

function makeRequest(body: unknown, query = '') {
  return new NextRequest(`http://localhost:3000/api/ai-chat/trips/42/messages/stream${query}`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

function sseBody(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
}

describe('POST /api/ai-chat/trips/[trip_id]/messages/stream (SMA-970)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue({ accessToken: 'test-token' });
  });

  it('is a dynamic nodejs route', () => {
    expect(route.dynamic).toBe('force-dynamic');
    expect(route.runtime).toBe('nodejs');
  });

  it('forwards auth, Language and the body, and pipes the event stream through', async () => {
    const upstreamBody = sseBody([
      'event: user_message\ndata: {"id":1}\n\n',
      'event: delta\ndata: {"text":"Hi"}\n\n',
    ]);
    mockFetch.mockResolvedValueOnce(
      new Response(upstreamBody, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      }),
    );

    const response = await POST(
      makeRequest({ content: 'Paris', include_draft: false }, '?language=kr'),
      makeContext('42'),
    );

    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe(`${API_BASE}/api/v2/ai-chat/trips/42/messages/stream`);
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer test-token');
    expect(init.headers.Language).toBe('kr');
    // SMA-1084: the backend records which client sent the message.
    expect(init.headers['X-Client-Platform']).toBe('web');
    expect(JSON.parse(init.body)).toMatchObject({
      content: 'Paris',
      message_type: 'text',
      include_draft: false,
    });

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('text/event-stream');
    expect(response.headers.get('Cache-Control')).toContain('no-cache');
    expect(response.headers.get('X-Accel-Buffering')).toBe('no');
    // Same stream object — piped, not buffered into a string first.
    expect(response.body).toBe(upstreamBody);
    expect(await response.text()).toBe(
      'event: user_message\ndata: {"id":1}\n\nevent: delta\ndata: {"text":"Hi"}\n\n',
    );
  });

  it('sends no Language header when the caller gave none', async () => {
    mockFetch.mockResolvedValueOnce(
      new Response(sseBody([]), { headers: { 'Content-Type': 'text/event-stream' } }),
    );
    await POST(makeRequest({ content: 'x' }), makeContext('42'));
    expect(mockFetch.mock.calls[0][1].headers).not.toHaveProperty('Language');
  });

  it('passes a rejected request through as the JSON error envelope with its status', async () => {
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ success: false, message: '여행을 찾을 수 없어요' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const response = await POST(makeRequest({ content: 'x' }), makeContext('42'));

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ success: false, message: '여행을 찾을 수 없어요' });
  });

  it('falls back to a generic message when the error body is not JSON', async () => {
    mockFetch.mockResolvedValueOnce(new Response('Not Found', { status: 404 }));

    const response = await POST(makeRequest({ content: 'x' }), makeContext('42'));

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({
      success: false,
      message: 'Failed to send message',
    });
  });

  it('returns 401 without a session and never calls the backend', async () => {
    mockAuth.mockResolvedValue(null);

    const response = await POST(makeRequest({ content: 'x' }), makeContext('42'));

    expect(response.status).toBe(401);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('returns 500 when the backend is unreachable', async () => {
    mockFetch.mockRejectedValueOnce(new TypeError('fetch failed'));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const response = await POST(makeRequest({ content: 'x' }), makeContext('42'));

    expect(response.status).toBe(500);
    expect((await response.json()).message).toBe('Internal server error');
  });
});
