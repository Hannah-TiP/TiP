'use client';

import { useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

/**
 * `?selected=true` list filter (SMA-1085): the home "Selected" rows link to
 * `/dream-hotels?selected=true` and `/more-dreams?selected=true`. The URL is the
 * source of truth; clearing drops only the `selected` param and keeps the rest.
 */
export function useSelectedFilter(): { selectedOnly: boolean; clearSelected: () => void } {
  const searchParams = useSearchParams();
  const router = useRouter();
  const selectedOnly = searchParams.get('selected') === 'true';

  const clearSelected = useCallback(() => {
    const next = new URLSearchParams(searchParams.toString());
    next.delete('selected');
    const { pathname } = window.location;
    const query = next.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [router, searchParams]);

  return { selectedOnly, clearSelected };
}
