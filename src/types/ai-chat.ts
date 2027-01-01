import type { Trip, TripVersion } from '@/types/trip';
import type { ReviewPhotoUploadRestrictions } from '@/types/review';

export type AIChatSessionStatus = 'ai' | 'human';
export type AIChatMessageRole = 'user' | 'assistant' | 'human_assistant' | 'system';
export type AIChatMessageType = 'text' | 'audio' | 'quote_sent' | 'attachment';

export type ChatAttachmentContentType =
  | 'image/jpeg'
  | 'image/png'
  | 'image/webp'
  | 'image/gif'
  | 'application/pdf';

/**
 * A file attached to a trip-chat message (`message_type: 'attachment'`) —
 * sent by the concierge team, or by the customer (SMA-647). HEIC uploads are
 * converted server-side and come back as `image/jpeg`.
 */
export interface ChatAttachment {
  /** S3 object key — resolve with `resolveS3Url`. */
  file: string;
  file_name: string;
  content_type: ChatAttachmentContentType;
  size_bytes: number;
}

export interface NumberStepperField {
  key: string;
  label: string;
  min?: number | null;
  max?: number | null;
  default?: number | null;
}

export interface OptionSelectorOption {
  value: string;
  label: string;
}

export interface DateRangePickerValue {
  start_date?: string | null;
  end_date?: string | null;
}

export interface NumberStepperValue {
  values: Record<string, number>;
}

export interface OptionSelectorValue {
  value: string;
}

export interface HotelCarouselSelection {
  hotel_id: number;
  name: string | null;
}

export interface HotelCarouselValue {
  // Single-pick shape (unchanged, backward compatible).
  hotel_id?: number | null;
  name?: string | null;
  // Multi-pick shape: present only when more than one hotel was selected.
  hotels?: HotelCarouselSelection[] | null;
}

export interface ActivityCarouselValue {
  activity_id?: number | null;
  name?: string | null;
}

export interface RestaurantCarouselValue {
  restaurant_id?: number | null;
  name?: string | null;
}

export interface AIChatDateRangePickerWidget {
  widget_id: string;
  widget_type: 'date_range_picker';
  min_date?: string | null;
  max_date?: string | null;
}

export interface AIChatNumberStepperWidget {
  widget_id: string;
  widget_type: 'number_stepper';
  fields: NumberStepperField[];
}

export interface AIChatOptionSelectorWidget {
  widget_id: string;
  widget_type: 'option_selector';
  label?: string | null;
  options: OptionSelectorOption[];
}

export interface HotelCarouselItem {
  id: number;
  name: string | null;
  image_url: string | null;
  overview: string | null;
  benefits: string[];
}

export interface AIChatHotelCarouselWidget {
  widget_id: string;
  widget_type: 'hotel_carousel';
  hotels: HotelCarouselItem[];
}

export interface ActivityCarouselItem {
  id: number;
  name: string | null;
  city_id?: number | null;
  city_name?: string | null;
  image_url: string | null;
  description: string | null;
  category: string | null;
  kind: string | null;
}

export interface AIChatActivityCarouselWidget {
  widget_id: string;
  widget_type: 'activity_carousel';
  activities: ActivityCarouselItem[];
}

export interface RestaurantCarouselItem {
  id: number;
  name: string | null;
  city_id?: number | null;
  city_name?: string | null;
  image_url: string | null;
  description: string | null;
  recognitions: string[];
}

export interface AIChatRestaurantCarouselWidget {
  widget_id: string;
  widget_type: 'restaurant_carousel';
  restaurants: RestaurantCarouselItem[];
}

/**
 * Concierge-emitted card linking the user to a freshly sent quote. Posted
 * as a side effect of the admin send-quote flow (not LLM-emitted).
 * `was_resent` is true when the same SENT quote is re-dispatched or when
 * a new quote supersedes an earlier SENT one for the same trip.
 */
export interface AIChatQuoteSentWidget {
  widget_id: string;
  widget_type: 'quote_sent';
  quote_id: number;
  sent_at: string;
  was_resent: boolean;
}

