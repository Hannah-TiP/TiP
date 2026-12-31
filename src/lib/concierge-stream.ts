/**
 * Streaming concierge send (SMA-970) over
 * `POST /api/ai-chat/trips/{trip_id}/messages/stream` (backend SMA-967).
 *
 * The reply arrives as Server-Sent Events while Jenny writes it; the final
 * `done` event carries exactly the non-streaming endpoint's
 * `SendAIChatMessageData`, so callers apply it through the same code path.
 *
 * What happens when the stream doesn't reach `done`:
 *  - Route unavailable (404/405, or a 2xx that isn't an event stream):
 *    nothing was sent, so fall back to the regular non-streaming send.
 *  - Rejected (any other non-2xx, e.g. 400/401/403/422/500): thrown as the
 *    envelope's `message` exactly like `apiClient` does. Never resent.
 *  - Outcome unknown before `user_message` (network drop, gateway
 *    502/503/504, stream closed early): fetch the thread. If the message was
 *    saved, poll for the reply instead of resending; if not, fall back.
 *  - Failed after `user_message`: the message exists server-side, so throw
 *    `ConciergeStreamError` and let the caller refetch. Never resent.
 */
import { apiClient } from '@/lib/api-client';
import { ApiError } from '@/lib/api-error';
import { createSseParser, type SseEvent } from '@/lib/sse-parser';
import type {
  AIChatMessage,
  AIChatStreamDelta,
  AIChatStreamError,
  AIChatStreamStage,
  AIChatStreamStatus,
  SendAIChatMessageData,
  SendAIChatMessageRequest,
} from '@/types/ai-chat';

export interface ConciergeStreamHandlers {
  /** The saved user message — replaces the optimistic bubble. */
  onUserMessage?: (message: AIChatMessage) => void;
  /** A known slow step started; unknown stages are dropped. */
  onStatus?: (stage: AIChatStreamStage) => void;
  /** The full reply text streamed so far (deltas already appended). */
  onText?: (text: string) => void;
}

export interface ConciergeSendOptions {
  /**
   * Newest message id the caller already shows. A user message newer than
   * this with the same content is proof a lost send was saved.
   */
  baselineMessageId: number;
  /** False in human-takeover mode: no AI reply follows the user message. */
  expectReply: boolean;
  /** Recovery poll cadence / deadline; overridable for tests. */
  pollIntervalMs?: number;
  pollTimeoutMs?: number;
}

export const RECOVERY_POLL_INTERVAL_MS = 3_000;
export const RECOVERY_POLL_TIMEOUT_MS = 60_000;

/**
 * The turn failed after the user's message was saved. `backendMessage` is
 * the backend's localized text from an `error` event, or null when the
 * stream just broke off (or the reply never showed up while recovering).
 */
export class ConciergeStreamError extends Error {
  readonly backendMessage: string | null;

  constructor(backendMessage: string | null) {
    super(backendMessage ?? 'Concierge stream ended before the reply');
    this.name = 'ConciergeStreamError';
    this.backendMessage = backendMessage;
  }
}

const KNOWN_STAGES: readonly AIChatStreamStage[] = [
  'searching_hotels',
  'searching_activities',
  'searching_restaurants',
  'updating_trip',
  'choosing',
];

function isKnownStage(stage: string): stage is AIChatStreamStage {
  return (KNOWN_STAGES as readonly string[]).includes(stage);
}

/** Internal: the stream route isn't there — safe to resend non-streaming. */
class StreamUnavailable extends Error {}
/** Internal: the request may or may not have been saved. */
class StreamOutcomeUnknown extends Error {}

const GATEWAY_STATUSES = [502, 503, 504];

function streamUrl(tripId: number, language?: string): string {
  const base = `/api/ai-chat/trips/${tripId}/messages/stream`;
  return language ? `${base}?language=${encodeURIComponent(language)}` : base;
}

/** Same rejection handling as `apiClient.request` (401 event, envelope `message`). */
async function rejectionError(response: Response): Promise<Error> {
  if (response.status === 401) {
    window.dispatchEvent(new CustomEvent('auth:unauthorized'));
  }
  const error: { message?: string } = await response.json().catch(() => ({}));
  if (error.message) return new ApiError(error.message, response.status);
  return new Error('Request failed');
}

/**
 * The user message this send created, if the thread already has it: the
 * newest user message after `baselineId` carrying the same attachment,
 * widget answer or text.
 */
