// One setting, rendered from its JSON Schema. Objects, maps and object lists recurse.
import { undoKey } from '../lib/hotkeys';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { MAP_KEY_SUGGESTIONS } from '../lib/curated';
import { copyName, isSecretKey, type Path } from '../lib/jsonc';
import { labelFor, offListFor, tableKind } from '../lib/omoc';
import { buildRule, isPermissionList, MAP_PRESETS, RULE_TOOLS } from '../lib/presets';
import { defaultOf, describe, mismatch, resolve, widgetFor, type Schema, type Widget } from '../lib/schema';
import { otherScopeValues, type ScopeFile } from '../lib/scopes';
import { AgentTable } from './AgentTable';

export interface FieldCtx {
  root: Schema;
  schemaId: string;
  readonly: boolean;
  onSet: (path: Path, value: unknown) => void;
  /** Applies several sets as ONE undo step (each still goes through jsonc-parser, so comments survive). */
  onBatch: (edits: [Path, unknown][]) => void;
  /** Renames a key of the object at `objPath`, keeping its position. */
  onRename: (objPath: Path, from: string, to: string) => void;
  /** Setting to scroll to and open (after "설정 추가"). */
  focus?: Path | null;
  /** Model ids used anywhere in the file, suggested in model inputs. */
  models?: string[];
  /** Parsed file content, for settings that depend on a sibling (agent off switches). */
  data?: unknown;
  /** Same-schema files in other scopes (read-only), for the "also set in" chips. */
  others?: ScopeFile[];
}

interface Props {
  ctx: FieldCtx;
  schema: Schema | undefined;
  path: Path;
  value: unknown;
  label?: string;
  hint?: string;
  depth?: number;
  /** Extra buttons in the header (map entries: rename, duplicate). */
  actions?: ReactNode;
  /** Start a nested field unfolded. */
  defaultOpen?: boolean;
}

const keyOf = (path: Path) => path[path.length - 1];
const fmt = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v));
const startsWith = (path: Path, prefix: Path) => prefix.length <= path.length && prefix.every((k, i) => path[i] === k);

