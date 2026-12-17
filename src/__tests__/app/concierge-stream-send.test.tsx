import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '@/translations/en.json';
import type {
  AIChatMessage,
  AIChatSessionWithTrip,
  SendAIChatMessageData,
  SendAIChatMessageRequest,
} from '@/types/ai-chat';
import type { Trip } from '@/types/trip';
import type { ConciergeStreamHandlers } from '@/lib/concierge-stream';
import { ApiError } from '@/lib/api-error';
import { STALL_MS } from '@/hooks/useStall';

// SMA-970: the concierge page drives the streamed reply into the REAL
// MessageList, applies `done` like the non-streaming response, and resyncs
// the thread when the turn fails after the user's message was saved.

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('next-auth/react', () => ({
  useSession: () => ({ status: 'authenticated', data: { user: { email: 'test@test.com' } } }),
}));

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    t: (key: string) => (en as Record<string, string>)[key] ?? key,
    lang: 'en',
    setLang: () => {},
  }),
}));

vi.mock('@/hooks/usePreviewMode', () => ({ usePreviewMode: () => ({ isPreview: false }) }));
vi.mock('@/components/ai-chat/TripDetailPanel', () => ({ default: () => <div>Trip</div> }));
vi.mock('@/components/ai-chat/RequestHumanCTA', () => ({ default: () => null }));
vi.mock('@/components/ai-chat/ConversationSidebar', () => ({ default: () => null }));
vi.mock('@/lib/trip-utils', () => ({ getTripWithVersion: vi.fn().mockResolvedValue(null) }));
vi.mock('@/lib/ai-chat-utils', () => ({ createTripChatSession: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ logChatResponse: vi.fn() }));

const bundle: AIChatSessionWithTrip = {
  session: { id: 1, user_id: 1, trip_id: 101, status: 'ai', last_message_at: null },
  trip: { id: 101, user_id: 1, status: 'draft' } as Trip,
};

vi.mock('@/lib/api-client', () => ({
  apiClient: {
    listChatSessions: vi.fn(),
    getChatHistory: vi.fn(),
    createChatSessionForTrip: vi.fn(),
    sendMessage: vi.fn(),
  },
}));

// Keep the real ConciergeStreamError so the page's instanceof check is real.
vi.mock('@/lib/concierge-stream', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/concierge-stream')>()),
  sendConciergeMessage: vi.fn(),
}));

const { apiClient } = await import('@/lib/api-client');
const { sendConciergeMessage, ConciergeStreamError } = await import('@/lib/concierge-stream');

function message(id: number, role: AIChatMessage['role'], content: string): AIChatMessage {
  return { id, user_id: 1, trip_id: 101, role, message_type: 'text', content };
}

const USER = message(10, 'user', 'Hotels in Paris?');
const REPLY = message(11, 'assistant', 'Here are three hotels.');

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

beforeEach(() => {
  vi.mocked(apiClient.listChatSessions).mockResolvedValue([bundle]);
  vi.mocked(apiClient.getChatHistory).mockResolvedValue([message(9, 'assistant', 'Hello!')]);
  vi.mocked(sendConciergeMessage).mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
  vi.clearAllMocks();
});

async function send(text: string) {
  const { default: ConciergePage } = await import('@/app/concierge/page');
  render(<ConciergePage />);
  const input = await screen.findByPlaceholderText(en['chat.placeholder']);
  fireEvent.change(input, { target: { value: text } });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: en['chat.send'] }));
  });
}

