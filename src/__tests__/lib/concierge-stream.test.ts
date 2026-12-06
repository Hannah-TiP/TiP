import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AIChatMessage, SendAIChatMessageData } from '@/types/ai-chat';

vi.mock('@/lib/api-client', () => ({
  apiClient: { sendMessage: vi.fn() },
}));

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

const { apiClient } = await import('@/lib/api-client');
const { sendConciergeMessage, ConciergeStreamError } = await import('@/lib/concierge-stream');

function message(id: number, role: AIChatMessage['role'], content: string): AIChatMessage {
  return { id, user_id: 1, trip_id: 7, role, message_type: 'text', content };
}

const USER = message(10, 'user', 'Find me a hotel in Paris');
const DONE: SendAIChatMessageData = {
  user_message: USER,
  assistant_message: message(11, 'assistant', 'Here are three hotels.'),
  trip: null,
  trip_version: null,
  field_updated: ['destination'],
};

function sse(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

function streamResponse(chunks: string[], { breakAfter = false } = {}): Response {
  const encoder = new TextEncoder();
  const queue = [...chunks];
  // Pull-based so every chunk is read before the stream ends or errors
  // (erroring inside `start` would discard the queued chunks).
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      const chunk = queue.shift();
      if (chunk !== undefined) controller.enqueue(encoder.encode(chunk));
      else if (breakAfter) controller.error(new TypeError('network error'));
      else controller.close();
    },
  });
  return new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
}

beforeEach(() => {
  mockFetch.mockReset();
  vi.mocked(apiClient.sendMessage).mockReset();
});

describe('sendConciergeMessage (SMA-970)', () => {
  it('streams user_message, status, deltas and reset, then resolves with done', async () => {
    // One event split across chunks, several events in one chunk, CRLF.
    const all =
      sse('user_message', USER) +
      sse('status', { stage: 'searching_hotels' }) +
      sse('status', { stage: 'consulting_oracle' }) +
      sse('delta', { text: 'Let me ' }) +
      sse('delta', { text: 'look…' }) +
      sse('reset', {}) +
      sse('delta', { text: 'Here are ' }).replace(/\n/g, '\r\n') +
      sse('delta', { text: 'three hotels.' }) +
      sse('done', DONE);
    mockFetch.mockResolvedValueOnce(
      streamResponse([all.slice(0, 37), all.slice(37, 200), all.slice(200)]),
    );

    const onUserMessage = vi.fn();
    const onStatus = vi.fn();
    const texts: string[] = [];
    const result = await sendConciergeMessage(7, { content: 'Find me a hotel in Paris' }, 'kr', {
      onUserMessage,
      onStatus,
      onText: (text) => texts.push(text),
    });

    expect(result).toEqual(DONE);
    expect(onUserMessage).toHaveBeenCalledWith(USER);
    // Unknown stages are ignored.
    expect(onStatus.mock.calls).toEqual([['searching_hotels']]);
    expect(texts).toEqual(['Let me ', 'Let me look…', '', 'Here are ', 'Here are three hotels.']);
    expect(apiClient.sendMessage).not.toHaveBeenCalled();

    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe('/api/ai-chat/trips/7/messages/stream?language=kr');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ content: 'Find me a hotel in Paris' });
  });

  it('omits ?language= when none is given', async () => {
    mockFetch.mockResolvedValueOnce(streamResponse([sse('user_message', USER), sse('done', DONE)]));
    await sendConciergeMessage(7, { content: 'x' }, undefined);
    expect(mockFetch.mock.calls[0][0]).toBe('/api/ai-chat/trips/7/messages/stream');
  });

  it('falls back to the non-streaming send on 404 (backend not deployed yet)', async () => {
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ success: false, message: 'Not Found' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.mocked(apiClient.sendMessage).mockResolvedValueOnce({ data: DONE });

    const result = await sendConciergeMessage(7, { content: 'x' }, 'en');

    expect(result).toEqual(DONE);
    expect(apiClient.sendMessage).toHaveBeenCalledWith(7, { content: 'x' }, 'en');
  });

  it('falls back when the request itself fails', async () => {
    mockFetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    vi.mocked(apiClient.sendMessage).mockResolvedValueOnce({ data: DONE });

    expect(await sendConciergeMessage(7, { content: 'x' }, 'en')).toEqual(DONE);
  });

  it('falls back when the stream breaks before user_message', async () => {
    mockFetch.mockResolvedValueOnce(streamResponse([': hello\n\n'], { breakAfter: true }));
    vi.mocked(apiClient.sendMessage).mockResolvedValueOnce({ data: DONE });

    expect(await sendConciergeMessage(7, { content: 'x' }, 'en')).toEqual(DONE);
    expect(apiClient.sendMessage).toHaveBeenCalledTimes(1);
  });

  it('surfaces the fallback error (e.g. a rejected message) to the caller', async () => {
    mockFetch.mockResolvedValueOnce(new Response('{}', { status: 400 }));
    vi.mocked(apiClient.sendMessage).mockRejectedValueOnce(new Error('Message is empty'));

    await expect(sendConciergeMessage(7, { content: '' }, 'en')).rejects.toThrow(
      'Message is empty',
    );
  });

  it('throws the backend message on an error event after user_message — no resend', async () => {
    mockFetch.mockResolvedValueOnce(
      streamResponse([
        sse('user_message', USER),
        sse('delta', { text: 'Hm' }),
        sse('error', { message: '답변을 만들지 못했어요.' }),
      ]),
    );

    const err = await sendConciergeMessage(7, { content: 'x' }, 'kr').catch((e: unknown) => e);

    expect(err).toBeInstanceOf(ConciergeStreamError);
    expect((err as InstanceType<typeof ConciergeStreamError>).backendMessage).toBe(
      '답변을 만들지 못했어요.',
    );
    expect(apiClient.sendMessage).not.toHaveBeenCalled();
  });

  it('throws ConciergeStreamError with no message when the stream drops after user_message', async () => {
    mockFetch.mockResolvedValueOnce(
      streamResponse([sse('user_message', USER), sse('delta', { text: 'Hm' })], {
        breakAfter: true,
      }),
    );

    const err = await sendConciergeMessage(7, { content: 'x' }, 'en').catch((e: unknown) => e);

    expect(err).toBeInstanceOf(ConciergeStreamError);
    expect((err as InstanceType<typeof ConciergeStreamError>).backendMessage).toBeNull();
    expect(apiClient.sendMessage).not.toHaveBeenCalled();
  });

  it('throws ConciergeStreamError when the stream ends cleanly without done', async () => {
    mockFetch.mockResolvedValueOnce(streamResponse([sse('user_message', USER)]));

    await expect(sendConciergeMessage(7, { content: 'x' }, 'en')).rejects.toBeInstanceOf(
      ConciergeStreamError,
    );
    expect(apiClient.sendMessage).not.toHaveBeenCalled();
  });
});
