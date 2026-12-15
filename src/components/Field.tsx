// One setting, rendered from its JSON Schema. Objects, maps and object lists recurse.
import { useEffect, useMemo, useState } from 'react';

import { MAP_KEY_SUGGESTIONS } from '../lib/curated';
import { isSecretKey, type Path } from '../lib/jsonc';
import { defaultOf, describe, mismatch, resolve, widgetFor, type Schema, type Widget } from '../lib/schema';

export interface FieldCtx {
  root: Schema;
  schemaId: string;
  readonly: boolean;
  onSet: (path: Path, value: unknown) => void;
}

interface Props {
  ctx: FieldCtx;
  schema: Schema | undefined;
  path: Path;
  value: unknown;
  label?: string;
  hint?: string;
  depth?: number;
}

const keyOf = (path: Path) => path[path.length - 1];
const fmt = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v));

function initialFor(w: Widget): unknown {
  switch (w.kind) {
    case 'boolean':
      return true;
    case 'number':
      return w.min ?? 0;
    case 'enum':
      return w.options[0];
    case 'list':
    case 'objectList':
      return [];
    case 'object':
    case 'map':
      return {};
    default:
      return '';
  }
}

function Description({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  if (!text) return null;
  const short = text.length > 180 && !open;
  return (
    <div className="desc">
      {short ? `${text.slice(0, 180).trimEnd()}… ` : `${text} `}
      {text.length > 180 ? (
        <button type="button" className="link" onClick={() => setOpen(!open)}>
          {open ? '접기' : '더 보기'}
        </button>
      ) : null}
    </div>
  );
}

export function Field({ ctx, schema, path, value, label, hint, depth = 0 }: Props) {
  const w = useMemo(() => widgetFor(schema, ctx.root), [schema, ctx.root]);
  const { text, deprecated } = useMemo(() => describe(schema, ctx.root), [schema, ctx.root]);
  const def = useMemo(() => defaultOf(schema, ctx.root), [schema, ctx.root]);
  const warn = mismatch(w, value);
  const key = keyOf(path);
  const isSet = value !== undefined;
  const set = (v: unknown) => ctx.onSet(path, v);

  const nested = w.kind === 'object' || w.kind === 'map' || w.kind === 'objectList';
  const head = (
    <div className="field-head">
      <span className="field-label">
        {label ?? String(key)}
        {label && label !== key ? <code className="field-key">{path.join('.')}</code> : null}
        {deprecated ? <span className="badge warn">사용 중단</span> : null}
        {isSet ? <span className="dot" title="파일에 값이 있습니다" /> : null}
      </span>
      {!isSet && def !== undefined && !nested ? <span className="muted">기본값 {fmt(def)}</span> : null}
      {isSet && !ctx.readonly ? (
        <button type="button" className="link danger" onClick={() => set(undefined)} title="파일에서 이 키를 지웁니다">
          해제
        </button>
      ) : null}
    </div>
  );

  const body = <Editor ctx={ctx} w={w} schema={schema} path={path} value={value} set={set} depth={depth} />;

  if (nested) {
    return (
      <details className={`field nested depth-${Math.min(depth, 3)}`} open={depth === 0 && isSet}>
        <summary>{head}</summary>
        {hint ? <div className="hint">{hint}</div> : null}
        <Description text={text} />
        {warn ? <div className="warn-text">⚠ {warn}</div> : null}
        {body}
      </details>
    );
  }
  return (
    <div className="field">
      {head}
      {hint ? <div className="hint">{hint}</div> : null}
      <Description text={text} />
      {body}
      {warn ? <div className="warn-text">⚠ {warn} (저장은 할 수 있습니다)</div> : null}
    </div>
  );
}

interface EditorProps {
  ctx: FieldCtx;
  w: Widget;
  schema: Schema | undefined;
  path: Path;
  value: unknown;
  set: (v: unknown) => void;
  depth: number;
}

function Editor({ ctx, w, schema, path, value, set, depth }: EditorProps) {
  const ro = ctx.readonly;
  switch (w.kind) {
    case 'boolean':
      return (
        <div className="segmented">
          {[
            ['미설정', undefined],
            ['켜기', true],
            ['끄기', false],
          ].map(([lbl, v]) => (
            <button key={String(lbl)} type="button" disabled={ro} className={value === v ? 'on' : ''} onClick={() => set(v)}>
              {lbl as string}
            </button>
          ))}
        </div>
      );
    case 'number':
      return <NumberInput value={value} set={set} readonly={ro} min={w.min} max={w.max} />;
    case 'string':
      return <TextInput value={value} set={set} readonly={ro} secret={isSecretKey(keyOf(path), path)} examples={w.examples} />;
    case 'enum':
      return <EnumInput w={w} value={value} set={set} readonly={ro} />;
    case 'list':
      return <ListInput options={w.options} value={value} set={set} readonly={ro} />;
    case 'map':
      return <MapInput ctx={ctx} w={w} schema={schema} path={path} value={value} depth={depth} />;
    case 'object':
      return <ObjectInput ctx={ctx} w={w} path={path} value={value} depth={depth} />;
    case 'objectList':
      return <ObjectListInput ctx={ctx} item={w.item} path={path} value={value} set={set} depth={depth} />;
    default:
      return <JsonInput value={value} set={set} readonly={ro} />;
  }
}

/** Text edits are committed on blur / Enter, so each keystroke does not rewrite the file. */
function TextInput({ value, set, readonly, secret, examples }: { value: unknown; set: (v: unknown) => void; readonly: boolean; secret: boolean; examples?: string[] }) {
  const [draft, setDraft] = useState(typeof value === 'string' ? value : '');
  const [reveal, setReveal] = useState(false);
  useEffect(() => setDraft(typeof value === 'string' ? value : ''), [value]);
  const listId = useMemo(() => (examples?.length ? `ex-${Math.random().toString(36).slice(2)}` : undefined), [examples]);
  const commit = () => {
    if (draft === (value ?? '')) return;
    set(draft === '' && value === undefined ? undefined : draft);
  };
  return (
    <div className="row">
      <input
        className="input"
        type={secret && !reveal ? 'password' : 'text'}
        value={draft}
        placeholder="설정 안 함"
        readOnly={readonly}
        list={listId}
        spellCheck={false}
        autoComplete="off"
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && commit()}
      />
      {listId ? (
        <datalist id={listId}>
          {examples!.map((x) => (
            <option key={x} value={x} />
          ))}
        </datalist>
      ) : null}
      {secret ? (
        <button type="button" className="icon" title={reveal ? '가리기' : '보기'} onClick={() => setReveal(!reveal)}>
          {reveal ? '🙈' : '👁'}
        </button>
      ) : null}
    </div>
  );
}

