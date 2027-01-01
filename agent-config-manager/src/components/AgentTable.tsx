// agents / categories of oh-my-opencode and omo.jsonc as one table: a row per agent with the
// settings people change most (model, reasoning, temperature, on/off). "자세히" opens every field.
import { undoKey } from '../lib/hotkeys';
import { fallbackCount, fallbackList, fallbackValue, modelCheck, rowsWithModel } from '../lib/models';
import { Fragment, useEffect, useId, useMemo, useState } from 'react';

import type { Path } from '../lib/jsonc';
import { getAt } from '../lib/jsonc';
import { knownNames } from '../lib/omoc';
import { resolve, schemaAt, type Schema } from '../lib/schema';
import { Field, type FieldCtx } from './Field';

interface Props {
  ctx: FieldCtx;
  path: Path;
  value: unknown;
  kind: 'agents' | 'categories';
}

// Keys power users edit most after the model; shown first in the detail card.
const PINNED = ['fallback_models', 'variant', 'prompt_append'];
/** One-line Korean explanations for the pinned fields (from the schema key names; wording kept non-committal). */
const PINNED_HINT: Record<string, string> = {
  variant: '모델 변형 이름입니다(예: 모델이 제공하는 high·max 같은 변형). 어떤 값이 있는지는 모델 제공자 기준입니다.',
  prompt_append: '기본 프롬프트 뒤에 덧붙일 지침입니다. 여러 줄을 쓸 수 있습니다.',
};

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

function enumOf(s: Schema | undefined, root: Schema): string[] {
  const r = resolve(s, root);
  if (Array.isArray(r.enum)) return r.enum as string[];
  for (const alt of r.anyOf ?? r.oneOf ?? []) {
    const a = resolve(alt, root);
    if (Array.isArray(a.enum)) return a.enum as string[];
  }
  return [];
}

