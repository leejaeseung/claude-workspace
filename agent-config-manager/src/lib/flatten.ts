// Every setting a schema knows about, as a flat searchable list for the "설정 추가" palette.
import { isSecretKey, type Path } from './jsonc';
import { briefValue } from './scopes';
import { describe, resolve, widgetFor, type Schema, type Widget } from './schema';

export interface SettingEntry {
  path: Path;
  /** "permissions.defaultMode" */
  key: string;
  description: string;
  deprecated: boolean;
  widget: Widget['kind'];
  schema: Schema;
  /** Korean label from the curated "주요 설정" list, when the key has one. */
  label?: string;
}

const MAX_ENTRIES = 5000;

/**
 * Walks object properties (and the documented keys of open maps such as env) down to `maxDepth`.
 * Map entries with free-form names (agents.<name>) are not expanded; the palette adds the map itself.
 */
export function flattenSchema(root: Schema, maxDepth = 3): SettingEntry[] {
  const out: SettingEntry[] = [];
  const seen = new WeakSet<object>();

  const visit = (node: Schema | undefined, path: Path, depth: number) => {
    if (!node || out.length >= MAX_ENTRIES) return;
    const w = widgetFor(node, root);
    if (path.length) {
      const d = describe(node, root);
      out.push({ path, key: path.join('.'), description: d.text, deprecated: d.deprecated, widget: w.kind, schema: node });
    }
    if (depth >= maxDepth) return;
    const n = resolve(node, root);
    if (seen.has(n)) return;
    seen.add(n);
    if (w.kind === 'object') {
      for (const [k, child] of Object.entries(w.properties)) if (k !== '$schema') visit(child as Schema, [...path, k], depth + 1);
    } else if (w.kind === 'map' && w.known) {
      // Documented keys of an open map (Claude's env variables): leaves only.
      for (const [k, child] of Object.entries(w.known)) visit(child as Schema, [...path, k], maxDepth);
    }
  };

  visit(root, [], 0);
  return out;
}

/** Attaches the Korean labels of curated groups to the entries with the same key. */
export function withLabels(entries: SettingEntry[], groups: readonly { fields: readonly { path: Path; label: string }[] }[] | undefined): SettingEntry[] {
  if (!groups) return entries;
  const byKey = new Map<string, string>();
  for (const g of groups) for (const f of g.fields) byKey.set(f.path.join('.'), f.label);
  return entries.map((e) => (byKey.has(e.key) ? { ...e, label: byKey.get(e.key) } : e));
}

/** Keys the tools write themselves (changelog markers, one-time notices); listed after real settings. */
const INTERNAL_KEY = /^(lastChangelogVersion|radiusIntroShown|extensionChangelogVersions)$/;
export const isInternalKey = (e: SettingEntry) => INTERNAL_KEY.test(String(e.path[e.path.length - 1]));

/** Ranks entries for a query: key prefix, Korean label, key substring, then description. */
export function searchSettings(entries: SettingEntry[], query: string, limit = 60): SettingEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) {
    const top = entries.filter((e) => e.path.length === 1);
    return [...top.filter((e) => !isInternalKey(e)), ...top.filter(isInternalKey)].slice(0, limit);
  }
  const words = q.split(/\s+/);
  const scored: [number, SettingEntry][] = [];
  for (const e of entries) {
    const key = e.key.toLowerCase();
    const last = String(e.path[e.path.length - 1]).toLowerCase();
    const desc = e.description.toLowerCase();
    const label = (e.label ?? '').toLowerCase();
    let score = 0;
    for (const w of words) {
      if (last.startsWith(w)) score += 6;
      else if (label.includes(w)) score += 5;
      else if (key.includes(w)) score += 4;
      else if (desc.includes(w)) score += 1;
      else {
        score = 0;
        break;
      }
    }
    if (score > 0) scored.push([score - e.path.length * 0.1 - (e.deprecated ? 2 : 0) - (isInternalKey(e) ? 3 : 0), e]);
  }
  return scored
    .sort((a, b) => b[0] - a[0])
    .slice(0, limit)
    .map(([, e]) => e);
}

export interface ValueHit {
  path: Path;
  key: string;
  /** Masked, short display text of the current value. */
  preview: string;
  /** Why it matched: the name (e.g. agents.oracle) or the current value. */
  by: 'name' | 'value';
}

/** True when the value at `path` must not be matched or shown: any ancestor/own key looks like a credential, or it sits in env/headers. */
export const isMaskedPath = (path: Path): boolean => path.some((seg, i) => seg === 'env' || seg === 'headers' || isSecretKey(seg, path.slice(0, i + 1)));

/** Preview text for the palette: masked paths only say "설정됨". */
export const previewValue = (path: Path, v: unknown): string => (isMaskedPath(path) ? '설정됨' : briefValue(path, v));

const scalar = (v: unknown) => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean';

/**
 * Finds settings that are already set in the file by their name (including free-form map entries such as
 * agents.<name>, which the schema list does not expand) or by their current value. Secret values are never
 * matched or shown: a masked key only matches by name and previews as "설정됨".
 */
export function searchValues(value: unknown, query: string, limit = 30, maxDepth = 3): ValueHit[] {
  const q = query.trim().toLowerCase();
  if (!q || !value || typeof value !== 'object') return [];
  const out: ValueHit[] = [];
  const visit = (node: unknown, path: Path) => {
    if (out.length >= limit || !node || typeof node !== 'object' || Array.isArray(node)) return;
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      if (out.length >= limit) return;
      if (k === '$schema') continue;
      const p = [...path, k];
      const key = p.join('.');
      if (k.toLowerCase().includes(q) || (q.includes('.') && key.toLowerCase().includes(q))) out.push({ path: p, key, preview: previewValue(p, v), by: 'name' });
      else if (scalar(v) && !isMaskedPath(p) && String(v).toLowerCase().includes(q)) out.push({ path: p, key, preview: previewValue(p, v), by: 'value' });
      if (p.length < maxDepth) visit(v, p);
    }
  };
  visit(value, []);
  return out;
}
