// oh-my-opencode (4.x) → oh-my-openagent (5.x): preview what moves into omo.jsonc, then save it
// through the normal write path (hash check, backup, atomic write). The old file is never touched.
import { useEffect, useMemo, useRef, useState } from 'react';

import { api, type Target } from '../lib/api';
import { lineDiff, parseLoose } from '../lib/jsonc';
import { mergeIntoOmo, planFromLegacy } from '../lib/migrate';
import { labelFor } from '../lib/omoc';
import { useModal } from '../lib/useModal';

interface Props {
  source: Target;
  dest: Target;
  home: string;
  onClose: () => void;
  /** Called after saving, to open the new file. */
  onDone: (destId: string, created: boolean) => void;
}

const short = (p: string, home: string) => (p.startsWith(home) ? `~${p.slice(home.length)}` : p);
const fmt = (v: unknown) => {
  const s = JSON.stringify(v);
  return s.length > 80 ? `${s.slice(0, 77)}…` : s;
};
const keyLabel = (k: string) => (labelFor(k) ? `${labelFor(k)} (${k})` : k);

export function MigrateDialog({ source, dest, home, onClose, onDone }: Props) {
  const [src, setSrc] = useState<string | null>(null);
  const [dst, setDst] = useState<{ text: string; hash: string; exists: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [includeAgents, setIncludeAgents] = useState(true);
  const [showDiff, setShowDiff] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([api.read(source.id), api.read(dest.id)]).then(
      ([a, b]) => {
        if (cancelled) return;
        setSrc(a.text ?? '');
        setDst({ text: b.text ?? '', hash: b.hash, exists: b.text !== null });
      },
      (e) => !cancelled && setError(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      cancelled = true;
    };
  }, [source.id, dest.id]);

  const result = useMemo(() => {
    if (src === null || dst === null) return null;
    const parsed = parseLoose(src);
    if (parsed.error) return { error: '원래 파일에 문법 오류가 있어 옮길 수 없습니다. 먼저 고쳐 주세요.' } as const;
    const destParsed = parseLoose(dst.text);
    if (destParsed.error) return { error: `${short(dest.path, home)}에 문법 오류가 있어 합칠 수 없습니다.` } as const;
    const plan = planFromLegacy(parsed.value, { includeAgents });
    const merged = mergeIntoOmo(dst.text, plan.block);
    return { plan, merged, hasAgents: ['agents', 'categories'].some((k) => k in (parsed.value as object)) } as const;
  }, [src, dst, includeAgents, dest.path, home]);

  const save = async () => {
    if (!result || 'error' in result || !dst) return;
    setSaving(true);
    try {
      await api.write(dest.id, result.merged.text, dst.hash);
      onDone(dest.id, !dst.exists);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setSaving(false);
    }
  };

  // Esc closes the dialog.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.isComposing && !saving) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, saving]);
  const dialogRef = useRef<HTMLDivElement>(null);
  useModal(dialogRef);

  const topAdded = result && !('error' in result) ? [...new Set(result.merged.added.map((p) => String(p[1])))] : [];
  const diff = result && !('error' in result) && dst ? lineDiff(dst.text, result.merged.text) : [];

  return (
    <div className="modal-back" onClick={() => !saving && onClose()}>
      <div className="modal migrate" ref={dialogRef} role="dialog" aria-modal="true" aria-label="oh-my-openagent 5.x로 옮기기" onClick={(e) => e.stopPropagation()}>
        <h2>oh-my-openagent(5.x)로 옮기기</h2>
        <div className="migrate-paths">
          <code>{short(source.path, home)}</code> → <code>{short(dest.path, home)}</code> 의 <code>[opencode]</code> 블록
          {dst && !dst.exists ? <span className="badge">새로 만듭니다</span> : null}
        </div>

        <div className="migrate-body">
          {error ? <div className="banner error inline">{error}</div> : null}
          {!result ? <div className="muted">불러오는 중…</div> : null}
          {result && 'error' in result ? <div className="banner error inline">{result.error}</div> : null}
          {result && !('error' in result) ? (
            <>
              {result.hasAgents ? (
                <label className="check big">
                  <input type="checkbox" checked={includeAgents} onChange={(e) => setIncludeAgents(e.target.checked)} />
                  <span>
                    <strong>에이전트·카테고리 모델 설정도 옮기기</strong>
                    <div className="hint">업스트림 자동 마이그레이션은 agents·categories를 옮기지 않는 것으로 알려져 있습니다. 켜면 이 앱이 5.x 문서를 근거로 <code>[opencode].agents</code>에 복사하지만, 이는 이 앱의 추정이라 5.x가 무시할 수도 있습니다. 이 앱은 원래 파일을 지우지 않습니다.</div>
                  </span>
                </label>
              ) : null}

              <section>
                <h3>옮길 설정 {topAdded.length}개</h3>
                {topAdded.length ? (
                  <ul className="migrate-list">
                    {topAdded.map((k) => (
                      <li key={k}>{keyLabel(k)}</li>
                    ))}
                  </ul>
                ) : (
                  <div className="muted">새로 옮길 것이 없습니다{result.merged.same.length ? ' (이미 같은 값이 들어 있습니다)' : ''}.</div>
                )}
                {result.plan.notes.map((n) => (
                  <div key={n} className="hint">
                    · {n}
                  </div>
                ))}
              </section>

              {result.merged.kept.length ? (
                <section>
                  <h3>이미 값이 있어 그대로 두는 설정 {result.merged.kept.length}개</h3>
                  <div className="hint">omo.jsonc에 있는 값을 덮어쓰지 않습니다(공식 마이그레이션과 같은 규칙).</div>
                  {result.merged.kept.some((k) => Array.isArray(k.existing) || Array.isArray(k.legacy)) ? (
                    <div className="hint">⚠ 목록 값(예: disabled_hooks)은 합치지 않고 omo.jsonc 쪽만 남깁니다. 4.x에만 있던 항목은 5.x에서 꺼지지 않으니 필요하면 직접 추가하세요.</div>
                  ) : null}
                  <ul className="migrate-list">
                    {result.merged.kept.map((k) => (
                      <li key={k.path.join('.')}>
                        <code>{k.path.slice(1).join('.')}</code>: 유지 <code>{fmt(k.existing)}</code> · 옮기지 않음 <code>{fmt(k.legacy)}</code>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              {result.plan.notImported.length ? (
                <section>
                  <h3>옮기지 않는 설정 {result.plan.notImported.length}개</h3>
                  <div className="hint">5.x에 같은 이름의 설정이 없습니다. 필요하면 5.x 설정에서 다시 지정하세요.</div>
                  <ul className="migrate-list">
                    {result.plan.notImported.map((k) => (
                      <li key={k}>{keyLabel(k)}</li>
                    ))}
                  </ul>
                </section>
              ) : null}

              <section className="banner warn inline">
                <strong>옮긴 뒤에 할 일</strong>
                <ul>
                  <li>이 앱은 원래 파일을 지우거나 옮기지 않습니다. 다만 5.x가 처음 실행될 때 원래 파일을 <code>~/.omo/migration-backup-…</code> 폴더로 옮길 수 있다고 업스트림 개발 문서에 적혀 있으니, 필요하면 원래 파일을 직접 복사해 두세요.</li>
                  <li>
                    업스트림 문서 기준(이 앱이 확인한 것은 아닙니다): 5.x로 바꾸려면 터미널에서 <code>bunx oh-my-openagent install</code>을 실행하면 <code>opencode.json</code>의 <code>plugin</code>에 <code>"oh-my-openagent"</code>가 등록될 수 있습니다. 실행 전 최신 안내를 확인하세요.
                  </li>
                </ul>
                <details className="migrate-notes">
                  <summary>더 보기</summary>
                  <ul>
                    <li>5.x가 원래 파일을 어떻게 다룰지는 버전마다 다를 수 있습니다. 4.x 플러그인은 계속 원래 파일을 읽습니다.</li>
                    <li>옮긴 뒤 원래 파일을 고쳐도 omo.jsonc에는 반영되지 않습니다. 다시 옮기면 새 키만 더하고, 이미 있는 값은 그대로 둡니다.</li>
                    <li>원래 파일이 옮겨진 뒤 4.x로 돌아가면 기본 설정이 될 수 있으니, 그때는 백업 폴더에서 파일을 다시 복사해 오세요.</li>
                  </ul>
                </details>
              </section>

              <button type="button" className="link" onClick={() => setShowDiff(!showDiff)}>
                {showDiff ? '바뀌는 내용 숨기기' : `omo.jsonc에서 바뀌는 내용 보기 (+${diff.filter((d) => d.type === '+').length}줄)`}
              </button>
              {showDiff ? (
                <pre className="diff">
                  {diff.map((r, i) => (
                    <div key={i} className={r.type === '+' ? 'dadd' : r.type === '-' ? 'ddel' : ''}>
                      {r.type} {r.line}
                    </div>
                  ))}
                </pre>
              ) : null}
            </>
          ) : null}
        </div>

        <div className="row end">
          <button type="button" onClick={onClose}>
            취소
          </button>
          <button type="button" className="primary" disabled={!result || 'error' in result || saving || !topAdded.length} onClick={save}>
            {saving ? '저장 중…' : dst?.exists ? 'omo.jsonc에 합치기' : 'omo.jsonc 만들기'}
          </button>
        </div>
      </div>
    </div>
  );
}
