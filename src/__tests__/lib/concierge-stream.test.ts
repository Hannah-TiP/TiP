import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AIChatMessage, SendAIChatMessageData } from '@/types/ai-chat';
import { ApiError } from '@/lib/api-error';

vi.mock('@/lib/api-client', () => ({
  apiClient: { sendMessage: vi.fn(), getChatHistory: vi.fn() },
}));

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

const { apiClient } = await import('@/lib/api-client');
const { sendConciergeMessage, findSavedUserMessage, ConciergeStreamError } =
  await import('@/lib/concierge-stream');

function message(id: number, role: AIChatMessage['role'], content: string): AIChatMessage {
  return { id, user_id: 1, trip_id: 7, role, message_type: 'text', content };
}

const USER = message(10, 'user', 'Find me a hotel in Paris');
const REPLY = message(11, 'assistant', 'Here are three hotels.');
const DONE: SendAIChatMessageData = {
  user_message: USER,
  assistant_message: REPLY,
  trip: null,
  trip_version: null,
  field_updated: ['destination'],
};
const OPTIONS = { baselineMessageId: 5, expectReply: true, pollIntervalMs: 1, pollTimeoutMs: 50 };
const PAYLOAD = { content: 'Find me a hotel in Paris' };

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

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function send(handlers = {}, options = OPTIONS) {
  return sendConciergeMessage(7, PAYLOAD, 'en', handlers, options);
}

beforeEach(() => {
  mockFetch.mockReset();
  vi.mocked(apiClient.sendMessage).mockReset();
  vi.mocked(apiClient.getChatHistory).mockReset();
});

describe('sendConciergeMessage (SMA-970) — streaming', () => {
  it('streams user_message, status, deltas and reset, then resolves with done', async () => {
    // One event split across chunks, several events in one chunk, CRLF, pings.
    const all =
      sse('user_message', USER) +
      ': ping\n\n' +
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
    const result = await sendConciergeMessage(
      7,
      PAYLOAD,
      'kr',
      {
        onUserMessage,
        onStatus,
        onText: (text: string) => texts.push(text),
      },
      OPTIONS,
    );

    expect(result).toEqual(DONE);
    expect(onUserMessage).toHaveBeenCalledWith(USER);
    // Unknown stages are ignored.
    expect(onStatus.mock.calls).toEqual([['searching_hotels']]);
    expect(texts).toEqual(['Let me ', 'Let me look…', '', 'Here are ', 'Here are three hotels.']);
    expect(apiClient.sendMessage).not.toHaveBeenCalled();

    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe('/api/ai-chat/trips/7/messages/stream?language=kr');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual(PAYLOAD);
  });

  it('passes the choosing stage through (SMA-1017)', async () => {
    mockFetch.mockResolvedValueOnce(
      streamResponse([
        sse('user_message', USER) +
          sse('status', { stage: 'searching_hotels' }) +
          sse('status', { stage: 'choosing' }) +
          sse('done', DONE),
      ]),
    );
    const onStatus = vi.fn();
    await sendConciergeMessage(7, PAYLOAD, 'en', { onStatus }, OPTIONS);
    expect(onStatus.mock.calls).toEqual([['searching_hotels'], ['choosing']]);
  });

  it('omits ?language= when none is given', async () => {
    mockFetch.mockResolvedValueOnce(streamResponse([sse('user_message', USER), sse('done', DONE)]));
    await sendConciergeMessage(7, PAYLOAD, undefined, {}, OPTIONS);
    expect(mockFetch.mock.calls[0][0]).toBe('/api/ai-chat/trips/7/messages/stream');
  });
});

describe('sendConciergeMessage — route unavailable falls back', () => {
  it.each([404, 405])('falls back to the non-streaming send on %i', async (status) => {
    mockFetch.mockResolvedValueOnce(jsonResponse(status, { message: 'Not Found' }));
    vi.mocked(apiClient.sendMessage).mockResolvedValueOnce({ data: DONE });

    expect(await send()).toEqual(DONE);
    expect(apiClient.sendMessage).toHaveBeenCalledWith(7, PAYLOAD, 'en');
    expect(apiClient.getChatHistory).not.toHaveBeenCalled();
  });

  it('falls back on a 2xx that is not an event stream', async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(200, { data: DONE }));
    vi.mocked(apiClient.sendMessage).mockResolvedValueOnce({ data: DONE });

    expect(await send()).toEqual(DONE);
    expect(apiClient.sendMessage).toHaveBeenCalledTimes(1);
  });
});

describe('sendConciergeMessage — rejected requests are never resent', () => {
  it.each([400, 403, 422, 500])('throws the envelope message on %i', async (status) => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(status, { success: false, message: '메시지를 보낼 수 없어요' }),
    );

    const err = await send().catch((e: unknown) => e);

    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).message).toBe('메시지를 보낼 수 없어요');
    expect((err as ApiError).status).toBe(status);
    expect(apiClient.sendMessage).not.toHaveBeenCalled();
    expect(apiClient.getChatHistory).not.toHaveBeenCalled();
  });

  it('dispatches auth:unauthorized on 401, like apiClient', async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(401, { message: 'Unauthorized' }));
    const listener = vi.fn();
    window.addEventListener('auth:unauthorized', listener);

    await expect(send()).rejects.toThrow('Unauthorized');

    expect(listener).toHaveBeenCalledTimes(1);
    expect(apiClient.sendMessage).not.toHaveBeenCalled();
    window.removeEventListener('auth:unauthorized', listener);
  });
});

