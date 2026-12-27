// Read-only "also set in another scope" chips. Pure helpers: no I/O, and no claim about which scope wins.
import { getAt, isSecretKey, parseLoose, type Path } from './jsonc';

/** Settings files of the same schema that can hold the same keys. */
export const SCOPE_SCHEMAS = ['claude-settings', 'pi-settings'];

export interface ScopeFile {
  id: string;
  /** Short Korean name shown in the chip, e.g. "사용자". */
  name: string;
  data: unknown;
}

export interface ScopeValue {
  id: string;
  name: string;
  /** Short display text; never a secret or a long structure. */
  text: string;
}

const MAX = 24;

/** Short Korean scope name for a target (kept apart from the long sidebar label). */
export function scopeName(t: { id: string; scope: string }): string {
  if (/local/i.test(t.id)) return '로컬';
  if (t.scope === 'managed') return '관리형';
  if (t.scope === 'project') return '프로젝트';
  return '사용자';
}

/** Compact text for a value found in another file. Objects/arrays/secrets are never expanded. */
export function briefValue(path: Path, v: unknown): string {
  if (isSecretKey(path[path.length - 1], path)) return '설정됨';
  if (typeof v === 'string') return v.length > MAX ? `${v.slice(0, MAX - 1)}…` : v || '(빈 문자열)';
  if (typeof v === 'number' || typeof v === 'boolean' || v === null) return String(v);
  if (Array.isArray(v)) return `목록 ${v.length}개`;
  if (v && typeof v === 'object') return `항목 ${Object.keys(v).length}개`;
  return '설정됨';
}

/** Values the same top-level key has in the other files (only files where it is set). */
export function otherScopeValues(path: Path, others: ScopeFile[]): ScopeValue[] {
  const out: ScopeValue[] = [];
  for (const o of others) {
    const v = getAt(o.data, path);
    if (v !== undefined) out.push({ id: o.id, name: o.name, text: briefValue(path, v) });
  }
  return out;
}

/** Parses file text for the comparison; unreadable or broken files are skipped. */
export function scopeFile(id: string, name: string, text: string | null): ScopeFile | null {
  if (text === null) return null;
  const p = parseLoose(text);
  if (p.error || !p.value || typeof p.value !== 'object') return null;
  return { id, name, data: p.value };
}