/** Value a setting gets when it is added without the user typing one yet. */
export function initialFor(w: Widget): unknown {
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

/** The schema's own (English) description: one muted line, the full text on request. */
function Description({ text, open, onToggle }: { text: string; open: boolean; onToggle: () => void }) {
  if (!text) return null;
  return (
    <div className={`desc ${open ? 'open' : 'clamp'}`} onClick={onToggle} title={open ? '' : '눌러서 전체 설명 보기'}>
      {text}
    </div>
  );
}

const isHarness = (k: string | number | undefined) => typeof k === 'string' && /^\[.+\]$/.test(k);

/** Korean label for oh-my-opencode / omo keys at the top level or inside a "[harness]" block. */
function autoLabel(schemaId: string, path: Path): string | undefined {
  if (schemaId !== 'omo' && schemaId !== 'omoc') return undefined;
  if (path.length === 1 || (path.length === 2 && isHarness(path[0]))) return labelFor(String(path[path.length - 1]));
  return undefined;
}

export function Field({ ctx, schema, path, value, label: givenLabel, hint, depth = 0, actions, defaultOpen }: Props) {
  const w = useMemo(() => widgetFor(schema, ctx.root), [schema, ctx.root]);
  const { text, deprecated } = useMemo(() => describe(schema, ctx.root), [schema, ctx.root]);
  const def = useMemo(() => defaultOf(schema, ctx.root), [schema, ctx.root]);
  const [descOpen, setDescOpen] = useState(false);
  const warn = mismatch(w, value);
  const key = keyOf(path);
  const label = givenLabel ?? autoLabel(ctx.schemaId, path);
  const isSet = value !== undefined;
  const set = (v: unknown) => ctx.onSet(path, v);
  const table = tableKind(ctx.schemaId, path);

  const focused = !!ctx.focus && ctx.focus.length === path.length && startsWith(ctx.focus, path);
  const onFocusPath = !!ctx.focus && startsWith(ctx.focus, path);
  const ref = useRef<HTMLDivElement & HTMLDetailsElement>(null);
  useEffect(() => {
    if (focused) ref.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [focused]);

  const nested = !table && (w.kind === 'object' || w.kind === 'map' || w.kind === 'objectList');
  // With a Korean label or hint the English description stays folded until asked for.
  const quietDesc = !!(label || hint);
  const head = (
    <div className="field-head">
      <span className="field-label">
        {label ?? String(key)}
        {label && label !== key ? <code className="field-key">{depth === 0 ? path.join('.') : String(key)}</code> : null}
        {deprecated ? <span className="badge warn">사용 중단</span> : null}
        {isSet ? <span className="badge set" title="파일에 값이 있습니다">설정됨</span> : null}
        {depth === 0 && path.length === 1 && ctx.others?.length
          ? otherScopeValues(path, ctx.others).map((o) => (
              <span key={o.id} className="badge scope" aria-label={`${o.name} 설정 파일의 같은 키 값: ${o.text}`} title={`${o.name} 설정 파일에도 이 키가 있습니다(읽기 전용 표시). 어느 쪽이 적용되는지는 도구의 우선순위 규칙을 확인하세요.`}>
                {o.name}: {o.text}
              </span>
            ))
          : null}
        {text && quietDesc ? (
          <button type="button" className={`info ${descOpen ? 'on' : ''}`} title="스키마 설명 보기" onClick={(e) => (e.preventDefault(), setDescOpen(!descOpen))}>
            ?
          </button>
        ) : null}
      </span>
      {!isSet && def !== undefined && !nested && !table ? <span className="muted small">기본값 {fmt(def)}</span> : null}
      <span className="field-actions">
        {!isSet && nested && !ctx.readonly ? (
          <button type="button" className="link" onClick={(e) => (e.preventDefault(), set(initialFor(w)))}>
            추가
          </button>
        ) : null}
        {actions}
        {isSet && !ctx.readonly ? (
          <button type="button" className="link danger" onClick={(e) => (e.preventDefault(), set(undefined))} title={nested || table ? `이 그룹 안의 설정 전부를 파일에서 지워 기본값으로 되돌립니다 (${undoKey()}로 되돌리기)` : `이 키 하나만 파일에서 지워 기본값으로 되돌립니다 (${undoKey()}로 되돌리기)`}>
            {nested || table ? '그룹 전체 기본값으로' : '기본값으로'}
          </button>
        ) : null}
      </span>
    </div>
  );
  const desc = quietDesc ? (descOpen ? <Description text={text} open onToggle={() => setDescOpen(false)} /> : null) : <Description text={text} open={descOpen} onToggle={() => setDescOpen(!descOpen)} />;
  const cls = `field ${isSet ? 'is-set' : 'is-unset'} ${focused ? 'focused' : ''}`;

  if (table) {
    return (
      <div ref={ref} className={`${cls} table-field`}>
        {head}
        {hint ? <div className="hint">{hint}</div> : null}
        {desc}
        <AgentTable ctx={ctx} path={path} value={value} kind={table} />
      </div>
    );
  }

  const body = <Editor ctx={ctx} w={w} schema={schema} path={path} value={value} set={set} depth={depth} />;

  if (nested) {
    return (
      <details ref={ref} className={`${cls} nested depth-${Math.min(depth, 3)}`} open={(depth === 0 && isSet) || defaultOpen || onFocusPath || undefined}>
        <summary>{head}</summary>
        {hint ? <div className="hint">{hint}</div> : null}
        {desc}
        {warn ? <div className="warn-text">⚠ {warn}</div> : null}
        {body}
      </details>
    );
  }
  return (
    <div ref={ref} className={`${cls} simple depth-${Math.min(depth, 3)}`}>
      <div className="field-info">
        {head}
        {hint ? <div className="hint">{hint}</div> : null}
        {desc}
      </div>
      <div className="field-control">
        {body}
        {warn ? <div className="warn-text">⚠ {warn} (저장은 할 수 있습니다)</div> : null}
      </div>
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
            <button key={String(lbl)} type="button" disabled={ro} className={value === v ? (v === undefined ? 'on unset' : 'on') : ''} onClick={() => set(v)}>
              {lbl as string}
            </button>
          ))}
        </div>
      );
    case 'number':
      return <NumberInput value={value} set={set} readonly={ro} min={w.min} max={w.max} />;
    case 'string':
      return <TextInput value={value} set={set} readonly={ro} secret={isSecretKey(keyOf(path), path)} examples={w.examples} multiline={MULTILINE_KEYS.has(String(keyOf(path))) && !w.examples?.length && !isSecretKey(keyOf(path), path)} />;
    case 'enum':
      return <EnumInput w={w} value={value} set={set} readonly={ro} />;
    case 'list': {
      const off = !w.options?.length ? offListFor(ctx.schemaId, path) : undefined;
      return <ListInput options={w.options ?? off} offList={String(keyOf(path)).startsWith('disabled_')} value={value} set={set} readonly={ro} ruleBuilder={isPermissionList(ctx.schemaId, path)} />;
    }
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

