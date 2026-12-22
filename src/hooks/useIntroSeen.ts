import { useCallback, useState } from 'react';

export const INTRO_SEEN_KEY = 'hirewise_intro_seen';

export function readIntroSeen(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(INTRO_SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeIntroSeen(seen: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (seen) {
      window.sessionStorage.setItem(INTRO_SEEN_KEY, '1');
    } else {
      window.sessionStorage.removeItem(INTRO_SEEN_KEY);
    }
  } catch {
    // Ignore storage errors (private browsing, restricted iframes, quota)
  }
}

export function useIntroSeen() {
  const [seen, setSeen] = useState<boolean>(() => readIntroSeen());

  const markSeen = useCallback(() => {
    writeIntroSeen(true);
    setSeen(true);
  }, []);

  const resetSeen = useCallback(() => {
    writeIntroSeen(false);
    setSeen(false);
  }, []);

  return { seen, markSeen, resetSeen };
}
