// The "주요 설정" tab: the handful of settings people actually change, per file type, with Korean
// labels. Widgets still come from the schema, so allowed values stay current.
import type { SchemaId } from './api';
import type { Path } from './jsonc';

export interface CuratedField {
  path: Path;
  label: string;
  hint?: string;
}

export interface CuratedGroup {
  title: string;
  fields: CuratedField[];
}

const f = (path: string, label: string, hint?: string): CuratedField => ({ path: path.split('.'), label, hint });

export const CURATED: Partial<Record<Exclude<SchemaId, null>, CuratedGroup[]>> = {
  'claude-settings': [
    {
      title: '모델',
      fields: [
        f('model', '기본 모델', 'opus, sonnet, haiku, fable 같은 별칭이나 전체 모델 ID'),
        f('effortLevel', '추론 강도'),
        f('advisorModel', '어드바이저 모델'),
        f('alwaysThinkingEnabled', '확장 사고 항상 켜기'),
        f('fallbackModel', '대체 모델'),
      ],
    },
    {
      title: '권한',
      fields: [
        f('permissions.defaultMode', '기본 권한 모드', 'bypassPermissions·auto는 사용자 설정에서만 적용됩니다'),
        f('permissions.allow', '허용 규칙', '예: Bash(npm run test *), Read(./src/**)'),
        f('permissions.ask', '항상 묻기 규칙'),
        f('permissions.deny', '거부 규칙', '예: Read(./.env), Bash(rm -rf *)'),
        f('permissions.additionalDirectories', '추가 작업 폴더'),
      ],
    },
    {
      title: '환경·도구',
      fields: [
        f('env', '환경 변수', '세션과 하위 프로세스에 전달됩니다. 키·토큰 값은 가려서 보여 줍니다'),
        f('enableAllProjectMcpServers', '.mcp.json 서버 모두 자동 승인'),
        f('enabledPlugins', '플러그인 켜기/끄기'),
        f('statusLine', '상태 표시줄'),
      ],
    },
    {
      title: '화면·기타',
      fields: [
        f('theme', '테마'),
        f('language', '응답 언어', '예: korean'),
        f('outputStyle', '출력 스타일'),
        f('autoUpdatesChannel', '업데이트 채널'),
        f('cleanupPeriodDays', '대화 기록 보관 일수'),
        f('attribution', '커밋·PR 서명 문구'),
      ],
    },
  ],
  'pi-settings': [
    {
      title: '모델',
      fields: [
        f('defaultProvider', '기본 프로바이더'),
        f('defaultModel', '기본 모델'),
        f('defaultThinkingLevel', '기본 사고 수준'),
        f('enabledModels', '모델 전환 목록 (Ctrl+P)'),
      ],
    },
    {
      title: '동작',
      fields: [
        f('defaultTools', '기본 도구', '+이름 / -이름으로 추가·제외'),
        f('compaction', '자동 요약(컴팩션)'),
        f('retry', '재시도'),
        f('transport', '전송 방식'),
        f('steeringMode', '작업 중 입력 처리'),
        f('defaultProjectTrust', '프로젝트 신뢰 기본값'),
      ],
    },
    {
      title: '확장·화면',
      fields: [f('packages', '패키지'), f('extensions', '확장'), f('skills', '스킬'), f('theme', '테마'), f('quietStartup', '조용한 시작')],
    },
  ],
  'pi-models': [{ title: '프로바이더', fields: [f('providers', '프로바이더별 설정', '키는 프로바이더 ID. 기본 제공 ID를 쓰면 그 프로바이더를 덮어씁니다')] }],
  omoc: [
    { title: '에이전트', fields: [f('agents', '에이전트별 모델', '바꾼 에이전트만 파일에 들어갑니다. 비워 두면 플러그인 기본 모델을 씁니다')] },
    { title: '카테고리', fields: [f('categories', '카테고리별 모델', '작업을 위임할 때 카테고리마다 쓸 모델')] },
    {
      title: '끄기',
      fields: [
        f('disabled_agents', '끈 에이전트'),
        f('disabled_hooks', '끈 훅'),
        f('disabled_mcps', '끈 내장 MCP'),
        f('disabled_commands', '끈 명령'),
        f('disabled_skills', '끈 스킬'),
      ],
    },
    {
      title: '동작',
      fields: [
        f('claude_code', 'Claude Code 호환', 'Claude Code의 MCP·명령·스킬·에이전트·훅을 불러올지'),
        f('sisyphus_agent', 'Sisyphus 에이전트'),
        f('background_task', '백그라운드 작업', '동시에 돌릴 작업 수 등'),
        f('model_fallback', '모델 대체 사용'),
        f('runtime_fallback', '실행 중 모델 대체'),
        f('comment_checker', '주석 검사'),
        f('notification', '알림'),
        f('tmux', 'tmux 연동'),
        f('git_master', 'Git 커밋 규칙'),
        f('auto_update', '자동 업데이트'),
        f('telemetry', '사용 통계 보내기'),
        f('experimental', '실험 기능'),
      ],
    },
  ],
  omo: [
    { title: 'OpenCode 플러그인 · 에이전트', fields: [f('[opencode].agents', '에이전트별 모델 (OpenCode)', 'oh-my-opencode에서 쓰던 agents가 여기로 옵니다')] },
    { title: 'OpenCode 플러그인 · 카테고리', fields: [f('[opencode].categories', '카테고리별 모델 (OpenCode)')] },
    {
      title: 'OpenCode 플러그인 · 끄기',
      fields: [
        f('[opencode].disabled_agents', '끈 에이전트'),
        f('[opencode].disabled_hooks', '끈 훅'),
        f('[opencode].disabled_mcps', '끈 내장 MCP'),
        f('[opencode].disabled_commands', '끈 명령'),
        f('[opencode].disabled_skills', '끈 스킬'),
      ],
    },
    {
      title: 'OpenCode 플러그인 · 동작',
      fields: [
        f('[opencode].claude_code', 'Claude Code 호환'),
        f('[opencode].sisyphus_agent', 'Sisyphus 에이전트'),
        f('[opencode].background_task', '백그라운드 작업'),
        f('[opencode].runtime_fallback', '실행 중 모델 대체'),
        f('[opencode].git_master', 'Git 커밋 규칙'),
      ],
    },
    {
      title: '공통 (모든 하네스)',
      fields: [
        f('agents', '공통 에이전트', '[opencode]·[native] 모두에 적용됩니다'),
        f('categories', '공통 카테고리'),
        f('model_profile', '모델 프로필'),
        f('disabled_skills', '끈 스킬 (공통)'),
        f('telemetry', '사용 통계'),
      ],
    },
  ],
  mcp: [{ title: 'MCP 서버', fields: [f('mcpServers', '서버 목록', '이름을 추가한 뒤 command/args 또는 url을 채우세요')] }],
};

/** Key suggestions for maps whose schema does not list them. */
export const MAP_KEY_SUGGESTIONS: Record<string, string[]> = {
  'omo:agents': ['explore', 'librarian', 'plan-consultant', 'plan-reviewer', 'sisyphus', 'hephaestus', 'prometheus', 'oracle', 'multimodal-looker', 'atlas', 'sisyphus-junior'],
  'omo:categories': ['visual-engineering', 'ultrabrain', 'deep', 'artistry', 'quick', 'unspecified-low', 'unspecified-high', 'writing'],
  'omoc:agents': ['sisyphus', 'hephaestus', 'prometheus', 'atlas', 'oracle', 'librarian', 'explore', 'multimodal-looker', 'metis', 'momus', 'sisyphus-junior', 'build', 'plan'],
  'omoc:categories': ['visual-engineering', 'ultrabrain', 'deep', 'artistry', 'quick', 'unspecified-low', 'unspecified-high', 'writing'],
  'pi-models:providers': ['anthropic', 'openai', 'google', 'openrouter', 'ollama', 'lmstudio'],
};
