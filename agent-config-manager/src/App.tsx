import { projectStatusLine } from './lib/projectcheck';
import { useCallback, useRef, useEffect, useMemo, useState } from 'react';

import { TargetView } from './components/TargetView';
import { nextTabIndex } from './lib/hotkeys';
import { api, type Target, type TargetList, type ToolId } from './lib/api';

const TOOLS: { id: ToolId; name: string; sub: string }[] = [
  { id: 'omoc', name: 'oh-my-opencode', sub: 'OpenCode 플러그인 4.x' },
  { id: 'omo', name: 'oh-my-openagent', sub: '5.x · omo.jsonc' },
  { id: 'claude', name: 'Claude Code', sub: '' },
  { id: 'pi', name: 'pi', sub: 'pi coding agent' },
];

const LAST_KEY = 'acm:lastTarget';

const SCOPE_LABEL: Record<Target['scope'], string> = { user: '사용자', project: '프로젝트', managed: '관리형', legacy: '구버전' };

const base = (p: string) => p.split('/').filter(Boolean).pop() ?? p;

export default function App() {
  const [list, setList] = useState<TargetList | null>(null);
  const [selected, setSelected] = useState<string | null>(() => localStorage.getItem(LAST_KEY));
  const [flash, setFlash] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setList(await api.listTargets());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    api.listTargets().then(
      (l) => !cancelled && setList(l),
      (e) => !cancelled && setError(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      cancelled = true;
    };
  }, []);

  // Last opened file, else the first one that exists (oh-my-opencode first).
  const target = useMemo(() => {
    const ts = list?.targets ?? [];
    return ts.find((t) => t.id === selected) ?? TOOLS.flatMap((tool) => ts.filter((t) => t.tool === tool.id && t.exists))[0] ?? ts[0];
  }, [list, selected]);

  // TargetView reports unsaved edits; switching file/project remounts it and would drop them.
  const dirtyRef = useRef(false);
  const onDirtyChange = useCallback((d: boolean) => {
    dirtyRef.current = d;
    window.acm?.setDirty?.(d); // lets the main process ask before the window closes
  }, []);
  const confirmLeave = () => !dirtyRef.current || window.confirm('저장하지 않은 변경이 있습니다. 버리고 이동할까요?');

  const select = useCallback((id: string, notice: string | null = null) => {
    setSelected(id);
    setFlash(notice);
    localStorage.setItem(LAST_KEY, id);
  }, []);

  const chooseProject = async (index: number | null | 'pick') => {
    if (!confirmLeave()) return;
    try {
      if (index === 'pick') await api.pickProject();
      else await api.selectProject(index);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  // Roving tabindex: only one sidebar button is a Tab stop (the open file, else the first listed one).
  const listedNavs = TOOLS.flatMap((tool) =>
    (['user', 'project', 'managed', 'legacy'] as const).flatMap((scope) => (list?.targets ?? []).filter((t) => t.tool === tool.id && t.scope === scope && (scope === 'user' || scope === 'project' || t.exists))),
  );
  const navStop = listedNavs.find((t) => t.id === target?.id)?.id ?? listedNavs[0]?.id;

  return (
    <div className="app">
      <aside
        className="sidebar"
        onKeyDown={(e) => {
          // ↑/↓/Home/End move focus between sidebar files (focus only: opening a file still needs Enter/click, so the unsaved-edit guard runs).
          const navs = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('button.nav')];
          const cur = navs.indexOf(e.target as HTMLButtonElement);
          if (cur < 0 || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
          const key = e.key === 'ArrowDown' ? 'ArrowRight' : e.key === 'ArrowUp' ? 'ArrowLeft' : e.key;
          const next = nextTabIndex(key, cur, navs.length);
          if (next === null || (key !== 'Home' && key !== 'End' && key !== 'ArrowRight' && key !== 'ArrowLeft')) return;
          e.preventDefault();
          navs[next]?.focus();
        }}
      >
        <div className="drag" />
        <div className="project">
          <div className="side-title">프로젝트</div>
          <select
            className="input"
            value={list?.project ? String(list.recentProjects.indexOf(list.project)) : 'none'}
            onChange={(e) => {
              const v = e.target.value;
              chooseProject(v === 'none' ? null : v === 'pick' ? 'pick' : Number(v));
            }}>
            <option value="none">(선택 안 함 · 사용자 설정만)</option>
            {list?.recentProjects.map((p, i) => (
              <option key={p} value={String(i)} title={p}>
                {base(p)}
              </option>
            ))}
            <option value="pick">폴더 선택…</option>
          </select>
          {list?.project ? (
            <div className="muted small" title={list.project}>
              {list.project.replace(list.home, '~')}
            </div>
          ) : null}
          {list?.projectStatus ? (
            <div className={`small ${projectStatusLine(list.projectStatus).bad ? 'warn-text' : 'muted'}`}>{projectStatusLine(list.projectStatus).text}</div>
          ) : null}
          {list?.projectIssues?.length ? (
            <div className="issues">
              {list.projectIssues.map((i) => (
                <button key={`${i.id}:${i.kind}`} type="button" className="issue warn-text small" title={i.text} onClick={() => (target?.id === i.id || confirmLeave()) && select(i.id)}>
                  <span aria-hidden="true">⚠ </span>{i.text}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        {TOOLS.map((tool) => {
          const items = list?.targets.filter((t) => t.tool === tool.id) ?? [];
          const anyExists = items.some((t) => t.exists);
          return (
            <div key={tool.id} className="tool">
              <div className="side-title">
                {tool.name}
                <div className="side-sub">{!anyExists ? '설정 파일 없음' : tool.sub}</div>
              </div>
              {tool.id === 'claude' && list && !list.managedPathKnown ? <div className="muted small managed-unknown">관리형(조직 정책) 설정: 이 OS의 경로는 확인하지 못했습니다. 정책이 있어도 여기에는 보이지 않습니다.</div> : null}
              {(['user', 'project', 'managed', 'legacy'] as const).map((scope) => {
                const ts = items.filter((t) => t.scope === scope && (scope === 'user' || scope === 'project' || t.exists));
                if (!ts.length) return null;
                return (
                  <div key={scope}>
                    <div className="scope">{SCOPE_LABEL[scope]}</div>
                    {ts.map((t) => (
                      <button key={t.id} type="button" className={`nav ${target?.id === t.id ? 'on' : ''} ${t.exists ? '' : 'missing'}`} tabIndex={t.id === navStop ? 0 : -1} onClick={() => (target?.id === t.id || confirmLeave()) && select(t.id)} title={t.path}>
                        <span title={t.label}>{t.label}</span>
                        {t.readonly ? <span className="nav-badge" title="읽기 전용 파일입니다">읽기 전용</span> : !t.exists ? <span className="nav-badge muted">없음</span> : list?.projectIssues?.some((i) => i.id === t.id && i.kind === 'syntax') ? <span className="nav-badge warn-text">문법 오류</span> : null}
                      </button>
                    ))}
                  </div>
                );
              })}
            </div>
          );
        })}
      </aside>

      <main className="main">
        {error ? <div className="banner error">{error}</div> : null}
        {target && list ? (
          <TargetView
            key={`${target.id}:${target.path}`}
            target={target}
            targets={list.targets}
            home={list.home}
            initialNotice={flash}
            onSaved={refresh}
            onDirtyChange={onDirtyChange}
            onNavigate={(id, notice) => select(id, notice)}
          />
        ) : (
          <div className="muted pad">불러오는 중…</div>
        )}
      </main>
    </div>
  );
}
