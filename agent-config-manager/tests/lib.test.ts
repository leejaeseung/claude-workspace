import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { getAt, isSecretKey, lineDiff, parseLoose, setAt } from '../src/lib/jsonc.ts';
import { mismatch, schemaAt, widgetFor, type Schema } from '../src/lib/schema.ts';

const load = (f: string) => JSON.parse(readFileSync(new URL(`../schemas/${f}`, import.meta.url), 'utf8')) as Schema;
const claude = load('claude-settings.schema.json');
const omo = load('omo.schema.json');
const piSettings = load('pi-settings.schema.json');
const piModels = load('pi-models.schema.json');
const w = (root: Schema, path: string) => widgetFor(schemaAt(root, path.split('.')), root);

test('setAt keeps comments, unknown keys and indentation', () => {
  const src = '{\n    // my default\n    "model": "opus",\n    "futureKey": { "x": 1 }\n}\n';
  const out = setAt(src, ['permissions', 'defaultMode'], 'plan');
  assert.match(out, /\/\/ my default/);
  assert.deepEqual(getAt(parseLoose(out).value, ['futureKey']), { x: 1 });
  assert.match(out, /"model": "opus",\n/);
  assert.match(out, /\n {8}"defaultMode": "plan"/);
  assert.deepEqual(getAt(parseLoose(out).value, ['permissions', 'defaultMode']), 'plan');

  // Removing a key drops only that key; a comment above another key stays.
  const removed = setAt(out, ['futureKey'], undefined);
  assert.equal(getAt(parseLoose(removed).value, ['futureKey']), undefined);
  assert.match(removed, /\/\/ my default\n {4}"model": "opus"/);
});

test('setAt works on an empty / new file', () => {
  const out = setAt('', ['env', 'FOO'], 'bar');
  assert.deepEqual(parseLoose(out).value, { env: { FOO: 'bar' } });
});

test('widgets from the real Claude Code schema', () => {
  assert.equal(w(claude, 'permissions.defaultMode').kind, 'enum');
  const theme = w(claude, 'theme');
  assert.ok(theme.kind === 'enum' && theme.allowCustom && theme.options.includes('dark'));
  assert.equal(w(claude, 'permissions.allow').kind, 'list');
  assert.equal(w(claude, 'env').kind, 'map');
  assert.equal(w(claude, 'alwaysThinkingEnabled').kind, 'boolean');
  assert.equal(w(claude, 'cleanupPeriodDays').kind, 'number');
  assert.equal(w(claude, 'statusLine').kind, 'object');
});

test('widgets from the omo and pi schemas', () => {
  assert.equal(w(omo, 'agents').kind, 'map');
  assert.equal(w(omo, 'categories').kind, 'map');
  assert.equal(w(omo, 'disabled_skills').kind, 'list');
  assert.equal(widgetFor(schemaAt(omo, ['agents', 'oracle', 'model']), omo).kind, 'string');
  assert.equal(w(piSettings, 'defaultThinkingLevel').kind, 'enum');
  assert.equal(w(piModels, 'providers').kind, 'map');
  const models = widgetFor(schemaAt(piModels, ['providers', 'ollama', 'models']), piModels);
  assert.equal(models.kind, 'objectList');
});

test('mismatch warns but tolerates custom enum strings when allowed', () => {
  assert.equal(mismatch({ kind: 'enum', options: ['a'], allowCustom: true }, 'custom:x'), null);
  assert.ok(mismatch({ kind: 'enum', options: ['a'], allowCustom: false }, 'b'));
  assert.ok(mismatch({ kind: 'number', integer: true, min: 1 }, 0));
});

test('lineDiff and secret detection', () => {
  const d = lineDiff('a\nb\nc', 'a\nB\nc');
  assert.deepEqual(d.map((x) => x.type + x.line), [' a', '-b', '+B', ' c']);
  assert.ok(isSecretKey('apiKey'));
  assert.ok(isSecretKey('ANTHROPIC_API_KEY', ['env', 'ANTHROPIC_API_KEY']));
  assert.ok(!isSecretKey('model'));
});

