import assert from 'node:assert/strict';
import { test } from 'node:test';

import { hotkeyAction, modKey, nextTabIndex, shortcutLabel, undoKey, type HotkeyState } from '../src/lib/hotkeys.ts';

const base: HotkeyState = { key: 's', shift: false, mod: true, repeat: false, inTextField: false, modalOpen: false, canAdd: true, dirty: true, readonly: false, saving: false };
const act = (o: Partial<HotkeyState>) => hotkeyAction({ ...base, ...o });

test('hotkeyAction: save shortcut only opens the review, also while typing', () => {
  assert.equal(act({}), 'review');
  assert.equal(act({ inTextField: true }), 'review');
  assert.equal(act({ dirty: false }), 'none');
  assert.equal(act({ readonly: true }), 'none');
  assert.equal(act({ saving: true }), 'none');
  assert.equal(act({ repeat: true }), 'none');
  assert.equal(act({ mod: false }), 'none');
});

test('hotkeyAction: no shortcut fires behind an open dialog', () => {
  for (const key of ['s', 'k', 'z', 'y']) assert.equal(act({ key, modalOpen: true }), 'none');
});

test('hotkeyAction: text fields keep their own undo, palette needs canAdd', () => {
  assert.equal(act({ key: 'z', inTextField: true }), 'none');
  assert.equal(act({ key: 'z' }), 'undo');
  assert.equal(act({ key: 'z', shift: true }), 'redo');
  assert.equal(act({ key: 'y' }), 'redo');
  assert.equal(act({ key: 'k', inTextField: true }), 'add');
  assert.equal(act({ key: 'k', canAdd: false }), 'none');
});

test('hotkeyAction: mod+1/2/3 switch tabs only when a tab bar exists and no dialog is open', () => {
  assert.equal(act({ key: '2', canTabs: true }), 'tab2');
  assert.equal(act({ key: '1', canTabs: true, inTextField: true }), 'tab1');
  assert.equal(act({ key: '3' }), 'none');
  assert.equal(act({ key: '3', canTabs: true, modalOpen: true }), 'none');
  assert.equal(act({ key: '1', canTabs: true, mod: false }), 'none');
});

test('undoKey: platform-specific label', () => {
  assert.equal(undoKey('MacIntel'), '⌘Z');
  assert.equal(undoKey('Linux x86_64'), 'Ctrl+Z');
  assert.equal(undoKey('Win32'), 'Ctrl+Z');
});

test('modKey/shortcutLabel: platform-specific labels', () => {
  assert.equal(modKey('MacIntel'), '⌘');
  assert.equal(modKey('Linux x86_64'), 'Ctrl+');
  assert.equal(shortcutLabel('K', 'MacIntel'), '⌘K');
  assert.equal(shortcutLabel('K', 'Win32'), 'Ctrl+K');
  assert.equal(undoKey('Win32'), 'Ctrl+Z');
});

test('nextTabIndex: arrows wrap, Home/End jump, other keys ignored', () => {
  assert.equal(nextTabIndex('ArrowRight', 0, 3), 1);
  assert.equal(nextTabIndex('ArrowRight', 2, 3), 0);
  assert.equal(nextTabIndex('ArrowLeft', 0, 3), 2);
  assert.equal(nextTabIndex('Home', 2, 3), 0);
  assert.equal(nextTabIndex('End', 0, 3), 2);
  assert.equal(nextTabIndex('Tab', 0, 3), null);
  assert.equal(nextTabIndex('ArrowRight', 0, 0), null);
});

test('anyModalOpen: every dialog counts, including the conflict compare', async () => {
  const { anyModalOpen } = await import('../src/lib/hotkeys.ts');
  const none = { reviewing: false, adding: false, migrating: false, comparing: false, conflictCmp: false };
  assert.equal(anyModalOpen(none), false);
  for (const k of Object.keys(none)) assert.equal(anyModalOpen({ ...none, [k]: true }), true, k);
});
