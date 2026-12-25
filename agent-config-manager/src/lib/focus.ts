// Focus helpers for modal dialogs. The index math is pure so it can be unit-tested without a DOM.

/** Next focus index when Tab / Shift+Tab is pressed inside a trapped dialog (wraps around). */
export function nextFocusIndex(current: number, count: number, backwards: boolean): number {
  if (count <= 0) return -1;
  if (current < 0) return backwards ? count - 1 : 0;
  return backwards ? (current - 1 + count) % count : (current + 1) % count;
}

/** Index of the option to highlight after an arrow key in a listbox (clamped, no wrap). */
export function moveActive(index: number, count: number, delta: 1 | -1): number {
  if (count <= 0) return 0;
  return Math.min(Math.max(index + delta, 0), count - 1);
}
