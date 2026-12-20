// Korean names for oh-my-opencode / oh-my-openagent settings, and the built-in names the plugin knows.
// Name lists come from upstream's zod schemas (packages/omo-opencode/src/config/schema/*.ts): the last
// 4.x release (v4.19.4) for oh-my-opencode files, the dev branch (5.x) for omo.jsonc. A value that is
// not listed (older or newer plugin) still shows and can be removed.

/** Built-in agents with what each one does. */
export const AGENTS: Record<string, string> = {
  sisyphus: '메인 오케스트레이터 · 기본 에이전트',
  hephaestus: '자율 심층 작업 (GPT 계열 모델용)',
  prometheus: '작업 계획 세우기 (인터뷰 → 계획서)',
  atlas: '계획 실행 관리 (/start-work)',
  oracle: '설계·디버깅 자문 (읽기 전용)',
  librarian: '문서·오픈소스 코드 조사',
  explore: '코드베이스 빠른 탐색',
  'multimodal-looker': '이미지·PDF 보기',
  metis: '계획 전 사전 분석',
  momus: '계획 검토',
  'sisyphus-junior': '카테고리 작업 실행',
  build: 'OpenCode 기본 build 에이전트',
  plan: 'OpenCode 기본 plan 에이전트',
  'OpenCode-Builder': 'OpenCode Builder',
};

/** Agents of the standalone 5.x engine (shared base / [native]). */
export const NATIVE_AGENTS: Record<string, string> = {
  explore: '코드베이스 빠른 탐색',
  librarian: '문서·오픈소스 코드 조사',
  'plan-consultant': '계획 전 사전 분석 (구 metis)',
  'plan-reviewer': '계획 검토 (구 momus)',
};

/** Built-in task categories (delegate_task category → model). */
export const CATEGORIES: Record<string, string> = {
  'visual-engineering': '프론트엔드·UI·디자인',
  ultrabrain: '어려운 논리·설계 문제',
  deep: '자율적으로 깊게 파고드는 작업',
  artistry: '창의적·비정형 작업',
  quick: '간단한 수정·오타',
  'unspecified-low': '기타 (가벼운 작업)',
  'unspecified-high': '기타 (무거운 작업)',
  writing: '문서·글쓰기',
};

/** 5.x (dev) hooks. */
export const HOOKS = [
  'todo-continuation-enforcer',
  'session-notification',
  'comment-checker',
  'tool-output-truncator',
  'question-label-truncator',
  'directory-agents-injector',
  'directory-readme-injector',
  'empty-task-response-detector',
  'think-mode',
  'model-fallback',
  'anthropic-context-window-limit-recovery',
  'preemptive-compaction',
  'rules-injector',
  'background-notification',
  'auto-update-checker',
  'ast-grep-sg-provision',
  'startup-toast',
  'keyword-detector',
  'agent-usage-reminder',
  'non-interactive-env',
  'interactive-bash-session',
  'tool-pair-validator',
  'monitor-status-injector',
  'goal',
  'category-skill-reminder',
  'compaction-context-injector',
  'compaction-todo-preserver',
  'claude-code-hooks',
  'auto-slash-command',
  'edit-error-recovery',
  'json-error-recovery',
  'delegate-task-retry',
  'prometheus-md-only',
  'sisyphus-junior-notepad',
  'team-tool-gating',
  'no-sisyphus-gpt',
  'no-hephaestus-non-gpt',
  'hephaestus-agents-md-injector',
  'ulw-execute',
  'atlas',
  'unstable-agent-babysitter',
  'task-resume-info',
  'stop-continuation-guard',
  'tasks-todowrite-disabler',
  'runtime-fallback',
  'write-existing-file-guard',
  'notepad-write-guard',
  'bash-file-read-guard',
  'hashline-read-enhancer',
  'read-image-resizer',
  'todo-description-override',
  'webfetch-redirect-guard',
  'fsync-skip-warning',
  'plan-format-validator',
  'momus-review-persistence',
  'legacy-plugin-toast',
  'native-edition-nudge',
];

/** oh-my-opencode v4.19.4 hooks. */
export const HOOKS_V4 = [
  'todo-continuation-enforcer',
  'session-notification',
  'comment-checker',
  'tool-output-truncator',
  'question-label-truncator',
  'directory-agents-injector',
  'directory-readme-injector',
  'empty-task-response-detector',
  'think-mode',
  'model-fallback',
  'anthropic-context-window-limit-recovery',
  'preemptive-compaction',
  'rules-injector',
  'background-notification',
  'auto-update-checker',
  'codegraph-bootstrap',
  'ast-grep-sg-provision',
  'startup-toast',
  'keyword-detector',
  'agent-usage-reminder',
  'non-interactive-env',
  'interactive-bash-session',
  'tool-pair-validator',
  'monitor-status-injector',
  'goal',
  'category-skill-reminder',
  'compaction-context-injector',
  'compaction-todo-preserver',
  'claude-code-hooks',
  'auto-slash-command',
  'edit-error-recovery',
  'json-error-recovery',
  'delegate-task-retry',
  'prometheus-md-only',
  'sisyphus-junior-notepad',
  'team-tool-gating',
  'no-sisyphus-gpt',
  'no-hephaestus-non-gpt',
  'hephaestus-agents-md-injector',
  'start-work',
  'atlas',
  'unstable-agent-babysitter',
  'task-resume-info',
  'stop-continuation-guard',
  'tasks-todowrite-disabler',
  'runtime-fallback',
  'write-existing-file-guard',
  'notepad-write-guard',
  'bash-file-read-guard',
  'hashline-read-enhancer',
  'read-image-resizer',
  'todo-description-override',
  'webfetch-redirect-guard',
  'fsync-skip-warning',
  'plan-format-validator',
  'legacy-plugin-toast',
];

