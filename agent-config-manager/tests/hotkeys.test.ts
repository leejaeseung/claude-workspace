import assert from 'node:assert/strict';
import { test } from 'node:test';

import { hotkeyAction, type HotkeyState } from '../src/lib/hotkeys.ts';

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
