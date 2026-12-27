import assert from 'node:assert/strict';
import { test } from 'node:test';

import { hotkeyAction, undoKey, type HotkeyState } from '../src/lib/hotkeys.ts';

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
