'use client';

import { useState } from 'react';
import type { AIChatMessage, AIChatWidgetResponse, ChatAttachment } from '@/types/ai-chat';
import WidgetRenderer from './widgets/WidgetRenderer';
import WidgetResponseDisplay from './WidgetResponseDisplay';
import MessageAttachment from './MessageAttachment';
import { useLanguage } from '@/contexts/LanguageContext';

const TIME_FORMAT = new Intl.DateTimeFormat(undefined, {
  hour: '2-digit',
  minute: '2-digit',
});

function formatTimestamp(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return TIME_FORMAT.format(date);
}

/** Render simple markdown: **bold** and *italic* */
function renderMarkdown(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('*') && part.endsWith('*')) {
      return <em key={i}>{part.slice(1, -1)}</em>;
    }
    return part;
  });
}

/**
 * Customer-sent attachment (SMA-647): the file right-aligned, then the caption
 * in a regular user bubble. Shared with the optimistic pending message.
 */
export function UserAttachmentBody({
  attachment,
  caption,
}: {
  attachment: ChatAttachment | null;
  caption?: string | null;
}) {
  return (
    <div className="flex w-full flex-col items-end gap-2">
      {attachment && <MessageAttachment attachment={attachment} align="end" />}
      {caption && (
        <div
          className="bg-[#1E3D2F] text-white rounded-2xl rounded-tr-sm px-5 py-4 max-w-[280px] md:max-w-[400px] break-words"
          data-testid="attachment-caption"
        >
          <p className="font-inter text-sm whitespace-pre-wrap">{caption}</p>
        </div>
      )}
    </div>
  );
}

/** Time sent, with "Read" once the concierge team has seen it (SMA-1113). */
function UserMessageMeta({ timestamp, isRead }: { timestamp: string; isRead: boolean }) {
  const { t } = useLanguage();
  if (!timestamp && !isRead) return null;
  return (
    <span className="font-inter text-[10px] text-gray-400 mr-1 inline-flex gap-1">
      {isRead && (
        <span className="text-[#C4956A]" data-testid="message-read">
          {t('chat.message_read')}
        </span>
      )}
      {timestamp && <span data-testid="message-timestamp">{timestamp}</span>}
    </span>
  );
}

interface MessageBubbleProps {
  message: AIChatMessage;
  isUser: boolean;
  onWidgetSubmit?: (response: AIChatWidgetResponse) => void;
  widgetsDisabled?: boolean;
  /** SMA-1113: the concierge team has seen this (customer) message. */
  isRead?: boolean;
}

