// Turns JSON Schema nodes into the editor widget to show. Only the subset these three tools use:
// $ref, anyOf/oneOf, enum/const, type, properties, additionalProperties, items.

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Schema = Record<string, any>;

export type Widget =
  | { kind: 'boolean' }
  | { kind: 'number'; integer: boolean; min?: number; max?: number }
  | { kind: 'string'; examples?: string[] }
  | { kind: 'enum'; options: (string | number | boolean)[]; allowCustom: boolean }
  | { kind: 'list'; options?: string[] }
  | { kind: 'objectList'; item: Schema }
  | { kind: 'object'; properties: Record<string, Schema>; extra: Schema | null }
  | { kind: 'map'; value: Schema; known?: Record<string, Schema> }
  | { kind: 'json' };

/** Follows local $ref pointers ("#/$defs/x", "#/definitions/x") and flattens allOf. */
export function resolve(node: Schema | undefined, root: Schema, depth = 0): Schema {
  if (!node || typeof node !== 'object') return {};
  let n = node;
  while (typeof n.$ref === 'string' && n.$ref.startsWith('#/') && depth < 20) {
    const target = n.$ref
      .slice(2)
      .split('/')
      .reduce((acc: any, key: string) => acc?.[key.replace(/~1/g, '/').replace(/~0/g, '~')], root);
    const { $ref: _r, ...rest } = n;
    n = { ...(target ?? {}), ...rest };
    depth++;
  }
  if (Array.isArray(n.allOf)) {
    const merged: Schema = { ...n };
    delete merged.allOf;
    for (const part of n.allOf) {
      const r = resolve(part, root, depth + 1);
      merged.properties = { ...(merged.properties ?? {}), ...(r.properties ?? {}) };
      for (const k of Object.keys(r)) if (!(k in merged)) merged[k] = r[k];
    }
    return merged;
  }
  return n;
}

const typesOf = (n: Schema): string[] => (Array.isArray(n.type) ? n.type : n.type ? [n.type] : []);

/** anyOf/oneOf alternatives, resolved, without the "null" branch. */
function alternatives(n: Schema, root: Schema): Schema[] {
  const alts = (n.anyOf ?? n.oneOf) as Schema[] | undefined;
  if (!Array.isArray(alts)) return [];
  return alts.map((a) => resolve(a, root)).filter((a) => !(typesOf(a).length === 1 && typesOf(a)[0] === 'null'));
}

function enumValues(n: Schema): (string | number | boolean)[] | null {
  if (Array.isArray(n.enum)) return (n.enum as unknown[]).filter((v): v is string | number | boolean => v !== null && typeof v !== 'object');
  if ('const' in n && n.const !== null && typeof n.const !== 'object') return [n.const as string | number | boolean];
  return null;
}

export function widgetFor(node: Schema | undefined, root: Schema): Widget {
  const n = resolve(node, root);
  const own = enumValues(n);
  if (own) return { kind: 'enum', options: own, allowCustom: false };

  const alts = alternatives(n, root);
  if (alts.length) {
    // All alternatives are fixed values, maybe plus a free string (e.g. theme: enum | "custom:<slug>").
    const fixed = alts.map(enumValues);
    if (fixed.some(Boolean) && alts.every((a, i) => fixed[i] || typesOf(a).join() === 'string')) {
      return { kind: 'enum', options: [...new Set(fixed.flat().filter((v) => v != null) as (string | number | boolean)[])], allowCustom: fixed.some((f) => !f) };
    }
    if (alts.length === 1) return widgetFor(alts[0], root);
    // e.g. boolean | "header", string | string[]: edit as JSON rather than guess.
    return { kind: 'json' };
  }

  const types = typesOf(n).filter((t) => t !== 'null');
  if (types.length > 1) return { kind: 'json' };
  switch (types[0]) {
    case 'boolean':
      return { kind: 'boolean' };
    case 'integer':
    case 'number':
      return { kind: 'number', integer: types[0] === 'integer', min: n.minimum, max: n.maximum };
    case 'string':
      return { kind: 'string', examples: Array.isArray(n.examples) ? n.examples.filter((x: unknown) => typeof x === 'string') : undefined };
    case 'array': {
      const item = resolve(n.items, root);
      const itemEnum = enumValues(item);
      if (itemEnum && itemEnum.every((v) => typeof v === 'string')) return { kind: 'list', options: itemEnum as string[] };
      if (typesOf(item).join() === 'string' || (!item.type && !item.properties && !alternatives(item, root).length)) return { kind: 'list' };
      const iw = widgetFor(item, root);
      if (iw.kind === 'object') return { kind: 'objectList', item };
      if (iw.kind === 'enum' && iw.options.every((v) => typeof v === 'string')) return { kind: 'list', options: iw.options as string[] };
      return { kind: 'json' };
    }
    case 'object':
    case undefined: {
      const extraRaw = extraSchema(n);
      if (n.properties && Object.keys(n.properties).length) {
        // Open-ended maps that merely document many well-known keys (env: 340 variables) read
        // better as key-value rows with suggestions than as hundreds of fields.
        if (extraRaw && Object.keys(n.properties).length >= 8) return { kind: 'map', value: extraRaw, known: n.properties };
        return { kind: 'object', properties: n.properties, extra: extraRaw ? resolve(extraRaw, root) : null };
      }
      if (extraRaw) return { kind: 'map', value: extraRaw };
      if (types[0] === 'object') return { kind: 'map', value: {} };
      return { kind: 'json' };
    }
    default:
      return { kind: 'json' };
  }
}

