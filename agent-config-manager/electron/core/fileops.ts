// Reading and writing config files safely: conflict check, backup, syntax check, atomic replace.
import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { access, chmod, mkdir, readdir, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';

import { parse, printParseErrorCode, type ParseError } from 'jsonc-parser';

import type { Target } from './registry.ts';

const KEEP_BACKUPS = 30;
/** The first content the app ever backed up for a file is kept under this prefix and never rotated out. */
export const ORIGINAL_PREFIX = 'original~';

/**
 * Strict UTF-8 decode. A lossy decode would turn invalid bytes into U+FFFD, and saving that text would
 * destroy the original bytes for good, so such files are refused instead. Round-trip comparison (rather
 * than TextDecoder fatal mode) keeps a leading BOM intact.
 */
export function decodeUtf8(buf: Buffer): string {
  const text = buf.toString('utf8');
  if (!Buffer.from(text, 'utf8').equals(buf)) {
    throw new WriteError('UTF-8이 아닌 글자가 들어 있는 파일이라 열지 않았습니다. 저장하면 그 글자가 깨져 원본이 손상되므로 앱에서는 편집하지 않습니다. 다른 편집기에서 UTF-8로 저장한 뒤 다시 여세요.', 'encoding');
  }
  return text;
}

/**
 * Backup folder for a target. Project-scoped targets share an id across projects, so their path hash is
 * part of the folder name; user-scope folders keep their original location.
 */
function backupDir(t: Target, backupRoot: string): string {
  if (t.scope !== 'project') return join(backupRoot, t.tool, t.id);
  return join(backupRoot, t.tool, `${t.id}-${createHash('sha256').update(dirname(t.path)).digest('hex').slice(0, 8)}`);
}

export const hashOf = (text: string | null) => (text === null ? 'missing' : createHash('sha256').update(text).digest('hex'));

export interface ReadResult {
  text: string | null;
  hash: string;
}

export async function readTarget(t: Target): Promise<ReadResult> {
  try {
    const text = decodeUtf8(await readFile(t.path));
    return { text, hash: hashOf(text) };
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return { text: null, hash: hashOf(null) };
    throw e;
  }
}

export class WriteError extends Error {
  constructor(
    message: string,
    readonly code: 'readonly' | 'conflict' | 'syntax' | 'missing' | 'noproject' | 'encoding',
  ) {
    super(message);
  }
}

/** Turns a Node file-system error into a Korean message (original code kept in parentheses). Other errors pass through. */
export function koreanFsError(e: unknown): string {
  const code = (e as NodeJS.ErrnoException | null)?.code;
  const path = (e as NodeJS.ErrnoException | null)?.path;
  const where = path ? ` (${path})` : '';
  const text: Record<string, string> = {
    EACCES: '권한이 없어 파일에 접근하지 못했습니다',
    EPERM: '권한이 없어 작업하지 못했습니다',
    ENOSPC: '디스크 공간이 부족합니다',
    EROFS: '읽기 전용 위치라 쓸 수 없습니다',
    EISDIR: '파일이 아니라 폴더입니다',
    ENOTDIR: '경로 중간이 폴더가 아닙니다',
    ENOENT: '파일이나 폴더를 찾을 수 없습니다',
    EBUSY: '다른 프로그램이 사용 중이라 작업하지 못했습니다',
    EMFILE: '열린 파일이 너무 많습니다',
    ELOOP: '심볼릭 링크가 순환합니다',
    EEXIST: '같은 이름의 파일이 이미 있습니다',
    ENAMETOOLONG: '경로나 파일 이름이 너무 깁니다',
    EXDEV: '다른 저장 장치로는 바로 옮길 수 없습니다',
    EINVAL: '올바르지 않은 경로나 값입니다',
  };
  if (typeof code === 'string' && text[code]) return `${text[code]}${where} [${code}]`;
  return e instanceof Error ? e.message : String(e);
}

/** Returns a Korean message for the first JSONC syntax error, or null. */
export function syntaxError(text: string, kind: Target['kind']): string | null {
  if (kind === 'markdown') return null;
  // A leading BOM is legal in files (editors on Windows add it) but jsonc-parser reads it as an invalid symbol.
  const body = text.startsWith('\uFEFF') ? text.slice(1) : text;
  const errors: ParseError[] = [];
  parse(body, errors, { allowTrailingComma: kind === 'jsonc', disallowComments: kind === 'json' });
  if (!errors.length) return null;
  const e = errors[0];
  const line = body.slice(0, e.offset).split('\n').length;
  return `${line}번째 줄 문법 오류 (${printParseErrorCode(e.error)})`;
}

export interface WriteResult {
  hash: string;
  backupPath: string | null;
}

/** True when the file at `path` no longer matches `hash` (null = it must not exist). Unreadable counts as changed. */
export async function changedSince(path: string, hash: string | null): Promise<boolean> {
  try {
    const bytes = await readFile(path);
    return hash === null || hashOf(decodeUtf8(bytes)) !== hash;
  } catch (e) {
    return !(hash === null && (e as NodeJS.ErrnoException).code === 'ENOENT');
  }
}

/**
 * Writes `text` to the target if the file on disk still has `expectedHash` (else someone, likely the
 * agent itself, changed it after we loaded it). Backs up the old content first and replaces the file
 * atomically.
 */
export async function writeTarget(t: Target, text: string, expectedHash: string, backupRoot: string, projectRoot?: string | null, opts: { allowSyntax?: boolean } = {}): Promise<WriteResult> {
  if (t.readonly) throw new WriteError('읽기 전용 파일입니다.', 'readonly');
  const err = opts.allowSyntax ? null : syntaxError(text, t.kind);
  if (err) throw new WriteError(`저장하지 않았습니다: ${err}`, 'syntax');

  const current = await readTarget(t);
  if (current.hash !== expectedHash) {
    throw new WriteError('불러온 뒤에 다른 프로그램(Claude Code·OpenCode 등)이 이 파일을 바꿨습니다. 아무것도 덮어쓰지 않았습니다. "디스크와 비교"로 차이를 보고 내 편집으로 덮어쓸 수 있습니다(저장이 성공하면 그 전 디스크 내용이 백업됩니다). "다시 불러오기"를 누르면 지금 편집한 내용이 사라지니, 필요하면 먼저 "내 편집 복사"로 보관하세요.', 'conflict');
  }

  // A new project file must not conjure a whole folder tree (a vanished or mistyped project folder).
  if (t.scope === 'project' && current.text === null) await assertProjectFolder(t, projectRoot ?? null);

  // Write through symlinks (dotfiles managers): replace the real file, keep the link.
  const real = await realpath(t.path).catch(() => t.path);

  // rename() would silently replace a 0444 file; treat "no write bit" as read-only like the user would.
  if (current.text !== null) {
    const st = await stat(real).catch(() => null);
    const denied = st ? (st.mode & 0o222) === 0 || (await access(real, constants.W_OK).then(() => false, () => true)) : false;
    if (denied) throw new WriteError('이 파일에 쓰기 권한이 없어 저장하지 않았습니다(읽기 전용 권한). 아무것도 바뀌지 않았습니다.', 'readonly');
  }

  let backupPath: string | null = null;
  let firstBytes: Buffer | null = null;
  if (current.text !== null) {
    const dir = backupDir(t, backupRoot);
    // Backups may contain API keys: owner-only.
    await mkdir(dir, { recursive: true, mode: 0o700 });
    await chmod(dir, 0o700).catch(() => {}); // also tighten a folder created by an older version
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    // Back up the exact bytes that were checked against expectedHash (re-read once, then verified),
    // so a change between the check and the copy can't slip into the backup.
    const bytes = await readFile(real);
    if (hashOf(decodeUtf8(bytes)) !== current.hash) {
      throw new WriteError('저장하는 사이에 다른 프로그램이 이 파일을 바꿨습니다. 다시 불러온 뒤 시도하세요.', 'conflict');
    }
    // Two saves within the same millisecond must not share a backup name. "wx" fails if the name exists;
    // the "~NNN" suffix sorts after the plain name, so newest-first listing stays correct.
    for (let n = 0; ; n++) {
      backupPath = join(dir, n === 0 ? `${stamp}-${basename(t.path)}` : `${stamp}~${String(n).padStart(3, '0')}-${basename(t.path)}`);
      try {
        await writeFile(backupPath, bytes, { mode: 0o600, flag: 'wx' });
        break;
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'EEXIST' || n >= 999) throw e;
      }
    }
    firstBytes = bytes;
  }

  await mkdir(dirname(real), { recursive: true });
  const tmp = join(dirname(real), `.${basename(real)}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`);
  try {
    await writeFile(tmp, text, { mode: await modeOf(real) });
    // Last check right before the swap: another program may have written since the hash check above.
    if (await changedSince(real, current.text === null ? null : current.hash)) {
      throw new WriteError('저장하는 사이에 다른 프로그램이 이 파일을 바꿨습니다. 아무것도 덮어쓰지 않았습니다. 다시 불러온 뒤 시도하세요.', 'conflict');
    }
    await rename(tmp, real);
  } catch (e) {
    await rm(tmp, { force: true }).catch(() => {});
    // The save failed (read-only folder, full disk, ...): the file is unchanged, so don't leave a duplicate
    // backup behind that would push an older, useful one out of the rotation.
    if (backupPath) await rm(backupPath, { force: true }).catch(() => {});
    throw e;
  }
  // Rotate only after a successful write.
  // A rotation failure must not turn a completed save into a reported failure.
  if (backupPath) {
    // Keep the first backed-up content for good (rotation would drop it after 30 saves). Only after a
    // successful write, so a failed save leaves no new files behind.
    const dir = dirname(backupPath);
    const hasOriginal = (await readdir(dir).catch(() => [] as string[])).some((f) => f.startsWith(ORIGINAL_PREFIX));
    if (!hasOriginal && firstBytes) await writeFile(join(dir, `${ORIGINAL_PREFIX}${basename(t.path)}`), firstBytes, { mode: 0o600, flag: 'wx' }).catch(() => {});
    await pruneBackups(dir).catch(() => {});
  }
  return { hash: hashOf(text), backupPath };
}

