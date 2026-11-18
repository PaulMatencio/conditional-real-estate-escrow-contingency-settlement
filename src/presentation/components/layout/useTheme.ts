'use client';
import { useEffect, useState } from 'react';

const EVENT = 'themechange';

/**
 * Light/dark theme. The sidebar and the mobile drawer can both be mounted, so a change is broadcast and every
 * instance follows it.
 */
export function useTheme() {
  const [light, setLight] = useState(false);
  useEffect(() => {
    try {
      const saved = localStorage.getItem('theme');
      const next = saved ? saved === 'light' : window.matchMedia('(prefers-color-scheme: light)').matches;
      setLight(next);
      document.documentElement.classList.toggle('light', next);
    } catch {
      /* storage blocked */
    }
    const sync = () => setLight(document.documentElement.classList.contains('light'));
    window.addEventListener(EVENT, sync);
    return () => window.removeEventListener(EVENT, sync);
  }, []);
  return {
    light,
    toggle: () => {
      const next = !light;
      setLight(next);
      document.documentElement.classList.toggle('light', next);
      try {
        localStorage.setItem('theme', next ? 'light' : 'dark');
      } catch {
        /* storage blocked */
      }
      window.dispatchEvent(new Event(EVENT));
    }
  };
}
