import { useEffect, useState } from 'react';

/** How long a wait may go without news before we reassure the customer. */
export const STALL_MS = 8000;

/**
 * SMA-1017: true once `active` has held for `stallMs` without `activity`
 * changing. Bump `activity` on every sign of progress (a new status, more
 * reply text) to restart the countdown; it must never repeat a value, so a
 * stall from an earlier wait can't leak into the next one.
 */
export function useStall(active: boolean, activity: number, stallMs: number = STALL_MS): boolean {
  // The activity value the countdown last ran out on.
  const [stalledAt, setStalledAt] = useState<number | null>(null);

  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => setStalledAt(activity), stallMs);
    return () => clearTimeout(timer);
  }, [active, activity, stallMs]);

  return active && stalledAt === activity;
}
