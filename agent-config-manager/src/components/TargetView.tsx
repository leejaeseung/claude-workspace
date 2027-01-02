import { newFileNotice } from '../lib/projectcheck';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';

import { api, BridgeError, type Target, type ToolId } from '../lib/api';
import { CURATED } from '../lib/curated';
import { anyModalOpen, hotkeyAction, nextTabIndex, shortcutLabel, undoKey } from '../lib/hotkeys';
import { useModal } from '../lib/useModal';
import { getAt, isSecretKey, lineDiff, parseLoose, renameKey, setAt, type Path } from '../lib/jsonc';
import { resolve, schemaAt, widgetFor, type Schema } from '../lib/schema';
import { loadSchema } from '../lib/schemas';
import { diagnose } from '../lib/diagnose';
import { AddSettingDialog } from './AddSettingDialog';
import { SCOPE_SCHEMAS, scopeFile, scopeName, type ScopeFile } from '../lib/scopes';
import { Field, initialFor, type FieldCtx } from './Field';
import { MigrateDialog } from './MigrateDialog';
import { backupLabel } from '../lib/backups';

type Tab = 'main' | 'all' | 'raw';

interface Loaded {
  base: string;
  hash: string;
  exists: boolean;
}

/** Every model id in the file (model, models[], fallback_models[]), for suggestions. */
/** A form edit can throw when the file's top level is not an object (e.g. an array); point to the raw tab. */
function notObjectHint(e: unknown): string {
  const why = e instanceof Error ? e.message : String(e);
  return `이 파일은 폼으로 고칠 수 없는 모양입니다(최상위가 객체가 아닐 수 있음). 원본 탭에서 고쳐 주세요. (${why})`;
}

function modelsIn(value: unknown): string[] {
  const out = new Set<string>();
  const walk = (v: unknown, key: string) => {
    if (typeof v === 'string') {
      if ((key === 'model' || key === 'models' || key === 'fallback_models') && v.includes('/')) out.add(v);
    } else if (Array.isArray(v)) v.forEach((x) => walk(x, key));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, k);
  };
  walk(value, '');
  return [...out].sort();
}

// Where each oh-my-opencode file migrates to.
const MIGRATE_TO: Record<string, string> = { 'omoc.user.config': 'omo.user.config', 'omoc.project.config': 'omo.project.config' };

interface ViewProps {
  target: Target;
  targets: Target[];
  home: string;
  /** Message to show when the view opens (e.g. after a migration jumped here). */
  initialNotice?: string | null;
  onSaved: () => void;
  onNavigate: (id: string, notice: string) => void;
  onDirtyChange?: (dirty: boolean) => void;
}

const TOOL_NAME: Record<ToolId, string> = { omoc: 'oh-my-opencode', omo: 'oh-my-openagent', claude: 'Claude Code', pi: 'pi' };