function NumberInput({ value, set, readonly, min, max }: { value: unknown; set: (v: unknown) => void; readonly: boolean; min?: number; max?: number }) {
  const [draft, setDraft] = useState(typeof value === 'number' ? String(value) : '');
  useEffect(() => setDraft(typeof value === 'number' ? String(value) : ''), [value]);
  const commit = () => {
    if (draft.trim() === '') return value !== undefined && set(undefined);
    const n = Number(draft);
    if (!Number.isNaN(n) && n !== value) set(n);
  };
  return (
    <input
      className="input narrow"
      type="number"
      value={draft}
      min={min}
      max={max}
      placeholder="설정 안 함"
      readOnly={readonly}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && commit()}
    />
  );
}

function EnumInput({ w, value, set, readonly }: { w: Extract<Widget, { kind: 'enum' }>; value: unknown; set: (v: unknown) => void; readonly: boolean }) {
  const known = value === undefined || w.options.includes(value as string);
  const [custom, setCustom] = useState(!known);
  if (custom && w.allowCustom) {
    return (
      <div className="row">
        <TextInput value={value} set={set} readonly={readonly} secret={false} />
        <button type="button" className="link" onClick={() => setCustom(false)}>
          목록에서 고르기
        </button>
      </div>
    );
  }
  return (
    <select
      className="input"
      disabled={readonly}
      value={value === undefined ? '__unset' : known ? JSON.stringify(value) : '__other'}
      onChange={(e) => {
        const v = e.target.value;
        if (v === '__unset') set(undefined);
        else if (v === '__custom') setCustom(true);
        else if (v !== '__other') set(JSON.parse(v));
      }}>
      <option value="__unset">(설정 안 함)</option>
      {w.options.map((o) => (
        <option key={JSON.stringify(o)} value={JSON.stringify(o)}>
          {String(o)}
        </option>
      ))}
      {!known ? <option value="__other">{fmt(value)} (목록에 없음)</option> : null}
      {w.allowCustom ? <option value="__custom">직접 입력…</option> : null}
    </select>
  );
}