/**
 * Creating a project-scope file is allowed only when the project folder exists and is a directory, and
 * the file's own folder is that folder or a direct child of it (".claude", ".pi", ...).
 */
export async function assertProjectFolder(t: Target, projectRoot: string | null): Promise<void> {
  const isDir = async (p: string) => (await stat(p).catch(() => null))?.isDirectory() ?? false;
  const fail = (m: string) => {
    throw new WriteError(`저장하지 않았습니다: ${m}`, 'noproject');
  };
  if (!projectRoot) return fail('프로젝트 폴더가 선택되지 않았습니다.');
  projectRoot = resolve(projectRoot);
  if (!(await isDir(projectRoot))) return fail(`프로젝트 폴더가 없습니다(${projectRoot}). 폴더를 옮기거나 지웠다면 프로젝트를 다시 선택하세요.`);
  const dir = resolve(dirname(t.path));
  if (dir !== projectRoot && dirname(dir) !== projectRoot && !(await isDir(dir))) {
    return fail('프로젝트 폴더 안에 여러 단계의 새 폴더를 만들어야 해서 거부했습니다.');
  }
}

export interface ProjectStatus {
  exists: boolean;
  writable: boolean;
  /** Which of the tools' folders already exist in the project. */
  folders: string[];
}

/** Read-only check of a chosen project folder, shown beside the project picker. */
export async function projectStatus(dir: string): Promise<ProjectStatus> {
  const isDir = async (p: string) => (await stat(p).catch(() => null))?.isDirectory() ?? false;
  if (!(await isDir(dir))) return { exists: false, writable: false, folders: [] };
  const writable = await access(dir, constants.W_OK).then(() => true, () => false);
  const folders: string[] = [];
  for (const f of ['.git', '.claude', '.pi', '.opencode', '.omo']) if (await isDir(join(dir, f))) folders.push(f);
  return { exists: true, writable, folders };
}

