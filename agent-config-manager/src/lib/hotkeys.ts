// Pure decision for the global keyboard shortcuts, so the safety rules are unit-testable.
export type HotkeyAction = 'add' | 'review' | 'undo' | 'redo' | 'tab1' | 'tab2' | 'tab3' | 'none';

export interface HotkeyState {
  key: string;
  shift: boolean;
  mod: boolean; // Cmd (macOS) or Ctrl
  repeat: boolean;
  inTextField: boolean; // focus is in an <input>/<textarea>: those keep their own undo
  modalOpen: boolean; // palette, diff review or migrate dialog is open
  canAdd: boolean;
  canTabs?: boolean; // the main/all/raw tab bar is shown
  dirty: boolean;
  readonly: boolean;
  saving: boolean;
}

export function hotkeyAction(s: HotkeyState): HotkeyAction {
  if (!s.mod || s.modalOpen) return 'none';
  const k = s.key.toLowerCase();
  // ⌘/Ctrl+1/2/3 pick the 1st/2nd/3rd tab of the current view (harmless while typing).
  if (k === '1' || k === '2' || k === '3') return s.canTabs && !s.shift ? (`tab${k}` as HotkeyAction) : 'none';
  if (k === 'k') return s.canAdd ? 'add' : 'none';
  // Save only opens the diff review (never writes), and works while typing.
  if (k === 's') return !s.repeat && !s.saving && !s.readonly && s.dirty ? 'review' : 'none';
  if (s.inTextField) return 'none';
  if (k === 'z') return s.shift ? 'redo' : 'undo';
  if (k === 'y') return 'redo';
  return 'none';
}

// True while any dialog is shown: every dialog TargetView renders must be listed here, or global shortcuts act behind it.
export function anyModalOpen(s: { reviewing: boolean; adding: boolean; migrating: boolean; comparing: boolean; conflictCmp: boolean }): boolean {
  return s.reviewing || s.adding || s.migrating || s.comparing || s.conflictCmp;
}

type Platform = string;
const platformName = (): Platform => (typeof navigator === 'undefined' ? '' : navigator.platform);

// Label of the modifier key for the current platform (tooltips and dialogs).
export function modKey(platform: Platform = platformName()): string {
  return platform.startsWith('Mac') ? '⌘' : 'Ctrl+';
}

// Label of a ⌘/Ctrl shortcut, e.g. shortcutLabel('K') → "⌘K" or "Ctrl+K".
export function shortcutLabel(key: string, platform: Platform = platformName()): string {
  return `${modKey(platform)}${key}`;
}

// Label of the undo shortcut for the current platform (tooltips and dialogs).
export function undoKey(platform: Platform = platformName()): string {
  return shortcutLabel('Z', platform);
}

// Next tab index for ←/→/Home/End on a tab bar (wraps around); null when the key is not handled.
export function nextTabIndex(key: string, current: number, count: number): number | null {
  if (count <= 0) return null;
  if (key === 'ArrowRight') return (current + 1) % count;
  if (key === 'ArrowLeft') return (current - 1 + count) % count;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
}