import { modelHint } from '../src/lib/models.ts';

test('modelHint warns softly about odd model ids', () => {
  const known = ['anthropic/claude-opus-4-5', 'openai/gpt-5'];
  assert.equal(modelHint('', known), null);
  assert.equal(modelHint('anthropic/claude-opus-4-5', known), null);
  assert.match(modelHint('claude-opus', known)!, /provider\/model/);
  assert.match(modelHint('anthropic/claude-opsu-4-5', known)!, /claude-opus-4-5/);
  assert.match(modelHint('openai/gpt 5', known)!, /공백/);
  assert.equal(modelHint('google/gemini-3-pro', known), null);
  assert.equal(modelHint('openai/gpt-5.1', known), null);
});

import { offListFor } from '../src/lib/omoc.ts';

test('offListFor: omo.jsonc shared base and [native] list 5.x agents, [opencode] and omoc list 4.x agents', () => {
  assert.ok(offListFor('omo', ['disabled_agents'])?.includes('plan-consultant'));
  assert.ok(offListFor('omo', ['[native]', 'disabled_agents'])?.includes('plan-reviewer'));
  assert.ok(!offListFor('omo', ['disabled_agents'])?.includes('metis'));
  assert.ok(offListFor('omo', ['[opencode]', 'disabled_agents'])?.includes('metis'));
  assert.ok(offListFor('omoc', ['disabled_agents'])?.includes('momus'));
  assert.ok(offListFor('omo', ['disabled_hooks'])?.length);
  assert.equal(offListFor('claude', ['disabled_agents']), undefined);
});

import { closeAction } from '../electron/core/closeguard.ts';
import { backupLabel, backupTime } from '../src/lib/backups.ts';

test('closeAction: clean or forced closes, dirty asks once', () => {
  assert.equal(closeAction({ dirty: false, forced: false, asking: false }), 'close');
  assert.equal(closeAction({ dirty: true, forced: true, asking: false }), 'close');
  assert.equal(closeAction({ dirty: true, forced: false, asking: false }), 'ask');
  assert.equal(closeAction({ dirty: true, forced: false, asking: true }), 'block');
});

test('backupTime: parses the UTC stamp in backup names, falls back to the raw name', () => {
  assert.equal(backupTime('2026-12-20T09-34-12-345Z-oh-my-opencode.json')?.toISOString(), '2026-12-20T09:34:12.345Z');
  assert.equal(backupLabel('weird-name.json'), 'weird-name.json');
  assert.match(backupLabel('2026-12-20T09-34-12-345Z-a.json'), /^2026-12-20 \d\d:34$|^2026-12-2[01] \d\d:\d\d$/);
});

test('projectcheck: status line and new-file notice wording', async () => {
  const { projectStatusLine, newFileNotice } = await import('../src/lib/projectcheck.ts');
  assert.equal(projectStatusLine({ exists: false, writable: false, folders: [] }).bad, true);
  assert.equal(projectStatusLine({ exists: true, writable: false, folders: [] }).bad, true);
  assert.match(projectStatusLine({ exists: true, writable: true, folders: ['.git', '.claude'] }).text, /\.git \.claude/);
  assert.match(newFileNotice({ scope: 'project', label: '', id: 'claude.project.settings' }, '~/p/.claude/settings.json'), /팀과 공유/);
  assert.match(newFileNotice({ scope: 'project', label: '', id: 'claude.project.local' }, '~/p/x'), /\.gitignore/);
  assert.doesNotMatch(newFileNotice({ scope: 'user', label: '', id: 'claude.user.settings' }, '~/x'), /팀/);
});

import { modelCheck } from '../src/lib/models.ts';

