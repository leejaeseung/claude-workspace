import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseLoose } from '../src/lib/jsonc.ts';
import { mergeIntoOmo, OMO_SCHEMA_URL, planFromLegacy } from '../src/lib/migrate.ts';

const legacy = {
  $schema: 'https://example.com/oh-my-opencode.schema.json',
  _migrations: ['x'],
  agents: { oracle: { model: 'openai/gpt-5.2' } },
  categories: { quick: { model: 'anthropic/claude-haiku-4-5' } },
  disabled_hooks: ['comment-checker'],
  claude_code: { hooks: true },
  omo_agent: { disabled: false },
  task: { allowedProviders: [' openai ', 'anthropic'], maxDepth: 3 },
  made_up_key: 1,
};

test('plan follows upstream: importable keys, omo_agent rename, task.allowedProviders only', () => {
  const p = planFromLegacy(legacy, { includeAgents: false });
  assert.deepEqual(Object.keys(p.block).sort(), ['claude_code', 'disabled_hooks', 'sisyphus_agent', 'task']);
  assert.deepEqual(p.block.sisyphus_agent, { disabled: false });
  assert.deepEqual(p.block.task, { allowedProviders: ['openai', 'anthropic'] });
  assert.deepEqual(p.notImported, ['agents', 'categories', 'made_up_key', 'task.maxDepth']);
  assert.equal(p.notes.length, 1);
});

test('plan can carry agents and categories', () => {
  const p = planFromLegacy(legacy, { includeAgents: true });
  assert.deepEqual(p.block.agents, legacy.agents);
  assert.deepEqual(p.block.categories, legacy.categories);
  assert.deepEqual(p.notImported, ['made_up_key', 'task.maxDepth']);
});

test('a malformed task.allowedProviders fails closed to []', () => {
  const p = planFromLegacy({ task: { allowedProviders: 'openai' } }, { includeAgents: true });
  assert.deepEqual(p.block.task, { allowedProviders: [] });
});

test('merge into a missing omo.jsonc creates it with $schema and [opencode]', () => {
  const { block } = planFromLegacy(legacy, { includeAgents: true });
  const r = mergeIntoOmo('', block);
  const v = parseLoose(r.text).value as Record<string, Record<string, unknown>>;
  assert.equal(v.$schema as unknown, OMO_SCHEMA_URL);
  assert.deepEqual(v['[opencode]'].agents, legacy.agents);
  assert.deepEqual(v['[opencode]'].disabled_hooks, ['comment-checker']);
  assert.equal(r.kept.length, 0);
});

test('merge never overwrites values already in omo.jsonc and keeps its comments', () => {
  const omo = `{
  // my 5.x settings
  "[opencode]": {
    "agents": { "oracle": { "model": "anthropic/claude-opus-5" } },
    "disabled_hooks": ["comment-checker"] // already there
  },
  "telemetry": { "enabled": false }
}
`;
  const { block } = planFromLegacy(legacy, { includeAgents: true });
  const r = mergeIntoOmo(omo, block);
  const v = parseLoose(r.text).value as Record<string, Record<string, Record<string, unknown>>>;
  assert.deepEqual(v['[opencode]'].agents.oracle, { model: 'anthropic/claude-opus-5' }); // kept
  assert.deepEqual(v['[opencode]'].categories, legacy.categories); // added
  assert.deepEqual(r.kept.map((k) => k.path.join('.')), ['[opencode].agents.oracle.model']);
  assert.deepEqual(r.same.map((k) => k.join('.')), ['[opencode].disabled_hooks']);
  assert.match(r.text, /\/\/ my 5\.x settings/);
  assert.match(r.text, /\/\/ already there/);
  assert.ok((v as Record<string, unknown>).telemetry);
});

test('plan lists agent names the app does not know or that differ in [native]', () => {
  const p = planFromLegacy({ agents: { metis: {}, oracle: {}, zzz: {} }, disabled_agents: ['momus', 'qqq'] }, { includeAgents: true });
  const text = p.notes.join('\n');
  assert.match(text, /없는 에이전트: qqq, zzz/);
  assert.match(text, /이름이 다른 에이전트: metis→plan-consultant, momus→plan-reviewer/);
  assert.doesNotMatch(text, /oracle/);
});
