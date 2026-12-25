import assert from 'node:assert/strict';
import { test } from 'node:test';

import { moveActive, nextFocusIndex } from '../src/lib/focus.ts';

test('nextFocusIndex wraps in both directions and starts at the ends when focus is outside', () => {
  assert.equal(nextFocusIndex(0, 3, false), 1);
  assert.equal(nextFocusIndex(2, 3, false), 0);
  assert.equal(nextFocusIndex(0, 3, true), 2);
  assert.equal(nextFocusIndex(-1, 3, false), 0);
  assert.equal(nextFocusIndex(-1, 3, true), 2);
  assert.equal(nextFocusIndex(0, 0, false), -1);
});

test('moveActive clamps to the result list', () => {
  assert.equal(moveActive(0, 5, -1), 0);
  assert.equal(moveActive(4, 5, 1), 4);
  assert.equal(moveActive(1, 5, 1), 2);
  assert.equal(moveActive(0, 0, 1), 0);
});