export default function MessageBubble({
  message,
  isUser,
  onWidgetSubmit,
  widgetsDisabled,
  isRead = false,
}: MessageBubbleProps) {
  const { t } = useLanguage();
  const [showHistory, setShowHistory] = useState(false);
  const timestamp = formatTimestamp(message.sent_at ?? message.created_at);
  const widgets = message.widgets ?? [];

  const widgetResponse = message.widget_response ?? null;
  const hasWidgetResponse = isUser && widgetResponse !== null;
  const hasTextContent = !!message.content;

  if (isUser && message.message_type === 'attachment') {
    // SMA-647: the customer's own file, then an optional caption bubble.
    return (
      <div className="flex flex-col items-end gap-1" data-testid="message-user-attachment">
        <UserAttachmentBody attachment={message.attachment ?? null} caption={message.content} />
        <UserMessageMeta timestamp={timestamp} isRead={isRead} />
      </div>
    );
  }

  if (isUser) {
    return (
      <div className="flex flex-col items-end gap-1">
        <div className="bg-[#1E3D2F] text-white rounded-2xl rounded-tr-sm px-5 py-4 max-w-[280px] md:max-w-[400px] break-words">
          {hasWidgetResponse ? (
            <WidgetResponseDisplay response={widgetResponse} />
          ) : message.message_type === 'text' && hasTextContent ? (
            <p className="font-inter text-sm whitespace-pre-wrap">{message.content}</p>
          ) : null}
          {message.message_type === 'audio' && message.media_url && (
            <div className="w-full">
              <div className="flex items-center gap-2 mb-2">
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
                  <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                  <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                  <line x1="12" y1="19" x2="12" y2="23" />
                  <line x1="8" y1="23" x2="16" y2="23" />
                </svg>
                <span className="font-inter text-xs font-medium">{t('chat.audio_message')}</span>
              </div>
              {message.content && (
                <p className="font-inter text-sm whitespace-pre-wrap">{message.content}</p>
              )}
              <audio controls className="w-full mt-2">
                <source src={message.media_url} />
                {t('chat.audio_unsupported')}
              </audio>
            </div>
          )}
        </div>
        <UserMessageMeta timestamp={timestamp} isRead={isRead} />
      </div>
    );
  }

  // Assistant and human assistant messages
  // human_assistant rows are admin takeover replies. Customers must NOT see
  // any individual admin identity -- render a generic "Concierge Team"
  // affordance (gold avatar + small badge) so the source feels like the
  // same brand voice as the AI.
  const isHumanConcierge = message.role === 'human_assistant';
  // Edit-history + soft-delete affordances only exist for human_assistant
  // (admin takeover) messages. The customer projection carries content +
  // timestamp per prior version, never admin identity.
  const isDeleted = isHumanConcierge && Boolean(message.deleted_at);
  const editHistory = isHumanConcierge && !isDeleted ? (message.edit_history ?? []) : [];
  const hasEditHistory = editHistory.length > 0;
  // AI assistant uses a pill-shaped "Concierge" badge inline; the human
  // takeover variant keeps the legacy circular "CT" + label-above pattern.
  const avatarClasses = isHumanConcierge
    ? 'w-8 h-8 rounded-full bg-[#C4956A] text-white flex items-center justify-center text-[10px] font-bold shrink-0'
    : 'h-8 px-3 rounded-full bg-[#1E3D2F] text-white flex items-center justify-center text-xs font-bold shrink-0 whitespace-nowrap';
  const avatarLabel = isHumanConcierge ? 'CT' : t('chat.concierge_avatar');

  return (
    <div
      className="flex gap-3"
      data-testid={isHumanConcierge ? 'message-human-concierge' : undefined}
    >
      <div
        className={avatarClasses}
        title={isHumanConcierge ? t('chat.concierge_team') : t('chat.ai_concierge')}
      >
        {avatarLabel}
      </div>
      <div className="min-w-0 flex-1 max-w-[600px] break-words">
        {isHumanConcierge && (
          <div
            className="font-inter text-[10px] uppercase tracking-wider text-[#C4956A] font-semibold mb-1 ml-1"
            data-testid="concierge-team-badge"
          >
            {t('chat.concierge_team')}
          </div>
        )}
        {/* Soft-deleted concierge message: a non-hidden placeholder. No
           content, no edit history, no "edited" indicator. */}
        {isDeleted ? (
          <div
            className="bg-gray-50 rounded-2xl rounded-tl-sm px-5 py-4"
            data-testid="message-removed-placeholder"
          >
            <p className="font-inter text-sm italic text-gray-400">{t('chat.message_removed')}</p>
          </div>
        ) : (
          <>
            {/* Attachment message: the file itself, then an optional caption
               styled like a normal concierge text bubble. */}
            {message.message_type === 'attachment' && (
              <div className="space-y-2">
                {message.attachment && <MessageAttachment attachment={message.attachment} />}
                {hasTextContent && (
                  <div
                    className="bg-gray-50 rounded-2xl rounded-tl-sm px-5 py-4"
                    data-testid="attachment-caption"
                  >
                    <p className="font-inter text-sm text-gray-800 whitespace-pre-wrap">
                      {renderMarkdown(message.content ?? '')}
                    </p>
                  </div>
                )}
              </div>
            )}
            {/* The text/audio bubble. Skipped for structured messages (e.g.
               `quote_sent`, `attachment`) that render their own body. */}
            {message.message_type !== 'quote_sent' && message.message_type !== 'attachment' && (
              <div className="bg-gray-50 rounded-2xl rounded-tl-sm px-5 py-4">
                {message.message_type === 'text' && (
                  <p className="font-inter text-sm text-gray-800 whitespace-pre-wrap">
                    {renderMarkdown(message.content ?? '')}
                  </p>
                )}
                {message.message_type === 'audio' && message.media_url && (
                  <div className="w-full">
                    <audio controls className="w-full">
                      <source src={message.media_url} />
                      {t('chat.audio_unsupported')}
                    </audio>
                  </div>
                )}
              </div>
            )}
            {hasEditHistory && (
              <div className="mt-1 ml-1" data-testid="message-edited">
                <button
                  type="button"
                  onClick={() => setShowHistory((v) => !v)}
                  aria-expanded={showHistory}
                  data-testid="edit-history-toggle"
                  className="font-inter text-[11px] text-gray-400 hover:text-gray-600 inline-flex items-center gap-1"
                >
                  <span>{t('chat.message_edited')}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {showHistory ? t('chat.hide_edit_history') : t('chat.view_edit_history')}
                  </span>
                </button>
                {showHistory && (
                  <div className="mt-2 space-y-2" data-testid="edit-history">
                    {editHistory.map((entry, i) => (
                      <div key={i} className="border-l-2 border-gray-200 pl-3">
                        <div className="font-inter text-[10px] uppercase tracking-wider text-gray-400 mb-1">
                          {t('chat.previous_version')}
                        </div>
                        <p className="font-inter text-sm text-gray-500 whitespace-pre-wrap">
                          {renderMarkdown(entry.content)}
                        </p>
                        {formatTimestamp(entry.edited_at) && (
                          <span className="font-inter text-[10px] text-gray-400 mt-1 inline-block">
                            {formatTimestamp(entry.edited_at)}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
        {!isDeleted && widgets.length > 0 && (
          <div className={message.message_type === 'quote_sent' ? '' : 'mt-2 space-y-2'}>
            {widgets.map((widget) => (
              <WidgetRenderer
                key={widget.widget_id}
                block={widget}
                onSubmit={onWidgetSubmit ?? (() => {})}
                disabled={widgetsDisabled}
              />
            ))}
          </div>
        )}
        {timestamp && (
          <span
            className="font-inter text-[10px] text-gray-400 mt-1 ml-1 inline-block"
            data-testid="message-timestamp"
          >
            {timestamp}
          </span>
        )}
      </div>
    </div>
  );
}