export type AIChatWidget =
  | AIChatDateRangePickerWidget
  | AIChatNumberStepperWidget
  | AIChatOptionSelectorWidget
  | AIChatHotelCarouselWidget
  | AIChatActivityCarouselWidget
  | AIChatRestaurantCarouselWidget
  | AIChatQuoteSentWidget;

export interface AIChatDateRangePickerWidgetResponse {
  widget_id: string;
  widget_type: 'date_range_picker';
  value: DateRangePickerValue;
}

export interface AIChatNumberStepperWidgetResponse {
  widget_id: string;
  widget_type: 'number_stepper';
  value: NumberStepperValue;
}

export interface AIChatOptionSelectorWidgetResponse {
  widget_id: string;
  widget_type: 'option_selector';
  value: OptionSelectorValue;
}

export interface AIChatHotelCarouselWidgetResponse {
  widget_id: string;
  widget_type: 'hotel_carousel';
  value: HotelCarouselValue;
}

export interface AIChatActivityCarouselWidgetResponse {
  widget_id: string;
  widget_type: 'activity_carousel';
  value: ActivityCarouselValue;
}

export interface AIChatRestaurantCarouselWidgetResponse {
  widget_id: string;
  widget_type: 'restaurant_carousel';
  value: RestaurantCarouselValue;
}

export type AIChatWidgetResponse =
  | AIChatDateRangePickerWidgetResponse
  | AIChatNumberStepperWidgetResponse
  | AIChatOptionSelectorWidgetResponse
  | AIChatHotelCarouselWidgetResponse
  | AIChatActivityCarouselWidgetResponse
  | AIChatRestaurantCarouselWidgetResponse;

export interface AIChatSessionMetadata {
  id: number;
  user_id: number;
  trip_id: number;
  status: AIChatSessionStatus;
  last_message_at?: string | null;
  /** SMA-991: the chat the server opened for the customer at signup. */
  is_welcome?: boolean;
  created_at?: string | null;
  updated_at?: string | null;
}

/**
 * A chat session bundled with its current trip row. Returned by the
 * `/ai-chat/sessions` list endpoint so the concierge sidebar can render
 * the trip-status badge for every session without N+1 trip fetches.
 */
export interface AIChatSessionWithTrip {
  session: AIChatSessionMetadata;
  trip: Trip;
}

export type ProductInquiryType = 'activity' | 'restaurant' | 'hotel' | 'signature_journey';

/** SMA-1094: the product page a customer message was started from. */
export interface ProductInquiryRef {
  type: ProductInquiryType;
  id: number;
}

/** What the backend stores on the message: the ref plus its name and page URL. */
export interface ProductInquiry extends ProductInquiryRef {
  name: { en?: string | null; kr?: string | null };
  url: string;
}

