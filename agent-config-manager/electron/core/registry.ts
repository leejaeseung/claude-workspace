// Every file the app can show. The renderer only ever names a target id; paths are resolved here,
// so it can never read or write anything outside this list.
import { existsSync } from 'node:fs';
import { join } from 'node:path';

export type ToolId = 'claude' | 'pi' | 'omo' | 'omoc';
export type Scope = 'user' | 'project' | 'managed' | 'legacy';
export type Kind = 'json' | 'jsonc' | 'markdown';
export type SchemaId = 'claude-settings' | 'pi-settings' | 'pi-models' | 'omo' | 'omoc' | 'mcp' | null;

export interface TargetDef {
  id: string;
  tool: ToolId;
  scope: Scope;
  label: string;
  kind: Kind;
  schema: SchemaId;
  readonly: boolean;
  /** Shown under the title (why it is read-only, what to do after saving, ...). */
  note?: string;
  /** Where to look, first existing wins; the first is where a new file is created (unless createAt). */
  candidates: (env: Env) => string[];
  createAt?: (env: Env) => string;
}

export interface Env {
  home: string;
  /** Selected project folder, or null when only user scope is shown. */
  project: string | null;
  /** $XDG_CONFIG_HOME, when set (OpenCode looks there instead of ~/.config). */
  xdgConfig?: string | null;
  /** $OPENCODE_CONFIG_DIR, when set: OpenCode's config folder, ahead of every other. */
  opencodeConfigDir?: string | null;
  /** Defaults to this machine's platform. */
  platform?: NodeJS.Platform;
}

export interface Target extends Omit<TargetDef, 'candidates'> {
  path: string;
  exists: boolean;
}

const configBase = (env: Env) => env.xdgConfig || join(env.home, '.config');

/** OpenCode's config folder: $XDG_CONFIG_HOME/opencode, else ~/.config/opencode. */
export const opencodeDir = (env: Env) => join(configBase(env), 'opencode');

// OpenCode desktop app (Tauri) folders, which upstream also searches.
const TAURI_IDS = ['ai.opencode.desktop', 'ai.opencode.desktop.dev'];

/** Folders the OpenCode plugin reads its user config from, highest precedence first (upstream configRoots). */
export function opencodeRoots(env: Env): string[] {
  const tauriBase = (env.platform ?? process.platform) === 'darwin' ? join(env.home, 'Library', 'Application Support') : configBase(env);
  const roots = [...(env.opencodeConfigDir ? [env.opencodeConfigDir] : []), opencodeDir(env), ...TAURI_IDS.map((id) => join(tauriBase, id))];
  return [...new Set(roots)];
}

// The OpenCode plugin (oh-my-opencode, renamed oh-my-openagent in late 4.x) reads the first of these,
// in upstream's discovery order.
const OMOC_NAMES = ['oh-my-openagent.jsonc', 'oh-my-openagent.json', 'oh-my-opencode.jsonc', 'oh-my-opencode.json'];
const omocCandidates = (dir: string) => OMOC_NAMES.map((n) => join(dir, n));
// A new file is created as oh-my-opencode.json: every 4.x release reads that name.
const omocNew = (dir: string) => join(dir, 'oh-my-opencode.json');

const MANAGED_DIR = '/Library/Application Support/ClaudeCode';
const p = (env: Env, ...parts: string[]) => (env.project ? [join(env.project, ...parts)] : []);

/** False where the managed-policy location is unknown (anything but macOS), so "no file" must not read as "no policy". */
export const managedPathKnown = (env: Env) => (env.platform ?? process.platform) === 'darwin';