export function AgentTable({ ctx, path, value, kind }: Props) {
  const obj = isObj(value) ? value : {};
  const known = knownNames(ctx.schemaId, path, kind);
  const [open, setOpen] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [showAll, setShowAll] = useState(false);
  const configured = Object.keys(obj);
  const unconfigured = Object.keys(known).filter((n) => !(n in obj));
  const rows = showAll ? [...configured, ...unconfigured] : configured;
  const ro = ctx.readonly;
  // `disabled_agents` next to this table also turns agents off; the row toggle only writes `disable`.
  const listed = kind === 'agents' ? getAt(ctx.data, [...path.slice(0, -1), 'disabled_agents']) : undefined;
  const listPath = [...path.slice(0, -1), 'disabled_agents'];
  const offByList = new Set(Array.isArray(listed) ? listed.filter((x): x is string => typeof x === 'string') : []);

  // Focus from "설정 추가" or a search: open that row.
  const focusName = ctx.focus && ctx.focus.length > path.length && path.every((k, i) => ctx.focus![i] === k) ? String(ctx.focus[path.length]) : null;
  useEffect(() => {
    if (focusName) setOpen(focusName);
  }, [focusName]);

  /** Sets one field of an entry; an entry left empty is removed. */
  const setField = (name: string, key: string, v: unknown) => {
    const entry = isObj(obj[name]) ? obj[name] : {};
    const next = { ...entry, [key]: v };
    if (v === undefined) delete next[key];
    if (Object.keys(next).length === 0) ctx.onSet([...path, name], undefined);
    else if (!(name in obj)) ctx.onSet([...path, name], next);
    else ctx.onSet([...path, name, key], v);
  };

  const add = () => {
    const n = draft.trim();
    if (!n || n in obj) return;
    ctx.onSet([...path, n], {});
    setOpen(n);
    setDraft('');
  };

  const listId = useMemo(() => `models-${Math.random().toString(36).slice(2)}`, []);

  return (
    <div className="agent-table-wrap">
      <datalist id={listId}>
        {(ctx.models ?? []).map((m) => (
          <option key={m} value={m} />
        ))}
      </datalist>
      {!ro && configured.length > 0 ? <BulkModel obj={obj} path={path} ctx={ctx} listId={listId} /> : null}
      {rows.length === 0 ? (
        <div className="muted empty-note">
          아직 바꾼 {kind === 'agents' ? '에이전트' : '카테고리'}가 없습니다. 모두 플러그인 기본 모델을 씁니다.
        </div>
      ) : (
        <table className="agent-table">
          <thead>
            <tr>
              <th>{kind === 'agents' ? '에이전트' : '카테고리'}</th>
              <th className="col-model">모델</th>
              <th>추론</th>
              <th>온도</th>
              <th>사용</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((name) => {
              const entry = isObj(obj[name]) ? obj[name] : {};
              const isSet = name in obj;
              const entrySchema = schemaAt(ctx.root, [...path, name]);
              const props = resolve(entrySchema, ctx.root).properties ?? {};
              // Prefer the unified `reasoning`; files written before it may still use reasoningEffort.
              const rKey = 'reasoning' in entry || !('reasoningEffort' in entry) ? ('reasoning' in props ? 'reasoning' : 'reasoningEffort') : 'reasoningEffort';
              const rOptions = enumOf(props[rKey], ctx.root);
              const extra = Object.keys(entry).filter((k) => !['model', rKey, 'temperature', 'disable'].includes(k));
              const disabled = entry.disable === true;
              const listedOff = offByList.has(name);
              return (
                <Fragment key={name}>
                  <tr className={`${isSet ? 'set' : 'unset'} ${disabled || listedOff ? 'off' : ''} ${open === name ? 'open' : ''}`}>
                    <td className="name">
                      <strong>{name}</strong>
                      {known[name] ? <div className="role">{known[name]}</div> : null}
                    </td>
                    <td>
                      <CellText value={entry.model} placeholder="기본 모델" listId={listId} known={ctx.models} readonly={ro} onCommit={(v) => setField(name, 'model', v)} />
                      {fallbackCount(entry.fallback_models) ? (
                        <div className="muted fallback-badge" title="자세히에서 fallback_models를 편집합니다">
                          + 대체 모델 {fallbackCount(entry.fallback_models)}개
                        </div>
                      ) : null}
                    </td>
                    <td>
                      <select className="input cell" disabled={ro} value={typeof entry[rKey] === 'string' ? (entry[rKey] as string) : ''} onChange={(e) => setField(name, rKey, e.target.value || undefined)}>
                        <option value="">기본</option>
                        {rOptions.map((o) => (
                          <option key={o} value={o}>
                            {o}
                          </option>
                        ))}
                        {typeof entry[rKey] === 'string' && !rOptions.includes(entry[rKey] as string) ? <option value={entry[rKey] as string}>{entry[rKey] as string}</option> : null}
                      </select>
                    </td>
                    <td>
                      <CellNumber value={entry.temperature} readonly={ro} onCommit={(v) => setField(name, 'temperature', v)} />
                    </td>
                    <td>
                      <button
                        type="button"
                        className={`toggle ${disabled || listedOff ? '' : 'on'}`}
                        disabled={ro}
                        aria-pressed={!(disabled || listedOff)}
                        aria-label={`${name} 사용`}
                        title={
                          listedOff
                            ? `disabled_agents 목록에 있어 꺼져 있습니다. 누르면 그 목록에서 ${name}을(를) 뺍니다${disabled ? ' (disable: true는 그대로)' : ''}`
                            : disabled
                              ? '꺼져 있습니다 (disable: true)'
                              : '켜져 있습니다'
                        }
                        onClick={() => {
                          if (listedOff) {
                            const rest = [...offByList].filter((x) => x !== name);
                            ctx.onSet(listPath, rest.length ? rest : undefined);
                          }
                          else setField(name, 'disable', disabled ? undefined : true);
                        }}
                      >
                        {disabled || listedOff ? '끔' : '켬'}
                      </button>
                      {listedOff ? (
                        <div className="muted listed-off" title="끄기 그룹의 '끈 에이전트'(disabled_agents)에 들어 있습니다. 토글을 누르면 그 목록에서 뺍니다">
                          {disabled ? '목록도 꺼짐' : '목록 꺼짐'}
                        </div>
                      ) : null}
                    </td>
                    <td className="actions">
                      <button type="button" className="link" onClick={() => setOpen(open === name ? null : name)}>
                        {open === name ? '닫기' : extra.length ? `자세히 (+${extra.length})` : '자세히'}
                      </button>
                      {isSet && !ro ? (
                        <button type="button" className="link danger" title={`${name} 한 행의 설정 전부(표에 보이는 키 + 상세 카드의 키)를 파일에서 지워 기본값으로 되돌립니다. 다른 행은 그대로입니다 (${undoKey()}로 되돌리기)`} onClick={() => {
                            // Keys beyond the row's columns (fallback_models, prompt_append, ...) are only visible in the detail card.
                            if (extra.length && !confirm(`${name}의 설정 전부를 지웁니다. 표에 보이지 않는 키 ${extra.length}개도 함께 지워집니다: ${extra.join(', ')}\n계속할까요? (${undoKey()}로 되돌릴 수 있습니다)`)) return;
                            ctx.onSet([...path, name], undefined);
                            setOpen(null);
                          }}>
                          전체 기본값
                        </button>
                      ) : null}
                    </td>
                  </tr>
                  {open === name ? (
                    <tr className="detail">
                      <td colSpan={6}>
                        {PINNED.filter((k) => k in props).map((k) =>
                          k === 'fallback_models' && fallbackList(entry[k]) ? (
                            <FallbackEditor key={k} value={entry[k]} listId={listId} known={ctx.models} readonly={ro} onChange={(v) => setField(name, k, v)} />
                          ) : (
                            <Field key={k} ctx={ctx} schema={props[k]} path={[...path, name, k]} value={entry[k]} label={k} hint={PINNED_HINT[k]} depth={1} />
                          ),
                        )}
                        <Field ctx={ctx} schema={entrySchema} path={[...path, name]} value={obj[name]} label={`${name} 전체 설정 (표·위 항목 포함)`} depth={1} />
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      )}
      <div className="row add-row">
        {unconfigured.length ? (
          <button type="button" className="link" onClick={() => setShowAll(!showAll)}>
            {showAll ? '바꾼 항목만 보기' : `기본값인 ${kind === 'agents' ? '에이전트' : '카테고리'} ${unconfigured.length}개도 보기`}
          </button>
        ) : null}
        {!ro ? (
          <span className="row push">
            <datalist id={`${listId}-names`}>
              {Object.keys(known)
                .filter((n) => !(n in obj))
                .map((n) => (
                  <option key={n} value={n} />
                ))}
            </datalist>
            <input className="input narrow" list={`${listId}-names`} autoComplete="off" value={draft} placeholder={kind === 'agents' ? '다른 에이전트 이름' : '새 카테고리 이름'} spellCheck={false} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
            <button type="button" onClick={add} disabled={!draft.trim() || draft.trim() in obj}>
              추가
            </button>
          </span>
        ) : null}
      </div>
    </div>
  );
}

/** "모델 바꾸기: A → B": one undo step; only rows whose model is exactly A change. */
function BulkModel({ obj, path, ctx, listId }: { obj: Record<string, unknown>; path: Path; ctx: FieldCtx; listId: string }) {
  const used = useMemo(() => [...new Set(Object.values(obj).map((e) => (isObj(e) && typeof e.model === 'string' ? e.model : '')).filter(Boolean))], [obj]);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  if (used.length === 0) return null;
  const cur = used.includes(from) ? from : '';
  const hit = cur ? rowsWithModel(obj, cur) : [];
  const target = to.trim();
  const ok = hit.length > 0 && target !== '' && target !== cur;
  return (
    <div className="row bulk-model">
      <span className="muted">모델 일괄 바꾸기</span>
      <select className="input cell" aria-label="바꿀 모델" value={cur} onChange={(e) => setFrom(e.target.value)}>
        <option value="">현재 모델 선택</option>
        {used.map((m) => (
          <option key={m} value={m}>
            {m} ({rowsWithModel(obj, m).length})
          </option>
        ))}
      </select>
      <span aria-hidden>→</span>
      <input className="input cell code" aria-label="새 모델" list={listId} placeholder="새 모델 (provider/model)" value={to} spellCheck={false} autoComplete="off" onChange={(e) => setTo(e.target.value)} />
      <button
        type="button"
        disabled={!ok}
        title={hit.length ? `바뀌는 행: ${hit.join(', ')} (${undoKey()} 한 번으로 되돌립니다)` : '바꿀 모델을 먼저 고르세요'}
        onClick={() => {
          ctx.onBatch(hit.map((n) => [[...path, n, 'model'], target] as [Path, unknown]));
          setFrom('');
          setTo('');
        }}
      >
        {hit.length ? `${hit.length}개 행 바꾸기` : '바꾸기'}
      </button>
      {hit.length ? <span className="muted bulk-hit">{hit.join(', ')}</span> : null}
    </div>
  );
}

/** fallback_models as one model per line (order = the order tried). Object-shaped entries keep the JSON editor. */
function FallbackEditor({ value, listId, known, readonly, onChange }: { value: unknown; listId: string; known?: string[]; readonly: boolean; onChange: (v: string[] | undefined) => void }) {
  const items = fallbackList(value) ?? [];
  const [draft, setDraft] = useState('');
  const addId = useId();
  const add = () => {
    const t = draft.trim();
    if (!t) return;
    onChange(fallbackValue([...items, t]));
    setDraft('');
  };
  const move = (i: number, d: number) => {
    const next = [...items];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    onChange(fallbackValue(next));
  };
  return (
    <div className="fallback-editor">
      <label htmlFor={addId}>
        <strong>fallback_models</strong> <span className="muted">대체 모델 — 위에서부터 차례로 시도합니다</span>
      </label>
      {items.map((m, i) => {
        const check = known ? modelCheck(m, known.filter((k) => k !== m)) : null;
        return (
          <div className="row" key={i}>
            <span className="muted">{i + 1}.</span>
            <span className="code">{m}</span>
            {check ? <span className="warn-text">⚠ {check.label}</span> : null}
            {!readonly ? (
              <span className="row push">
                <button type="button" className="link" disabled={i === 0} aria-label={`${m} 위로`} onClick={() => move(i, -1)}>↑</button>
                <button type="button" className="link" disabled={i === items.length - 1} aria-label={`${m} 아래로`} onClick={() => move(i, 1)}>↓</button>
                <button type="button" className="link danger" aria-label={`${m} 삭제`} onClick={() => onChange(fallbackValue(items.filter((_, j) => j !== i)))}>삭제</button>
              </span>
            ) : null}
          </div>
        );
      })}
      {!items.length ? <div className="muted">설정 안 함</div> : null}
      {!readonly ? (
        <div className="row">
          <input id={addId} className="input code" list={listId} placeholder="provider/model 추가" value={draft} spellCheck={false} autoComplete="off" onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
          <button type="button" onClick={add} disabled={!draft.trim()}>추가</button>
        </div>
      ) : null}
    </div>
  );
}

function CellText({ value, placeholder, listId, known, readonly, onCommit }: { value: unknown; placeholder: string; listId: string; known?: string[]; readonly: boolean; onCommit: (v: string | undefined) => void }) {
  const cur = typeof value === 'string' ? value : '';
  const [draft, setDraft] = useState(cur);
  useEffect(() => setDraft(cur), [cur]);
  const commit = () => {
    const t = draft.trim();
    if (t === cur) return;
    onCommit(t || undefined);
  };
  // Hint only (border + tooltip, so the column stays as wide as before); never blocks saving.
  const check = known ? modelCheck(cur, known.filter((k) => k !== cur)) : null;
  const hint = check?.message ?? null;
  const hintId = useId();
  return (
    <>
    <input
      className={`input cell code${hint ? ' warn' : ''}`}
      title={hint ?? undefined}
      aria-describedby={check ? hintId : undefined}
      value={draft}
      list={listId}
      placeholder={placeholder}
      readOnly={readonly}
      spellCheck={false}
      autoComplete="off"
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && commit()}
    />
    {check ? (
      <div className="model-hint" id={hintId} title={check.message}>
        <span>⚠ {check.label}</span>
        {check.suggestion && !readonly ? (
          <button type="button" className="link" onClick={() => onCommit(check.suggestion)}>
            → {check.suggestion} 적용
          </button>
        ) : null}
      </div>
    ) : null}
    </>
  );
}

function CellNumber({ value, readonly, onCommit }: { value: unknown; readonly: boolean; onCommit: (v: number | undefined) => void }) {
  const cur = typeof value === 'number' ? String(value) : '';
  const [draft, setDraft] = useState(cur);
  useEffect(() => setDraft(cur), [cur]);
  const commit = () => {
    if (draft === cur) return;
    if (draft.trim() === '') return onCommit(undefined);
    const n = Number(draft);
    if (!Number.isNaN(n)) onCommit(n);
  };
  return (
    <input
      className="input cell num"
      type="number"
      step="0.1"
      min={0}
      max={2}
      value={draft}
      placeholder="기본"
      readOnly={readonly}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && commit()}
    />
  );
}