export function TargetView({ target, targets, home, initialNotice, onSaved, onNavigate, onDirtyChange }: ViewProps) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [text, setText] = useState('');
  const [schema, setSchema] = useState<Schema | null>(null);
  const [tab, setTab] = useState<Tab>('main');
  const tabsId = useId();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(initialNotice ?? null);
  const [reviewing, setReviewing] = useState(false);
  // The exact text shown in the review dialog; save() writes this, not whatever `text` became later.
  const [reviewText, setReviewText] = useState('');
  // Message of the last save conflict; the "copy my edits" button shows only while that exact error is displayed.
  const [conflictMsg, setConflictMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Disk content re-read after a save conflict, shown against my edits; overwriting uses this hash, so a
  // further change on disk still conflicts.
  const [conflictCmp, setConflictCmp] = useState<{ text: string; mine: string; hash: string; exists: boolean } | null>(null);
  const [query, setQuery] = useState('');
  const [backups, setBackups] = useState<string[] | null>(null);
  const [comparing, setComparing] = useState<{ name: string; text: string } | null>(null);
  const [adding, setAdding] = useState(false);
  const [focus, setFocus] = useState<Path | null>(null);
  const [migrating, setMigrating] = useState(false);
  // Undo/redo of edits made through the form (the raw editor also has the textarea's own undo).
  const [past, setPast] = useState<string[]>([]);
  const [future, setFuture] = useState<string[]>([]);
  const lastRaw = useRef(false);

  // Mirrors `text` so edits can read the latest value without side effects inside state updaters.
  const textRef = useRef('');
  useEffect(() => {
    textRef.current = text;
  }, [text]);

  /** Applies an edit and records the previous text for undo. Raw typing is grouped into one step. */
  const commit = useCallback((next: string | ((t: string) => string), raw = false) => {
    const prev = textRef.current;
    const value = typeof next === 'function' ? next(prev) : next;
    if (value === prev) return;
    if (!(raw && lastRaw.current)) setPast((p) => [...p.slice(-199), prev]);
    setFuture([]);
    lastRaw.current = raw;
    textRef.current = value;
    setText(value);
  }, []);

  const undo = useCallback(() => {
    if (!past.length) return;
    const prev = past[past.length - 1];
    setPast(past.slice(0, -1));
    setFuture((f) => [text, ...f]);
    setText(prev);
    lastRaw.current = false;
  }, [past, text]);

  const redo = useCallback(() => {
    if (!future.length) return;
    const [next, ...rest] = future;
    setFuture(rest);
    setPast((p) => [...p, text]);
    setText(next);
    lastRaw.current = false;
  }, [future, text]);

  const isMarkdown = target.kind === 'markdown';
  const curated = target.schema ? CURATED[target.schema] : undefined;

  const reload = useCallback(async () => {
    setError(null);
    try {
      const r = await api.read(target.id);
      const base = r.text ?? '';
      setLoaded({ base, hash: r.hash, exists: r.text !== null });
      setText(base);
      setPast([]);
      setFuture([]);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [target.id]);

  useEffect(() => {
    let cancelled = false;
    setLoaded(null);
    setBackups(null);
    setTab(isMarkdown || !target.schema ? 'raw' : CURATED[target.schema!] ? 'main' : 'all');
    api.read(target.id).then(
      (r) => {
        if (cancelled) return;
        const base = r.text ?? '';
        setLoaded({ base, hash: r.hash, exists: r.text !== null });
        setText(base);
        setPast([]);
        setFuture([]);
        setError(null);
      },
      (e) => !cancelled && setError(e instanceof Error ? e.message : String(e)),
    );
    loadSchema(target.schema).then((s) => !cancelled && setSchema(s));
    return () => {
      cancelled = true;
    };
  }, [target.id, target.schema, isMarkdown]);

  const parsed = useMemo(() => (isMarkdown ? { value: null, error: false } : parseLoose(text)), [text, isMarkdown]);
  const dirty = loaded !== null && text !== loaded.base;
  useEffect(() => {
    onDirtyChange?.(dirty);
    return () => onDirtyChange?.(false);
  }, [dirty, onDirtyChange]);

  const onSet = useCallback(
    (path: Path, value: unknown) => {
      try {
        commit((t) => setAt(t, path, value));
        setNotice(null);
      } catch (e) {
        setError(notObjectHint(e));
      }
    },
    [commit],
  );

  const onBatch = useCallback(
    (edits: [Path, unknown][]) => {
      try {
        commit((t) => edits.reduce((acc, [p, v]) => setAt(acc, p, v), t));
        setNotice(null);
      } catch (e) {
        setError(notObjectHint(e));
      }
    },
    [commit],
  );

  const onRename = useCallback(
    (objPath: Path, from: string, to: string) => {
      try {
        commit((t) => renameKey(t, objPath, from, to));
        setFocus([...objPath, to]);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    },
    [commit],
  );

  const models = useMemo(() => modelsIn(parsed.value), [parsed.value]);
  const [diagOpen, setDiagOpen] = useState(false);
  // Panels (save notice, backups, diagnostics) render at the top of the scroll body; bring them into view when they open.
  const bodyRef = useRef<HTMLDivElement>(null);
  const panelsOpen = `${notice ? 1 : 0}${backups ? 1 : 0}${diagOpen ? 1 : 0}`;
  const prevPanels = useRef('000');
  const prevNotice = useRef<string | null>(null);
  useEffect(() => {
    // Scroll only on a rising edge (a panel opened or a new notice appeared), never when one closes.
    const opened = [0, 1, 2].some((i) => prevPanels.current[i] === '0' && panelsOpen[i] === '1');
    if (opened || (notice && notice !== prevNotice.current)) bodyRef.current?.scrollTo?.({ top: 0 });
    prevPanels.current = panelsOpen;
    prevNotice.current = notice;
  }, [panelsOpen, notice]);
  const issues = useMemo(() => (schema && !parsed.error ? diagnose(parsed.value, schema, models) : []), [schema, parsed.value, parsed.error, models]);

  // Other-scope files of the same schema, read once (read-only) for the "also set in" chips.
  // Keyed by id list so a save (which hands us a new `targets` array) does not blank and re-read them.
  const [others, setOthers] = useState<ScopeFile[]>([]);
  const siblings = SCOPE_SCHEMAS.includes(target.schema ?? '') ? targets.filter((t) => t.schema === target.schema && t.id !== target.id && t.exists) : [];
  const siblingKey = siblings.map((t) => t.id).join('|');
  useEffect(() => {
    let cancelled = false;
    const sib = siblings;
    Promise.all(sib.map((t) => api.read(t.id).then((r) => scopeFile(t.id, scopeName(t), r.text), () => null))).then((r) => {
      if (!cancelled) setOthers(r.filter((x): x is ScopeFile => !!x));
    });
    return () => {
      cancelled = true;
      setOthers([]);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target.id, siblingKey]);
  const ctx: FieldCtx | null = useMemo(
    () => (schema ? { root: schema, schemaId: target.schema ?? '', readonly: target.readonly, onSet, onBatch, onRename, focus, models, data: parsed.value, others } : null),
    [schema, target.schema, target.readonly, onSet, onBatch, onRename, focus, models, parsed.value, others],
  );

  // oh-my-opencode file → its omo.jsonc; omo.jsonc → the oh-my-opencode file it can import from.
  const migrateFrom = target.id in MIGRATE_TO ? target : targets.find((t) => MIGRATE_TO[t.id] === target.id && t.exists);
  const migrateTo = migrateFrom ? targets.find((t) => t.id === MIGRATE_TO[migrateFrom.id]) : undefined;
  const alreadyImported = target.id !== migrateFrom?.id && !!parsed.value && typeof parsed.value === 'object' && '[opencode]' in (parsed.value as object);
  const canMigrate = !!migrateFrom?.exists && !!migrateTo && (target.id !== migrateFrom.id || loaded?.exists) && !alreadyImported;

  const canAdd = !!schema && !target.readonly && !isMarkdown && target.id !== 'claude.user.state';

  // ⌘K: add a setting. ⌘S: open the save review (never writes directly). ⌘Z / ⇧⌘Z: undo / redo form edits.
  const canTabs = !isMarkdown && !!target.schema;
  const tabList: Tab[] = curated ? ['main', 'all', 'raw'] : ['all', 'raw'];
  const modalOpen = anyModalOpen({ reviewing, adding, migrating, comparing: comparing !== null, conflictCmp: conflictCmp !== null });
  const hotRef = useRef({ canTabs, tabList, canAdd, dirty, readonly: target.readonly, saving, modalOpen });
  hotRef.current = { canTabs, tabList, canAdd, dirty, readonly: target.readonly, saving, modalOpen };
  useEffect(() => {
    const run = (e: { code: string; key: string; shiftKey: boolean; metaKey: boolean; ctrlKey: boolean; repeat: boolean }, inTextField: boolean, prevent: () => void) => {
      const action = hotkeyAction({
        key: e.code === 'KeyS' ? 's' : /^Digit[123]$/.test(e.code) ? e.code.slice(5) : e.key, // IME layouts report other characters for the S key
        shift: e.shiftKey,
        mod: e.metaKey || e.ctrlKey,
        repeat: e.repeat,
        inTextField,
        ...hotRef.current,
      });
      const { tabList: tabs } = hotRef.current;
      if (action === 'none') return;
      prevent();
      if (action === 'tab1' || action === 'tab2' || action === 'tab3') {
        const t = tabs[Number(action.slice(3)) - 1];
        if (t) setTab(t);
      } else if (action === 'add') setAdding(true);
      else if (action === 'review') (setReviewText(textRef.current), setReviewing(true));
      else if (action === 'undo') undo();
      else redo();
    };
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const mod = e.metaKey || e.ctrlKey;
      if ((e.code === 'KeyS' || e.key.toLowerCase() === 's') && mod) e.preventDefault();
      // A form input commits on blur: commit the pending draft first, so the review / tab switch sees it
      // (otherwise the last typed value is missing from the diff, or silently lost on a tab switch).
      if (mod && !e.repeat && !e.shiftKey && !hotRef.current.modalOpen && el.tagName === 'INPUT' && (e.code === 'KeyS' || (/^Digit[123]$/.test(e.code) && hotRef.current.canTabs))) {
        const snap = { code: e.code, key: e.key, shiftKey: e.shiftKey, metaKey: e.metaKey, ctrlKey: e.ctrlKey, repeat: e.repeat };
        if (e.code !== 'KeyS') e.preventDefault();
        (el as HTMLInputElement).blur();
        setTimeout(() => run(snap, true, () => {}), 0); // after React applied the committed value
        return;
      }
      run(e, el.tagName === 'INPUT' || el.tagName === 'TEXTAREA', () => e.preventDefault());
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  // The highlight fades after a few seconds.
  useEffect(() => {
    if (!focus) return;
    const t = setTimeout(() => setFocus(null), 4000);
    return () => clearTimeout(t);
  }, [focus]);

  const pickSetting = (path: Path, exists: boolean, entrySchema?: Schema) => {
    if (!exists && schema && entrySchema) commit((t) => setAt(t, path, initialFor(widgetFor(entrySchema, schema))));
    setAdding(false);
    setQuery('');
    setTab('all');
    setFocus(path);
  };

  const save = async () => {
    if (!loaded) return;
    setSaving(true);
    try {
      const r = await api.write(target.id, reviewText, loaded.hash);
      setLoaded({ base: reviewText, hash: r.hash, exists: true });
      setReviewing(false);
      setBackups(null);
      setNotice(r.backupPath ? '저장했습니다. 이전 내용은 백업해 두었습니다.' : '새 파일을 만들었습니다.');
      if (target.tool === 'pi') setNotice((n) => `${n} 실행 중인 pi에서 /reload 하세요.`);
      onSaved();
    } catch (e) {
      setReviewing(false);
      const msg = e instanceof Error ? e.message : String(e);
      setConflictMsg(e instanceof BridgeError && e.code === 'conflict' ? msg : null);
      setError(msg);
    } finally {
      setSaving(false);
    }
  };

  const openConflictCompare = async () => {
    try {
      const r = await api.read(target.id);
      setConflictCmp({ text: r.text ?? '', mine: textRef.current, hash: r.hash, exists: r.text !== null });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  // Overwrites the file with my edits after the conflict compare. The normal write path backs up the disk
  // content first and still checks the hash read for the comparison.
  const overwriteAfterConflict = async () => {
    if (!conflictCmp) return;
    setSaving(true);
    try {
      const r = await api.write(target.id, conflictCmp.mine, conflictCmp.hash);
      setLoaded({ base: conflictCmp.mine, hash: r.hash, exists: true });
      setConflictCmp(null);
      setConflictMsg(null);
      setError(null);
      setBackups(null);
      setNotice(r.backupPath ? '내 편집으로 덮어썼습니다. 그 전 디스크 내용은 백업해 두었습니다.' : '새 파일을 만들었습니다.');
      onSaved();
    } catch (e) {
      setConflictCmp(null);
      const msg = e instanceof Error ? e.message : String(e);
      setConflictMsg(e instanceof BridgeError && e.code === 'conflict' ? msg : null);
      setError(msg);
    } finally {
      setSaving(false);
    }
  };

  const showBackups = async () => {
    try {
      setBackups(await api.backups(target.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  // Opens a read-only comparison: disk file ("before") vs. the backup ("after") = what restoring would change.
  const compare = async (name: string) => {
    try {
      setComparing({ name, text: await api.readBackup(target.id, name) });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const restore = async (name: string, confirmed = false, allowSyntax = false) => {
    if (!loaded || dirty || (!confirmed && !confirm(`${backupLabel(name)} 백업으로 되돌릴까요?\n\n대상: ${target.path}\n지금 내용은 새 백업으로 남습니다.`))) return;
    setComparing(null);
    try {
      await api.restore(target.id, name, loaded.hash, allowSyntax);
      await reload();
      setBackups(null);
      setNotice('백업으로 되돌렸습니다.');
      onSaved();
    } catch (e) {
      // A backup with a syntax error is refused by default; the user can still restore it after an explicit second confirmation.
      if (!allowSyntax && e instanceof BridgeError && e.code === 'syntax') {
        if (confirm(`이 백업에는 ${e.message.replace('저장하지 않았습니다: ', '')}가 있습니다.\n\n그래도 되돌리면 파일이 문법 오류 상태가 되어 폼 화면에서는 편집할 수 없고(원본 탭에서 고칠 수 있음), 이 파일을 읽는 도구가 실패할 수 있습니다. 지금 내용은 새 백업으로 남습니다.\n\n그래도 되돌릴까요?`)) {
          await restore(name, true, true);
          return;
        }
      }
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const shortPath = target.path.startsWith(home) ? `~${target.path.slice(home.length)}` : target.path;

  return (
    <div className="target">
      <header className="target-head">
        <div>
          <h1>
            {TOOL_NAME[target.tool] ? <span className="tool-name">{TOOL_NAME[target.tool]} · </span> : null}
            {target.label}
          </h1>
          <div className="path">
            <code>{shortPath}</code>
            {!target.exists && !loaded?.exists ? <span className="badge">아직 없음 · 저장하면 만들어집니다</span> : null}
            {target.readonly ? <span className="badge warn">읽기 전용</span> : null}
            {target.note && !(target.scope === 'legacy' || target.readonly) ? <span className="note inline-note">{target.note}</span> : null}
          </div>
        </div>
        <div className="head-actions">
          <button type="button" onClick={() => api.reveal(target.id)}>
            {navigator.platform.startsWith('Mac') ? 'Finder에서 보기' : '폴더 열기'}
          </button>
          {!target.readonly ? (
            <button type="button" onClick={showBackups}>
              백업
            </button>
          ) : null}
        </div>
      </header>

      {target.note ? (
        target.scope === 'legacy' || target.readonly ? <div className="banner warn">{target.note}</div> : null
      ) : null}
      {canMigrate ? (
        <div className="migrate-banner">
          <span>
            {target.id === migrateFrom!.id ? (
              <>
                oh-my-openagent 5.x로 옮길 준비가 되면 이 설정을 <code>{migrateTo!.path.replace(home, '~')}</code>로 옮길 수 있습니다.
              </>
            ) : (
              <>
                oh-my-opencode 설정(<code>{migrateFrom!.path.replace(home, '~')}</code>)을 이 파일의 <code>[opencode]</code>로 가져올 수 있습니다.
              </>
            )}
          </span>
          <button type="button" disabled={dirty} title={dirty ? '저장하지 않은 변경을 먼저 저장하세요' : ''} onClick={() => setMigrating(true)}>
            {target.id === migrateFrom!.id ? '5.x로 옮기기…' : '가져오기…'}
          </button>
        </div>
      ) : null}
      {error ? (
        <div className="banner error">
          {error}{' '}
          {error === conflictMsg ? (
            <button type="button" className="link" title="디스크의 현재 내용과 내 편집을 비교하고, 원하면 내 편집으로 덮어씁니다(그 전 디스크 내용은 백업)" onClick={openConflictCompare}>
              디스크와 비교
            </button>
          ) : null}{' '}
          {error === conflictMsg ? (
            <button
              type="button"
              className="link"
              title="지금 편집한 내용 전체를 클립보드에 복사합니다. 파일에는 아무것도 쓰지 않습니다"
              onClick={() => {
                navigator.clipboard.writeText(text).then(
                  () => setNotice('내 편집 내용을 클립보드에 복사했습니다.'),
                  () => setNotice('복사하지 못했습니다. 클립보드 권한을 확인하세요.'),
                );
              }}
            >
              내 편집 복사
            </button>
          ) : null}{' '}
          <button
            type="button"
            className="link"
            onClick={() => {
              if (dirty && !confirm('다시 불러오면 지금 편집한 내용이 사라집니다. 계속할까요?')) return;
              reload();
            }}
          >
            다시 불러오기
          </button>
        </div>
      ) : null}

      {!isMarkdown && target.schema ? (
        <nav className="tabs">
          <div
            role="tablist"
            aria-label="보기"
            style={{ display: 'contents' }}
            onKeyDown={(e) => {
              if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
              const i = nextTabIndex(e.key, tabList.indexOf(tab), tabList.length);
              if (i === null) return;
              e.preventDefault();
              setTab(tabList[i]);
              // Move focus with the selection (roving tabindex).
              requestAnimationFrame(() => document.getElementById(`${tabsId}-${tabList[i]}`)?.focus());
            }}
          >
            {tabList.map((t, i) => (
              <button
                key={t}
                id={`${tabsId}-${t}`}
                type="button"
                role="tab"
                aria-selected={tab === t}
                aria-controls={`${tabsId}-panel`}
                aria-keyshortcuts={canTabs ? `Control+${i + 1} Meta+${i + 1}` : undefined}
                tabIndex={tab === t ? 0 : -1}
                title={canTabs ? shortcutLabel(String(i + 1)) : undefined}
                className={tab === t ? 'on' : ''}
                onClick={() => setTab(t)}
              >
                {t === 'main' ? '주요 설정' : t === 'all' ? '전체 설정' : '원본'}
              </button>
            ))}
          </div>
          {tab === 'all' ? <input className="input search" aria-label="키 이름·설명 검색" placeholder="키 이름·설명 검색" value={query} onChange={(e) => setQuery(e.target.value)} /> : null}
          {issues.length ? (
            <button type="button" className={`link diag-chip ${tab === 'all' ? '' : 'push'}`} aria-expanded={diagOpen} onClick={() => setDiagOpen((o) => !o)} title="스키마에 없는 키와 모델 오타 의심을 모아 보여 줍니다(읽기 전용, 저장은 막지 않음)">
              ⚠ 점검 {issues.length}건
            </button>
          ) : null}
          {canAdd ? (
            <button type="button" className={`primary add-btn ${tab === 'all' || issues.length ? '' : 'push'}`} onClick={() => setAdding(true)} title={shortcutLabel('K')} aria-keyshortcuts="Control+K Meta+K">
              + 설정 추가
            </button>
          ) : null}
        </nav>
      ) : null}

      <div className="target-body" ref={bodyRef} id={`${tabsId}-panel`} role={!isMarkdown && target.schema ? 'tabpanel' : undefined} aria-labelledby={!isMarkdown && target.schema ? `${tabsId}-${tab}` : undefined}>
        {diagOpen && issues.length ? (
          <div className="diag-list" role="region" aria-label="설정 점검 결과">
            <div className="muted">참고용입니다. 아무것도 자동으로 고치거나 지우지 않으며, 업스트림이 허용하는 키일 수도 있습니다.{issues.length >= 100 ? ' (처음 100건만 표시)' : ''}</div>
            <ul>
              {issues.map((i) => (
                <li key={`${i.kind}:${i.label}`}>
                  <code>{i.label}</code> <span className="muted">{i.message}</span>{' '}
                  <button type="button" className="link" aria-label={`${i.label} 이동`} onClick={() => pickSetting(i.path as Path, true)}>
                    이동
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {notice ? (
          <div className="banner ok">
            {notice}
            {!target.readonly && !backups && notice.includes('백업') ? (
              <>
                {' '}
                <button type="button" className="link" onClick={showBackups}>
                  백업 보기
                </button>
              </>
            ) : null}
          </div>
        ) : null}
        {backups ? (
          <div className="backups">
            <div className="row">
              <strong>백업 {backups.length}개 (최근 30개 + 처음 보관한 내용)</strong>
              <button type="button" className="link" onClick={() => api.revealBackups()}>
                백업 폴더 열기
              </button>
              <button type="button" className="link" onClick={() => setBackups(null)}>
                닫기
              </button>
            </div>
            <div className="muted small">백업에는 API 키 등 비밀 값이 들어 있을 수 있습니다. 백업 폴더는 본인만 읽을 수 있게 만들어집니다.</div>
            {backups.length === 0 ? <div className="muted">아직 백업이 없습니다. 이미 있는 파일을 덮어쓸 때 이전 내용이 백업되며, 최근 30개와 처음 보관한 내용 1개를 보관합니다.</div> : null}
            {backups.map((b) => (
              <div key={b} className="list-row">
                <code title={b}>{backupLabel(b)}</code>
                <button type="button" className="link" onClick={() => compare(b)}>
                  현재와 비교
                </button>
                <button type="button" className="link" disabled={dirty} title={dirty ? '저장하지 않은 변경을 먼저 저장하거나 되돌리세요' : ''} onClick={() => restore(b)}>
                  이 백업으로 되돌리기
                </button>
              </div>
            ))}
          </div>
        ) : null}
        {!loaded ? (
          <div className="muted">{error ? '파일을 열지 못했습니다. 위 오류를 확인하세요. 아무것도 바뀌지 않았습니다.' : '불러오는 중…'}</div>
        ) : target.id === 'claude.user.state' ? (
          <McpOverview value={parsed.value} />
        ) : tab === 'raw' || isMarkdown || !target.schema ? (
          <RawEditor text={text} setText={(t) => commit(t, true)} readonly={target.readonly} markdown={isMarkdown} />
        ) : parsed.error ? (
          <div className="banner error">파일에 문법 오류가 있어 화면으로 편집할 수 없습니다. 원본 탭에서 고쳐 주세요.</div>
        ) : !ctx ? (
          <div className="muted">스키마 불러오는 중…</div>
        ) : tab === 'main' && curated ? (
          curated.map((g) => (
            <section key={g.title} className="group">
              <h2>{g.title}</h2>
              {g.fields
                .filter((fld) => schemaAt(ctx.root, fld.path) || getAt(parsed.value, fld.path) !== undefined)
                .map((fld) => (
                  <Field key={fld.path.join('.')} ctx={ctx} schema={schemaAt(ctx.root, fld.path)} path={fld.path} value={getAt(parsed.value, fld.path)} label={fld.label} hint={fld.hint} />
                ))}
            </section>
          ))
        ) : (
          <AllSettings ctx={ctx} value={parsed.value} query={query} />
        )}
      </div>

      {!target.readonly ? (
        <footer className="savebar">
          <span className="muted">{dirty ? '저장하지 않은 변경이 있습니다' : '변경 없음'}</span>
          <button type="button" disabled={!past.length} onClick={undo} title={undoKey()}>
            실행 취소
          </button>
          <button type="button" disabled={!future.length} onClick={redo} title={`Shift+${undoKey()}`}>
            다시 실행
          </button>
          <button type="button" disabled={!dirty} onClick={() => loaded && commit(loaded.base)} title="이 화면의 저장 전 변경을 모두 버리고 불러온 상태로 돌립니다. 파일은 바뀌지 않고, 실행 취소로 되살릴 수 있습니다">
            변경 모두 버리기
          </button>
          <button type="button" className="primary" disabled={!dirty} title={`${shortcutLabel('S')} (변경 내용을 먼저 확인합니다)`} aria-keyshortcuts="Control+S Meta+S" onClick={() => (setReviewText(text), setReviewing(true))}>
            변경 확인 후 저장…
          </button>
        </footer>
      ) : null}

      {adding && schema ? <AddSettingDialog root={schema} labels={curated} value={parsed.value} onPick={(e, exists) => pickSetting(e.path, exists, e.schema)} onClose={() => setAdding(false)} /> : null}
      {migrating && migrateFrom && migrateTo ? (
        <MigrateDialog
          source={migrateFrom}
          dest={migrateTo}
          home={home}
          onClose={() => setMigrating(false)}
          onDone={(id, created) => {
            setMigrating(false);
            onSaved();
            const msg = `oh-my-opencode 설정을 옮겼습니다. 원래 파일은 그대로 있습니다.${created ? '' : ' 이 파일의 이전 내용은 백업해 두었습니다.'}`;
            if (id === target.id) reload().then(() => setNotice(msg));
            else onNavigate(id, msg);
          }}
        />
      ) : null}
      {comparing && loaded ? (
        <DiffDialog
          before={loaded.base}
          after={comparing.text}
          saving={false}
          title={`백업 비교 · ${backupLabel(comparing.name)}`}
          note={`현재 파일(${shortPath})과 이 백업의 차이입니다. 되돌리면 − 줄은 사라지고 + 줄이 생깁니다. 지금 내용은 새 백업으로 남습니다. 백업에는 비밀 값이 들어 있을 수 있습니다.${dirty ? ' 저장하지 않은 편집이 있어 되돌리기는 막혀 있습니다.' : ''}`}
          confirmLabel="이 백업으로 되돌리기"
          confirmDisabled={dirty}
          cancelLabel="닫기"
          onCancel={() => setComparing(null)}
          onConfirm={() => restore(comparing.name, true)}
        />
      ) : null}
      {conflictCmp ? (
        <DiffDialog
          before={conflictCmp.text}
          after={conflictCmp.mine}
          saving={saving}
          title="디스크와 내 편집 비교"
          note={`− 줄은 지금 디스크(${shortPath})에 있는 내용, + 줄은 내 편집입니다. 덮어쓰면 − 줄은 사라집니다.${conflictCmp.exists ? ' 그 전 디스크 내용은 백업으로 남습니다. 백업에는 비밀 값이 들어 있을 수 있습니다.' : ' 디스크에 파일이 없어(삭제됨) 새 파일로 만들어지며 백업은 없습니다.'}`}
          confirmLabel="내 편집으로 덮어쓰기"
          cancelLabel="닫기"
          onCancel={() => setConflictCmp(null)}
          onConfirm={overwriteAfterConflict}
        />
      ) : null}
      {reviewing && loaded ? <DiffDialog before={loaded.base} after={reviewText} saving={saving} note={!loaded.exists ? newFileNotice(target, shortPath) : undefined} onCancel={() => setReviewing(false)} onConfirm={save} /> : null}
    </div>
  );
}

function AllSettings({ ctx, value, query }: { ctx: FieldCtx; value: unknown; query: string }) {
  const root = resolve(ctx.root, ctx.root);
  const obj = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const props = Object.keys(root.properties ?? {}).filter((k) => k !== '$schema');
  const q = query.trim().toLowerCase();
  const match = (k: string) => {
    if (!q) return true;
    const n = resolve(root.properties[k], ctx.root);
    const hay = `${k} ${n.description ?? ''} ${Object.keys(n.properties ?? {}).join(' ')}`.toLowerCase();
    return hay.includes(q);
  };
  const setFirst = [...props.filter((k) => k in obj), ...props.filter((k) => !(k in obj))].filter(match);
  const unknown = Object.keys(obj).filter((k) => !props.includes(k) && k !== '$schema' && (!q || k.toLowerCase().includes(q)));
  return (
    <>
      {setFirst.length === 0 && unknown.length === 0 ? <div className="muted">검색 결과가 없습니다.</div> : null}
      {setFirst.map((k) => (
        <Field key={k} ctx={ctx} schema={root.properties[k]} path={[k]} value={obj[k]} />
      ))}
      {unknown.length ? (
        <section className="group">
          <h2>스키마에 없는 키</h2>
          <div className="hint">이 앱이 아는 스키마보다 새 버전의 설정이거나 오타일 수 있습니다. 그대로 보존됩니다.</div>
          {unknown.map((k) => (
            <Field key={k} ctx={ctx} schema={undefined} path={[k]} value={obj[k]} />
          ))}
        </section>
      ) : null}
    </>
  );
}

function RawEditor({ text, setText, readonly, markdown }: { text: string; setText: (t: string) => void; readonly: boolean; markdown: boolean }) {
  // After Esc, the next Tab moves focus on instead of inserting spaces (no keyboard trap).
  const escaped = useRef(false);
  const hintId = useId();
  return (
    <>
      {readonly ? null : (
        <div id={hintId} className="hint raw-hint">
          Tab은 공백 두 칸을 넣습니다. 편집기를 벗어나려면 Esc를 누른 뒤 Tab(또는 Shift+Tab)을 누르세요.
        </div>
      )}
      <textarea
        className={`raw ${markdown ? 'markdown' : 'code'}`}
        value={text}
        readOnly={readonly}
        spellCheck={markdown}
        aria-describedby={readonly ? undefined : hintId}
        placeholder={markdown ? '# 에이전트에게 줄 지시사항을 마크다운으로 적으세요' : '{\n  \n}'}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => (escaped.current = false)}
        onMouseDown={() => (escaped.current = false)}
        onKeyDown={(e) => {
          if (readonly) return;
          if (e.key === 'Escape') {
            escaped.current = true;
            return;
          }
          if (e.key !== 'Tab') {
            escaped.current = false;
            return;
          }
          if (escaped.current || e.shiftKey) return; // let the browser move focus
          // Tab inserts two spaces instead of leaving the editor.
          e.preventDefault();
          const el = e.currentTarget;
          const { selectionStart: s, selectionEnd: end } = el;
          setText(`${text.slice(0, s)}  ${text.slice(end)}`);
          requestAnimationFrame(() => el.setSelectionRange(s + 2, s + 2));
        }}
      />
    </>
  );
}

function DiffDialog({
  before,
  after,
  saving,
  title = '변경 확인',
  note,
  confirmLabel = '저장',
  confirmDisabled = false,
  cancelLabel = '취소',
  onCancel,
  onConfirm,
}: {
  before: string;
  after: string;
  saving: boolean;
  title?: string;
  note?: string;
  confirmLabel?: string;
  confirmDisabled?: boolean;
  cancelLabel?: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const rows = useMemo(() => lineDiff(before, after), [before, after]);
  // Show changed lines with 2 lines of context.
  const keep = rows.map((r, i) => rows.slice(Math.max(0, i - 2), i + 3).some((x) => x.type !== ' '));
  const added = rows.filter((r) => r.type === '+').length;
  const removed = rows.filter((r) => r.type === '-').length;
  const cancelRef = useRef<HTMLButtonElement>(null);
  // Start on "cancel" so Enter never saves by accident; Esc closes unless a save is running.
  useEffect(() => {
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.isComposing && !saving) onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [saving, onCancel]);
  const dialogRef = useRef<HTMLDivElement>(null);
  useModal(dialogRef);
  return (
    <div className="modal-back" onClick={() => !saving && onCancel()}>
      <div className="modal" ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="diff-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="diff-title">
          {title} <span className="muted">+{added} −{removed}줄</span>
        </h2>
        {note ? <div className="muted small">{note}</div> : null}
        {added + removed === 0 ? <div className="muted pad">차이가 없습니다. 현재 파일과 내용이 같습니다.</div> : null}
        <pre className="diff">
          {rows.map((r, i) =>
            keep[i] ? (
              <div key={i} className={`d${r.type === '+' ? 'add' : r.type === '-' ? 'del' : ''}`}>
                {r.type} {r.line}
              </div>
            ) : keep[i - 1] ? (
              <div key={i} className="dgap">
                ⋯
              </div>
            ) : null,
          )}
        </pre>
        <div className="row end">
          <button type="button" ref={cancelRef} onClick={onCancel}>
            {cancelLabel}
          </button>
          <button type="button" className="primary" disabled={saving || confirmDisabled} onClick={onConfirm}>
            {saving ? '저장 중…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

/** ~/.claude.json is huge and owned by Claude Code: show only the MCP servers, values masked. */
function McpOverview({ value }: { value: unknown }) {
  const obj = (value ?? {}) as Record<string, unknown>;
  const user = (obj.mcpServers ?? {}) as Record<string, Record<string, unknown>>;
  const projects = (obj.projects ?? {}) as Record<string, { mcpServers?: Record<string, Record<string, unknown>> }>;
  const perProject = Object.entries(projects).filter(([, p]) => p?.mcpServers && Object.keys(p.mcpServers).length);
  const line = (name: string, s: Record<string, unknown>) => {
    const how = s.url ? `${s.type ?? 'http'} ${s.url}` : [s.command, ...((s.args as string[]) ?? [])].filter(Boolean).join(' ');
    const env = Object.keys((s.env as object) ?? {});
    return (
      <div key={name} className="list-row">
        <strong>{name}</strong>
        <code>{how}</code>
        {env.length ? <span className="muted">env: {env.map((k) => (isSecretKey(k, ['env', k]) ? `${k}=••••` : k)).join(', ')}</span> : null}
      </div>
    );
  };
  return (
    <>
      <section className="group">
        <h2>사용자 MCP 서버 (모든 프로젝트)</h2>
        {Object.keys(user).length ? Object.entries(user).map(([n, s]) => line(n, s)) : <div className="muted">없음</div>}
      </section>
      <section className="group">
        <h2>프로젝트별 로컬 MCP 서버</h2>
        {perProject.length ? (
          perProject.map(([dir, p]) => (
            <div key={dir} className="card">
              <div className="card-head">
                <code>{dir}</code>
              </div>
              {Object.entries(p.mcpServers!).map(([n, s]) => line(n, s))}
            </div>
          ))
        ) : (
          <div className="muted">없음</div>
        )}
      </section>
      <div className="hint">추가: claude mcp add &lt;이름&gt; -- &lt;명령&gt; · 삭제: claude mcp remove &lt;이름&gt; (터미널)</div>
    </>
  );
}
