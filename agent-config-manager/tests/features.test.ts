import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { flattenSchema, isInternalKey, searchSettings, searchValues, withLabels } from '../src/lib/flatten.ts';
import { copyName, getAt, parseLoose, renameKey, setAt } from '../src/lib/jsonc.ts';
import { buildRule, MAP_PRESETS } from '../src/lib/presets.ts';
import { mismatch, schemaAt, widgetFor, type Schema } from '../src/lib/schema.ts';

const load = (f: string) => JSON.parse(readFileSync(new URL(`../schemas/${f}`, import.meta.url), 'utf8')) as Schema;
const claude = load('claude-settings.schema.json');
const omo = load('omo.schema.json');
const piModels = load('pi-models.schema.json');

test('flattenSchema lists nested settings and documented env variables', () => {
  const entries = flattenSchema(claude);
  const keys = new Set(entries.map((e) => e.key));
  assert.ok(keys.has('model'));
  assert.ok(keys.has('permissions.defaultMode'));
  assert.ok(keys.has('sandbox.network.allowedDomains') || keys.has('sandbox.enabled'));
  assert.ok([...keys].some((k) => k.startsWith('env.ANTHROPIC_')));
  // The 1 MB omo schema stays bounded.
  const o = flattenSchema(omo);
  assert.ok(o.length > 50 && o.length <= 5000);
});

test('searchSettings ranks key matches first and handles Korean-free multi-word queries', () => {
  const entries = flattenSchema(claude);
  assert.equal(searchSettings(entries, 'defaultmode')[0].key, 'permissions.defaultMode');
  assert.ok(searchSettings(entries, 'theme').some((e) => e.key === 'theme'));
  assert.equal(searchSettings(entries, 'zzzz-nothing').length, 0);
  assert.ok(searchSettings(entries, '').every((e) => e.path.length === 1));
});

test('renameKey keeps position, value and comments; refuses clashes', () => {
  const src = '{\n  // servers\n  "mcpServers": {\n    "a": { "command": "x" }, // first\n    "b": {}\n  }\n}\n';
  const out = renameKey(src, ['mcpServers'], 'a', 'alpha');
  assert.equal(out, src.replace('"a":', '"alpha":'));
  assert.deepEqual(getAt(parseLoose(out).value, ['mcpServers', 'alpha']), { command: 'x' });
  assert.throws(() => renameKey(src, ['mcpServers'], 'a', 'b'), /이미/);
  assert.throws(() => renameKey(src, ['mcpServers'], 'nope', 'z'));
  // Top-level keys too.
  assert.match(renameKey('{"x": 1}', [], 'x', 'y'), /"y": 1/);
});

test('copyName and duplicate via setAt', () => {
  assert.equal(copyName('srv', ['srv']), 'srv-copy');
  assert.equal(copyName('srv', ['srv', 'srv-copy']), 'srv-copy-2');
  const out = setAt('{"m": {"srv": {"command": "x"}}}', ['m', copyName('srv', ['srv'])], { command: 'x' });
  assert.deepEqual(Object.keys((parseLoose(out).value as { m: object }).m), ['srv', 'srv-copy']);
});

test('presets fit their schemas', () => {
  for (const p of MAP_PRESETS['pi-models:providers']) {
    const s = schemaAt(piModels, ['providers', p.key]);
    assert.equal(mismatch(widgetFor(s, piModels), p.value), null, p.key);
  }
  for (const p of MAP_PRESETS['omo:agents']) assert.equal(mismatch(widgetFor(schemaAt(omo, ['agents', p.key]), omo), p.value), null);
  for (const p of MAP_PRESETS['omo:categories']) assert.equal(mismatch(widgetFor(schemaAt(omo, ['categories', p.key]), omo), p.value), null);
  assert.ok(MAP_PRESETS['mcp:mcpServers'].every((p) => p.value.command !== undefined || p.value.url !== undefined));
});

test('buildRule formats Claude Code permission rules', () => {
  assert.equal(buildRule('Bash', 'npm run test *'), 'Bash(npm run test *)');
  assert.equal(buildRule('WebSearch', ''), 'WebSearch');
  assert.equal(buildRule('mcp__', 'github__create_issue'), 'mcp__github__create_issue');
  assert.equal(buildRule('mcp__', 'mcp__github'), 'mcp__github');
  assert.equal(buildRule('mcp__', ''), '');
});

