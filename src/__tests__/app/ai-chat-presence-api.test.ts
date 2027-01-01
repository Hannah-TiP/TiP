import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockAuth = vi.fn();
vi.mock('@/auth', () => ({ auth: () => mockAuth() }));
const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

const { POST } = await import('@/app/api/ai-chat/trips/[trip_id]/presence/route');

const ctx = { params: Promise.resolve({ trip_id: '42' }) };
const body = { typing: true, last_read_message_id: 9 };
const post = () =>
  POST(
    new NextRequest('http://localhost:3000/api/ai-chat/trips/42/presence', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
    ctx,
  );

describe('POST /api/ai-chat/trips/[trip_id]/presence (SMA-1113)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns 401 without a session and never calls the backend', async () => {
    mockAuth.mockResolvedValue(null);
    expect((await post()).status).toBe(401);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('forwards the report and returns the team state', async () => {
    mockAuth.mockResolvedValue({ accessToken: 'token-1' });
    const envelope = {
      code: 200,
      data: { typing: false, last_read_message_id: 3, last_read_at: null },
    };
    mockFetch.mockResolvedValue({ ok: true, status: 200, json: () => Promise.resolve(envelope) });

    const response = await post();

    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toMatch(/\/api\/v2\/ai-chat\/trips\/42\/presence$/);
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer token-1');
    expect(JSON.parse(init.body)).toEqual(body);
    expect(await response.json()).toEqual(envelope);
  });

  it("passes a backend refusal's status through", async () => {
    mockAuth.mockResolvedValue({ accessToken: 'token-1' });
    mockFetch.mockResolvedValue({
      ok: false,
      status: 404,
      json: () => Promise.resolve({ code: 404, message: 'Trip not found' }),
    });
    const response = await post();
    expect(response.status).toBe(404);
    expect((await response.json()).message).toBe('Trip not found');
  });
});
