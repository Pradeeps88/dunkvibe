'use client';
import { useEffect } from 'react';

let locks = 0;

/** Locks page scroll while an overlay is open. Counts nested overlays; uses standard CSS only. */
export function useScrollLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const root = document.documentElement;
    if (locks++ === 0) {
      root.style.setProperty('--sbw', `${window.innerWidth - root.clientWidth}px`);
      root.classList.add('scroll-locked');
    }
    return () => {
      if (--locks === 0) {
        root.classList.remove('scroll-locked');
        root.style.removeProperty('--sbw');
      }
    };
  }, [active]);
}
