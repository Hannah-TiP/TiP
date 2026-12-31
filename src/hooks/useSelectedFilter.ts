'use client';

import { useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

/**
 * `?selected=true` list filter (SMA-1085): the home "Selected" rows link to
 * `/dream-hotels?selected=true` and `/more-dreams?selected=true`. The URL is the
 * source of truth; changing it touches only the `selected` param.
 */
export function useSelectedFilter(): {
  selectedOnly: boolean;
  setSelectedOnly: (on: boolean) => void;
  clearSelected: () => void;
} {
  const searchParams = useSearchParams();
  const router = useRouter();
  const selectedOnly = searchParams.get('selected') === 'true';

  const setSelectedOnly = useCallback(
    (on: boolean) => {
      const next = new URLSearchParams(searchParams.toString());
      if (on) next.set('selected', 'true');
      else next.delete('selected');
      const { pathname } = window.location;
      const query = next.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [router, searchParams],
  );
  const clearSelected = useCallback(() => setSelectedOnly(false), [setSelectedOnly]);

  return { selectedOnly, setSelectedOnly, clearSelected };
}
