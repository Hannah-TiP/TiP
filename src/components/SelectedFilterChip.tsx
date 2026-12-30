'use client';

import { useLanguage } from '@/contexts/LanguageContext';

/** Removable "Selected by TiP" chip shown while a list honors `?selected=true` (SMA-1085). */
export default function SelectedFilterChip({ onClear }: { onClear: () => void }) {
  const { t } = useLanguage();
  return (
    <div className="mt-6 flex justify-center">
      <span
        data-testid="selected-filter-chip"
        className="inline-flex items-center gap-2 rounded-full border border-gold bg-gold/10 py-1.5 pl-4 pr-2 text-[12px] font-semibold tracking-wider text-gold"
      >
        {t('selected_filter.label')}
        <button
          type="button"
          onClick={onClear}
          aria-label={t('selected_filter.clear')}
          data-testid="selected-filter-clear"
          className="flex h-5 w-5 items-center justify-center rounded-full hover:bg-gold/20"
        >
          <svg className="h-3 w-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M6 18L18 6M6 6l12 12"
            />
          </svg>
        </button>
      </span>
    </div>
  );
}
