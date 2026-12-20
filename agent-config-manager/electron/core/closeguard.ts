// Decides whether closing the window must ask first. Kept pure so it can be tested without Electron.
export interface CloseState {
  dirty: boolean;
  /** The user already chose "close without saving" for this close attempt. */
  forced: boolean;
  /** A confirmation dialog is already open (a second close request must not stack another). */
  asking: boolean;
}

export type CloseAction = 'close' | 'ask' | 'block';

export function closeAction(s: CloseState): CloseAction {
  if (s.forced || !s.dirty) return 'close';
  return s.asking ? 'block' : 'ask';
}
