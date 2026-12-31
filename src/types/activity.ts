import type { Image, MultiLanguageString, Policy } from '@/types/common';

export type ActivityKind = 'local_experience' | 'package';

export interface Activity {
  id: number;
  slug: string;
  city_id?: number | null;
  category?: string | null;
  kind?: ActivityKind | null;
  status: 'draft' | 'published' | 'archived';
  /** SMA-975: admin "Selected" switch — shown as "Promotion +", listed first. */
  is_selected: boolean;
  name?: MultiLanguageString | null;
  description?: MultiLanguageString | null;
  images?: Image[] | null;
  opening_hours?: MultiLanguageString | null;
  visit_duration?: MultiLanguageString | null;
  address?: MultiLanguageString | null;
  policies?: Policy[] | null;
  /** SMA-1097: the Signature Journey that is the same product; its page is shown instead. */
  signature_journey_id?: number | null;
  schema_version: number;
  created_at?: string | null;
  updated_at?: string | null;
}
