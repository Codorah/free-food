import { useCallback, useEffect, useState } from 'react';

/**
 * Pages inside a screen (a menu → a section → an item), mirrored in browser
 * history so the phone's back button goes back one level, not out of the screen.
 * Each step stores `subDepth`, so the app can leave the whole screen at once.
 */
export function useSubPages<P>(key: string) {
  const [page, setPage] = useState<P | null>(() => (window.history.state?.[key] as P | undefined) ?? null);

  useEffect(() => {
    const onPop = (e: PopStateEvent) => setPage((e.state?.[key] as P | undefined) ?? null);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [key]);

  const go = useCallback(
    (next: P) => {
      const state = window.history.state ?? {};
      window.history.pushState({ ...state, [key]: next, subDepth: (state.subDepth ?? 0) + 1 }, '');
      setPage(next);
    },
    [key],
  );

  const back = useCallback(() => window.history.back(), []);

  return { page, go, back };
}

/** How many steps back leave the current screen entirely (its sub-pages included). */
export const stepsToLeave = (): number => 1 + (window.history.state?.subDepth ?? 0);