export interface AIChatMessage {
  id: number;
  user_id: number;
  trip_id: number;
  role: AIChatMessageRole;
  message_type: AIChatMessageType;
  content?: string | null;
  media_url?: string | null;
  widget_response?: AIChatWidgetResponse | null;
  widgets?: AIChatWidget[] | null;
  // Set on `attachment` messages; `content` is then an optional caption.
  attachment?: ChatAttachment | null;
  sent_at?: string | null;
  product_inquiry?: ProductInquiry | null;
  // Backend audit field for HUMAN_ASSISTANT (admin takeover) messages. The
  // customer FE intentionally never renders this -- a generic "Concierge
  // Team" badge is shown instead. Kept in the type so other consumers don't
  // strip the field.
  created_by_admin_id?: number | null;
  // Non-destructive edit history for HUMAN_ASSISTANT messages. Each entry is a
  // PREVIOUS (superseded) version; the live text stays in `content`. Entries
  // accumulate oldest-first. The customer projection carries NO admin identity.
  edit_history?: AIChatMessageEditHistoryEntry[] | null;
  // Set when a HUMAN_ASSISTANT message has been soft-deleted by the concierge
  // team. When set, the backend blanks `content` and drops `edit_history`.
  deleted_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface AIChatMessageEditHistoryEntry {
  content: string;
  edited_at: string;
}

export interface AIChatSessionResponse {
  success?: boolean;
  code?: number;
  data?: AIChatSessionMetadata;
}

export interface AIChatSessionsResponse {
  success?: boolean;
  code?: number;
  data?: AIChatSessionWithTrip[];
}

export interface AIChatMessagesResponse {
  success?: boolean;
  code?: number;
  data?: AIChatMessage[];
}

/**
 * Query options for the messages read endpoint (SMA-288). `before` is a
 * message-id cursor: the page contains the `limit` messages strictly older
 * than that id, in chronological order. A short page (length < limit) means
 * no more history — there is no `has_more` response field.
 */
export interface GetChatHistoryOptions {
  before?: number;
  limit?: number;
}

export interface SendAIChatMessageRequest {
  message_type?: AIChatMessageType;
  content?: string | null;
  media_url?: string | null;
  widget_response?: AIChatWidgetResponse | null;
  sent_at?: string | null;
  include_draft?: boolean;
  // SMA-647: set with `message_type: 'attachment'`; `content` is the caption.
  attachment?: ChatAttachment | null;
  // SMA-1094: with blank `content` the backend writes the message text.
  product_inquiry?: ProductInquiryRef | null;
}

export interface SendAIChatMessageData {
  user_message: AIChatMessage;
  assistant_message: AIChatMessage | null;
  trip: Trip | null;
  trip_version: TripVersion | null;
  field_updated: string[];
}

export interface SendAIChatMessageResponse {
  success?: boolean;
  code?: number;
  data?: SendAIChatMessageData;
}

export interface PendingMessage {
  content: string;
  widget_response: AIChatWidgetResponse | null;
  attachment?: ChatAttachment | null;
  sent_at: string;
}

/** Mirrors backend `ChatAttachmentUploadCredentialsRequest` (SMA-647). */
export interface ChatAttachmentUploadCredentialsRequest {
  content_type: string;
}

/**
 * Mirrors backend `ChatAttachmentUploadCredentials` — presigned POST to S3.
 * The backend subclasses `ReviewPhotoUploadCredentials`, so `restrictions`
 * reuses the review restrictions type.
 */
export interface ChatAttachmentUploadCredentials {
  upload_url: string;
  form_data: Record<string, string>;
  upload_key: string;
  bucket: string;
  region: string;
  restrictions: ReviewPhotoUploadRestrictions;
}

/** Mirrors backend `FinalizeChatAttachmentRequest`. */
export interface FinalizeChatAttachmentRequest {
  s3_key: string;
  file_name: string;
}

export interface RequestHumanResponse {
  session: AIChatSessionMetadata;
  assistant_message: AIChatMessage | null;
}

/** Mirrors backend `ChatPresenceUpdate` (SMA-1113): what this side is doing. */
export interface ChatPresenceUpdate {
  typing: boolean;
  last_read_message_id?: number | null;
}

/** Mirrors backend `ChatPresence` (SMA-1113): the other side's state. */
export interface ChatPresence {
  typing: boolean;
  last_read_message_id: number | null;
  last_read_at: string | null;
}

/** Mirrors backend `VoiceTranscription` (SMA-896). */
export interface VoiceTranscription {
  text: string;
}

/**
 * Streaming send (SMA-967/970): `POST /trips/{trip_id}/messages/stream`
 * answers with Server-Sent Events. Payload shapes mirror the dicts the
 * backend `stream_message` emits; `done` carries `SendAIChatMessageData`.
 */
export type AIChatStreamStage =
  | 'searching_hotels'
  | 'searching_activities'
  | 'searching_restaurants'
  | 'updating_trip'
  // SMA-1017: a search finished and the model is weighing the results.
  | 'choosing';

/** `status` event — a slow step is running. */
export interface AIChatStreamStatus {
  stage: string;
}

/** `delta` event — text to append to the reply being shown. */
export interface AIChatStreamDelta {
  text: string;
}

/** `error` event — the turn failed after the user's message was saved. */
export interface AIChatStreamError {
  message: string;
}
