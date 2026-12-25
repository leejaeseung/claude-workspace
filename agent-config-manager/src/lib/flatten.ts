// Every setting a schema knows about, as a flat searchable list for the "설정 추가" palette.
import type { Path } from './jsonc';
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
