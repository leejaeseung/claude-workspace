// oh-my-opencode (OpenCode plugin 4.x) → oh-my-openagent 5.x (~/.omo/omo.jsonc).
// Follows upstream's own transform (packages/omo-opencode/src/config-migration/transform-opencode.ts):
// the legacy keys move under "[opencode]", omo_agent becomes sisyphus_agent, only task.allowedProviders
// carries, and values already in omo.jsonc win (no-clobber). The one difference: upstream leaves
// `agents` and `categories` behind; here they can come along (on by default), into "[opencode]", which
// is where 5.x documents per-agent OpenCode settings.
import { getAt, parseLoose, setAt, type Path } from './jsonc';
import { AGENTS, NATIVE_AGENTS } from './omoc';

export const OMO_SCHEMA_URL = 'https://raw.githubusercontent.com/code-yeongyu/oh-my-openagent/dev/assets/omo.schema.json';

/** Legacy keys the 5.x "[opencode]" block accepts under the same name (upstream IMPORTABLE_OPENCODE_KEYS). */
export const IMPORTABLE_KEYS = new Set([
  'agent_definitions',
  'agent_order',
  'auto_update',
  'babysitting',
  'background_task',
  'browser_automation_engine',
  'claude_code',
  'comment_checker',
  'default_mode',
  'default_run_agent',
  'disabled_agents',
  'disabled_commands',
  'disabled_hooks',
  'disabled_mcps',
  'disabled_providers',
  'disabled_skills',
  'disabled_tools',
  'experimental',
  'git_master',
  'goal',
  'hashline_edit',
  'i18n',
  'keyword_detector',
  'mcp_env_allowlist',
  'model_capabilities',
  'model_fallback',
  'models',
  'monitor',
  'new_task_system_enabled',
  'notification',
  'openclaw',
  'ralph_loop',
  'runtime_fallback',
  'sisyphus',
  'sisyphus_agent',
  'skills',
  'start_work',
  'task',
  'team_mode',
  'telemetry',
  'tmux',
  'tui',
  'ulw_execute',
  'websearch',
]);

/** Upstream's migration leaves these behind; this app offers to carry them. */
export const AGENT_KEYS = ['agents', 'categories'] as const;

const METADATA = new Set(['$schema', '_migrations', 'appliedMigrations']);

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const UNSAFE = new Set(['__proto__', 'constructor', 'prototype']);

/** 4.x names the standalone 5.x engine calls differently (see NATIVE_AGENTS). */
const RENAMED_IN_NATIVE: Record<string, string> = { metis: 'plan-consultant', momus: 'plan-reviewer' };

export interface LegacyPlan {
  /** What goes under "[opencode]". */
  block: Record<string, unknown>;
  /** Keys (or task.* sub-keys) that have no 5.x counterpart and stay behind. */
  notImported: string[];
  /** Notes about renamed or reduced keys. */
  notes: string[];
}

export function planFromLegacy(legacy: unknown, opts: { includeAgents: boolean }): LegacyPlan {
  const block: Record<string, unknown> = {};
  const notImported: string[] = [];
  const notes: string[] = [];
  if (!isObj(legacy)) return { block, notImported, notes };
  const config: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(legacy)) if (!METADATA.has(k) && !UNSAFE.has(k)) config[k] = structuredClone(v);
  if (config.omo_agent !== undefined) {
    config.sisyphus_agent = config.omo_agent;
    delete config.omo_agent;
    notes.push('omo_agent는 5.x 이름인 sisyphus_agent로 옮깁니다.');
  }
  for (const [key, value] of Object.entries(config)) {
    if (key === 'task') {
      if (!isObj(value)) {
        notImported.push('task');
        continue;
      }
      for (const sub of Object.keys(value)) if (sub !== 'allowedProviders') notImported.push(`task.${sub}`);
      if ('allowedProviders' in value) {
        const list = value.allowedProviders;
        // Fail closed like upstream: anything but a list of provider ids becomes [], which allows none.
        const ok = Array.isArray(list) && list.every((x) => typeof x === 'string' && x.trim() !== '');
        block.task = { allowedProviders: ok ? (list as string[]).map((x) => x.trim()) : [] };
        if (!ok) notes.push('task.allowedProviders가 문자열 목록이 아니어서 빈 목록([])으로 옮깁니다.');
      }
    } else if (IMPORTABLE_KEYS.has(key)) block[key] = value;
    else if ((AGENT_KEYS as readonly string[]).includes(key) && opts.includeAgents) block[key] = value;
    else notImported.push(key);
  }
  if ('disabled_agents' in block || 'agents' in block) {
    // Upstream may have renamed some built-in agents in 5.x; names are copied as written, never converted here.
    notes.push('에이전트 이름은 그대로 복사합니다. 5.x에서 이름이 바뀐 에이전트는 끄기·모델 설정이 적용되지 않을 수 있으니 옮긴 뒤 이름을 확인하세요.');
    const names = new Set<string>();
    if (isObj(block.agents)) for (const n of Object.keys(block.agents)) names.add(n);
    if (Array.isArray(block.disabled_agents)) for (const n of block.disabled_agents) if (typeof n === 'string') names.add(n);
    const unknown = [...names].filter((n) => !Object.hasOwn(AGENTS, n) && !Object.hasOwn(NATIVE_AGENTS, n)).sort();
    // Renames the app itself documents (NATIVE_AGENTS descriptions: "구 metis"); only relevant to [native].
    const renamed = [...names].filter((n) => Object.hasOwn(RENAMED_IN_NATIVE, n)).sort();
    if (unknown.length) notes.push(`이 앱이 아는 4.x·5.x 이름에 없는 에이전트: ${unknown.join(', ')}. 이름이 맞는지 확인하세요.`);
    if (renamed.length) notes.push(`5.x [native]에서는 이름이 다른 에이전트: ${renamed.map((n) => `${n}→${RENAMED_IN_NATIVE[n]}`).join(', ')}. [opencode]로 옮기는 이 작업은 이름을 바꾸지 않습니다.`);
  }
  return { block, notImported: notImported.sort(), notes };
}

export interface MergeResult {
  text: string;
  /** Paths written into omo.jsonc. */
  added: Path[];
  /** Paths already set in omo.jsonc to something else: kept as they are. */
  kept: { path: Path; existing: unknown; legacy: unknown }[];
  /** Paths already holding the same value. */
  same: Path[];
}

const sameValue = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Writes `block` under "[opencode]" of the omo.jsonc text without overwriting anything already there. */
export function mergeIntoOmo(omoText: string, block: Record<string, unknown>): MergeResult {
  let text = omoText.trim() ? omoText : `{\n  "$schema": "${OMO_SCHEMA_URL}"\n}\n`;
  const current = parseLoose(text).value;
  const added: Path[] = [];
  const kept: MergeResult['kept'] = [];
  const same: Path[] = [];
  const walk = (path: Path, value: unknown) => {
    const existing = getAt(current, path);
    if (existing === undefined) {
      text = setAt(text, path, value);
      added.push(path);
    } else if (isObj(existing) && isObj(value)) {
      for (const [k, v] of Object.entries(value)) walk([...path, k], v);
    } else if (sameValue(existing, value)) same.push(path);
    else kept.push({ path, existing, legacy: value });
  };
  for (const [k, v] of Object.entries(block)) walk(['[opencode]', k], v);
  return { text, added, kept, same };
}
