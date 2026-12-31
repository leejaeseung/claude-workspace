// Read-only config diagnosis. Reports keys the schema does not list and suspicious model ids.
// It never edits anything and never carries values (only key paths), so secrets cannot leak into the list.
import { modelCheck } from './models';
import { resolve, widgetFor, type Schema } from './schema';

export type DiagPath = (string | number)[];

export interface DiagIssue {
  kind: 'unknown-key' | 'model';
  path: DiagPath;
  /** Short label shown in the list. */
  label: string;
  /** Explanation; never states that the upstream rejects the value. */
  message: string;
}

const MAX_ISSUES = 100;
const MAX_DEPTH = 6;

/** `known` = model ids seen in the file (same source as the model hints). */
export function diagnose(value: unknown, root: Schema | null, known: readonly string[] = []): DiagIssue[] {
  const out: DiagIssue[] = [];
  if (!value || typeof value !== 'object' || Array.isArray(value)) return out;

  const visit = (node: unknown, schema: Schema | undefined, path: DiagPath, depth: number) => {
    if (out.length >= MAX_ISSUES || depth > MAX_DEPTH || !node || typeof node !== 'object' || Array.isArray(node)) return;
    const obj = node as Record<string, unknown>;
    const w = schema && root ? widgetFor(schema, root) : null;
    for (const [k, v] of Object.entries(obj)) {
      if (out.length >= MAX_ISSUES) return;
      if (k === '$schema') continue;
      const p = [...path, k];
      let child: Schema | undefined;
      if (w?.kind === 'object') {
        if (w.properties[k]) child = w.properties[k];
        else if (w.extra) child = w.extra;
        else if (resolve(schema, root as Schema).additionalProperties === true) child = undefined;
        else {
          out.push({ kind: 'unknown-key', path: p, label: p.join('.'), message: '이 파일의 스키마에 없는 키입니다. 업스트림이 허용할 수도 있어 틀렸다는 뜻은 아닙니다.' });
          continue;
        }
      } else if (w?.kind === 'map') {
        child = w.known?.[k] ?? w.value;
      }
      if (k === 'model' && typeof v === 'string' && (path[0] === 'agents' || path[0] === 'categories') && path.length === 2) {
        const c = modelCheck(v, known.filter((x) => x !== v));
        if (c) out.push({ kind: 'model', path: p, label: p.join('.'), message: `${c.label}: ${c.message}` });
      }
      if (v && typeof v === 'object') visit(v, child ? resolve(child, root as Schema) : undefined, p, depth + 1);
    }
  };
  visit(value, root ?? undefined, [], 0);
  return out;
}
