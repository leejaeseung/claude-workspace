// Reading and writing config files safely: conflict check, backup, syntax check, atomic replace.
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readdir, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

import { parse, printParseErrorCode, type ParseError } from 'jsonc-parser';

import type { Target } from './registry.ts';

const KEEP_BACKUPS = 30;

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
    const text = await readFile(t.path, 'utf8');
    return { text, hash: hashOf(text) };
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return { text: null, hash: hashOf(null) };
    throw e;
  }
}

export class WriteError extends Error {
  constructor(
    message: string,
    readonly code: 'readonly' | 'conflict' | 'syntax',
  ) {
    super(message);
  }
}

/** Returns a Korean message for the first JSONC syntax error, or null. */
export function syntaxError(text: string, kind: Target['kind']): string | null {
  if (kind === 'markdown') return null;
  const errors: ParseError[] = [];
  parse(text, errors, { allowTrailingComma: kind === 'jsonc', disallowComments: kind === 'json' });
  if (!errors.length) return null;
  const e = errors[0];
  const line = text.slice(0, e.offset).split('\n').length;
  return `${line}번째 줄 문법 오류 (${printParseErrorCode(e.error)})`;
}

export interface WriteResult {
  hash: string;
  backupPath: string | null;
}

/**
 * Writes `text` to the target if the file on disk still has `expectedHash` (else someone, likely the
 * agent itself, changed it after we loaded it). Backs up the old content first and replaces the file
 * atomically.
 */
export async function writeTarget(t: Target, text: string, expectedHash: string, backupRoot: string): Promise<WriteResult> {
  if (t.readonly) throw new WriteError('읽기 전용 파일입니다.', 'readonly');
  const err = syntaxError(text, t.kind);
  if (err) throw new WriteError(`저장하지 않았습니다: ${err}`, 'syntax');

  const current = await readTarget(t);
  if (current.hash !== expectedHash) {
    throw new WriteError('불러온 뒤에 다른 프로그램이 이 파일을 바꿨습니다. 다시 불러오면 지금 편집한 내용은 사라지니, 필요하면 먼저 원본 탭에서 복사해 두세요.', 'conflict');
  }

  // Write through symlinks (dotfiles managers): replace the real file, keep the link.
  const real = await realpath(t.path).catch(() => t.path);

  let backupPath: string | null = null;
  if (current.text !== null) {
    const dir = backupDir(t, backupRoot);
    await mkdir(dir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    backupPath = join(dir, `${stamp}-${basename(t.path)}`);
    await copyFile(real, backupPath);
    await pruneBackups(dir);
  }

  await mkdir(dirname(real), { recursive: true });
  const tmp = join(dirname(real), `.${basename(real)}.${process.pid}.tmp`);
  try {
    await writeFile(tmp, text, { mode: await modeOf(real) });
    await rename(tmp, real);
  } catch (e) {
    await rm(tmp, { force: true });
    throw e;
  }
  return { hash: hashOf(text), backupPath };
}

async function modeOf(path: string): Promise<number> {
  try {
    return (await stat(path)).mode & 0o777;
  } catch {
    return 0o644;
  }
}

async function pruneBackups(dir: string) {
  const files = (await readdir(dir)).sort();
  for (const f of files.slice(0, Math.max(0, files.length - KEEP_BACKUPS))) await rm(join(dir, f), { force: true });
}

export async function listBackups(t: Target, backupRoot: string): Promise<string[]> {
  try {
    return (await readdir(backupDir(t, backupRoot))).sort().reverse();
  } catch {
    return [];
  }
}

/** Restores a backup (by file name from listBackups) through the same safe write path. */
export async function restoreBackup(t: Target, name: string, expectedHash: string, backupRoot: string): Promise<WriteResult> {
  if (!(await listBackups(t, backupRoot)).includes(name) || name !== basename(name)) {
    throw new WriteError('없는 백업입니다.', 'readonly');
  }
  const text = await readFile(join(backupDir(t, backupRoot), name), 'utf8');
  return writeTarget(t, text, expectedHash, backupRoot);
}