export const TARGETS: TargetDef[] = [
  // Claude Code
  {
    id: 'claude.user.settings',
    tool: 'claude',
    scope: 'user',
    label: '사용자 설정',
    kind: 'json',
    schema: 'claude-settings',
    readonly: false,
    candidates: (e) => [join(e.home, '.claude', 'settings.json')],
  },
  {
    id: 'claude.user.memory',
    tool: 'claude',
    scope: 'user',
    label: 'CLAUDE.md (모든 프로젝트)',
    kind: 'markdown',
    schema: null,
    readonly: false,
    candidates: (e) => [join(e.home, '.claude', 'CLAUDE.md')],
  },
  {
    id: 'claude.user.state',
    tool: 'claude',
    scope: 'user',
    label: '~/.claude.json (MCP·계정 상태)',
    kind: 'json',
    schema: null,
    readonly: true,
    note: 'Claude Code가 실행 중에 계속 다시 쓰는 파일이라 읽기만 합니다. MCP 서버는 터미널에서 `claude mcp add` / `claude mcp remove`로 바꾸세요.',
    candidates: (e) => [join(e.home, '.claude.json')],
  },
  {
    id: 'claude.project.settings',
    tool: 'claude',
    scope: 'project',
    label: '프로젝트 설정 (공유)',
    kind: 'json',
    schema: 'claude-settings',
    readonly: false,
    note: '팀과 공유하는 파일입니다(git에 커밋). bypassPermissions·auto 모드는 프로젝트 파일에서는 적용되지 않습니다.',
    candidates: (e) => p(e, '.claude', 'settings.json'),
  },
  {
    id: 'claude.project.local',
    tool: 'claude',
    scope: 'project',
    label: '프로젝트 로컬 설정 (개인)',
    kind: 'json',
    schema: 'claude-settings',
    readonly: false,
    note: '이 프로젝트에서 나만 쓰는 설정입니다. 공유 설정보다 우선합니다.',
    candidates: (e) => p(e, '.claude', 'settings.local.json'),
  },
  {
    id: 'claude.project.mcp',
    tool: 'claude',
    scope: 'project',
    label: '.mcp.json (프로젝트 MCP 서버)',
    kind: 'json',
    schema: 'mcp',
    readonly: false,
    candidates: (e) => p(e, '.mcp.json'),
  },
  {
    id: 'claude.project.memory',
    tool: 'claude',
    scope: 'project',
    label: 'CLAUDE.md',
    kind: 'markdown',
    schema: null,
    readonly: false,
    candidates: (e) => (e.project ? [join(e.project, 'CLAUDE.md'), join(e.project, '.claude', 'CLAUDE.md')] : []),
  },
  {
    id: 'claude.project.localMemory',
    tool: 'claude',
    scope: 'project',
    label: 'CLAUDE.local.md (개인)',
    kind: 'markdown',
    schema: null,
    readonly: false,
    candidates: (e) => p(e, 'CLAUDE.local.md'),
  },
  {
    id: 'claude.managed.settings',
    tool: 'claude',
    scope: 'managed',
    label: '관리형 설정 (조직 정책)',
    kind: 'json',
    schema: 'claude-settings',
    readonly: true,
    note: '조직 관리자가 배포한 정책입니다. 일반적으로 다른 설정보다 우선하며(업스트림 문서 기준) 이 앱에서는 바꿀 수 없습니다.',
    // Only the macOS location is known; on other systems nothing is listed rather than claiming "no policy".
    candidates: (e) => ((e.platform ?? process.platform) === 'darwin' ? [join(MANAGED_DIR, 'managed-settings.json')] : []),
  },

  // pi
  {
    id: 'pi.user.settings',
    tool: 'pi',
    scope: 'user',
    label: '사용자 설정',
    kind: 'json',
    schema: 'pi-settings',
    readonly: false,
    note: '저장한 뒤 실행 중인 pi에서 /reload 하면 적용됩니다.',
    candidates: (e) => [join(e.home, '.pi', 'agent', 'settings.json')],
  },
  {
    id: 'pi.user.models',
    tool: 'pi',
    scope: 'user',
    label: 'models.json (프로바이더·모델)',
    kind: 'json',
    schema: 'pi-models',
    readonly: false,
    note: 'apiKey에는 키 대신 $환경변수 이름이나 !명령을 쓸 수 있습니다. 저장한 뒤 /reload 하세요.',
    candidates: (e) => [join(e.home, '.pi', 'agent', 'models.json')],
  },
  {
    id: 'pi.user.memory',
    tool: 'pi',
    scope: 'user',
    label: 'AGENTS.md (모든 프로젝트)',
    kind: 'markdown',
    schema: null,
    readonly: false,
    candidates: (e) => [join(e.home, '.pi', 'agent', 'AGENTS.md')],
  },
  {
    id: 'pi.project.settings',
    tool: 'pi',
    scope: 'project',
    label: '프로젝트 설정',
    kind: 'json',
    schema: 'pi-settings',
    readonly: false,
    note: '프로젝트를 신뢰한 뒤에 적용되는 것으로 알려져 있습니다(업스트림 문서 기준). 저장한 뒤 /reload 하세요.',
    candidates: (e) => p(e, '.pi', 'settings.json'),
  },
  {
    id: 'pi.project.memory',
    tool: 'pi',
    scope: 'project',
    label: 'AGENTS.md',
    kind: 'markdown',
    schema: null,
    readonly: false,
    candidates: (e) => p(e, 'AGENTS.md'),
  },

  // oh-my-opencode (OpenCode plugin 4.x)
  {
    id: 'omoc.user.config',
    tool: 'omoc',
    scope: 'user',
    label: '사용자 설정',
    kind: 'jsonc',
    schema: 'omoc',
    readonly: false,
    note: 'OpenCode 플러그인 oh-my-opencode(4.x)가 읽는 설정입니다. 저장한 뒤 OpenCode를 다시 시작하면 적용됩니다(업스트림 기준). 폼으로 고친 값 밖의 주석은 보존됩니다.',
    candidates: (e) => opencodeRoots(e).flatMap(omocCandidates),
    createAt: (e) => omocNew(e.opencodeConfigDir || opencodeDir(e)),
  },
  {
    id: 'omoc.project.config',
    tool: 'omoc',
    scope: 'project',
    label: '프로젝트 설정 (.opencode)',
    kind: 'jsonc',
    schema: 'omoc',
    readonly: false,
    note: '이 프로젝트에서만 사용자 설정 위에 덮어씌워집니다. 저장한 뒤 OpenCode를 다시 시작하세요.',
    candidates: (e) => (e.project ? omocCandidates(join(e.project, '.opencode')) : []),
    createAt: (e) => omocNew(join(e.project ?? '', '.opencode')),
  },

  // oh-my-openagent (5.x)
  {
    id: 'omo.user.config',
    tool: 'omo',
    scope: 'user',
    label: '사용자 설정 (omo.jsonc)',
    kind: 'jsonc',
    schema: 'omo',
    readonly: false,
    note: 'OpenCode 플러그인 설정은 [opencode] 블록에 들어갑니다. 폼으로 고친 값 밖의 주석과 키 순서는 그대로 보존됩니다. OMO_PROFILE로 고른 profiles.<이름> 블록이 공통 설정 위에 덮어씌워집니다.',
    candidates: (e) => [join(e.home, '.omo', 'omo.jsonc'), join(e.home, '.omo', 'omo.json')],
  },
  {
    id: 'omo.project.config',
    tool: 'omo',
    scope: 'project',
    label: '프로젝트 설정 (.omo/omo.jsonc)',
    kind: 'jsonc',
    schema: 'omo',
    readonly: false,
    candidates: (e) => (e.project ? [join(e.project, '.omo', 'omo.jsonc'), join(e.project, '.omo', 'omo.json')] : []),
  },
];