function ListInput({ options, value, set, readonly }: { options?: string[]; value: unknown; set: (v: unknown) => void; readonly: boolean }) {
  const items = Array.isArray(value) ? (value as unknown[]) : [];
  const [draft, setDraft] = useState('');
  const add = (v: string) => {
    const t = v.trim();
    if (!t || items.includes(t)) return;
    set([...items, t]);
    setDraft('');
  };
  if (options?.length) {
    const extra = items.filter((x) => !options.includes(x as string));
    return (
      <div className="checks">
        {options.map((o) => (
          <label key={o} className="check">
            <input
              type="checkbox"
              disabled={readonly}
              checked={items.includes(o)}
              onChange={(e) => set(e.target.checked ? [...items, o] : items.filter((x) => x !== o))}
            />
            {o}
          </label>
        ))}
        {extra.map((x) => (
          <span key={fmt(x)} className="chip">
            {fmt(x)} <em>(목록에 없음)</em>
            {!readonly ? <button type="button" onClick={() => set(items.filter((y) => y !== x))}>✕</button> : null}
          </span>
        ))}
      </div>
    );
  }
  return (
    <div className="list">
      {items.map((x, i) => (
        <div key={`${i}-${fmt(x)}`} className="list-row">
          <code>{fmt(x)}</code>
          {!readonly ? (
            <span className="list-actions">
              <button type="button" className="icon" disabled={i === 0} onClick={() => set(items.map((y, j) => (j === i - 1 ? x : j === i ? items[i - 1] : y)))} title="위로">
                ↑
              </button>
              <button type="button" className="icon" onClick={() => set(items.filter((_, j) => j !== i))} title="삭제">
                ✕
              </button>
            </span>
          ) : null}
        </div>
      ))}
      {!readonly ? (
        <div className="row">
          <input className="input" value={draft} placeholder="새 항목 입력 후 Enter" spellCheck={false} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add(draft)} />
          <button type="button" onClick={() => add(draft)}>
            추가
          </button>
        </div>
      ) : null}
    </div>
  );
}

