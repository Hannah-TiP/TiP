'use client';

import { useLanguage } from '@/contexts/LanguageContext';

interface CardTagProps {
  /** The item's admin "Selected" switch (SMA-975). */
  selected: boolean;
  /** The card's usual tag (star rating, category…); omitted → no tag when unselected. */
  label?: string | null;
  testId?: string;
}

/**
 * Top-left pill on listing cards. A Selected item shows "Promotion +" in the
 * tag slot (SMA-975); every other item keeps its usual tag.
 */
export default function CardTag({ selected, label, testId }: CardTagProps) {
  const { t } = useLanguage();

  if (selected) {
    return (
      <div
        data-testid={testId ? `${testId}-promotion` : 'card-tag-promotion'}
        className="absolute left-3 top-3 rounded-full bg-gold px-3 py-1 text-[10px] font-semibold tracking-wider text-white"
      >
        {t('card.promotion_plus')}
      </div>
    );
  }

  if (!label) return null;

  return (
    <div
      data-testid={testId}
      className="absolute left-3 top-3 rounded-full bg-white/90 px-3 py-1 text-[10px] font-semibold tracking-wider text-green-dark backdrop-blur-sm"
    >
      {label}
    </div>
  );
}