export interface ProjectIssue {
  /** Target id the issue belongs to (the renderer jumps there). */
  id: string;
  kind: 'syntax' | 'duplicate';
  text: string;
}

/**
 * Read-only check of the project-scope files that exist: syntax errors, and CLAUDE.md present in both
 * places (the app shows only the first). Never returns file contents, and never writes.
 */
export async function projectIssues(targets: Target[], projectRoot: string): Promise<ProjectIssue[]> {
  const out: ProjectIssue[] = [];
  for (const t of targets) {
    if (t.scope !== 'project' || !t.exists || t.kind === 'markdown') continue;
    try {
      const err = syntaxError(decodeUtf8(await readFile(t.path)), t.kind);
      if (err) out.push({ id: t.id, kind: 'syntax', text: `${t.label}: ${err}` });
    } catch {
      // Unreadable or not UTF-8: opening the file reports that itself.
    }
  }
  const both = await Promise.all([join(projectRoot, 'CLAUDE.md'), join(projectRoot, '.claude', 'CLAUDE.md')].map((q) => stat(q).then((x) => x.isFile(), () => false)));
  if (both[0] && both[1]) out.push({ id: 'claude.project.memory', kind: 'duplicate', text: 'CLAUDE.md와 .claude/CLAUDE.md가 둘 다 있습니다. 이 앱은 앞의 CLAUDE.md만 보여 줍니다.' });
  return out;
}

