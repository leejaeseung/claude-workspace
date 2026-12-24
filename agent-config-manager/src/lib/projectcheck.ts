// Pure text helpers for the project-folder check and the "new file" notice (no I/O, easy to test).
import type { ProjectStatus, Target } from './api';

/** One line under the project picker: whether the folder is usable and which tool folders exist. */
export function projectStatusLine(s: ProjectStatus): { text: string; bad: boolean } {
  if (!s.exists) return { text: '폴더를 찾을 수 없습니다 · 저장할 수 없습니다', bad: true };
  if (!s.writable) return { text: '폴더에 쓸 수 없습니다 · 저장이 실패할 수 있습니다', bad: true };
  const names = s.folders.length ? s.folders.join(' ') : '설정 폴더 없음';
  return { text: `폴더 확인됨 · ${names}`, bad: false };
}

/** Shown at the top of the save review when the file does not exist yet. */
export function newFileNotice(t: Pick<Target, 'scope' | 'label' | 'id'>, shortPath: string): string {
  const head = `새 파일을 만듭니다: ${shortPath}.`;
  if (t.scope !== 'project') return `${head} 이 파일은 지금 없어서 이전 내용 백업은 없습니다.`;
  const personal = /local|localMemory/i.test(t.id);
  return personal
    ? `${head} 개인용 파일입니다. 저장소에 올라가지 않도록 .gitignore에 들어 있는지 직접 확인하세요. 이전 내용 백업은 없습니다.`
    : `${head} 프로젝트 안의 파일이라 git에 커밋하면 팀과 공유됩니다. 이전 내용 백업은 없습니다.`;
}
