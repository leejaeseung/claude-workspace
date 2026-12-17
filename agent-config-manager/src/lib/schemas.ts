// Loads the vendored schemas on demand (omo's is ~1 MB, so it is its own chunk).
import type { SchemaId } from './api';
import type { Schema } from './schema';

// .mcp.json has no published schema; this covers the documented server fields.
const MCP_SCHEMA: Schema = {
  type: 'object',
  properties: {
    mcpServers: {
      type: 'object',
      description: '프로젝트에서 쓰는 MCP 서버. 처음 쓸 때 Claude Code가 승인을 묻습니다.',
      additionalProperties: { $ref: '#/$defs/server' },
    },
  },
  $defs: {
    server: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['stdio', 'http', 'sse'], description: '연결 방식. 생략하면 stdio' },
        command: { type: 'string', description: 'stdio: 실행할 명령 (예: npx)' },
        args: { type: 'array', items: { type: 'string' }, description: 'stdio: 명령 인자' },
        env: { type: 'object', additionalProperties: { type: 'string' }, description: 'stdio: 환경 변수 (${VAR}로 참조 가능)' },
        url: { type: 'string', description: 'http/sse: 서버 주소' },
        headers: { type: 'object', additionalProperties: { type: 'string' }, description: 'http/sse: 요청 헤더' },
      },
    },
  },
};

const cache = new Map<string, Promise<Schema>>();

export function loadSchema(id: SchemaId): Promise<Schema | null> {
  if (!id) return Promise.resolve(null);
  if (id === 'mcp') return Promise.resolve(MCP_SCHEMA);
  if (!cache.has(id)) {
    const p =
      id === 'claude-settings'
        ? import('../../schemas/claude-settings.schema.json')
        : id === 'pi-settings'
          ? import('../../schemas/pi-settings.schema.json')
          : id === 'pi-models'
            ? import('../../schemas/pi-models.schema.json')
            : id === 'omoc'
              ? import('../../schemas/oh-my-opencode.schema.json')
              : import('../../schemas/omo.schema.json');
    cache.set(
      id,
      p.then((m) => (m as { default: Schema }).default),
    );
  }
  return cache.get(id)!;
}
