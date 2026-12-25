// ⌘K palette: search every setting the schema knows, pick one, and it is added with a starting
// value and shown in the "전체 설정" tab.
import { useEffect, useMemo, useRef, useState } from 'react';

import { moveActive } from '../lib/focus';
import { useModal } from '../lib/useModal';
import { flattenSchema, isInternalKey, searchSettings, withLabels, type SettingEntry } from '../lib/flatten';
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

export function AddSettingDialog({ root, value, labels, onPick, onClose }: { root: Schema; labels?: CuratedGroup[]; value: unknown; onPick: (e: SettingEntry, exists: boolean) => void; onClose: () => void }) {
  const entries = useMemo(() => withLabels(flattenSchema(root), labels), [root, labels]);
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const results = useMemo(() => searchSettings(entries, query), [entries, query]);
  const listRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  useModal(dialogRef);
  const isSet = (p: Path) => getAt(value, p) !== undefined;

  useEffect(() => setIndex(0), [query]);
  useEffect(() => {
    listRef.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  }, [index]);

  const pick = (e: SettingEntry | undefined) => e && onPick(e, isSet(e.path));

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
          placeholder="추가하거나 찾을 설정 검색 (예: model, 권한, 테마, env)"
          value={query}
          spellCheck={false}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') (e.preventDefault(), setIndex((i) => moveActive(i, results.length, 1)));
            if (e.key === 'ArrowUp') (e.preventDefault(), setIndex((i) => moveActive(i, results.length, -1)));
            if (e.key === 'Enter') pick(results[index]);
            if (e.key === 'Escape') onClose();
          }}
        />
        <div className="palette-list" id="palette-listbox" role="listbox" aria-label="검색 결과" ref={listRef}>
          {results.length === 0 ? <div className="muted pad" role="status">검색 결과가 없습니다. 스키마에 없는 키는 원본 탭에서 추가하세요.</div> : null}
          {results.map((e, i) => {
            const set = isSet(e.path);
            return (
              <button key={e.key} id={`palette-opt-${i}`} role="option" aria-selected={i === index} tabIndex={-1} type="button" className={`palette-item ${i === index ? 'on' : ''}`} onMouseEnter={() => setIndex(i)} onClick={() => pick(e)}>
                <span className="palette-key">
                  {e.label ? <strong>{e.label}</strong> : null}
                  <code>{e.key}</code>
                  <span className="badge">{KIND_LABEL[e.widget]}</span>
                  {set ? <span className="badge">설정됨 · 이동</span> : null}
                  {e.deprecated ? <span className="badge warn">사용 중단</span> : null}
                  {isInternalKey(e) ? <span className="badge">앱이 자동 기록</span> : null}
                </span>
                {e.description ? <span className="palette-desc">{e.description.slice(0, 140)}</span> : null}
              </button>
            );
          })}
        </div>
        <div className="hint">↑↓ 이동 · Enter 추가 · Esc 닫기 — 이미 있는 설정은 그 위치로 이동합니다</div>
      </div>
    </div>
  );
}