describe('Concierge — streaming send (SMA-970)', () => {
  it('shows status and streamed text, then the saved reply replaces the preview', async () => {
    let handlers: ConciergeStreamHandlers = {};
    let finish: (data: SendAIChatMessageData) => void = () => {};
    vi.mocked(sendConciergeMessage).mockImplementation(
      (_tripId: number, _payload: SendAIChatMessageRequest, _lang, h = {}) => {
        handlers = h;
        return new Promise((resolve) => {
          finish = resolve;
        });
      },
    );

    await send('Hotels in Paris?');
    expect(sendConciergeMessage).toHaveBeenCalledWith(
      101,
      expect.objectContaining({ content: 'Hotels in Paris?', message_type: 'text' }),
      'en',
      expect.any(Object),
      // Newest shown id (history 9) is the lost-send baseline; AI mode expects a reply.
      { baselineMessageId: 9, expectReply: true },
    );

    act(() => {
      handlers.onUserMessage?.(USER);
      handlers.onStatus?.('searching_hotels');
    });
    expect(screen.queryByTestId('pending-message')).toBeNull();
    expect(screen.getByText('Hotels in Paris?')).toBeTruthy();
    expect(screen.getByTestId('stream-status').textContent).toBe(
      en['chat.stream_status.searching_hotels'],
    );

    act(() => handlers.onText?.('Let me check'));
    expect(screen.getByTestId('streaming-reply').textContent).toContain('Let me check');
    // Writing again means the search finished.
    expect(screen.queryByTestId('stream-status')).toBeNull();

    act(() => handlers.onText?.('')); // reset
    expect(screen.queryByTestId('streaming-reply')).toBeNull();

    await act(async () => {
      finish({
        user_message: USER,
        assistant_message: REPLY,
        trip: null,
        trip_version: null,
        field_updated: [],
      });
    });
    await waitFor(() => expect(screen.getByText('Here are three hotels.')).toBeTruthy());
    expect(screen.queryByTestId('streaming-reply')).toBeNull();
  });

  it('after a failure past user_message: shows the backend error and refetches history', async () => {
    vi.mocked(sendConciergeMessage).mockImplementation(async (_t, _p, _l, h = {}) => {
      h.onUserMessage?.(USER);
      throw new ConciergeStreamError('Jenny could not finish that reply.');
    });

    await send('Hotels in Paris?');

    await waitFor(() =>
      expect(screen.getByText('Jenny could not finish that reply.')).toBeTruthy(),
    );
    // Once on chat open, once to resync after the failed turn.
    expect(apiClient.getChatHistory).toHaveBeenCalledTimes(2);
    expect(apiClient.sendMessage).not.toHaveBeenCalled();
  });

  it('a rejected send shows the same error as before and is not retried', async () => {
    vi.mocked(sendConciergeMessage).mockRejectedValue(new ApiError('Trip not found', 403));

    await send('Hotels in Paris?');

    await waitFor(() =>
      expect(screen.getByText('Failed to send message. Please try again.')).toBeTruthy(),
    );
    expect(sendConciergeMessage).toHaveBeenCalledTimes(1);
    expect(apiClient.getChatHistory).toHaveBeenCalledTimes(1);
  });

  it('shows the localized interruption notice when the stream just dropped', async () => {
    vi.mocked(sendConciergeMessage).mockRejectedValue(new ConciergeStreamError(null));

    await send('Hotels in Paris?');

    await waitFor(() => expect(screen.getByText(en['chat.stream_interrupted'])).toBeTruthy());
  });
});

describe('Concierge — wait status (SMA-1017)', () => {
  function holdStream(): { handlers: () => ConciergeStreamHandlers } {
    let handlers: ConciergeStreamHandlers = {};
    vi.mocked(sendConciergeMessage).mockImplementation((_t, _p, _l, h = {}) => {
      handlers = h;
      return new Promise(() => {});
    });
    return { handlers: () => handlers };
  }

  const status = () => screen.getByTestId('stream-status').textContent;

  it('shows "thinking" right after send, then the stage, then "choosing"', async () => {
    const stream = holdStream();
    await send('Hotels in Paris?');

    expect(status()).toBe(en['chat.stream_status.thinking']);

    act(() => stream.handlers().onStatus?.('searching_hotels'));
    expect(status()).toBe(en['chat.stream_status.searching_hotels']);

    act(() => stream.handlers().onStatus?.('choosing'));
    expect(status()).toBe(en['chat.stream_status.choosing']);
  });

  it('reassures after STALL_MS of silence and resets on the next event', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const stream = holdStream();
    await send('Hotels in Paris?');
    act(() => stream.handlers().onStatus?.('searching_hotels'));

    act(() => vi.advanceTimersByTime(STALL_MS - 100));
    expect(status()).toBe(en['chat.stream_status.searching_hotels']);
    act(() => vi.advanceTimersByTime(200));
    expect(status()).toBe(en['chat.stream_status.almost']);

    // News resets to the real label and restarts the countdown.
    act(() => stream.handlers().onStatus?.('choosing'));
    expect(status()).toBe(en['chat.stream_status.choosing']);
    act(() => vi.advanceTimersByTime(STALL_MS - 100));
    expect(status()).toBe(en['chat.stream_status.choosing']);

    // Streamed text hides the line, until the text itself stalls.
    act(() => stream.handlers().onText?.('Here are'));
    expect(screen.queryByTestId('stream-status')).toBeNull();
    act(() => vi.advanceTimersByTime(STALL_MS + 100));
    expect(status()).toBe(en['chat.stream_status.almost']);
    act(() => stream.handlers().onText?.('Here are three'));
    expect(screen.queryByTestId('stream-status')).toBeNull();
  });
});