export const MCPS = ['websearch', 'context7', 'grep_app', 'lsp'];

export const SKILLS = [
  'playwright',
  'dev-browser',
  'frontend',
  'git',
  'git-master',
  'review-work',
  'remove-ai-slops',
  'init-deep',
  'debugging',
  'security-research',
  'security-review',
  'hyperplan',
  'visual-qa',
  'team-mode',
];

/** oh-my-opencode v4.19.4 skills. */
export const SKILLS_V4 = [
  'playwright',
  'agent-browser',
  'dev-browser',
  'frontend',
  'git-master',
  'review-work',
  'remove-ai-slops',
  'init-deep',
  'debugging',
  'security-research',
  'security-review',
  'visual-qa',
  'team-mode',
];

const BUILTIN_AGENTS = Object.keys(AGENTS).filter((a) => !['build', 'plan', 'OpenCode-Builder'].includes(a));

/** Checkbox lists for `disabled_*` settings whose schema gives no enum, per file type. Checked = turned off. */
export const OFF_LISTS: Record<'omo' | 'omoc', Record<string, string[]>> = {
  omoc: { disabled_hooks: HOOKS_V4, disabled_mcps: MCPS, disabled_agents: BUILTIN_AGENTS, disabled_skills: SKILLS_V4 },
  omo: { disabled_hooks: HOOKS, disabled_mcps: MCPS, disabled_agents: BUILTIN_AGENTS, disabled_skills: SKILLS },
};

/** Korean labels for the plugin's top-level keys (also inside omo.jsonc's "[opencode]" block). */
export const KEY_LABELS: Record<string, string> = {
  agents: '에이전트별 모델',
  categories: '카테고리별 모델',
  agent_definitions: '사용자 정의 에이전트',
  agent_order: '에이전트 표시 순서',
  default_run_agent: '기본 실행 에이전트',
  default_mode: '기본 모드',
  disabled_agents: '끈 에이전트',
  disabled_hooks: '끈 훅',
  disabled_mcps: '끈 내장 MCP',
  disabled_commands: '끈 명령',
  disabled_skills: '끈 스킬',
  disabled_tools: '끈 도구',
  disabled_providers: '끈 프로바이더',
  mcp_env_allowlist: 'MCP에 넘길 환경 변수',
  claude_code: 'Claude Code 호환',
  sisyphus_agent: 'Sisyphus 에이전트',
  sisyphus: 'Sisyphus 동작',
  background_task: '백그라운드 작업',
  task: '작업 위임',
  model_fallback: '모델 대체 사용',
  runtime_fallback: '실행 중 모델 대체',
  model_capabilities: '모델 기능 정보',
  models: '모델 목록',
  auto_update: '자동 업데이트',
  telemetry: '사용 통계 보내기',
  comment_checker: '주석 검사',
  notification: '알림',
  experimental: '실험 기능',
  tmux: 'tmux 연동',
  tui: '화면(TUI)',
  i18n: '언어',
  git_master: 'Git 커밋 규칙',
  keyword_detector: '키워드 감지',
  websearch: '웹 검색',
  browser_automation_engine: '브라우저 자동화',
  ralph_loop: 'Ralph 반복 실행',
  goal: '목표(/goal)',
  monitor: '모니터',
  team_mode: '팀 모드',
  babysitting: '불안정 모델 감시',
  openclaw: 'OpenClaw',
  skills: '스킬 설정',
  start_work: '/start-work',
  ulw_execute: 'ulw 실행',
  hashline_edit: '해시라인 편집',
  new_task_system_enabled: '새 작업 시스템',
  omo_agent: 'omo 에이전트 (구 이름)',
};

export const labelFor = (key: string) => KEY_LABELS[key];

/** Whether a map at `path` should be shown as an agent/category table. */
export function tableKind(schemaId: string, path: (string | number)[]): 'agents' | 'categories' | null {
  if (schemaId !== 'omo' && schemaId !== 'omoc') return null;
  const last = path[path.length - 1];
  if (last !== 'agents' && last !== 'categories') return null;
  const parent = path.slice(0, -1);
  // Top level, "[opencode]", "[native]" or a profile's harness block.
  if (parent.length === 0 || (parent.length === 1 && /^\[.+\]$/.test(String(parent[0])))) return last;
  return null;
}

/** Built-in names to list in a table, by where it is. */
export function knownNames(schemaId: string, path: (string | number)[], kind: 'agents' | 'categories'): Record<string, string> {
  if (kind === 'categories') return CATEGORIES;
  const harness = path.length > 1 ? String(path[0]) : '';
  // omo.jsonc's shared base and [native] use the standalone engine's agents.
  if (schemaId === 'omo' && harness !== '[opencode]') return NATIVE_AGENTS;
  return AGENTS;
}

/** Checkbox options for a `disabled_*` list at `path`; omo.jsonc's shared base and [native] use the 5.x engine's agents. */
export function offListFor(schemaId: string, path: (string | number)[]): string[] | undefined {
  if (schemaId !== 'omo' && schemaId !== 'omoc') return undefined;
  const key = String(path[path.length - 1]);
  if (schemaId === 'omo' && key === 'disabled_agents' && !path.includes('[opencode]')) return Object.keys(NATIVE_AGENTS);
  return OFF_LISTS[schemaId][key];
}
