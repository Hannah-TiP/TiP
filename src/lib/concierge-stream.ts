/**
 * Streaming concierge send (SMA-970) over
 * `POST /api/ai-chat/trips/{trip_id}/messages/stream` (backend SMA-967).
 *
 * The reply arrives as Server-Sent Events while Jenny writes it; the final
 * `done` event carries exactly the non-streaming endpoint's
 * `SendAIChatMessageData`, so callers apply it through the same code path.
 *
 * Failure handling hinges on whether the user's message was saved:
 *  - BEFORE `user_message` (404 while the backend isn't deployed, a network
 *    error, a rejected request) nothing was saved, so we fall back to the
 *    regular non-streaming send — which also re-surfaces any backend error
 *    message exactly as today.
 *  - AFTER it, the message exists server-side; retrying would duplicate it.
 *    We throw `ConciergeStreamError` and the caller refetches the history.
 */
import { apiClient } from '@/lib/api-client';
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

/**
 * The turn failed after the user's message was saved. `message` is the
 * backend's localized text from an `error` event, or null when the stream
 * just broke off.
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
];

function isKnownStage(stage: string): stage is AIChatStreamStage {
  return (KNOWN_STAGES as readonly string[]).includes(stage);
}

/** Internal: the stream failed before the user's message was saved. */
class StreamNotStarted extends Error {}

function streamUrl(tripId: number, language?: string): string {
  const base = `/api/ai-chat/trips/${tripId}/messages/stream`;
  return language ? `${base}?language=${encodeURIComponent(language)}` : base;
}

async function readStream(
  tripId: number,
  payload: SendAIChatMessageRequest,
  language: string | undefined,
  handlers: ConciergeStreamHandlers,
): Promise<SendAIChatMessageData> {
  let userMessageSeen = false;
  const fail = (message: string | null): never => {
    if (!userMessageSeen) throw new StreamNotStarted(message ?? 'stream not started');
    throw new ConciergeStreamError(message);
  };

  let response: Response;
  try {
    response = await fetch(streamUrl(tripId, language), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify(payload),
      credentials: 'include',
    });
  } catch {
    return fail(null);
  }
  const contentType = response.headers.get('Content-Type') ?? '';
  if (!response.ok || !response.body || !contentType.includes('text/event-stream')) {
    return fail(null);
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
    return fail(null);
  } finally {
    reader.cancel().catch(() => {});
  }

  if (turn.done !== null) return turn.done;
  // An `error` before `user_message` can't happen (the backend answers with a
  // JSON error status instead), but `fail` treats it as "not started" anyway.
  return fail(turn.error || null);
}

/**
 * Send a concierge message, streaming the reply into `handlers`. Resolves
 * with the same data as `apiClient.sendMessage(...).data`.
 */
export async function sendConciergeMessage(
  tripId: number,
  payload: SendAIChatMessageRequest,
  language: string | undefined,
  handlers: ConciergeStreamHandlers = {},
): Promise<SendAIChatMessageData> {
  try {
    return await readStream(tripId, payload, language, handlers);
  } catch (err) {
    if (!(err instanceof StreamNotStarted)) throw err;
  }
  const response = await apiClient.sendMessage(tripId, payload, language);
  if (!response.data) throw new Error('Missing message response data');
  return response.data;
}
