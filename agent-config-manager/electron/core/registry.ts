// Every file the app can show. The renderer only ever names a target id; paths are resolved here,
// so it can never read or write anything outside this list.
import { existsSync } from 'node:fs';
import { join } from 'node:path';

export type ToolId = 'claude' | 'pi' | 'omo';
export type Scope = 'user' | 'project' | 'managed' | 'legacy';
export type Kind = 'json' | 'jsonc' | 'markdown';
export type SchemaId = 'claude-settings' | 'pi-settings' | 'pi-models' | 'omo' | 'mcp' | null;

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
  /** Where to look, first existing wins; the first is where a new file is created. */
  candidates: (env: Env) => string[];
}

export interface Env {
  home: string;
  /** Selected project folder, or null when only user scope is shown. */
  project: string | null;
}

export interface Target extends Omit<TargetDef, 'candidates'> {
  path: string;
  exists: boolean;
}

const MANAGED_DIR = '/Library/Application Support/ClaudeCode';
const p = (env: Env, ...parts: string[]) => (env.project ? [join(env.project, ...parts)] : []);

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
    note: '조직 관리자가 배포한 정책입니다. 다른 모든 설정보다 우선하며 이 앱에서는 바꿀 수 없습니다.',
    candidates: () => [join(MANAGED_DIR, 'managed-settings.json')],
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
    note: '프로젝트를 신뢰한 뒤에 적용됩니다. 저장한 뒤 /reload 하세요.',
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

  // oh-my-openagent
  {
    id: 'omo.user.config',
    tool: 'omo',
    scope: 'user',
    label: '사용자 설정 (omo.jsonc)',
    kind: 'jsonc',
    schema: 'omo',
    readonly: false,
    note: '주석과 키 순서는 그대로 보존됩니다. OMO_PROFILE로 고른 profiles.<이름> 블록이 공통 설정 위에 덮어씌워집니다.',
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

/** Old oh-my-opencode / oh-my-openagent files: migrated once into omo.jsonc and no longer read. */
export function legacyOmoPaths(home: string): string[] {
  const oc = join(home, '.config', 'opencode');
  return [
    join(oc, 'oh-my-opencode.json'),
    join(oc, 'oh-my-opencode.jsonc'),
    join(oc, 'oh-my-openagent.json'),
    join(oc, 'oh-my-openagent.jsonc'),
    join(home, '.omo', 'config.jsonc'),
  ];
}

function legacyTargets(env: Env, exists: (p: string) => boolean): Target[] {
  return legacyOmoPaths(env.home)
    .filter(exists)
    .map((path) => ({
      id: `omo.legacy.${path.split('/').pop()}${path.includes('/.omo/') ? '.omo' : ''}`,
      tool: 'omo' as const,
      scope: 'legacy' as const,
      label: `구버전: ${path.replace(env.home, '~')}`,
      kind: 'jsonc' as const,
      schema: null,
      readonly: true,
      note: '구버전 설정 파일입니다. oh-my-openagent가 한 번 omo.jsonc로 옮긴 뒤로는 읽지 않으니, 여기를 고쳐도 적용되지 않습니다. 사용자 설정(omo.jsonc)을 편집하세요.',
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
    const { candidates: _omit, ...rest } = def;
    out.push({ ...rest, path: found ?? cands[0], exists: !!found });
  }
  return [...out, ...legacyTargets(env, exists)];
}

export function findTarget(env: Env, id: string, exists?: (p: string) => boolean): Target | undefined {
  return resolveTargets(env, exists).find((t) => t.id === id);
}