export function findSavedUserMessage(
  history: AIChatMessage[],
  payload: SendAIChatMessageRequest,
  baselineId: number,
): AIChatMessage | null {
  for (let i = history.length - 1; i >= 0; i--) {
    const message = history[i];
    if (message.role !== 'user' || message.id <= baselineId) continue;
    if (payload.attachment) {
      if (message.attachment?.file === payload.attachment.file) return message;
    } else if (payload.product_inquiry) {
      if (message.product_inquiry?.id === payload.product_inquiry.id) return message;
    } else if (payload.widget_response) {
      if (message.widget_response?.widget_id === payload.widget_response.widget_id) return message;
    } else if ((message.content ?? '').trim() === (payload.content ?? '').trim()) {
      return message;
    }
  }
  return null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function readStream(
  tripId: number,
  payload: SendAIChatMessageRequest,
  language: string | undefined,
  handlers: ConciergeStreamHandlers,
): Promise<SendAIChatMessageData> {
  let userMessageSeen = false;

  let response: Response;
  try {
    response = await fetch(streamUrl(tripId, language), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify(payload),
      credentials: 'include',
    });
  } catch {
    throw new StreamOutcomeUnknown('network error');
  }
  if (response.status === 404 || response.status === 405) {
    throw new StreamUnavailable(`status ${response.status}`);
  }
  if (GATEWAY_STATUSES.includes(response.status)) {
    throw new StreamOutcomeUnknown(`status ${response.status}`);
  }
  if (!response.ok) throw await rejectionError(response);
  const contentType = response.headers.get('Content-Type') ?? '';
  if (!response.body || !contentType.includes('text/event-stream')) {
    throw new StreamUnavailable(`not an event stream (${contentType})`);
  }

  // Mutated from the parser callback, so kept in an object (TS doesn't
  // track closure writes to narrowed `let`s).
  const turn: { text: string; done: SendAIChatMessageData | null; error: string | null } = {
    text: '',
    done: null,
    error: null,
  };

  const handleEvent = ({ event, data }: SseEvent) => {
    switch (event) {
      case 'user_message':
        userMessageSeen = true;
        handlers.onUserMessage?.(JSON.parse(data) as AIChatMessage);
        break;
      case 'status': {
        const { stage } = JSON.parse(data) as AIChatStreamStatus;
        if (isKnownStage(stage)) handlers.onStatus?.(stage);
        break;
      }
      case 'delta':
        turn.text += (JSON.parse(data) as AIChatStreamDelta).text;
        handlers.onText?.(turn.text);
        break;
      case 'reset':
        turn.text = '';
        handlers.onText?.(turn.text);
        break;
      case 'done':
        turn.done = JSON.parse(data) as SendAIChatMessageData;
        break;
      case 'error':
        turn.error = (JSON.parse(data) as AIChatStreamError).message || '';
        break;
    }
  };

  const parser = createSseParser(handleEvent);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let readFailed = false;
  try {
    while (turn.done === null && turn.error === null) {
      const { value, done: ended } = await reader.read();
      if (ended) {
        parser.push(decoder.decode());
        parser.flush();
        break;
      }
      parser.push(decoder.decode(value, { stream: true }));
    }
  } catch {
    // Network drop or malformed event JSON.
    readFailed = true;
  } finally {
    reader.cancel().catch(() => {});
  }

  if (!readFailed && turn.done !== null) return turn.done;
  if (userMessageSeen) throw new ConciergeStreamError(turn.error || null);
  // Nothing confirmed the message was saved (an `error` event can't precede
  // `user_message` — the backend answers with a JSON error status instead).
  throw new StreamOutcomeUnknown('stream ended before user_message');
}

/**
 * The send's outcome is unknown: if the thread already has the message,
 * poll for the reply rather than resending it. Null = not saved.
 */
async function recoverSavedTurn(
  tripId: number,
  payload: SendAIChatMessageRequest,
  language: string | undefined,
  handlers: ConciergeStreamHandlers,
  options: ConciergeSendOptions,
): Promise<SendAIChatMessageData | null> {
  const interval = options.pollIntervalMs ?? RECOVERY_POLL_INTERVAL_MS;
  const deadline = Date.now() + (options.pollTimeoutMs ?? RECOVERY_POLL_TIMEOUT_MS);

  const history = await apiClient.getChatHistory(tripId, undefined, language);
  const userMessage = findSavedUserMessage(history, payload, options.baselineMessageId);
  if (!userMessage) return null;
  handlers.onUserMessage?.(userMessage);

  const result = (assistant: AIChatMessage | null): SendAIChatMessageData => ({
    user_message: userMessage,
    assistant_message: assistant,
    // Callers refetch the trip after every send; nothing to highlight.
    trip: null,
    trip_version: null,
    field_updated: [],
  });
  const replyIn = (messages: AIChatMessage[]) =>
    messages.find((m) => m.role !== 'user' && m.id > userMessage.id) ?? null;

  let reply = replyIn(history);
  if (reply || !options.expectReply) return result(reply);
  while (Date.now() < deadline) {
    await sleep(interval);
    try {
      reply = replyIn(await apiClient.getChatHistory(tripId, undefined, language));
    } catch {
      continue; // transient — keep polling until the deadline
    }
    if (reply) return result(reply);
  }
  throw new ConciergeStreamError(null);
}

/**
 * Send a concierge message, streaming the reply into `handlers`. Resolves
 * with the same data as `apiClient.sendMessage(...).data`.
 */
export async function sendConciergeMessage(
  tripId: number,
  payload: SendAIChatMessageRequest,
  language: string | undefined,
  handlers: ConciergeStreamHandlers,
  options: ConciergeSendOptions,
): Promise<SendAIChatMessageData> {
  try {
    return await readStream(tripId, payload, language, handlers);
  } catch (err) {
    if (err instanceof StreamOutcomeUnknown) {
      const recovered = await recoverSavedTurn(tripId, payload, language, handlers, options);
      if (recovered) return recovered;
    } else if (!(err instanceof StreamUnavailable)) {
      throw err;
    }
  }
  const response = await apiClient.sendMessage(tripId, payload, language);
  if (!response.data) throw new Error('Missing message response data');
  return response.data;
}