/** Schema for keys not listed in `properties`: additionalProperties, or the first patternProperties entry. */
function extraSchema(n: Schema): Schema | null {
  if (n.additionalProperties && typeof n.additionalProperties === 'object') return n.additionalProperties;
  if (n.patternProperties && typeof n.patternProperties === 'object') {
    const first = Object.values(n.patternProperties)[0];
    if (first && typeof first === 'object') return first as Schema;
  }
  return null;
}

/** Child schema at `key` of an object/map node (for curated paths like "permissions.defaultMode"). */
export function childSchema(node: Schema | undefined, key: string, root: Schema): Schema | undefined {
  const n = resolve(node, root);
  if (n.properties?.[key]) return n.properties[key];
  const extra = extraSchema(n);
  if (extra) return extra;
  for (const alt of alternatives(n, root)) {
    const c = childSchema(alt, key, root);
    if (c) return c;
  }
  return undefined;
}

export function schemaAt(root: Schema, path: (string | number)[]): Schema | undefined {
  let cur: Schema | undefined = root;
  for (const key of path) {
    if (!cur) return undefined;
    if (typeof key === 'number') cur = resolve(cur, root).items;
    else cur = childSchema(cur, key, root);
  }
  return cur;
}

export function describe(node: Schema | undefined, root: Schema): { text: string; deprecated: boolean } {
  const n = resolve(node, root);
  const text = typeof n.description === 'string' ? n.description : typeof n.markdownDescription === 'string' ? n.markdownDescription : '';
  return { text, deprecated: n.deprecated === true || /\bdeprecated\b/i.test(text.slice(0, 160)) };
}

export function defaultOf(node: Schema | undefined, root: Schema): unknown {
  return resolve(node, root).default;
}

/** Returns a warning when `value` clearly does not fit `widget` (shown, but never blocks saving). */
export function mismatch(w: Widget, value: unknown): string | null {
  if (value === undefined) return null;
  switch (w.kind) {
    case 'boolean':
      return typeof value === 'boolean' ? null : '참/거짓 값이어야 합니다';
    case 'number':
      if (typeof value !== 'number') return '숫자여야 합니다';
      if (w.integer && !Number.isInteger(value)) return '정수여야 합니다';
      if (w.min !== undefined && value < w.min) return `${w.min} 이상이어야 합니다`;
      if (w.max !== undefined && value > w.max) return `${w.max} 이하여야 합니다`;
      return null;
    case 'string':
      return typeof value === 'string' ? null : '문자열이어야 합니다';
    case 'enum':
      return w.options.includes(value as string) || (w.allowCustom && typeof value === 'string') ? null : `허용 값: ${w.options.join(', ')}`;
    case 'list':
    case 'objectList':
      return Array.isArray(value) ? null : '목록이어야 합니다';
    case 'object':
    case 'map':
      return value && typeof value === 'object' && !Array.isArray(value) ? null : '객체여야 합니다';
    default:
      return null;
  }
}
