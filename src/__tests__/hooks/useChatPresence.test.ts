import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockUpdate = vi.fn();
vi.mock('@/lib/api-client', () => ({
  apiClient: { updateChatPresence: (...args: unknown[]) => mockUpdate(...args) },
}));

import { PRESENCE_INTERVAL_MS, TYPING_IDLE_MS, useChatPresence } from '@/hooks/useChatPresence';

const TEAM = { typing: true, last_read_message_id: 7, last_read_at: '2027-01-01T00:00:00Z' };
const human = { tripId: 1, isHumanMode: true, seenMessageId: 9 as number | null };

let visibility: DocumentVisibilityState = 'visible';
const tick = (ms = PRESENCE_INTERVAL_MS) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  visibility = 'visible';
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
  mockUpdate.mockReset().mockResolvedValue(TEAM);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('useChatPresence (SMA-1113)', () => {
  it('reports what is in view and returns the team state in human mode', async () => {
    const { result } = renderHook(() => useChatPresence(human));
    await tick(0);
    expect(mockUpdate).toHaveBeenCalledWith(1, { typing: false, last_read_message_id: 9 });
    expect(result.current.team).toEqual(TEAM);
    await tick();
    expect(mockUpdate).toHaveBeenCalledTimes(2);
  });

  it('a hidden tab reports nothing, so nothing is marked as read', async () => {
    visibility = 'hidden';
    renderHook(() => useChatPresence(human));
    await tick(PRESENCE_INTERVAL_MS * 3);
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('sends typing at once, and stops after a pause or a send', async () => {
    const { result } = renderHook(() => useChatPresence(human));
    await tick(0);
    await act(async () => result.current.setTyping(true));
    expect(mockUpdate.mock.lastCall?.[1].typing).toBe(true);
    await tick(TYPING_IDLE_MS + PRESENCE_INTERVAL_MS);
    expect(mockUpdate.mock.lastCall?.[1].typing).toBe(false);

    await act(async () => result.current.setTyping(true));
    await act(async () => result.current.setTyping(false));
    expect(mockUpdate.mock.lastCall?.[1].typing).toBe(false);
  });

  it('AI mode: reports only news and never shows the team', async () => {
    const { result, rerender } = renderHook((props) => useChatPresence(props), {
      initialProps: { ...human, isHumanMode: false },
    });
    await tick(PRESENCE_INTERVAL_MS * 3);
    expect(mockUpdate).toHaveBeenCalledTimes(1);
    expect(result.current.team).toEqual({
      typing: false,
      last_read_message_id: null,
      last_read_at: null,
    });
    rerender({ ...human, isHumanMode: false, seenMessageId: 10 });
    await tick(0);
    expect(mockUpdate).toHaveBeenCalledTimes(2);
  });

  it('a failed report drops the typing dots but keeps the receipt', async () => {
    const { result } = renderHook(() => useChatPresence(human));
    await tick(0);
    mockUpdate.mockRejectedValue(new Error('offline'));
    await tick();
    expect(result.current.team).toEqual({ ...TEAM, typing: false });
  });

  it("switching chats does not carry over the previous chat's state", async () => {
    const { result, rerender } = renderHook((props) => useChatPresence(props), {
      initialProps: human,
    });
    await tick(0);
    await act(async () => result.current.setTyping(true));
    mockUpdate.mockReturnValue(new Promise(() => {}));
    rerender({ ...human, tripId: 2, seenMessageId: null });
    expect(result.current.team.typing).toBe(false);
    expect(mockUpdate.mock.lastCall).toEqual([2, { typing: false, last_read_message_id: null }]);
  });
});