/** ~/.omo/config.jsonc: an early 5.x file, folded into omo.jsonc once and no longer read. */
export function legacyOmoPaths(home: string): string[] {
  return [join(home, '.omo', 'config.jsonc')];
}

function legacyTargets(env: Env, exists: (p: string) => boolean): Target[] {
  return legacyOmoPaths(env.home)
    .filter(exists)
    .map((path) => ({
      id: 'omo.legacy.config.jsonc',
      tool: 'omo' as const,
      scope: 'legacy' as const,
      label: '구버전: ~/.omo/config.jsonc',
      kind: 'jsonc' as const,
      schema: null,
      readonly: true,
      note: '초기 5.x의 설정 파일입니다. oh-my-openagent가 한 번 omo.jsonc로 옮긴 뒤로는 읽지 않는 것으로 알려져 있어(업스트림 기준, 이 앱은 확인하지 않음) 여기를 고쳐도 적용되지 않을 수 있습니다. 사용자 설정(omo.jsonc)을 편집하세요.',
      path,
      exists: true,
    }));
}

export function resolveTargets(env: Env, exists: (p: string) => boolean = existsSync): Target[] {
  const out: Target[] = [];
  for (const def of TARGETS) {
    const cands = def.candidates(env);
    if (!cands.length) continue;
    const found = cands.find(exists);
    const { candidates: _omit, createAt, ...rest } = def;
    out.push({ ...rest, path: found ?? createAt?.(env) ?? cands[0], exists: !!found });
  }
  return [...out, ...legacyTargets(env, exists)];
}

export function findTarget(env: Env, id: string, exists?: (p: string) => boolean): Target | undefined {
  return resolveTargets(env, exists).find((t) => t.id === id);
}
