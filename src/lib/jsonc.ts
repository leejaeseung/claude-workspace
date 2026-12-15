// All edits go through jsonc-parser: only the changed key is rewritten, so comments, key order and
// keys this app does not know about stay exactly as they were.
import { applyEdits, modify, parse, type FormattingOptions, type ParseError } from 'jsonc-parser';

export type Path = (string | number)[];

export function parseLoose(text: string): { value: unknown; error: boolean } {
  if (!text.trim()) return { value: {}, error: false };
  const errors: ParseError[] = [];
  const value = parse(text, errors, { allowTrailingComma: true });
  return { value: value ?? {}, error: errors.length > 0 };
}

/** Keeps the file's own indentation (tabs, 2 or 4 spaces). */
export function formattingOf(text: string): FormattingOptions {
  const m = text.match(/\n([ \t]+)\S/);
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  if (!m) return { insertSpaces: true, tabSize: 2, eol };
  if (m[1].startsWith('\t')) return { insertSpaces: false, tabSize: 1, eol };
  return { insertSpaces: true, tabSize: m[1].length >= 4 ? 4 : m[1].length, eol };
}

/** Sets (or with `undefined`, removes) the value at `path`, returning the new text. */
export function setAt(text: string, path: Path, value: unknown): string {
  const base = text.trim() ? text : '{}\n';
  const edits = modify(base, path, value, { formattingOptions: formattingOf(base) });
  let out = applyEdits(base, edits);
  if (!out.endsWith('\n')) out += '\n';
  return out;
}

export function getAt(value: unknown, path: Path): unknown {
  let cur: unknown = value;
  for (const k of path) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[k as string];
  }
  return cur;
}

export const samePath = (a: Path, b: Path) => a.length === b.length && a.every((k, i) => k === b[i]);

/** Line diff (LCS) for the save preview; config files are small enough for O(n·m). */
export function lineDiff(a: string, b: string): { type: ' ' | '+' | '-'; line: string }[] {
  const A = a.split('\n');
  const B = b.split('\n');
  const n = A.length;
  const m = B.length;
  if (n * m > 4_000_000) {
    return [...A.map((line) => ({ type: '-' as const, line })), ...B.map((line) => ({ type: '+' as const, line }))];
  }
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out: { type: ' ' | '+' | '-'; line: string }[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (A[i] === B[j]) {
      out.push({ type: ' ', line: A[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) out.push({ type: '-', line: A[i++] });
    else out.push({ type: '+', line: B[j++] });
  }
  while (i < n) out.push({ type: '-', line: A[i++] });
  while (j < m) out.push({ type: '+', line: B[j++] });
  return out;
}

/** Keys and values that look like credentials are masked in the UI. */
export function isSecretKey(key: string | number | undefined, path: Path = []): boolean {
  if (typeof key !== 'string') return false;
  if (/(api[_-]?key|token|secret|password|passwd|credential|auth(orization)?$|cookie|private[_-]?key)/i.test(key)) return true;
  // Values inside env / headers maps whose name suggests a credential.
  const parent = path[path.length - 2];
  return (parent === 'env' || parent === 'headers') && /(key|token|secret|pass|auth)/i.test(key);
}
