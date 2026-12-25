// Keeps keyboard focus inside a dialog, and gives it back to the opener when the dialog closes.
// A keydown trap (not `inert`) is used so the dialog may live anywhere in the tree.
import { useEffect, useRef, type RefObject } from 'react';

import { nextFocusIndex } from './focus';

const FOCUSABLE = 'button, input, textarea, select, a[href], [tabindex]';

function focusables(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (el) => !el.hasAttribute('disabled') && el.tabIndex >= 0 && el.getClientRects().length > 0,
  );
}

export function useModal(ref: RefObject<HTMLElement | null>) {
  // Captured during render, i.e. before the dialog's own autoFocus moves focus.
  const opener = useRef<Element | null>(typeof document === 'undefined' ? null : document.activeElement);
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    // Keep an initial focus the dialog chose itself (autoFocus / "cancel" button); otherwise take the first control.
    if (!root.contains(document.activeElement)) (focusables(root)[0] ?? root).focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || e.isComposing) return;
      const items = focusables(root);
      if (items.length === 0) return e.preventDefault();
      const next = nextFocusIndex(items.indexOf(document.activeElement as HTMLElement), items.length, e.shiftKey);
      e.preventDefault();
      items[next]?.focus();
    };
    // On window, so Tab stays trapped even when focus fell to <body> (e.g. a clicked diff or a just-disabled button).
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      const back = opener.current;
      // The opener may be gone or disabled by now (e.g. the save button after saving).
      if (back instanceof HTMLElement && back.isConnected && !back.hasAttribute('disabled')) back.focus();
    };
  }, [ref]);
}