/** Free-text prompt fields: long, often several lines. */
const MULTILINE_KEYS = new Set(['prompt_append', 'prompt']);

/** Text edits are committed on blur / Enter, so each keystroke does not rewrite the file. */

function TextInput({ value, set, readonly, secret, examples, multiline }: { value: unknown; set: (v: unknown) => void; readonly: boolean; secret: boolean; examples?: string[]; multiline?: boolean }) {
  const [draft, setDraft] = useState(typeof value === 'string' ? value : '');
  const [reveal, setReveal] = useState(false);
  useEffect(() => setDraft(typeof value === 'string' ? value : ''), [value]);
  const listId = useMemo(() => (examples?.length ? `ex-${Math.random().toString(36).slice(2)}` : undefined), [examples]);
  const commit = () => {
    if (draft === (value ?? '')) return;
    set(draft === '' && value === undefined ? undefined : draft);
  };
  if (multiline)
    return (
      <div>
        <textarea className="input" rows={Math.min(10, Math.max(3, draft.split('\n').length + 1))} value={draft} placeholder="설정 안 함" readOnly={readonly} spellCheck={false} onChange={(e) => setDraft(e.target.value)} onBlur={commit} />
        <div className="muted small">{draft.length}자 · 줄바꿈은 Enter, 입력칸을 벗어나면 반영됩니다</div>
      </div>
    );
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

/** One list item: click to edit in place, Enter/blur to keep, Esc to cancel. */
function ListItem({ item, readonly, onChange, onRemove, onUp, onDown }: { item: unknown; readonly: boolean; onChange: (v: string) => void; onRemove: () => void; onUp?: () => void; onDown?: () => void }) {
  const [editing, setEditing] = useState<string | null>(null);
  if (editing !== null) {
    const done = () => {
      const t = editing.trim();
      setEditing(null);
      if (t && t !== item) onChange(t);
    };
    return (
      <div className="list-row">
        <input
          className="input code"
          autoFocus
          value={editing}
          spellCheck={false}
          onChange={(e) => setEditing(e.target.value)}
          onBlur={done}
          onKeyDown={(e) => {
            if (e.key === 'Enter') done();
            if (e.key === 'Escape') setEditing(null);
          }}
        />
      </div>
    );
  }
  return (
    <div className="list-row">
      <code className={readonly ? '' : 'editable'} title={readonly ? '' : '눌러서 고치기'} onClick={() => !readonly && typeof item === 'string' && setEditing(item)}>
        {fmt(item)}
      </code>
      {!readonly ? (
        <span className="list-actions">
          <button type="button" className="icon" disabled={!onUp} onClick={onUp} title="위로">
            ↑
          </button>
          <button type="button" className="icon" disabled={!onDown} onClick={onDown} title="아래로">
            ↓
          </button>
          <button type="button" className="icon" onClick={onRemove} title="삭제">
            ✕
          </button>
        </span>
      ) : null}
    </div>
  );
}

/** Claude Code permission rule helper: pick a tool, type the specifier, get "Tool(spec)". */
function RuleBuilder({ onAdd }: { onAdd: (rule: string) => void }) {
  const [tool, setTool] = useState(RULE_TOOLS[0].tool);
  const [spec, setSpec] = useState('');
  const info = RULE_TOOLS.find((t) => t.tool === tool)!;
  const rule = buildRule(tool, spec);
  const add = () => {
    if (!rule) return;
    onAdd(rule);
    setSpec('');
  };
  return (
    <div className="rule-builder">
      <div className="row">
        <select className="input narrow" value={tool} onChange={(e) => setTool(e.target.value)}>
          {RULE_TOOLS.map((t) => (
            <option key={t.tool} value={t.tool}>
              {t.tool === 'mcp__' ? 'MCP 도구' : t.tool}
            </option>
          ))}
        </select>
        <input className="input" value={spec} placeholder={info.placeholder} spellCheck={false} onChange={(e) => setSpec(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <button type="button" onClick={add} disabled={!rule}>
          규칙 추가
        </button>
      </div>
      <div className="hint">
        {info.hint}
        {rule ? (
          <>
            {' '}
            → <code>{rule}</code>
          </>
        ) : null}
      </div>
    </div>
  );
}

function ListInput({ options, offList, value, set, readonly, ruleBuilder }: { options?: string[]; offList?: boolean; value: unknown; set: (v: unknown) => void; readonly: boolean; ruleBuilder?: boolean }) {
  const items = Array.isArray(value) ? (value as unknown[]) : [];
  const [draft, setDraft] = useState('');
  /** Adds one or more items (pasting several lines adds each line). */
  const add = (raw: string) => {
    const fresh = raw
      .split('\n')
      .map((s) => s.trim())
      .filter((s) => s && !items.includes(s));
    if (!fresh.length) return;
    set([...items, ...new Set(fresh)]);
    setDraft('');
  };
  const move = (i: number, d: number) => {
    const next = [...items];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    set(next);
  };
  if (options?.length) {
    return <CheckList options={options} offList={!!offList} items={items} set={set} readonly={readonly} />;
  }
  return (
    <div className="list">
      {items.length === 0 ? <div className="muted">항목 없음</div> : null}
      {items.map((x, i) => (
        <ListItem
          key={`${i}-${fmt(x)}`}
          item={x}
          readonly={readonly}
          onChange={(v) => set(items.map((y, j) => (j === i ? v : y)))}
          onRemove={() => set(items.filter((_, j) => j !== i))}
          onUp={i > 0 ? () => move(i, -1) : undefined}
          onDown={i < items.length - 1 ? () => move(i, 1) : undefined}
        />
      ))}
      {!readonly ? (
        <>
          {ruleBuilder ? <RuleBuilder onAdd={add} /> : null}
          <div className="row add-row">
            <input
              className="input"
              value={draft}
              placeholder={ruleBuilder ? '또는 규칙을 직접 입력 (여러 줄 붙여넣기 가능)' : '새 항목 입력 후 Enter (여러 줄 붙여넣기 가능)'}
              spellCheck={false}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && add(draft)}
              onPaste={(e) => {
                const t = e.clipboardData.getData('text');
                if (t.includes('\n')) {
                  e.preventDefault();
                  add(t);
                }
              }}
            />
            <button type="button" onClick={() => add(draft)}>
              추가
            </button>
          </div>
        </>
      ) : null}
    </div>
  );
}

/**
 * A list with known values as checkboxes. Long lists (hooks: ~60) show only what is checked, with a
 * searchable picker on demand.
 */
function CheckList({ options, offList, items, set, readonly }: { options: string[]; offList: boolean; items: unknown[]; set: (v: unknown) => void; readonly: boolean }) {
  const long = options.length > 12;
  const [open, setOpen] = useState(!long);
  const [filter, setFilter] = useState('');
  const [draft, setDraft] = useState('');
  const extra = items.filter((x) => !options.includes(x as string));
  const toggle = (o: string, on: boolean) => set(on ? [...items, o] : items.filter((x) => x !== o));
  const q = filter.trim().toLowerCase();
  const shown = options.filter((o) => !q || o.toLowerCase().includes(q));
  const addCustom = () => {
    const t = draft.trim();
    if (!t || items.includes(t)) return;
    set([...items, t]);
    setDraft('');
  };
  const chips = long || extra.length ? (long ? items : extra) : [];
  return (
    <div className="checklist">
      {offList ? <div className="hint">{items.length ? `${items.length}개 꺼짐` : '모두 켜져 있습니다'}{!long || open ? ' · 체크한 항목이 꺼집니다' : ''}</div> : null}
      {chips.length ? (
        <div className="chips">
          {chips.map((x) => (
            <span key={fmt(x)} className={`chip ${offList ? 'off' : ''}`}>
              {fmt(x)}
              {!options.includes(x as string) ? <em title="이 앱이 아는 이름 목록에 없습니다. 오타가 아니면 그대로 두어도 됩니다"> (알 수 없는 이름)</em> : null}
              {!readonly ? (
                <button type="button" title={offList ? '다시 켜기' : '빼기'} onClick={() => set(items.filter((y) => y !== x))}>
                  ✕
                </button>
              ) : null}
            </span>
          ))}
        </div>
      ) : null}
      {long ? (
        <button type="button" className="link" onClick={() => setOpen(!open)}>
          {open ? '목록 닫기' : `${options.length}개 목록에서 고르기`}
        </button>
      ) : null}
      {open ? (
        <>
          {long ? <input className="input narrow filter" value={filter} placeholder="이름으로 찾기" spellCheck={false} onChange={(e) => setFilter(e.target.value)} /> : null}
          <div className={`checks ${options.length > 8 ? 'grid' : ''}`}>
            {shown.map((o) => (
              <label key={o} className={`check ${items.includes(o) ? (offList ? 'off' : 'on') : ''}`}>
                <input type="checkbox" disabled={readonly} checked={items.includes(o)} onChange={(e) => toggle(o, e.target.checked)} />
                <span>{o}</span>
              </label>
            ))}
          </div>
          {!readonly && offList ? (
            <div className="row add-row">
              <input className="input narrow" value={draft} placeholder="목록에 없는 이름" spellCheck={false} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addCustom()} />
              <button type="button" onClick={addCustom} disabled={!draft.trim()}>
                추가
              </button>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

/** Header buttons of a map entry: rename in place and duplicate. */
function EntryActions({ name, taken, onRename, onDuplicate }: { name: string; taken: string[]; onRename: (to: string) => void; onDuplicate: () => void }) {
  const [renaming, setRenaming] = useState<string | null>(null);
  if (renaming !== null) {
    const clash = renaming !== name && taken.includes(renaming);
    const done = () => {
      const t = renaming.trim();
      if (!t || clash) return;
      setRenaming(null);
      if (t !== name) onRename(t);
    };
    return (
      <span className="row" onClick={(e) => e.preventDefault()}>
        <input
          className="input narrow"
          autoFocus
          value={renaming}
          spellCheck={false}
          onChange={(e) => setRenaming(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') done();
            if (e.key === 'Escape') setRenaming(null);
            // Space/Enter inside <summary> would toggle the <details>.
            e.stopPropagation();
          }}
          onKeyUp={(e) => e.preventDefault()}
        />
        <button type="button" className="link" disabled={clash || !renaming.trim()} onClick={done}>
          {clash ? '이미 있음' : '확인'}
        </button>
        <button type="button" className="link" onClick={() => setRenaming(null)}>
          취소
        </button>
      </span>
    );
  }
  return (
    <>
      <button type="button" className="link" onClick={(e) => (e.preventDefault(), setRenaming(name))} title="키 이름 바꾸기">
        이름 바꾸기
      </button>
      <button type="button" className="link" onClick={(e) => (e.preventDefault(), onDuplicate())} title="같은 값으로 복제">
        복제
      </button>
    </>
  );
}

function MapInput({ ctx, w, schema, path, value, depth }: { ctx: FieldCtx; w: Extract<Widget, { kind: 'map' }>; schema: Schema | undefined; path: Path; value: unknown; depth: number }) {
  const obj = value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const [draft, setDraft] = useState('');
  const [presetHint, setPresetHint] = useState<string | null>(null);
  const resolved = resolve(schema, ctx.root);
  const mapId = `${ctx.schemaId}:${String(keyOf(path))}`;
  const presets = MAP_PRESETS[mapId] ?? [];
  const keys = Object.keys(obj);
  const suggestions = useMemo(() => {
    const own = w.known ? Object.keys(w.known) : [];
    const extra = MAP_KEY_SUGGESTIONS[mapId] ?? [];
    const fromNames = Array.isArray(resolved.propertyNames?.enum) ? (resolved.propertyNames.enum as string[]) : [];
    return [...new Set([...extra, ...fromNames, ...own])].filter((k) => !keys.includes(k));
  }, [w.known, mapId, resolved, keys]);
  const listId = useMemo(() => `keys-${Math.random().toString(36).slice(2)}`, []);
  const valueSchema = (k: string) => w.known?.[k] ?? w.value;
  const add = () => {
    const k = draft.trim();
    if (!k || k in obj) return;
    ctx.onSet([...path, k], initialFor(widgetFor(valueSchema(k), ctx.root)));
    setDraft('');
  };
  const addPreset = (index: number) => {
    const p = presets[index];
    if (!p) return;
    const k = keys.includes(p.key) ? copyName(p.key, keys) : p.key;
    ctx.onSet([...path, k], structuredClone(p.value));
    setPresetHint(p.hint ? `${k}: ${p.hint}` : null);
  };
  return (
    <div className="map">
      {keys.length === 0 ? <div className="muted">항목 없음</div> : null}
      {keys.map((k) => (
        <Field
          key={k}
          ctx={ctx}
          schema={valueSchema(k)}
          path={[...path, k]}
          value={obj[k]}
          depth={depth + 1}
          actions={
            ctx.readonly ? null : (
              <EntryActions name={k} taken={keys} onRename={(to) => ctx.onRename(path, k, to)} onDuplicate={() => ctx.onSet([...path, copyName(k, keys)], structuredClone(obj[k]))} />
            )
          }
        />
      ))}
      {presetHint ? <div className="banner ok inline">{presetHint}</div> : null}
      {!ctx.readonly ? (
        <div className="row add-row">
          <input className="input" list={listId} value={draft} placeholder="새 키 이름" spellCheck={false} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
          <datalist id={listId}>
            {suggestions.slice(0, 400).map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
          <button type="button" onClick={add} disabled={!draft.trim() || draft.trim() in obj}>
            추가
          </button>
          {presets.length ? (
            <select className="input narrow" value="" onChange={(e) => addPreset(Number(e.target.value))}>
              <option value="">템플릿으로 추가…</option>
              {presets.map((p, i) => (
                <option key={p.key} value={i}>
                  {p.label}
                </option>
              ))}
            </select>
          ) : null}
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
  // A focused child (from "설정 추가") is always shown.
  const focusChild = ctx.focus && startsWith(ctx.focus, path) ? String(ctx.focus[path.length]) : null;
  const shown = all || props.length <= 10 ? props : props.filter((k) => k in obj || k === focusChild);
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
  const move = (i: number, d: number) => {
    const next = [...items];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    set(next);
  };
  return (
    <div className="object-list">
      {items.map((it, i) => {
        const title = it && typeof it === 'object' ? ((it as Record<string, unknown>).id ?? (it as Record<string, unknown>).name ?? `#${i + 1}`) : `#${i + 1}`;
        return (
          <div key={i} className="card">
            <div className="card-head">
              <strong>{String(title) || `#${i + 1}`}</strong>
              {!ctx.readonly ? (
                <span className="field-actions">
                  <button type="button" className="link" disabled={i === 0} onClick={() => move(i, -1)}>
                    위로
                  </button>
                  <button type="button" className="link" disabled={i === items.length - 1} onClick={() => move(i, 1)}>
                    아래로
                  </button>
                  <button type="button" className="link" onClick={() => set([...items.slice(0, i + 1), structuredClone(it), ...items.slice(i + 1)])}>
                    복제
                  </button>
                  <button type="button" className="link danger" onClick={() => set(items.filter((_, j) => j !== i))}>
                    삭제
                  </button>
                </span>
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
