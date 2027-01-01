import { useCallback, useEffect, useRef, useState } from 'react';
import { apiClient } from '@/lib/api-client';
import type { ChatPresence, ChatPresenceUpdate } from '@/types/ai-chat';

/** How often an open chat reports (and hears back). The server forgets typing after 6s. */
export const PRESENCE_INTERVAL_MS = 2000;
/** No keystroke for this long = stopped typing, even with text left in the box. */
export const TYPING_IDLE_MS = 4000;

const NOBODY: ChatPresence = { typing: false, last_read_message_id: null, last_read_at: null };

interface Options {
  tripId: number | null;
  isHumanMode: boolean;
  /** Newest message id actually in view, or null when the thread isn't. */
  seenMessageId: number | null;
}

/**
 * Typing indicator + read receipts with the concierge team (SMA-1113).
 *
 * Reports only while the tab is visible, so a push or a background tab never
 * marks anything as read. With a human concierge it reports every 2s (that is
 * also how their state arrives); with the AI only when there is news, because
 * the team's state is not shown there.
 */
export function useChatPresence({ tripId, isHumanMode, seenMessageId }: Options) {
  const [result, setResult] = useState<{ tripId: number; presence: ChatPresence } | null>(null);
  const typingUntil = useRef(0);
  const lastSent = useRef('');
  const report = useRef<() => void>(() => {});

  // A draft left in one chat is not "typing" in the next one. Runs before the report below.
  useEffect(() => {
    typingUntil.current = 0;
  }, [tripId]);

  useEffect(() => {
    let inFlight = false;
    report.current = async () => {
      if (tripId == null || inFlight || document.visibilityState !== 'visible') return;
      const update: ChatPresenceUpdate = {
        typing: Date.now() < typingUntil.current,
        last_read_message_id: seenMessageId,
      };
      const key = `${tripId}:${JSON.stringify(update)}`;
      const hasNews = update.typing || (seenMessageId != null && key !== lastSent.current);
      if (!isHumanMode && !hasNews) return;
      inFlight = true;
      try {
        const presence = await apiClient.updateChatPresence(tripId, update);
        lastSent.current = key;
        setResult({ tripId, presence });
      } catch {
        // Keep the receipts we have; never leave typing dots up on a dead line.
        setResult((prev) => prev && { ...prev, presence: { ...prev.presence, typing: false } });
      } finally {
        inFlight = false;
      }
    };
    report.current();
    const id = window.setInterval(() => report.current(), PRESENCE_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [tripId, isHumanMode, seenMessageId]);

  const setTyping = useCallback((isTyping: boolean) => {
    const wasTyping = Date.now() < typingUntil.current;
    typingUntil.current = isTyping ? Date.now() + TYPING_IDLE_MS : 0;
    // Starts and stops go out at once; the interval covers the rest.
    if (isTyping !== wasTyping) report.current();
  }, []);

  const team = isHumanMode && result?.tripId === tripId ? result.presence : NOBODY;
  return { team, setTyping };
}