function MapInput({ ctx, w, schema, path, value, depth }: { ctx: FieldCtx; w: Extract<Widget, { kind: 'map' }>; schema: Schema | undefined; path: Path; value: unknown; depth: number }) {
  const obj = value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const [draft, setDraft] = useState('');
  const resolved = resolve(schema, ctx.root);
  const suggestions = useMemo(() => {
    const own = w.known ? Object.keys(w.known) : [];
    const extra = MAP_KEY_SUGGESTIONS[`${ctx.schemaId}:${String(keyOf(path))}`] ?? [];
    const fromNames = Array.isArray(resolved.propertyNames?.enum) ? (resolved.propertyNames.enum as string[]) : [];
    return [...new Set([...extra, ...fromNames, ...own])].filter((k) => !(k in obj));
  }, [w.known, ctx.schemaId, path, resolved, obj]);
  const listId = useMemo(() => `keys-${Math.random().toString(36).slice(2)}`, []);
  const valueSchema = (k: string) => w.known?.[k] ?? w.value;
  const add = () => {
    const k = draft.trim();
    if (!k || k in obj) return;
    ctx.onSet([...path, k], initialFor(widgetFor(valueSchema(k), ctx.root)));
    setDraft('');
  };
  const keys = Object.keys(obj);
  return (
    <div className="map">
      {keys.length === 0 ? <div className="muted">항목 없음</div> : null}
      {keys.map((k) => (
        <Field key={k} ctx={ctx} schema={valueSchema(k)} path={[...path, k]} value={obj[k]} depth={depth + 1} />
      ))}
      {!ctx.readonly ? (
        <div className="row add-row">
          <input className="input" list={listId} value={draft} placeholder="새 키 이름" spellCheck={false} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
          <datalist id={listId}>
            {suggestions.slice(0, 400).map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
          <button type="button" onClick={add}>
            추가
          </button>
        </div>
      ) : null}
    </div>
  );
}

function ObjectInput({ ctx, w, path, value, depth }: { ctx: FieldCtx; w: Extract<Widget, { kind: 'object' }>; path: Path; value: unknown; depth: number }) {
  const obj = value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const [all, setAll] = useState(false);
  const props = Object.keys(w.properties);
  const setKeys = props.filter((k) => k in obj);
  const shown = all || props.length <= 10 ? props : setKeys;
  const extraKeys = Object.keys(obj).filter((k) => !(k in w.properties));
  return (
    <div className="object">
      {shown.map((k) => (
        <Field key={k} ctx={ctx} schema={w.properties[k]} path={[...path, k]} value={obj[k]} depth={depth + 1} />
      ))}
      {props.length > 10 ? (
        <button type="button" className="link" onClick={() => setAll(!all)}>
          {all ? '설정한 항목만 보기' : `모든 항목 보기 (${props.length}개 중 ${setKeys.length}개 설정됨)`}
        </button>
      ) : null}
      {extraKeys.map((k) => (
        <Field key={k} ctx={ctx} schema={w.extra ?? undefined} path={[...path, k]} value={obj[k]} depth={depth + 1} />
      ))}
    </div>
  );
}

function ObjectListInput({ ctx, item, path, value, set, depth }: { ctx: FieldCtx; item: Schema; path: Path; value: unknown; set: (v: unknown) => void; depth: number }) {
  const items = Array.isArray(value) ? value : [];
  return (
    <div className="object-list">
      {items.map((it, i) => {
        const title = it && typeof it === 'object' ? ((it as Record<string, unknown>).id ?? (it as Record<string, unknown>).name ?? `#${i + 1}`) : `#${i + 1}`;
        return (
          <div key={i} className="card">
            <div className="card-head">
              <strong>{String(title)}</strong>
              {!ctx.readonly ? (
                <button type="button" className="link danger" onClick={() => set(items.filter((_, j) => j !== i))}>
                  삭제
                </button>
              ) : null}
            </div>
            <Field ctx={ctx} schema={item} path={[...path, i]} value={it} label="항목" depth={depth + 1} />
          </div>
        );
      })}
      {!ctx.readonly ? (
        <button type="button" onClick={() => set([...items, {}])}>
          + 항목 추가
        </button>
      ) : null}
    </div>
  );
}

function JsonInput({ value, set, readonly }: { value: unknown; set: (v: unknown) => void; readonly: boolean }) {
  const show = (v: unknown) => (v === undefined ? '' : JSON.stringify(v, null, 2));
  const [draft, setDraft] = useState(show(value));
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => setDraft(show(value)), [value]);
  const commit = () => {
    if (draft.trim() === '') {
      setErr(null);
      if (value !== undefined) set(undefined);
      return;
    }
    try {
      const v = JSON.parse(draft);
      setErr(null);
      if (JSON.stringify(v) !== JSON.stringify(value)) set(v);
    } catch {
      setErr('JSON 형식이 아닙니다. 고친 뒤 다른 곳을 누르면 반영됩니다.');
    }
  };
  return (
    <div>
      <textarea className="input code" rows={Math.min(14, Math.max(3, draft.split('\n').length))} value={draft} placeholder="설정 안 함 (JSON으로 입력)" readOnly={readonly} spellCheck={false} onChange={(e) => setDraft(e.target.value)} onBlur={commit} />
      {err ? <div className="warn-text">{err}</div> : null}
    </div>
  );
}
