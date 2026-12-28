// ⌘K palette: search every setting the schema knows, pick one, and it is added with a starting
// value and shown in the "전체 설정" tab.
import { useEffect, useMemo, useRef, useState } from 'react';

import { moveActive } from '../lib/focus';
import { useModal } from '../lib/useModal';
import { flattenSchema, isInternalKey, searchSettings, previewValue, searchValues, withLabels, type SettingEntry, type ValueHit } from '../lib/flatten';
import { getAt, type Path } from '../lib/jsonc';
import type { Schema } from '../lib/schema';
import type { CuratedGroup } from '../lib/curated';

const KIND_LABEL: Record<SettingEntry['widget'], string> = {
  boolean: '켜기/끄기',
  number: '숫자',
  string: '텍스트',
  enum: '선택',
  list: '목록',
  objectList: '항목 목록',
  object: '그룹',
  map: '키-값',
  json: 'JSON',
};

interface ResultRow {
  entry?: SettingEntry;
  hit?: ValueHit;
  key: string;
  path: Path;
}

export function AddSettingDialog({ root, value, labels, onPick, onClose }: { root: Schema; labels?: CuratedGroup[]; value: unknown; onPick: (e: { path: Path; schema?: Schema }, exists: boolean) => void; onClose: () => void }) {
  const entries = useMemo(() => withLabels(flattenSchema(root), labels), [root, labels]);
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const schemaResults = useMemo(() => searchSettings(entries, query), [entries, query]);
  // Already-set items found by name or current value (e.g. agents.oracle, "opus"); schema rows win on duplicates.
  const valueHits = useMemo(() => {
    const seen = new Set(schemaResults.map((e) => e.key));
    return searchValues(value, query).filter((h) => !seen.has(h.key));
  }, [value, query, schemaResults]);
  const results: ResultRow[] = useMemo(() => [...schemaResults.map((entry) => ({ entry, key: entry.key, path: entry.path })), ...valueHits.map((hit) => ({ hit, key: hit.key, path: hit.path }))], [schemaResults, valueHits]);
  const listRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  useModal(dialogRef);
  const isSet = (p: Path) => getAt(value, p) !== undefined;

  useEffect(() => setIndex(0), [query]);
  useEffect(() => {
    listRef.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  }, [index]);

  const pick = (r: ResultRow | undefined) => r && onPick({ path: r.path, schema: r.entry?.schema }, isSet(r.path));

  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal palette" ref={dialogRef} role="dialog" aria-modal="true" aria-label="설정 찾기·추가" onClick={(e) => e.stopPropagation()}>
        <input
          className="input search-big"
          autoFocus
          role="combobox"
          aria-expanded={results.length > 0}
          aria-controls="palette-listbox"
          aria-activedescendant={results[index] ? `palette-opt-${index}` : undefined}
          aria-label="설정 검색"
          placeholder="설정 찾기·추가 — 이름·한글 라벨·현재 값 (예: model, 권한, oracle, opus)"
          value={query}
          spellCheck={false}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') (e.preventDefault(), setIndex((i) => moveActive(i, results.length, 1)));
            if (e.key === 'ArrowUp') (e.preventDefault(), setIndex((i) => moveActive(i, results.length, -1)));
            if (e.key === 'Enter') (e.preventDefault(), pick(results[index]));
            if (e.key === 'Escape') onClose();
          }}
        />
        <div className="palette-list" id="palette-listbox" role="listbox" aria-label="검색 결과" ref={listRef}>
          {results.length === 0 ? <div className="muted pad" role="status">검색 결과가 없습니다. 스키마에 없는 키는 원본 탭에서 추가하세요.</div> : null}
          {results.map((r, i) => {
            const e = r.entry;
            const set = isSet(r.path);
            const preview = r.hit ? r.hit.preview : set ? previewValue(r.path, getAt(value, r.path)) : null;
            return (
              <button key={`${i}:${r.key}`} id={`palette-opt-${i}`} role="option" aria-selected={i === index} tabIndex={-1} type="button" className={`palette-item ${i === index ? 'on' : ''}`} onMouseEnter={() => setIndex(i)} onClick={() => pick(r)}>
                <span className="palette-key">
                  {e?.label ? <strong>{e.label}</strong> : null}
                  <code>{r.key}</code>
                  {e ? <span className="badge">{KIND_LABEL[e.widget]}</span> : null}
                  {set ? <span className="badge">설정됨 · 이동</span> : null}
                  {preview ? <span className="muted">= {preview}</span> : null}
                  {e?.deprecated ? <span className="badge warn">사용 중단</span> : null}
                  {e && isInternalKey(e) ? <span className="badge">앱이 자동 기록</span> : null}
                </span>
                {e?.description ? <span className="palette-desc">{e.description.slice(0, 140)}</span> : null}
              </button>
            );
          })}
        </div>
        <div className="hint">↑↓ 이동 · Enter 추가 · Esc 닫기 — 이미 있는 설정은 그 위치로 이동합니다</div>
      </div>
    </div>
  );
}
