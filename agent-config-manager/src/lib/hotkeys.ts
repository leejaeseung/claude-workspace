// Pure decision for the global keyboard shortcuts, so the safety rules are unit-testable.
export type HotkeyAction = 'add' | 'review' | 'undo' | 'redo' | 'none';

export interface HotkeyState {
  key: string;
  shift: boolean;
  mod: boolean; // Cmd (macOS) or Ctrl
  repeat: boolean;
  inTextField: boolean; // focus is in an <input>/<textarea>: those keep their own undo
  modalOpen: boolean; // palette, diff review or migrate dialog is open
  canAdd: boolean;
  dirty: boolean;
  readonly: boolean;
  saving: boolean;
}

export function hotkeyAction(s: HotkeyState): HotkeyAction {
  if (!s.mod || s.modalOpen) return 'none';
  const k = s.key.toLowerCase();
  if (k === 'k') return s.canAdd ? 'add' : 'none';
  // Save only opens the diff review (never writes), and works while typing.
  if (k === 's') return !s.repeat && !s.saving && !s.readonly && s.dirty ? 'review' : 'none';
  if (s.inTextField) return 'none';
  if (k === 'z') return s.shift ? 'redo' : 'undo';
  if (k === 'y') return 'redo';
  return 'none';
}
