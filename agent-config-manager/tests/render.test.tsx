// Renders every top-level setting of every vendored schema (empty, and with a real-looking file) to
// catch crashes in the form renderer without a browser.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { renderToString } from 'react-dom/server';

import { Field, type FieldCtx } from '../src/components/Field.tsx';
import { CURATED } from '../src/lib/curated.ts';
import { getAt } from '../src/lib/jsonc.ts';
import { resolve, schemaAt, type Schema } from '../src/lib/schema.ts';

const load = (f: string) => JSON.parse(readFileSync(new URL(`../schemas/${f}`, import.meta.url), 'utf8')) as Schema;
const SCHEMAS: [string, Schema][] = [
  ['claude-settings', load('claude-settings.schema.json')],
  ['pi-settings', load('pi-settings.schema.json')],
  ['pi-models', load('pi-models.schema.json')],
  ['omo', load('omo.schema.json')],
  ['omoc', load('oh-my-opencode.schema.json')],
];

const SAMPLE: Record<string, unknown> = {
  'claude-settings': {
    model: 'opus',
    theme: 'custom:mine',
    permissions: { defaultMode: 'acceptEdits', allow: ['Bash(npm test *)'], deny: ['Read(./.env)'] },
    env: { ANTHROPIC_API_KEY: 'sk-secret', FOO: 'bar' },
    statusLine: { type: 'command', command: 'echo hi' },
    enabledPlugins: { 'x@y': true },
    unknownFutureKey: { a: 1 },
  },
  'pi-settings': { defaultProvider: 'anthropic', defaultThinkingLevel: 'high', compaction: { enabled: true }, quietStartup: 'header' },
  'pi-models': { providers: { ollama: { baseUrl: 'http://localhost:11434/v1', api: 'openai-completions', apiKey: 'ollama', models: [{ id: 'qwen' }] } } },
  omoc: {
    agents: { sisyphus: { model: 'anthropic/claude-opus-4-5', temperature: 0.3 }, oracle: { model: 'openai/gpt-5.2', reasoningEffort: 'high', disable: true } },
    categories: { quick: { model: 'anthropic/claude-haiku-4-5' }, mine: { model: 'x/y' } },
    disabled_hooks: ['comment-checker', 'not-a-real-hook'],
    disabled_mcps: ['websearch'],
    claude_code: { hooks: true },
    omo_agent: { disabled: false },
  },
  omo: {
    agents: { oracle: { model: 'openai/gpt-6.3-astra', reasoning: 'high' } },
    categories: { quick: { model: 'x', models: ['a', { model: 'b' }] } },
    disabled_skills: ['playwright'],
    '[opencode]': { disabled_hooks: ['think-mode'], runtime_fallback: true },
    profiles: { work: { agents: {} } },
  },
};

for (const [id, root] of SCHEMAS) {
  test(`renders every top-level field of ${id}`, () => {
    const ctx: FieldCtx = { root, schemaId: id, readonly: false, onSet: () => {}, onBatch: () => {}, onRename: () => {} };
    const props = resolve(root, root).properties ?? {};
    let html = 0;
    for (const value of [{}, SAMPLE[id]]) {
      for (const k of Object.keys(props)) {
        const out = renderToString(<Field ctx={ctx} schema={props[k]} path={[k]} value={getAt(value, [k])} />);
        html += out.length;
      }
      for (const g of CURATED[id as keyof typeof CURATED] ?? []) {
        for (const f of g.fields) {
          renderToString(<Field ctx={ctx} schema={schemaAt(root, f.path)} path={f.path} value={getAt(value, f.path)} label={f.label} />);
        }
      }
    }
    assert.ok(html > 1000);
  });
}

test('secrets render as password inputs, enums as selects', () => {
  const [, root] = SCHEMAS[0];
  const ctx: FieldCtx = { root, schemaId: 'claude-settings', readonly: false, onSet: () => {}, onBatch: () => {}, onRename: () => {} };
  const env = renderToString(<Field ctx={ctx} schema={schemaAt(root, ['env'])} path={['env']} value={{ ANTHROPIC_API_KEY: 'sk-secret' }} />);
  assert.match(env, /type="password"/);
  const mode = renderToString(<Field ctx={ctx} schema={schemaAt(root, ['permissions', 'defaultMode'])} path={['permissions', 'defaultMode']} value="plan" />);
  assert.match(mode, /<select/);
  assert.match(mode, /acceptEdits/);
});

test('permission lists get the rule builder; maps get rename/duplicate and templates', () => {
  const [, claude] = SCHEMAS[0];
  const ctx: FieldCtx = { root: claude, schemaId: 'claude-settings', readonly: false, onSet: () => {}, onBatch: () => {}, onRename: () => {} };
  const allow = renderToString(<Field ctx={ctx} schema={schemaAt(claude, ['permissions', 'allow'])} path={['permissions', 'allow']} value={['Bash(ls)']} />);
  assert.match(allow, /규칙 추가/);
  const env = renderToString(<Field ctx={ctx} schema={schemaAt(claude, ['env'])} path={['env']} value={{ FOO: '1' }} />);
  assert.match(env, /이름 바꾸기/);
  assert.match(env, /복제/);

  const [, piModels] = SCHEMAS[2];
  const pctx: FieldCtx = { ...ctx, root: piModels, schemaId: 'pi-models' };
  const providers = renderToString(<Field ctx={pctx} schema={schemaAt(piModels, ['providers'])} path={['providers']} value={{}} />);
  assert.match(providers, /템플릿으로 추가/);
  assert.match(providers, /Ollama/);
});

test('read-only files show no add/delete controls', () => {
  const [, claude] = SCHEMAS[0];
  const ctx: FieldCtx = { root: claude, schemaId: 'claude-settings', readonly: true, onSet: () => {}, onBatch: () => {}, onRename: () => {} };
  const out = renderToString(<Field ctx={ctx} schema={schemaAt(claude, ['env'])} path={['env']} value={{ FOO: '1' }} />);
  assert.doesNotMatch(out, /이름 바꾸기|삭제|추가/);
});

test('oh-my-opencode: agents render as a table, long off-lists as chips', () => {
  const root = load('oh-my-opencode.schema.json');
  const ctx: FieldCtx = { root, schemaId: 'omoc', readonly: false, onSet: () => {}, onBatch: () => {}, onRename: () => {}, models: ['openai/gpt-5.2'] };
  const value = SAMPLE.omoc as Record<string, unknown>;
  const agents = renderToString(<Field ctx={ctx} schema={schemaAt(root, ['agents'])} path={['agents']} value={value.agents} />);
  assert.match(agents, /class="agent-table"/);
  assert.match(agents, /메인 오케스트레이터/); // Korean role of sisyphus
  assert.match(agents, /에이전트별 모델/); // Korean key label
  assert.match(agents, /tr class="set off/); // oracle is disabled
  assert.match(agents, /value="high"/);
  const hooks = renderToString(<Field ctx={ctx} schema={schemaAt(root, ['disabled_hooks'])} path={['disabled_hooks']} value={value.disabled_hooks} />);
  assert.match(hooks, /2개 꺼짐/);
  assert.match(hooks, /목록에서 고르기/);
  assert.match(hooks, /not-a-real-hook/);
  assert.doesNotMatch(hooks, /type="checkbox"/); // the 57-item list stays folded
});
