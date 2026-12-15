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
    const ctx: FieldCtx = { root, schemaId: id, readonly: false, onSet: () => {} };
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
  const ctx: FieldCtx = { root, schemaId: 'claude-settings', readonly: false, onSet: () => {} };
  const env = renderToString(<Field ctx={ctx} schema={schemaAt(root, ['env'])} path={['env']} value={{ ANTHROPIC_API_KEY: 'sk-secret' }} />);
  assert.match(env, /type="password"/);
  const mode = renderToString(<Field ctx={ctx} schema={schemaAt(root, ['permissions', 'defaultMode'])} path={['permissions', 'defaultMode']} value="plan" />);
  assert.match(mode, /<select/);
  assert.match(mode, /acceptEdits/);
});