async function modeOf(path: string): Promise<number> {
  try {
    return (await stat(path)).mode & 0o777;
  } catch {
    return 0o644;
  }
}

async function pruneBackups(dir: string) {
  const files = (await readdir(dir)).filter((f) => !f.startsWith(ORIGINAL_PREFIX)).sort();
  for (const f of files.slice(0, Math.max(0, files.length - KEEP_BACKUPS))) await rm(join(dir, f), { force: true });
}

export async function listBackups(t: Target, backupRoot: string): Promise<string[]> {
  try {
    const all = (await readdir(backupDir(t, backupRoot))).sort();
    // Newest first; the pinned first-ever content goes last.
    return [...all.filter((f) => !f.startsWith(ORIGINAL_PREFIX)).reverse(), ...all.filter((f) => f.startsWith(ORIGINAL_PREFIX))];
  } catch {
    return [];
  }
}

/** Reads a backup's text (read-only) so the page can compare it with the current file. */
export async function readBackup(t: Target, name: string, backupRoot: string): Promise<string> {
  if (name !== basename(name) || !(await listBackups(t, backupRoot)).includes(name)) {
    throw new WriteError('없는 백업입니다.', 'missing');
  }
  return decodeUtf8(await readFile(join(backupDir(t, backupRoot), name)));
}

/** Restores a backup (by file name from listBackups) through the same safe write path. */
export async function restoreBackup(t: Target, name: string, expectedHash: string, backupRoot: string, projectRoot?: string | null, allowSyntax = false): Promise<WriteResult> {
  if (!(await listBackups(t, backupRoot)).includes(name) || name !== basename(name)) {
    throw new WriteError('없는 백업입니다.', 'missing');
  }
  const text = decodeUtf8(await readFile(join(backupDir(t, backupRoot), name)));
  // allowSyntax only skips the syntax check: conflict, encoding, read-only checks and the pre-restore backup stay.
  return writeTarget(t, text, expectedHash, backupRoot, projectRoot, { allowSyntax });
}
