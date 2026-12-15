// Ready-made entries for maps people fill by hand. Each preset is a starting point: the user edits
// paths, keys and model names afterwards.

export interface Preset {
  /** Key name to add under the map (the user can rename it). */
  key: string;
  label: string;
  value: Record<string, unknown>;
  hint?: string;
}

const MCP_SERVERS: Preset[] = [
  {
    key: 'filesystem',
    label: '파일 시스템 (특정 폴더 읽기·쓰기)',
    value: { command: 'npx', args: ['-y', '@modelcontextprotocol/server-filesystem', '/Users/me/projects'] },
    hint: 'args 마지막의 폴더 경로를 바꾸세요',
  },
  { key: 'playwright', label: 'Playwright (브라우저 조작)', value: { command: 'npx', args: ['-y', '@playwright/mcp@latest'] } },
  { key: 'context7', label: 'Context7 (라이브러리 최신 문서)', value: { type: 'http', url: 'https://mcp.context7.com/mcp' } },
  { key: 'memory', label: 'Memory (지식 그래프 메모리)', value: { command: 'npx', args: ['-y', '@modelcontextprotocol/server-memory'] } },
  { key: 'fetch', label: 'Fetch (웹 페이지 가져오기, uv 필요)', value: { command: 'uvx', args: ['mcp-server-fetch'] } },
  { key: 'my-stdio-server', label: '빈 stdio 서버', value: { command: '', args: [] } },
  { key: 'my-http-server', label: '빈 HTTP 서버', value: { type: 'http', url: 'https://', headers: {} } },
];

const PI_PROVIDERS: Preset[] = [
  {
    key: 'ollama',
    label: 'Ollama (로컬)',
    value: { baseUrl: 'http://localhost:11434/v1', api: 'openai-completions', apiKey: 'ollama', models: [{ id: 'qwen2.5-coder:7b' }] },
    hint: 'models의 id를 설치한 모델 이름으로 바꾸세요',
  },
  {
    key: 'lmstudio',
    label: 'LM Studio (로컬)',
    value: { baseUrl: 'http://localhost:1234/v1', api: 'openai-completions', apiKey: 'lmstudio', models: [{ id: 'local-model' }] },
  },
  {
    key: 'openrouter',
    label: 'OpenRouter',
    value: { baseUrl: 'https://openrouter.ai/api/v1', api: 'openai-completions', apiKey: '$OPENROUTER_API_KEY', models: [{ id: 'vendor/model-name' }] },
    hint: 'models의 id를 OpenRouter 모델 목록의 ID로 바꾸세요. apiKey는 $환경변수 이름으로 두면 키가 파일에 남지 않습니다',
  },
  {
    key: 'my-openai-compatible',
    label: '빈 OpenAI 호환 서버',
    value: { baseUrl: 'https://', api: 'openai-completions', apiKey: '$MY_API_KEY', models: [] },
  },
];

const OMO_AGENT: Preset[] = ['oracle', 'librarian', 'explore', 'sisyphus', 'hephaestus', 'prometheus', 'atlas', 'multimodal-looker'].map((key) => ({
  key,
  label: `${key} 모델 지정`,
  value: { model: '' },
  hint: 'model에 provider/model 형식으로 입력하세요 (예: anthropic/claude-opus-5-5)',
}));

const OMO_CATEGORY: Preset[] = ['visual-engineering', 'ultrabrain', 'deep', 'artistry', 'quick', 'unspecified-low', 'unspecified-high', 'writing'].map((key) => ({
  key,
  label: `${key} 카테고리 모델`,
  value: { model: '', models: [] },
  hint: 'models에 대체 모델을 순서대로 넣으면 앞의 모델이 실패할 때 차례로 씁니다',
}));

/** Keyed by `${schemaId}:${map key}` (the last path segment of the map). */
export const MAP_PRESETS: Record<string, Preset[]> = {
  'mcp:mcpServers': MCP_SERVERS,
  'pi-models:providers': PI_PROVIDERS,
  'omo:agents': OMO_AGENT,
  'omo:categories': OMO_CATEGORY,
};

// Claude Code permission rules: "Tool" or "Tool(specifier)".
export const RULE_TOOLS: { tool: string; placeholder: string; hint: string }[] = [
  { tool: 'Bash', placeholder: 'npm run test *', hint: '명령 패턴. * 는 아무 인자' },
  { tool: 'Read', placeholder: './.env', hint: '파일·폴더 경로 (glob 가능: ./src/**)' },
  { tool: 'Edit', placeholder: './src/**', hint: '편집을 허용·거부할 경로' },
  { tool: 'Write', placeholder: './docs/**', hint: '새로 쓰기를 허용·거부할 경로' },
  { tool: 'WebFetch', placeholder: 'domain:github.com', hint: 'domain:호스트 형식' },
  { tool: 'WebSearch', placeholder: '', hint: '지정자 없이 도구 전체' },
  { tool: 'mcp__', placeholder: 'server__tool', hint: 'MCP 도구: mcp__서버이름 또는 mcp__서버이름__도구' },
];

/** Builds a rule string; MCP rules have no parentheses. */
export function buildRule(tool: string, spec: string): string {
  const s = spec.trim();
  if (tool === 'mcp__') return s ? `mcp__${s.replace(/^mcp__/, '')}` : '';
  return s ? `${tool}(${s})` : tool;
}

export const isPermissionList = (schemaId: string, path: (string | number)[]) =>
  schemaId === 'claude-settings' && path.length === 2 && path[0] === 'permissions' && ['allow', 'ask', 'deny'].includes(String(path[1]));