test('modelCheck offers a suggestion only for near-miss ids from the same file', () => {
  const known = ['google/gemini-3-pro', 'openai/gpt-5.1'];
  const c = modelCheck('google/gemini-3-prp', known);
  assert.equal(c?.label, '오타 의심');
  assert.equal(c?.suggestion, 'google/gemini-3-pro');
  assert.equal(modelCheck('gemini', known)?.suggestion, undefined);
  assert.equal(modelCheck('openai/gpt-5.2', known), null);
});

import { rowsWithModel } from '../src/lib/models.ts';

test('rowsWithModel matches the exact model only', () => {
  const e = { a: { model: 'x/y' }, b: { model: 'x/y2' }, c: {}, d: 'x/y' };
  assert.deepEqual(rowsWithModel(e, 'x/y'), ['a']);
});

import { setAt as setAtBatch } from '../src/lib/jsonc.ts';

test('chained setAt edits (bulk model replace) keep comments', () => {
  const src = '{\n  // main agent\n  "agents": { "a": { "model": "x/y" }, // keep\n    "b": { "model": "x/y" } }\n}\n';
  const out = [['agents', 'a', 'model'], ['agents', 'b', 'model']].reduce((t, p) => setAtBatch(t, p, 'x/z'), src);
  assert.ok(out.includes('// main agent') && out.includes('// keep'));
  assert.equal((out.match(/x\/z/g) ?? []).length, 2);
});

import { fallbackCount, fallbackList, fallbackValue } from '../src/lib/models.ts';

test('fallback helpers handle string, list and object shapes', () => {
  assert.deepEqual(fallbackList(undefined), []);
  assert.deepEqual(fallbackList('a/b'), ['a/b']);
  assert.deepEqual(fallbackList(['a/b', 'c/d']), ['a/b', 'c/d']);
  assert.equal(fallbackList(['a/b', { model: 'c/d' }]), null);
  assert.equal(fallbackCount('a/b'), 1);
  assert.equal(fallbackCount([{ model: 'x' }, 'y']), 2);
  assert.equal(fallbackCount(undefined), 0);
  assert.equal(fallbackValue([' ', '']), undefined);
  assert.deepEqual(fallbackValue([' a/b ', 'c/d']), ['a/b', 'c/d']);
});

test('diagnose: unknown keys are hedged, free-form map entries are not flagged, model typos reuse modelCheck, no values leak', async () => {
  const { diagnose } = await import('../src/lib/diagnose.ts');
  const root = {
    type: 'object',
    properties: {
      a: { type: 'string' },
      agents: { type: 'object', additionalProperties: { type: 'object', properties: { model: { type: 'string' }, temperature: { type: 'number' } } } },
    },
  };
  const value = { a: 'x', zzz: 'sk-secret-1234', agents: { mine: { model: 'anthropic/claude-opus-4-5', bogus: 1 }, oracle: { model: 'anthropic/claude-opus-4-6' }, other: { model: 'anthropic/claude-opus-4-5' } } };
  const issues = diagnose(value, root, ['anthropic/claude-opus-4-5']);
  assert.ok(!issues.some((i) => i.kind === 'model'), 'ids that appear in the file are fine');
  const typo = diagnose({ agents: { x: { model: 'anthropic/claude-opus-4-5' }, y: { model: 'anthropic/claude-opuss-4-5' } } }, root, ['anthropic/claude-opus-4-5', 'anthropic/claude-opuss-4-5']);
  assert.ok(typo.some((i) => i.kind === 'model' && i.label === 'agents.y.model'));
  const keys = issues.map((i) => i.label);
  assert.ok(keys.includes('zzz'));
  assert.ok(keys.includes('agents.mine.bogus'));
  assert.ok(!keys.includes('agents.mine'), 'user-defined agent names are allowed by additionalProperties');
  assert.ok(issues.find((i) => i.label === 'zzz')!.message.includes('허용할 수도'));
  assert.ok(!JSON.stringify(issues).includes('sk-secret'));
  assert.deepEqual(diagnose('x', root), []);
  assert.deepEqual(diagnose({ a: 1 }, null), []);
});