describe('sendConciergeMessage — lost before user_message: check the thread first', () => {
  it('message saved: does not resend, polls until the reply lands', async () => {
    mockFetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    vi.mocked(apiClient.getChatHistory)
      .mockResolvedValueOnce([message(5, 'assistant', 'Hi'), USER])
      .mockResolvedValueOnce([message(5, 'assistant', 'Hi'), USER])
      .mockResolvedValueOnce([message(5, 'assistant', 'Hi'), USER, REPLY]);
    const onUserMessage = vi.fn();

    const result = await send({ onUserMessage });

    expect(result.user_message).toEqual(USER);
    expect(result.assistant_message).toEqual(REPLY);
    expect(onUserMessage).toHaveBeenCalledWith(USER);
    expect(apiClient.getChatHistory).toHaveBeenCalledTimes(3);
    expect(apiClient.sendMessage).not.toHaveBeenCalled();
  });

  it('message saved in human mode: resolves without waiting for a reply', async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(504, {}));
    vi.mocked(apiClient.getChatHistory).mockResolvedValueOnce([USER]);

    const result = await send({}, { ...OPTIONS, expectReply: false });

    expect(result.assistant_message).toBeNull();
    expect(apiClient.getChatHistory).toHaveBeenCalledTimes(1);
    expect(apiClient.sendMessage).not.toHaveBeenCalled();
  });

  it('message saved but no reply by the deadline: ConciergeStreamError, no resend', async () => {
    mockFetch.mockResolvedValueOnce(streamResponse([': ping\n\n'], { breakAfter: true }));
    vi.mocked(apiClient.getChatHistory).mockResolvedValue([USER]);

    await expect(send()).rejects.toBeInstanceOf(ConciergeStreamError);
    expect(apiClient.sendMessage).not.toHaveBeenCalled();
  });

  it('message not saved: falls back to the non-streaming send', async () => {
    mockFetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    // Same text, but already shown before this send (id <= baseline).
    vi.mocked(apiClient.getChatHistory).mockResolvedValueOnce([
      message(4, 'user', 'Find me a hotel in Paris'),
    ]);
    vi.mocked(apiClient.sendMessage).mockResolvedValueOnce({ data: DONE });

    expect(await send()).toEqual(DONE);
    expect(apiClient.sendMessage).toHaveBeenCalledTimes(1);
  });

  it('stream closed with no events: treated as unknown, checked, then falls back', async () => {
    mockFetch.mockResolvedValueOnce(streamResponse([]));
    vi.mocked(apiClient.getChatHistory).mockResolvedValueOnce([]);
    vi.mocked(apiClient.sendMessage).mockResolvedValueOnce({ data: DONE });

    expect(await send()).toEqual(DONE);
    expect(apiClient.getChatHistory).toHaveBeenCalledTimes(1);
  });

  it('cannot check the thread (offline): surfaces the error, never resends', async () => {
    mockFetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    vi.mocked(apiClient.getChatHistory).mockRejectedValueOnce(new Error('offline'));

    await expect(send()).rejects.toThrow('offline');
    expect(apiClient.sendMessage).not.toHaveBeenCalled();
  });
});

describe('sendConciergeMessage — failures after user_message', () => {
  it('throws the backend message on an error event — no resend', async () => {
    mockFetch.mockResolvedValueOnce(
      streamResponse([
        sse('user_message', USER),
        sse('delta', { text: 'Hm' }),
        sse('error', { message: '답변을 만들지 못했어요.' }),
      ]),
    );

    const err = await send().catch((e: unknown) => e);

    expect(err).toBeInstanceOf(ConciergeStreamError);
    expect((err as InstanceType<typeof ConciergeStreamError>).backendMessage).toBe(
      '답변을 만들지 못했어요.',
    );
    expect(apiClient.sendMessage).not.toHaveBeenCalled();
  });

  it('throws with no message when the stream drops', async () => {
    mockFetch.mockResolvedValueOnce(
      streamResponse([sse('user_message', USER), sse('delta', { text: 'Hm' })], {
        breakAfter: true,
      }),
    );

    const err = await send().catch((e: unknown) => e);

    expect(err).toBeInstanceOf(ConciergeStreamError);
    expect((err as InstanceType<typeof ConciergeStreamError>).backendMessage).toBeNull();
    expect(apiClient.sendMessage).not.toHaveBeenCalled();
    expect(apiClient.getChatHistory).not.toHaveBeenCalled();
  });

  it('throws when the stream ends cleanly without done', async () => {
    mockFetch.mockResolvedValueOnce(streamResponse([sse('user_message', USER)]));

    await expect(send()).rejects.toBeInstanceOf(ConciergeStreamError);
    expect(apiClient.sendMessage).not.toHaveBeenCalled();
  });
});

describe('findSavedUserMessage', () => {
  const attachment = {
    file: 'chat/7/a.pdf',
    file_name: 'a.pdf',
    content_type: 'application/pdf' as const,
    size_bytes: 1,
  };

  it('matches the newest newer user message by text, attachment or widget answer', () => {
    const older = message(3, 'user', 'Paris');
    const newer = message(8, 'user', 'Paris');
    expect(findSavedUserMessage([older, newer], { content: ' Paris ' }, 5)).toBe(newer);
    expect(findSavedUserMessage([older], { content: 'Paris' }, 5)).toBeNull();
    expect(findSavedUserMessage([newer], { content: 'Rome' }, 5)).toBeNull();

    const withFile = { ...message(9, 'user', ''), attachment };
    expect(findSavedUserMessage([withFile], { content: null, attachment }, 5)).toBe(withFile);

    const widget = {
      widget_id: 'w1',
      widget_type: 'option_selector' as const,
      value: { value: 'luxury' },
    };
    const answered = { ...message(9, 'user', ''), widget_response: widget };
    expect(findSavedUserMessage([answered], { content: '', widget_response: widget }, 5)).toBe(
      answered,
    );
    expect(findSavedUserMessage([REPLY], PAYLOAD, 5)).toBeNull();
  });
});
