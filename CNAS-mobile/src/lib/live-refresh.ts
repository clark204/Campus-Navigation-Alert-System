import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

/** How often an open screen asks again (the website's live pages poll at the same pace). */
export const LIVE_MS = 15 * 1000;

/**
 * Keeps a screen current (like the website's live pages, CNAS-web docs/portal.md "Live updates"): `load` runs when the
 * screen gets focus, every LIVE_MS while it stays focused and the app is in the foreground, and as soon as the app
 * comes back to the foreground. Never two at once. `refresh` is for pull-to-refresh: it shows the spinner while it runs.
 * `load` may change (a search); the latest one is used without restarting the timer. `skipTicks` (optional) skips the
 * timed reloads while it says so, e.g. while older pages are loaded below the first (a reload would drop them).
 */
export function useLiveRefresh(
  load: () => unknown,
  { intervalMs = LIVE_MS, skipTicks }: { intervalMs?: number; skipTicks?: () => boolean } = {},
): { refreshing: boolean; refresh: () => Promise<void> } {
  const latest = useRef(load);
  const skip = useRef(skipTicks);
  const busy = useRef(false);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    latest.current = load;
    skip.current = skipTicks;
  }, [load, skipTicks]);

  const run = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      await latest.current();
    } catch {
      // The screen shows its own error; the next tick tries again.
    } finally {
      busy.current = false;
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      run();
      const timer = setInterval(() => {
        if (AppState.currentState === 'active' && !skip.current?.()) run();
      }, intervalMs);
      const foreground = AppState.addEventListener('change', (state) => {
        if (state === 'active') run();
      });
      return () => {
        clearInterval(timer);
        foreground.remove();
      };
    }, [run, intervalMs]),
  );

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await run();
    } finally {
      setRefreshing(false);
    }
  }, [run]);

  return { refreshing, refresh };
}
