import { useEffect, useState } from 'react';

const LANDSCAPE_QUERY =
  '(min-width: 1024px), (min-width: 768px) and (orientation: landscape)';

function readMatch(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia(LANDSCAPE_QUERY).matches;
}

/**
 * True for desktop viewports (>= 1024px) and landscape tablets (>= 768px in landscape).
 * Keeps React interaction logic and CSS layout breakpoints strictly synchronized.
 */
export function useIsLandscapeWorkspace(): boolean {
  const [isLandscape, setIsLandscape] = useState<boolean>(readMatch);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mql = window.matchMedia(LANDSCAPE_QUERY);
    const update = () => setIsLandscape(mql.matches);
    update();
    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', update);
      return () => mql.removeEventListener('change', update);
    }
    mql.addListener(update);
    return () => mql.removeListener(update);
  }, []);

  return isLandscape;
}
