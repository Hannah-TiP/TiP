import type { BrowserContext, Page, Route } from '@playwright/test';
import type {
  AIChatMessage,
  AIChatStreamDelta,
  AIChatStreamStage,
  AIChatStreamStatus,
  SendAIChatMessageData,
  SendAIChatMessageRequest,
} from '@/types/ai-chat';

/**
 * Concierge send mocks (SMA-970).
 *
 * The concierge sends through `POST /api/ai-chat/trips/{id}/messages/stream`
 * (Server-Sent Events, `src/lib/concierge-stream.ts`) and only falls back to
 * the plain `POST /messages` when the stream answers 404/405. A Playwright
 * glob `*` does not cross `/`, so a `.../messages*` route never matches
 * `.../messages/stream` — a spec that mocks only `/messages` sends its
 * messages to the real backend. `mockConciergeMessages` mocks all three
 * (history GET, stream POST, plain POST) from ONE reply builder, so the
 * stream's `done` event and the fallback JSON carry the same payload.
 */

type MockTarget = Page | BrowserContext;

export interface ConciergeMessagesMock {
  /** Data for `GET /messages` (thread history). Default: empty thread. */
  history?: () => AIChatMessage[];
  /**
   * The send result for a POST (stream `done` payload / plain `data`).
   * `call` is 1-based and counts sends across both endpoints. May be async
   * (e.g. to delay the reply).
   */
  reply: (
    body: SendAIChatMessageRequest,
    call: number,
  ) => SendAIChatMessageData | Promise<SendAIChatMessageData>;
  /**
   * `'sse'` (default): the stream route answers with an event stream.
   * `'unavailable'`: the stream route answers 404, so the client falls back
   * to the plain `/messages` endpoint — for specs that test that path.
   */
  stream?: 'sse' | 'unavailable';
  /** `status` events emitted after `user_message`, before the reply text. */
  stages?: AIChatStreamStage[];
  /**
   * How the assistant reply text is split into `delta` events. Must join
   * back to the reply's `content`. Default: about three word-boundary chunks.
   */
  chunks?: (content: string) => string[];
}

/** An `AIChatMessage` with the ownership fields the mocks don't care about. */
export function chatMessage(
  tripId: number,
  fields: Pick<AIChatMessage, 'id' | 'role'> & Partial<AIChatMessage>,
): AIChatMessage {
  return { user_id: 1, trip_id: tripId, message_type: 'text', ...fields };
}

/** Splits `text` into up to `parts` chunks at word boundaries (joins back exactly). */
export function splitIntoChunks(text: string, parts = 3): string[] {
  const words = text.match(/\S+\s*/g) ?? [];
  if (words.length === 0) return [];
  const size = Math.ceil(words.length / parts);
  const chunks: string[] = [];
  for (let i = 0; i < words.length; i += size) chunks.push(words.slice(i, i + size).join(''));
  // Leading whitespace isn't captured by the word regex.
  chunks[0] = text.slice(0, text.length - text.trimStart().length) + chunks[0];
  return chunks;
}

