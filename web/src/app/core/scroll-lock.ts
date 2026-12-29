let locks = 0;

/** Locks page scroll while an overlay is open (counts nested overlays; plain CSS, works in iOS Safari). Returns the unlock. */
export function lockScroll(): () => void {
  const root = document.documentElement;
  if (locks++ === 0) {
    root.style.setProperty('--sbw', `${window.innerWidth - root.clientWidth}px`);
    root.classList.add('scroll-locked');
  }
  let done = false;
  return () => {
    if (done) return;
    done = true;
    if (--locks === 0) { root.classList.remove('scroll-locked'); root.style.removeProperty('--sbw'); }
  };
}