test('searchSettings lists app-written internal keys after real settings', () => {
  const entries = flattenSchema(load('pi-settings.schema.json'));
  const top = searchSettings(entries, '');
  const firstInternal = top.findIndex((e) => isInternalKey(e));
  assert.ok(firstInternal > 0);
  assert.ok(top.slice(firstInternal).every((e) => isInternalKey(e)));
  assert.ok(!isInternalKey(top[0]));
});

test('searchSettings finds a key by its Korean label once labels are attached', () => {
  const entries = withLabels(flattenSchema(claude), [{ fields: [{ path: ['permissions', 'defaultMode'], label: '기본 권한 모드' }] }]);
  const hit = searchSettings(entries, '권한 모드');
  assert.equal(hit[0].key, 'permissions.defaultMode');
  assert.equal(hit[0].label, '기본 권한 모드');
  assert.equal(searchSettings(flattenSchema(claude), '권한 모드').length, 0);
});

import { briefValue, otherScopeValues, scopeFile, scopeName } from '../src/lib/scopes.ts';
import { planFromLegacy as planLegacyForScopes } from '../src/lib/migrate.ts';

test('otherScopeValues shows short values, hides secrets and expands no structures', () => {
  const user = scopeFile('claude.user.settings', '사용자', '{ // c\n "model": "opus", "env": {"A": "1"}, "apiKeyHelper": "x" }');
  const local = scopeFile('claude.project.local', '로컬', '{"model": "a-very-long-model-name-that-gets-cut-off"}');
  const broken = scopeFile('x', '깨짐', '{ "model": ');
  assert.equal(broken, null);
  assert.equal(scopeFile('y', '없음', null), null);
  const others = [user!, local!];
  const m = otherScopeValues(['model'], others);
  assert.deepEqual(m.map((x) => x.name), ['사용자', '로컬']);
  assert.equal(m[0].text, 'opus');
  assert.ok(m[1].text.endsWith('…') && m[1].text.length <= 24);
  assert.equal(otherScopeValues(['env'], others)[0].text, '항목 1개');
  assert.equal(briefValue(['apiKeyHelper'], 'secret-value'), '설정됨');
  assert.deepEqual(otherScopeValues(['nothing'], others), []);
  assert.equal(scopeName({ id: 'claude.project.local', scope: 'project' }), '로컬');
  assert.equal(scopeName({ id: 'claude.managed.settings', scope: 'managed' }), '관리형');
});

test('planFromLegacy warns that agent names are copied unchanged', () => {
  const p = planLegacyForScopes({ disabled_agents: ['metis'] }, { includeAgents: false });
  assert.ok(p.notes.some((n) => n.includes('에이전트 이름')));
  assert.equal(planLegacyForScopes({ disabled_hooks: ['x'] }, { includeAgents: false }).notes.length, 0);
});

test('searchValues finds map entries and current values, and never leaks secrets', () => {
  const v = { agents: { oracle: { model: 'openai/gpt-5.2' } }, env: { API_KEY: 'sk-supersecret' }, apiToken: 'tok-abc123', model: 'opus' };
  assert.deepEqual(searchValues(v, 'oracle').map((h) => h.key), ['agents.oracle']);
  assert.equal(searchValues(v, 'gpt-5.2')[0].key, 'agents.oracle.model');
  assert.equal(searchValues(v, 'gpt-5.2')[0].by, 'value');
  assert.equal(searchValues(v, 'opus')[0].key, 'model');
  // secret values are neither matched nor shown
  assert.deepEqual(searchValues(v, 'supersecret'), []);
  assert.deepEqual(searchValues(v, 'tok-abc'), []);
  const byName = searchValues(v, 'apitoken');
  assert.equal(byName[0].preview, '설정됨');
  assert.deepEqual(searchValues(v, ''), []);
  assert.deepEqual(searchValues(null, 'x'), []);
});

test('searchValues masks values under secret ancestors and env/headers', () => {
  const v = { secrets: { foo: 'hunter2' }, headers: { 'X-Custom': 'Bearer abc' }, env: { DATABASE_URL: 'postgres://u:pw@h/db' }, mcp: { s: { env: { URL: 'https://x:pw@h' } } } };
  for (const q of ['hunter2', 'bearer abc', 'postgres', 'pw@h']) assert.deepEqual(searchValues(v, q), [], q);
  assert.equal(searchValues(v, 'database_url')[0].preview, '설정됨');
  assert.equal(searchValues(v, 'foo')[0].preview, '설정됨');
}); 