/** One SSE frame, exactly as the backend's `_sse` writes it. */
export function sseEvent(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

/** The full event stream for one turn: user_message, status*, delta*, done. */
export function conciergeStreamBody(
  data: SendAIChatMessageData,
  options: Pick<ConciergeMessagesMock, 'stages' | 'chunks'> = {},
): string {
  const content = data.assistant_message?.content ?? '';
  const chunks = (options.chunks ?? splitIntoChunks)(content);
  if (chunks.join('') !== content) {
    throw new Error(
      `delta chunks ${JSON.stringify(chunks)} don't join to ${JSON.stringify(content)}`,
    );
  }
  let body = sseEvent('user_message', data.user_message);
  for (const stage of options.stages ?? []) {
    body += sseEvent('status', { stage } satisfies AIChatStreamStatus);
  }
  for (const text of chunks) body += sseEvent('delta', { text } satisfies AIChatStreamDelta);
  return body + sseEvent('done', data);
}

function envelope(data: unknown): string {
  return JSON.stringify({ code: 200, message: 'Success', data });
}

export async function mockConciergeMessages(
  target: MockTarget,
  tripId: number,
  mock: ConciergeMessagesMock,
): Promise<void> {
  let calls = 0;
  const nextReply = (route: Route) => {
    calls += 1;
    return mock.reply(route.request().postDataJSON() as SendAIChatMessageRequest, calls);
  };

  // `*` matches the `?language=` query but never a further `/segment`.
  await target.route(`**/api/ai-chat/trips/${tripId}/messages*`, async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: envelope(mock.history?.() ?? []),
      });
      return;
    }
    const data = await nextReply(route);
    await route.fulfill({ status: 200, contentType: 'application/json', body: envelope(data) });
  });

  await target.route(`**/api/ai-chat/trips/${tripId}/messages/stream*`, async (route) => {
    if (mock.stream === 'unavailable') {
      await route.fulfill({
        status: 404,
        contentType: 'application/json',
        body: JSON.stringify({ code: 404, message: 'Not Found' }),
      });
      return;
    }
    const data = await nextReply(route);
    await route.fulfill({
      status: 200,
      headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' },
      body: conciergeStreamBody(data, mock),
    });
  });
}

/**
 * Pauses the concierge event stream in the browser so a test can see the
 * mid-turn UI (status line, partially streamed text) deterministically.
 *
 * `route.fulfill` delivers the whole SSE body in one chunk, so the client
 * would parse every event before React paints. This wraps `window.fetch`
 * for `/messages/stream` responses only: the (mocked) body is re-emitted one
 * event at a time, stopping before each event named in `holdBefore` until
 * `release()` is called. Entries are `"<event>"` (its first occurrence) or
 * `"<event>:<n>"` (its n-th, 1-based), e.g. `['delta', 'delta:2', 'done']`.
 *
 * Call before navigating; one turn per page load.
 */
export async function holdConciergeStream(
  page: Page,
  holdBefore: string[],
): Promise<{ release: () => Promise<void> }> {
  await page.addInitScript((holds: string[]) => {
    const w = window as unknown as { __releaseConciergeStream?: () => void };
    const pending: (() => void)[] = [];
    let released = 0;
    w.__releaseConciergeStream = () => {
      released += 1;
      pending.shift()?.();
    };
    let waited = 0;
    const gate = () =>
      new Promise<void>((resolve) => {
        waited += 1;
        if (released >= waited) resolve();
        else pending.push(resolve);
      });

    const originalFetch = window.fetch.bind(window);
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const response = await originalFetch(input, init);
      const url = input instanceof Request ? input.url : String(input);
      const isStream = (response.headers.get('Content-Type') ?? '').includes('text/event-stream');
      if (!url.includes('/messages/stream') || !isStream) return response;

      const frames = (await response.text()).split(/(?<=\n\n)/).filter(Boolean);
      const seen: Record<string, number> = {};
      const encoder = new TextEncoder();
      const body = new ReadableStream<Uint8Array>({
        async start(controller) {
          for (const frame of frames) {
            const name = /^event: (\S+)/m.exec(frame)?.[1] ?? 'message';
            seen[name] = (seen[name] ?? 0) + 1;
            if (
              holds.includes(`${name}:${seen[name]}`) ||
              (seen[name] === 1 && holds.includes(name))
            ) {
              await gate();
            }
            controller.enqueue(encoder.encode(frame));
            // Let the client read + React paint each event on its own.
            await new Promise((resolve) => setTimeout(resolve, 20));
          }
          controller.close();
        },
      });
      return new Response(body, { status: response.status, headers: response.headers });
    };
  }, holdBefore);

  return {
    release: () =>
      page.evaluate(() => {
        (window as unknown as { __releaseConciergeStream: () => void }).__releaseConciergeStream();
      }),
  };
}
