'use client';

import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import MessageList from '@/components/ai-chat/MessageList';
import ChatInput from '@/components/ai-chat/ChatInput';
import ConversationSidebar, {
  type ConciergeSession,
} from '@/components/ai-chat/ConversationSidebar';
import TripDetailPanel from '@/components/ai-chat/TripDetailPanel';
import RequestHumanCTA from '@/components/ai-chat/RequestHumanCTA';
import { useSession } from 'next-auth/react';
import { apiClient } from '@/lib/api-client';
import { createTripChatSession } from '@/lib/ai-chat-utils';
import { getTripWithVersion, type TripWithVersion } from '@/lib/trip-utils';
import { logChatResponse } from '@/lib/debug-log';
import {
  buildPrefillSeedMessage,
  buildPrefillTripVersion,
  parseSearchPrefill,
} from '@/lib/search-prefill';
import type {
  AIChatSessionMetadata,
  AIChatSessionWithTrip,
  AIChatStreamStage,
  SendAIChatMessageData,
  PendingMessage,
  AIChatWidgetResponse,
  ChatAttachment,
  ProductInquiryRef,
} from '@/types/ai-chat';
import { uploadChatAttachment } from '@/lib/chat-attachment-upload';
import { ConciergeStreamError, sendConciergeMessage } from '@/lib/concierge-stream';
import { useLanguage, type TranslationKeys } from '@/contexts/LanguageContext';
import { usePreviewMode } from '@/hooks/usePreviewMode';
import { useStall } from '@/hooks/useStall';
import { useChatPresence } from '@/hooks/useChatPresence';
import {
  emptyMessageStore,
  INITIAL_HISTORY_LIMIT,
  mergeMessages,
  OLDER_PAGE_LIMIT,
  oldestMessageId,
  pageHasMore,
  sortedMessages,
  type ChatMessageStore,
} from '@/lib/chat-message-store';
import { isNewChatRequest, NEW_CHAT_PARAM, parseProductInquiry } from '@/lib/concierge-links';

// SMA-970: progress line shown while a slow step of the turn runs.
const STREAM_STAGE_KEYS: Record<AIChatStreamStage, TranslationKeys> = {
  searching_hotels: 'chat.stream_status.searching_hotels',
  searching_activities: 'chat.stream_status.searching_activities',
  searching_restaurants: 'chat.stream_status.searching_restaurants',
  updating_trip: 'chat.stream_status.updating_trip',
  choosing: 'chat.stream_status.choosing',
};

function sortSessions(
  bundles: AIChatSessionWithTrip[],
  detailsByTripId: Record<number, TripWithVersion | null>,
): ConciergeSession[] {
  return bundles
    .map((bundle) => ({
      session: bundle.session,
      trip: bundle.trip,
      tripDetail: detailsByTripId[bundle.session.trip_id] ?? null,
    }))
    .sort((a, b) => {
      const aTime = a.session.last_message_at ? new Date(a.session.last_message_at).getTime() : 0;
      const bTime = b.session.last_message_at ? new Date(b.session.last_message_at).getTime() : 0;
      return bTime - aTime;
    });
}

export default function ConciergePage() {
  const { t } = useLanguage();
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-white flex items-center justify-center">
          <div className="text-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#1E3D2F] mx-auto mb-4" />
            <p className="font-inter text-sm text-gray-600">{t('chat.loading')}</p>
          </div>
        </div>
      }
    >
      <ConciergeContent />
    </Suspense>
  );
}

function ConciergeContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data: session, status } = useSession();
  const isAuthenticated = !!session;
  const authLoading = status === 'loading';
  const { t, lang } = useLanguage();
  const { isPreview } = usePreviewMode();

  const [rawSessions, setRawSessions] = useState<AIChatSessionWithTrip[]>([]);
  const [detailsByTripId, setDetailsByTripId] = useState<Record<number, TripWithVersion | null>>(
    {},
  );
  const [activeSessionId, setActiveSessionId] = useState<number | null>(null);
  // Union-merge store (SMA-288): every fetch merges by message id so the 1s
  // human-mode poll (newest-500 window) can never wipe older pages loaded via
  // "load older messages", while edits/tombstones inside the window still
  // refresh. Rendered sorted by (sent_at, id).
  const [messageStore, setMessageStore] = useState<ChatMessageStore>(emptyMessageStore);
  const [hasOlderMessages, setHasOlderMessages] = useState(false);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isBootstrapping, setIsBootstrapping] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  // Mobile-only slide-over drawers (< md). On desktop the sidebar and trip
  // panel live in the flex flow and these flags are inert.
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [mobileTripPanelOpen, setMobileTripPanelOpen] = useState(false);
  const [highlightedFields, setHighlightedFields] = useState<string[]>([]);
  const [highlightToken, setHighlightToken] = useState(0);
  const [pendingMessage, setPendingMessage] = useState<PendingMessage | null>(null);
  // SMA-970: the reply as Jenny writes it, and the slow step running (if any).
  const [streamingText, setStreamingText] = useState('');
  const [streamStage, setStreamStage] = useState<AIChatStreamStage | null>(null);
  // SMA-1017: bumped on every sign of progress so the stall countdown
  // restarts; a long silence swaps the status line for "almost there".
  const [streamActivity, setStreamActivity] = useState(0);
  const streamStalled = useStall(isLoading, streamActivity);
  const bumpStreamActivity = () => setStreamActivity((n) => n + 1);

  const sessions = useMemo(
    () => sortSessions(rawSessions, detailsByTripId),
    [rawSessions, detailsByTripId],
  );

  const messages = useMemo(() => sortedMessages(messageStore), [messageStore]);

  // SMA-1017: the line beside the typing dots is never empty while Jenny
  // works — a long silence reassures, a known step names itself, and before
  // any step "thinking". Streamed text speaks for itself (no line).
  let streamStatusLabel: string | null = null;
  if (isLoading) {
    if (streamStalled) streamStatusLabel = t('chat.stream_status.almost');
    else if (streamStage) streamStatusLabel = t(STREAM_STAGE_KEYS[streamStage]);
    else if (!streamingText) streamStatusLabel = t('chat.stream_status.thinking');
  }
  // Newest shown message id, read at send time (SMA-970 lost-send recovery).
  // A ref so sends started from the bootstrap closure see the current thread.
  const newestMessageIdRef = useRef(0);
  useEffect(() => {
    newestMessageIdRef.current = messages.reduce((max, m) => Math.max(max, m.id), 0);
  }, [messages]);

  const activeSession = sessions.find((item) => item.session.id === activeSessionId) ?? null;
  const tripDetail = activeSession?.tripDetail ?? null;
  const activeTitle = tripDetail?.currentVersion?.title?.trim() || t('chat.new_trip');

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      // Read params from the Next.js router state (not window.location) —
      // during an App Router transition the DOM URL can briefly trail the
      // route state, dropping the prefill query string on the redirect.
      const queryString = searchParams.toString();
      const fullPath = queryString ? `/concierge?${queryString}` : '/concierge';
      router.push(`/sign-in?redirect=${encodeURIComponent(fullPath)}`);
    }
  }, [authLoading, isAuthenticated, router, searchParams]);

  // While the chat is in human mode (admin has taken over), poll the message
  // history every second so admin replies surface in near-real-time. AI mode
  // doesn't need this — assistant replies arrive in the POST response.
  const isHumanMode = activeSession?.session.status === 'human';
  const activeTripId = activeSession?.session.trip_id ?? null;
  useEffect(() => {
    if (!isHumanMode || activeTripId == null) return;
    const id = window.setInterval(async () => {
      try {
        const history = await apiClient.getChatHistory(activeTripId, undefined, lang);
        // Union-merge: the poll returns only the newest tail window, so a
        // wholesale replace would wipe older pages loaded via "load older
        // messages". Merging by id keeps them while still refreshing
        // edits/tombstones inside the window.
        setMessageStore((prev) => mergeMessages(prev, history));
      } catch {
        // Silent — transient errors during polling shouldn't trigger UI noise.
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [isHumanMode, activeTripId, lang]);

  // Lock body scroll while either mobile drawer is open, and close the open
  // drawer on Escape (mirrors the Modal.tsx pattern).
  const anyDrawerOpen = mobileSidebarOpen || mobileTripPanelOpen;

  // SMA-1113: typing + read receipts with the concierge team. A message counts
  // as read only while it is really in view: tab visible (checked by the
  // hook), thread at the bottom, no drawer over it.
  const [isThreadAtBottom, setIsThreadAtBottom] = useState(true);
  const newestMessageId = messages.length > 0 ? messages[messages.length - 1].id : null;
  const { team, setTyping } = useChatPresence({
    tripId: activeTripId,
    isHumanMode,
    seenMessageId: isThreadAtBottom && !anyDrawerOpen ? newestMessageId : null,
  });
  useEffect(() => {
    if (!anyDrawerOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setMobileSidebarOpen(false);
        setMobileTripPanelOpen(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [anyDrawerOpen]);

  async function hydrateTripDetail(tripId: number): Promise<TripWithVersion | null> {
    try {
      const detail = await getTripWithVersion(tripId, lang);
      setDetailsByTripId((prev) => ({ ...prev, [tripId]: detail }));
      return detail;
    } catch (err) {
      console.error('[Concierge] Failed to fetch trip:', err);
      setDetailsByTripId((prev) => ({ ...prev, [tripId]: null }));
      return null;
    }
  }

  async function loadSessionHistory(tripId: number) {
    try {
      const history = await apiClient.getChatHistory(tripId, undefined, lang);
      setMessageStore(mergeMessages(emptyMessageStore(), history));
      // A full window (len == limit) means older history may exist.
      setHasOlderMessages(pageHasMore(history.length, INITIAL_HISTORY_LIMIT));
    } catch (err) {
      console.error('[Concierge] Failed to load history:', err);
      setMessageStore(emptyMessageStore());
      setHasOlderMessages(false);
    }
  }

  async function loadOlderMessages() {
    const tripId = activeSession?.session.trip_id ?? null;
    const oldestId = oldestMessageId(messages);
    if (tripId == null || oldestId == null || isLoadingOlder) return;

    setIsLoadingOlder(true);
    try {
      const page = await apiClient.getChatHistory(
        tripId,
        { before: oldestId, limit: OLDER_PAGE_LIMIT },
        lang,
      );
      setMessageStore((prev) => mergeMessages(prev, page));
      // A short page means we've reached the beginning of the history.
      setHasOlderMessages(pageHasMore(page.length, OLDER_PAGE_LIMIT));
    } catch (err) {
      console.error('[Concierge] Failed to load older messages:', err);
    } finally {
      setIsLoadingOlder(false);
    }
  }

  async function selectSession(
    sessionId: number,
    knownSessions: AIChatSessionWithTrip[] = rawSessions,
  ) {
    const selected = knownSessions.find((item) => item.session.id === sessionId);
    if (!selected) return;

    setActiveSessionId(sessionId);
    setMessageStore(emptyMessageStore());
    setHasOlderMessages(false);
    localStorage.setItem('concierge_active_session_id', String(sessionId));

    await Promise.all([
      loadSessionHistory(selected.session.trip_id),
      detailsByTripId[selected.session.trip_id] === undefined
        ? hydrateTripDetail(selected.session.trip_id)
        : Promise.resolve(detailsByTripId[selected.session.trip_id]),
    ]);
  }

  async function handleNewChat(): Promise<AIChatSessionMetadata | null> {
    try {
      setError(null);
      const { session: createdSession } = await createTripChatSession(undefined, lang);
      // Refetch the canonical bundle list so the new session arrives with
      // its trip joined — we don't have the trip from the create response
      // alone.
      const refreshed = await apiClient.listChatSessions();
      setRawSessions(refreshed);
      await hydrateTripDetail(createdSession.trip_id);
      await selectSession(createdSession.id, refreshed);
      return createdSession;
    } catch (err) {
      console.error('[Concierge] Failed to create new chat:', err);
      setError(t('chat.new_chat_error'));
      return null;
    }
  }

  useEffect(() => {
    if (!isAuthenticated) return;

    let cancelled = false;

    const init = async () => {
      try {
        setIsBootstrapping(true);
        const fetchedSessions = await apiClient.listChatSessions();
        if (cancelled) return;

        setRawSessions(fetchedSessions);

        // Prefill flow takes precedence over both trip_id resume and
        // last-active-session restore: every click on the homepage
        // SearchBar ALWAYS spins up a brand-new chat session pre-filled
        // with the user's search values.
        const prefill = parseSearchPrefill(searchParams);
        if (prefill) {
          try {
            const version = buildPrefillTripVersion(prefill);
            const { session: createdSession } = await createTripChatSession(version, lang);
            if (cancelled) return;

            const refreshed = await apiClient.listChatSessions();
            if (cancelled) return;
            setRawSessions(refreshed);
            await hydrateTripDetail(createdSession.trip_id);
            await selectSession(createdSession.id, refreshed);

            // Strip the query so a refresh doesn't re-fire the prefill flow.
            router.replace('/concierge', { scroll: false });

            // `t` from useLanguage is narrowed to a literal-union of
            // known keys; cast widens it for the helper (which has its
            // own key constants).
            const seedMessage = buildPrefillSeedMessage(
              prefill,
              t as (key: string) => string,
              lang,
            );
            if (seedMessage) {
              await handleSendMessage(seedMessage, createdSession);
            }
            return;
          } catch (err) {
            console.error('[Concierge] Failed to consume prefill:', err);
            setError('Failed to start your search. Please try again.');
            // Fall through to default bootstrap so the user isn't stranded.
          }
        }

        const productInquiry = parseProductInquiry(searchParams);

        // A "start a conversation" CTA (SMA-788) — never resume the last
        // thread. Create + select (which stores the active-session id) BEFORE
        // stripping the flag, so nothing can resume the old chat in between
        // (the app's SMA-787 regression); stripping keeps a refresh from
        // opening yet another new chat.
        if (isNewChatRequest(searchParams.get(NEW_CHAT_PARAM))) {
          const created = await handleNewChat();
          if (cancelled) return;
          // Keep the query when creating failed, so a refresh retries it.
          if (created || !productInquiry) router.replace('/concierge', { scroll: false });
          if (created && productInquiry) await sendProductInquiry(created, productInquiry);
          return;
        }

        const tripIdParam = searchParams.get('trip_id');
        const actionParam = searchParams.get('action');

        if (tripIdParam) {
          const tripId = Number.parseInt(tripIdParam, 10);
          const existingForTrip = fetchedSessions.find((item) => item.session.trip_id === tripId);

          if (existingForTrip) {
            await selectSession(existingForTrip.session.id, fetchedSessions);
            if (!cancelled && actionParam === 'submit') {
              router.replace(`/concierge?trip_id=${tripId}`, { scroll: false });
              await handleSendMessage(t('chat.submit_trip_message'), existingForTrip.session);
            } else if (!cancelled && productInquiry) {
              router.replace(`/concierge?trip_id=${tripId}`, { scroll: false });
              await sendProductInquiry(existingForTrip.session, productInquiry);
            }
            return;
          }

          try {
            const createdSession = await apiClient.createChatSessionForTrip(tripId, lang);
            if (cancelled) return;

            // Refetch to pick up the new session with its trip joined.
            const refreshed = await apiClient.listChatSessions();
            if (cancelled) return;
            setRawSessions(refreshed);
            await hydrateTripDetail(createdSession.trip_id);
            await selectSession(createdSession.id, refreshed);

            if (!cancelled && actionParam === 'submit') {
              router.replace(`/concierge?trip_id=${tripId}`, { scroll: false });
              await handleSendMessage(t('chat.submit_trip_message'), createdSession);
            } else if (!cancelled && productInquiry) {
              router.replace(`/concierge?trip_id=${tripId}`, { scroll: false });
              await sendProductInquiry(createdSession, productInquiry);
            }
            return;
          } catch (err) {
            console.error('[Concierge] Failed to create session for trip:', err);
          }
        }

        if (fetchedSessions.length > 0) {
          const storedId = localStorage.getItem('concierge_active_session_id');
          const storedSession = storedId
            ? fetchedSessions.find((item) => item.session.id === Number.parseInt(storedId, 10))
            : null;

          await selectSession(
            storedSession?.session.id ?? fetchedSessions[0].session.id,
            fetchedSessions,
          );
        } else {
          await handleNewChat();
        }
      } catch (err) {
        console.error('[Concierge] Failed to initialize:', err);
        if (!cancelled) {
          setError('Failed to initialize chat. Please refresh the page.');
        }
      } finally {
        if (!cancelled) {
          setIsBootstrapping(false);
        }
      }
    };

    init();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated]);

  async function sendChatMessage(
    targetSession: AIChatSessionMetadata,
    content: string,
    widgetResponse: AIChatWidgetResponse | null,
    attachment: ChatAttachment | null = null,
    productInquiry: ProductInquiryRef | null = null,
  ): Promise<void> {
    if (!targetSession.trip_id) {
      console.error('[Concierge] Session has no trip_id; cannot send message');
      setError('Chat session is missing its trip identifier. Please refresh.');
      return;
    }

    const tripId = targetSession.trip_id;

    // A product inquiry's text is written by the backend, so there is nothing
    // to show until the saved message arrives.
    if (!productInquiry) {
      setPendingMessage({
        content: widgetResponse ? '' : content,
        widget_response: widgetResponse,
        attachment,
        sent_at: new Date().toISOString(),
      });
    }

    setIsLoading(true);
    bumpStreamActivity();
    setError(null);

    try {
      const data: SendAIChatMessageData = await sendConciergeMessage(
        tripId,
        attachment
          ? {
              // SMA-647: the caption is optional on attachment messages.
              content: content || null,
              message_type: 'attachment',
              attachment,
              include_draft: isPreview,
            }
          : {
              content: widgetResponse ? '' : content,
              message_type: 'text',
              widget_response: widgetResponse,
              include_draft: isPreview,
              ...(productInquiry ? { product_inquiry: productInquiry } : {}),
            },
        lang,
        {
          onUserMessage: (userMessage) => {
            setPendingMessage(null);
            setMessageStore((prev) => mergeMessages(prev, [userMessage]));
          },
          onStatus: (stage) => {
            setStreamStage(stage);
            bumpStreamActivity();
          },
          onText: (text) => {
            setStreamingText(text);
            bumpStreamActivity();
            // Writing again means the slow step finished.
            if (text) setStreamStage(null);
          },
        },
        {
          baselineMessageId: newestMessageIdRef.current,
          expectReply: targetSession.status !== 'human',
        },
      );

      setPendingMessage(null);
      // The saved reply below replaces the streamed preview.
      setStreamingText('');
      setStreamStage(null);

      setMessageStore((prev) =>
        mergeMessages(
          prev,
          data.assistant_message
            ? [data.user_message, data.assistant_message]
            : [data.user_message],
        ),
      );

      const lastMsg = data.assistant_message ?? data.user_message;
      // Refetch the canonical session list so any out-of-band mode flips by
      // an admin (AI -> human or human -> AI) are reflected immediately --
      // the customer endpoint does not return updated session metadata, and
      // we need session.status accurate for the takeover banner.
      let refreshedBundles: AIChatSessionWithTrip[] | null = null;
      try {
        refreshedBundles = await apiClient.listChatSessions();
      } catch (err) {
        console.error('[Concierge] Failed to refresh sessions:', err);
      }

      setRawSessions((prev) => {
        if (refreshedBundles) {
          // Keep order stable by promoting the just-used session to the top.
          const updated = refreshedBundles.find((item) => item.session.id === targetSession.id);
          if (updated) {
            const others = refreshedBundles.filter((item) => item.session.id !== targetSession.id);
            return [updated, ...others];
          }
          return refreshedBundles;
        }
        // Refresh failed — patch the existing bundle's session field with
        // the new last_message_at so ordering still reflects activity.
        return prev.map((bundle) =>
          bundle.session.id === targetSession.id
            ? {
                ...bundle,
                session: {
                  ...bundle.session,
                  last_message_at: lastMsg.sent_at ?? new Date().toISOString(),
                },
              }
            : bundle,
        );
      });

      let hydratedDetail: TripWithVersion | null = null;
      let hydrateError: unknown;
      try {
        hydratedDetail = await getTripWithVersion(tripId, lang);
        setDetailsByTripId((prev) => ({ ...prev, [tripId]: hydratedDetail }));
      } catch (err) {
        hydrateError = err;
        console.error('[Concierge] Failed to fetch trip:', err);
        setDetailsByTripId((prev) => ({ ...prev, [tripId]: null }));
      }

      logChatResponse({
        userMessage: data.user_message,
        assistantMessage: data.assistant_message,
        tripVersion: hydrateError ? undefined : (hydratedDetail?.currentVersion ?? null),
        tripVersionError: hydrateError,
      });

      if (data.field_updated && data.field_updated.length > 0) {
        setHighlightedFields(data.field_updated);
        setHighlightToken((t) => t + 1);
      }
    } catch (err) {
      console.error('[Concierge] Failed to send message:', err);
      setPendingMessage(null);
      if (err instanceof ConciergeStreamError) {
        // The user's message was saved before the turn failed, so never
        // rethrow (an attachment retry would send it twice) — show the error
        // and resync the thread with what the backend actually stored.
        setError(err.backendMessage ?? t('chat.stream_interrupted'));
        try {
          const history = await apiClient.getChatHistory(tripId, undefined, lang);
          setMessageStore((prev) => mergeMessages(prev, history));
        } catch (refetchErr) {
          console.error('[Concierge] Failed to refetch messages:', refetchErr);
        }
        return;
      }
      // Attachment sends rethrow: the composer shows the (backend-localized)
      // error and keeps the file + caption for a retry.
      if (attachment) throw err;
      setError('Failed to send message. Please try again.');
    } finally {
      setIsLoading(false);
      setStreamingText('');
      setStreamStage(null);
    }
  }

  async function handleSendMessage(content: string, sessionOverride?: AIChatSessionMetadata) {
    const targetSession = sessionOverride ?? activeSession?.session ?? null;
    if (!targetSession || !content.trim()) return;
    await sendChatMessage(targetSession, content, null);
  }

  // SMA-1094: arriving from a product page — tell the concierge which one.
  async function sendProductInquiry(target: AIChatSessionMetadata, product: ProductInquiryRef) {
    // Show the thread now; the reply streams into it.
    setIsBootstrapping(false);
    await sendChatMessage(target, '', null, null, product);
  }

  // SMA-647: upload (presign → S3 → finalize), then send as an attachment
  // message. Same path in AI and human modes. Rejects on failure so the
  // composer keeps the file + caption.
  async function handleSendAttachment(file: File, caption: string) {
    const targetSession = activeSession?.session ?? null;
    if (!targetSession) throw new Error('No active chat session');
    const attachment = await uploadChatAttachment({
      file,
      tripId: targetSession.trip_id,
      language: lang,
    });
    await sendChatMessage(targetSession, caption, null, attachment);
  }

  async function handleWidgetSubmit(response: AIChatWidgetResponse) {
    const targetSession = activeSession?.session ?? null;
    if (!targetSession) return;
    await sendChatMessage(targetSession, '', response);
  }

  // SMA-896: concierge mic — recorded clip -> transcript for the composer.
  async function handleTranscribeVoice(audio: Blob): Promise<string> {
    const targetSession = activeSession?.session ?? null;
    if (!targetSession) throw new Error('No active chat');
    return apiClient.transcribeVoice(targetSession.trip_id, audio, lang);
  }

  if (authLoading || isBootstrapping) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#1E3D2F] mx-auto mb-4" />
          <p className="font-inter text-sm text-gray-600">{t('chat.loading')}</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return null;
  }

  return (
    <div className="flex h-[calc(100vh-3.5rem-1px)] flex-col bg-white">
      {error && (
        <div className="bg-red-50 border-b border-red-200 px-4 md:px-[60px] py-3">
          <div className="flex items-center justify-between">
            <p className="font-inter text-sm text-red-800">{error}</p>
            <button onClick={() => setError(null)} className="text-red-800 hover:text-red-900">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-1 overflow-hidden">
        {/* Desktop sidebar — part of the flex flow at >= md only. On mobile it
            is removed from the flow and surfaced as a slide-over drawer. */}
        {sidebarCollapsed && (
          <button
            onClick={() => setSidebarCollapsed(false)}
            className="hidden lg:landscape:flex items-center justify-center w-8 bg-[#FAFAF8] border-r border-gray-100 hover:bg-gray-100 transition-colors"
            title={t('chat.open_conversations')}
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="text-gray-400"
            >
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </button>
        )}

        <div className="hidden lg:landscape:flex" data-testid="desktop-conversation-sidebar">
          <ConversationSidebar
            sessions={sessions}
            activeSessionId={activeSessionId}
            onSelectSession={(sessionId) => selectSession(sessionId)}
            onNewChat={handleNewChat}
            isCollapsed={sidebarCollapsed}
            onToggleCollapse={() => setSidebarCollapsed(true)}
          />
        </div>

        <div className="flex-1 flex flex-col border-r border-gray-100 min-w-0">
          {/* Mobile toolbar (< md): sidebar toggle | active session title | trip-detail toggle */}
          <div
            className="flex lg:landscape:hidden items-center justify-between px-4 py-2 border-b border-gray-100"
            data-testid="mobile-toolbar"
          >
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label={t('chat.open_conversations')}
              data-testid="mobile-sidebar-toggle"
              className="flex items-center justify-center min-w-[44px] min-h-[44px] -ml-2 text-gray-600 hover:text-[#1E3D2F] transition-colors"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <line x1="8" y1="6" x2="21" y2="6" />
                <line x1="8" y1="12" x2="21" y2="12" />
                <line x1="8" y1="18" x2="21" y2="18" />
                <line x1="3" y1="6" x2="3.01" y2="6" />
                <line x1="3" y1="12" x2="3.01" y2="12" />
                <line x1="3" y1="18" x2="3.01" y2="18" />
              </svg>
            </button>
            <span
              className="font-inter text-sm font-medium text-[#1E3D2F] truncate px-2"
              data-testid="mobile-toolbar-title"
            >
              {activeTitle}
            </span>
            <button
              type="button"
              onClick={() => setMobileTripPanelOpen(true)}
              aria-label={t('chat.open_trip_details')}
              data-testid="mobile-trip-panel-toggle"
              className="flex items-center justify-center min-w-[44px] min-h-[44px] -mr-2 text-gray-600 hover:text-[#1E3D2F] transition-colors"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
                <line x1="16" y1="13" x2="8" y2="13" />
                <line x1="16" y1="17" x2="8" y2="17" />
                <line x1="10" y1="9" x2="8" y2="9" />
              </svg>
            </button>
          </div>

          <MessageList
            key={activeSessionId ?? 'none'}
            messages={messages}
            isLoading={isLoading}
            pendingMessage={pendingMessage}
            onWidgetSubmit={handleWidgetSubmit}
            hasOlderMessages={hasOlderMessages}
            isLoadingOlder={isLoadingOlder}
            onLoadOlder={loadOlderMessages}
            streamingText={streamingText}
            streamStatus={streamStatusLabel}
            teamReadMessageId={team.last_read_message_id}
            isTeamTyping={team.typing}
            onNearBottomChange={setIsThreadAtBottom}
          />
          {activeSession && (
            <RequestHumanCTA
              sessionStatus={activeSession.session.status}
              tripId={activeSession.session.trip_id}
              onRequested={async () => {
                try {
                  const [refreshedBundles, history] = await Promise.all([
                    apiClient.listChatSessions(),
                    apiClient.getChatHistory(activeSession.session.trip_id, undefined, lang),
                  ]);
                  setRawSessions(refreshedBundles);
                  setMessageStore((prev) => mergeMessages(prev, history));
                } catch (err) {
                  console.error('[Concierge] Failed to refresh after human request:', err);
                }
              }}
            />
          )}
          {activeSession?.session.status === 'human' && (
            <div
              className="bg-[#FFF7E6] border-t border-[#FFD591] px-4 md:px-[60px] py-3 flex items-center gap-2"
              data-testid="human-takeover-banner"
            >
              <span className="font-inter text-xs uppercase tracking-wider text-[#C4956A] font-semibold">
                {t('chat.concierge_team')}
              </span>
              <span className="font-inter text-sm text-gray-700">
                {t('chat.human_takeover_notice')}
              </span>
            </div>
          )}
          {/* Keyed by chat so a picked attachment (and its error/uploading
             state) never carries over into another trip's chat (SMA-647). */}
          <ChatInput
            // Distinct from MessageList's sibling key.
            key={`input-${activeSessionId}`}
            onSendMessage={(content) => handleSendMessage(content)}
            onSendAttachment={activeSession ? handleSendAttachment : undefined}
            onTranscribeVoice={activeSession ? handleTranscribeVoice : undefined}
            onTyping={setTyping}
            isLoading={isLoading}
          />
        </div>

        {/* Desktop trip detail panel — flex flow at >= md only. */}
        <div className="hidden lg:landscape:flex" data-testid="desktop-trip-detail-panel">
          <TripDetailPanel
            tripDetail={tripDetail}
            onSubmitTrip={
              activeSession ? () => handleSendMessage(t('chat.submit_trip_message')) : undefined
            }
            isLoading={isLoading}
            highlightedFields={highlightedFields}
            highlightToken={highlightToken}
          />
        </div>

        {/* Mobile sidebar drawer (< md) — slides from the left. */}
        {mobileSidebarOpen && (
          <>
            <div
              className="fixed inset-0 z-30 bg-black/30 lg:landscape:hidden"
              onClick={() => setMobileSidebarOpen(false)}
              data-testid="mobile-sidebar-backdrop"
            />
            <div
              className="fixed inset-y-0 left-0 z-40 flex w-[280px] max-w-[85%] flex-col bg-[#FAFAF8] shadow-xl transition-transform duration-300 ease-in-out lg:landscape:hidden translate-x-0"
              data-testid="mobile-sidebar-drawer"
            >
              <div className="flex justify-end px-2 pt-2">
                <button
                  type="button"
                  onClick={() => setMobileSidebarOpen(false)}
                  aria-label={t('chat.close_conversations')}
                  data-testid="mobile-sidebar-close"
                  className="flex items-center justify-center min-w-[44px] min-h-[44px] text-gray-500 hover:text-gray-800 transition-colors"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              </div>
              <div className="flex min-h-0 flex-1 [&>div]:flex-1">
                <ConversationSidebar
                  sessions={sessions}
                  activeSessionId={activeSessionId}
                  onSelectSession={(sessionId) => {
                    setMobileSidebarOpen(false);
                    selectSession(sessionId);
                  }}
                  onNewChat={() => {
                    setMobileSidebarOpen(false);
                    handleNewChat();
                  }}
                  isCollapsed={false}
                  onToggleCollapse={() => setMobileSidebarOpen(false)}
                />
              </div>
            </div>
          </>
        )}

        {/* Mobile trip detail drawer (< md) — slides from the right. */}
        {mobileTripPanelOpen && (
          <>
            <div
              className="fixed inset-0 z-30 bg-black/30 lg:landscape:hidden"
              onClick={() => setMobileTripPanelOpen(false)}
              data-testid="mobile-trip-panel-backdrop"
            />
            <div
              className="fixed inset-y-0 right-0 z-40 flex w-[85%] max-w-[420px] flex-col bg-[#FAFAF8] shadow-xl transition-transform duration-300 ease-in-out lg:landscape:hidden translate-x-0"
              data-testid="mobile-trip-panel-drawer"
            >
              <div className="flex justify-end px-2 pt-2">
                <button
                  type="button"
                  onClick={() => setMobileTripPanelOpen(false)}
                  aria-label={t('chat.close_trip_details')}
                  data-testid="mobile-trip-panel-close"
                  className="flex items-center justify-center min-w-[44px] min-h-[44px] text-gray-500 hover:text-gray-800 transition-colors"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              </div>
              <div className="flex min-h-0 flex-1 [&>div]:flex-1">
                <TripDetailPanel
                  tripDetail={tripDetail}
                  onSubmitTrip={
                    activeSession
                      ? () => handleSendMessage(t('chat.submit_trip_message'))
                      : undefined
                  }
                  isLoading={isLoading}
                  highlightedFields={highlightedFields}
                  highlightToken={highlightToken}
                />
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
