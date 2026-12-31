import type { ProductInquiryRef, ProductInquiryType } from '@/types/ai-chat';

/**
 * Where the site's concierge calls to action go (SMA-788, web twin of the
 * app's SMA-783/784/787).
 *
 * A bare `/concierge` RESUMES the last-used conversation (stored session,
 * else the most recent) — right for the header/footer CONCIERGE nav item.
 * Every "start a conversation" CTA (home hero, detail-page bands, About
 * "Begin your journey", empty-state "plan a trip", …) must instead open a
 * fresh one, which `?new=1` asks the concierge bootstrap to do.
 */
export const NEW_CHAT_PARAM = 'new';

export const NEW_CONCIERGE_CHAT_HREF = `/concierge?${NEW_CHAT_PARAM}=1`;

export function isNewChatRequest(value: string | null | undefined): boolean {
  return value === '1' || value === 'true';
}

/**
 * SMA-1094: a product page's "chat with concierge" also says which product.
 * The concierge bootstrap sends it as the chat's first message, so the team
 * sees (and is alerted about) what the customer is asking about.
 */
const PRODUCT_TYPE_PARAM = 'product_type';
const PRODUCT_ID_PARAM = 'product_id';

const PRODUCT_TYPES: readonly ProductInquiryType[] = [
  'activity',
  'restaurant',
  'hotel',
  'signature_journey',
];

/** `/concierge` in a new chat that opens with an inquiry about this product. */
export function productInquiryHref(product: ProductInquiryRef): string {
  return `${NEW_CONCIERGE_CHAT_HREF}&${productInquiryQuery(product)}`;
}

/** The inquiry query alone, for links that already name a chat (`?trip_id=`). */
export function productInquiryQuery(product: ProductInquiryRef): string {
  return `${PRODUCT_TYPE_PARAM}=${product.type}&${PRODUCT_ID_PARAM}=${product.id}`;
}

/** The product in the query, or null when absent or malformed. */
export function parseProductInquiry(params: {
  get(name: string): string | null;
}): ProductInquiryRef | null {
  const type = PRODUCT_TYPES.find((item) => item === params.get(PRODUCT_TYPE_PARAM));
  const id = Number(params.get(PRODUCT_ID_PARAM));
  return type && Number.isInteger(id) && id > 0 ? { type, id } : null;
}
