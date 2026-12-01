import React from 'react';

let bodyScrollLockCount = 0;

function lockBodyScroll(): void {
  bodyScrollLockCount += 1;
  if (bodyScrollLockCount === 1) {
    document.body.style.overflow = 'hidden';
  }
}

function unlockBodyScroll(): void {
  bodyScrollLockCount = Math.max(0, bodyScrollLockCount - 1);
  if (bodyScrollLockCount === 0) {
    document.body.style.overflow = '';
  }
}

/**
 * Deterministic mount/unmount presence hook for Drawers & Modals.
 * Eliminates AnimatePresence exit hangs when children contain motion elements,
 * while guaranteeing immediate pointer-events pass-through and ref-counted scroll lock.
 */
export function useOverlayPresence(
  open: boolean,
  exitDurationMs: number,
  onClose: () => void
): boolean {
  const [shouldRender, setShouldRender] = React.useState(open);
  const onCloseRef = React.useRef(onClose);
  onCloseRef.current = onClose;

  React.useEffect(() => {
    if (open) {
      setShouldRender(true);
      return;
    }
    const timer = window.setTimeout(() => {
      setShouldRender(false);
    }, exitDurationMs);
    return () => window.clearTimeout(timer);
  }, [open, exitDurationMs]);

  React.useEffect(() => {
    if (!open) return;
    lockBodyScroll();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      unlockBodyScroll();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return shouldRender;
}
