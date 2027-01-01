import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { hashOf, listBackups, readBackup, readTarget, restoreBackup, syntaxError, WriteError, writeTarget } from '../electron/core/fileops.ts';
import { findTarget, resolveTargets } from '../electron/core/registry.ts';

async function sandbox(fn: (home: string, backups: string) => Promise<void>) {
  const dir = await mkdtemp(join(tmpdir(), 'acm-'));
  try {
    await mkdir(join(dir, 'home'));
    await fn(join(dir, 'home'), join(dir, 'backups'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('registry: project targets only appear with a project, omo falls back to omo.json', async () => {
  await sandbox(async (home) => {
    const userOnly = resolveTargets({ home, project: null });
    assert.ok(userOnly.every((t) => t.scope !== 'project'));
    assert.ok(userOnly.some((t) => t.id === 'claude.user.settings' && !t.exists && t.path === join(home, '.claude', 'settings.json')));

    await mkdir(join(home, '.omo'));
    await writeFile(join(home, '.omo', 'omo.json'), '{}');
    const omo = findTarget({ home, project: null }, 'omo.user.config')!;
    assert.equal(omo.path, join(home, '.omo', 'omo.json'));
    assert.equal(omo.exists, true);

    const withProject = resolveTargets({ home, project: '/work/app' });
    assert.equal(findTarget({ home, project: '/work/app' }, 'claude.project.local')!.path, '/work/app/.claude/settings.local.json');
    assert.ok(withProject.some((t) => t.id === 'pi.project.settings'));
  });
});

test('registry: oh-my-opencode files are editable targets in upstream discovery order', async () => {
  await sandbox(async (home) => {
    const oc = join(home, '.config', 'opencode');
    // Nothing yet: a new file would be oh-my-opencode.json.
    let t = findTarget({ home, project: null }, 'omoc.user.config')!;
    assert.equal(t.path, join(oc, 'oh-my-opencode.json'));
    assert.equal(t.exists, false);
    assert.equal(t.readonly, false);
    assert.equal(t.kind, 'jsonc'); // comments are allowed even in the .json file

    await mkdir(oc, { recursive: true });
    await writeFile(join(oc, 'oh-my-opencode.json'), '{}');
    await writeFile(join(oc, 'oh-my-opencode.jsonc'), '{}');
    t = findTarget({ home, project: null }, 'omoc.user.config')!;
    assert.equal(t.path, join(oc, 'oh-my-opencode.jsonc'));

    // XDG_CONFIG_HOME moves OpenCode's folder.
    t = findTarget({ home, project: null, xdgConfig: '/xdg' }, 'omoc.user.config')!;
    assert.equal(t.path, '/xdg/opencode/oh-my-opencode.json');

    // $OPENCODE_CONFIG_DIR comes first; the macOS desktop app folder is searched too.
    t = findTarget({ home, project: null, opencodeConfigDir: '/custom' }, 'omoc.user.config')!;
    assert.equal(t.path, join(oc, 'oh-my-opencode.jsonc')); // nothing in /custom: the existing file wins
    const desk = join(home, 'Library', 'Application Support', 'ai.opencode.desktop');
    await mkdir(desk, { recursive: true });
    await writeFile(join(desk, 'oh-my-opencode.json'), '{}');
    await rm(join(oc, 'oh-my-opencode.json'));
    await rm(join(oc, 'oh-my-opencode.jsonc'));
    t = findTarget({ home, project: null, platform: 'darwin' }, 'omoc.user.config')!;
    assert.equal(t.path, join(desk, 'oh-my-opencode.json'));

    assert.equal(findTarget({ home, project: '/work/app' }, 'omoc.project.config')!.path, '/work/app/.opencode/oh-my-opencode.json');
    assert.equal(resolveTargets({ home, project: null }).filter((x) => x.scope === 'legacy').length, 0);
  });
});

test('registry: ~/.omo/config.jsonc is shown read-only as legacy', async () => {
  await sandbox(async (home) => {
    await mkdir(join(home, '.omo'), { recursive: true });
    await writeFile(join(home, '.omo', 'config.jsonc'), '{}');
    const legacy = resolveTargets({ home, project: null }).filter((t) => t.scope === 'legacy');
    assert.equal(legacy.length, 1);
    assert.equal(legacy[0].readonly, true);
    assert.match(legacy[0].note!, /읽지 않는 것으로 알려져/);
  });
});

test('write: creates a missing file, backs up before overwriting, refuses conflicts', async () => {
  await sandbox(async (home, backups) => {
    const t = findTarget({ home, project: null }, 'claude.user.settings')!;
    const first = await readTarget(t);
    assert.equal(first.text, null);

    const w1 = await writeTarget(t, '{\n  "model": "opus"\n}\n', first.hash, backups);
    assert.equal(w1.backupPath, null);
    assert.equal(await readFile(t.path, 'utf8'), '{\n  "model": "opus"\n}\n');

    const w2 = await writeTarget({ ...t, exists: true }, '{\n  "model": "sonnet"\n}\n', w1.hash, backups);
    assert.ok(w2.backupPath);
    assert.equal(await readFile(w2.backupPath!, 'utf8'), '{\n  "model": "opus"\n}\n');

    // The agent rewrote the file after we loaded it: refuse.
    await writeFile(t.path, '{"model":"haiku"}');
    await assert.rejects(writeTarget(t, '{}', w2.hash, backups), (e: WriteError) => e.code === 'conflict');
    assert.equal(await readFile(t.path, 'utf8'), '{"model":"haiku"}');

    // Restore the backup through the same safe path.
    const [name] = await listBackups(t, backups);
    await restoreBackup(t, name, hashOf('{"model":"haiku"}'), backups);
    assert.equal(await readFile(t.path, 'utf8'), '{\n  "model": "opus"\n}\n');
    await assert.rejects(restoreBackup(t, '../../etc/passwd', 'x', backups));
    // Reading a backup is read-only and only accepts names from the listing.
    assert.equal(await readBackup(t, name, backups), '{\n  "model": "opus"\n}\n');
    for (const bad of ['../../etc/passwd', '/etc/passwd', 'nope', '']) {
      await assert.rejects(readBackup(t, bad, backups), (e: WriteError) => e.code === 'missing');
    }
    assert.deepEqual((await readdir(join(home, '.claude'))).filter((f) => f.endsWith('.tmp')), []);
  });
});

test('write: refuses broken JSON and read-only targets', async () => {
  await sandbox(async (home, backups) => {
    const t = findTarget({ home, project: null }, 'claude.user.settings')!;
    await assert.rejects(writeTarget(t, '{"model": "opus",,}', hashOf(null), backups), (e: WriteError) => e.code === 'syntax');
    const ro = findTarget({ home, project: null }, 'claude.user.state')!;
    await assert.rejects(writeTarget(ro, '{}', hashOf(null), backups), (e: WriteError) => e.code === 'readonly');
  });
});

test('syntaxError: comments allowed only in JSONC, line number reported', () => {
  assert.equal(syntaxError('{\n // c\n "a": 1,\n}', 'jsonc'), null);
  assert.match(syntaxError('{\n // c\n "a": 1\n}', 'json')!, /2번째 줄/);
  assert.equal(syntaxError('# anything', 'markdown'), null);
});

test('write: saving through a symlink keeps the link and updates the real file', async () => {
  const { lstat, symlink, mkdtemp, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = await mkdtemp(join(tmpdir(), 'acm-link-'));
  try {
    const real = join(dir, 'real.json');
    const link = join(dir, 'link.json');
    await writeFile(real, '{"a":1}');
    await symlink(real, link);
    const t = { id: 'x.link', tool: 'claude', scope: 'user', kind: 'json', path: link, exists: true, readonly: false } as unknown as Parameters<typeof writeTarget>[0];
    const r = await readTarget(t);
    const w = await writeTarget(t, '{"a":2}', r.hash, join(dir, 'bk'));
    assert.ok((await lstat(link)).isSymbolicLink());
    assert.equal(await readFile(real, 'utf8'), '{"a":2}');
    assert.equal(await readFile(w.backupPath!, 'utf8'), '{"a":1}');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('backups: project-scoped targets in different folders do not share a backup list', async () => {
  const { mkdtemp, rm, mkdir } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = await mkdtemp(join(tmpdir(), 'acm-proj-'));
  try {
    const mk = async (n: string) => {
      await mkdir(join(dir, n), { recursive: true });
      const path = join(dir, n, 'settings.json');
      await writeFile(path, '{"n":0}');
      return { id: 'claude.project.settings', tool: 'claude', scope: 'project', kind: 'json', path, exists: true, readonly: false } as unknown as Parameters<typeof writeTarget>[0];
    };
    const a = await mk('a');
    const b = await mk('b');
    await writeTarget(a, '{"n":1}', (await readTarget(a)).hash, join(dir, 'bk'));
    assert.equal((await listBackups(a, join(dir, 'bk'))).length, 2); // the backup + the pinned first content
    assert.equal((await listBackups(b, join(dir, 'bk'))).length, 0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('koreanFsError: maps errno codes to Korean, keeps the code, passes other errors through', async () => {
  const { koreanFsError } = await import('../electron/core/fileops.ts');
  const e = Object.assign(new Error('EACCES: permission denied'), { code: 'EACCES', path: '/x/y.json' });
  const msg = koreanFsError(e);
  assert.match(msg, /권한이 없어/);
  assert.match(msg, /\/x\/y\.json/);
  assert.match(msg, /\[EACCES\]/);
  assert.match(koreanFsError(Object.assign(new Error('x'), { code: 'ENOSPC' })), /디스크 공간/);
  assert.equal(koreanFsError(new Error('plain')), 'plain');
});

test('restore: unknown backup name is reported as missing, not readonly', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'acm-'));
  try {
    const t = { id: 'x', tool: 'omoc', scope: 'user', label: 'x', kind: 'jsonc', schema: null, readonly: false, path: join(dir, 'a.jsonc'), exists: false } as never;
    await assert.rejects(restoreBackup(t, 'nope', hashOf(null), join(dir, 'bk')), (e: WriteError) => e.code === 'missing');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('write: backup holds the exact old content and is owner-only', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'acm-'));
  try {
    const path = join(dir, 'a.jsonc');
    const old = '\uFEFF{ "k": 1 } // keep\r\n';
    await writeFile(path, old);
    const t = { id: 'x', tool: 'omoc', scope: 'user', label: 'x', kind: 'jsonc', schema: null, readonly: false, path, exists: true } as never;
    const cur = await readTarget(t);
    const r = await writeTarget(t, '{ "k": 2 }', cur.hash, join(dir, 'bk'));
    assert.equal(await readFile(r.backupPath!, 'utf8'), old);
    const { stat } = await import('node:fs/promises');
    assert.equal((await stat(r.backupPath!)).mode & 0o077, 0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('backups: saves within the same millisecond never overwrite each other\'s backup', async () => {
  const { mkdtemp, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = await mkdtemp(join(tmpdir(), 'acm-samems-'));
  const RealDate = Date;
  try {
    const path = join(dir, 'settings.json');
    await writeFile(path, '{"n":0}');
    const t = { id: 'claude.user.settings', tool: 'claude', scope: 'user', kind: 'json', path, exists: true, readonly: false } as unknown as Parameters<typeof writeTarget>[0];
    // Freeze the clock so every backup gets the same timestamp.
    const fixed = new RealDate('2026-01-01T00:00:00.000Z').getTime();
    globalThis.Date = class extends RealDate {
      constructor(...a: unknown[]) {
        super(...((a.length ? a : [fixed]) as [number]));
      }
      static override now() {
        return fixed;
      }
    } as DateConstructor;
    for (let i = 1; i <= 3; i++) await writeTarget(t, `{"n":${i}}`, (await readTarget(t)).hash, join(dir, 'bk'));
    globalThis.Date = RealDate;
    const names = (await listBackups(t, join(dir, 'bk'))).filter((n) => !n.startsWith('original~'));
    assert.equal(names.length, 3);
    // Newest first: the listing order must follow save order even within one millisecond.
    assert.deepEqual(await Promise.all(names.map((n) => readBackup(t, n, join(dir, 'bk')))), ['{"n":2}', '{"n":1}', '{"n":0}']);
  } finally {
    globalThis.Date = RealDate;
    await rm(dir, { recursive: true, force: true });
  }
});

test('new project file: refuses a missing project folder, allows one new subfolder, reports folder status', async () => {
  const { mkdtemp, mkdir: mk, stat: st } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join: j } = await import('node:path');
  const { projectStatus } = await import('../electron/core/fileops.ts');
  const base = await mkdtemp(j(tmpdir(), 'acm-proj-'));
  const backups = j(base, 'backups');
  const root = j(base, 'proj');
  const mkT = (path: string) => ({ id: 'claude.project.settings', tool: 'claude', scope: 'project', label: 'x', kind: 'json', schema: null, readonly: false, path, exists: false }) as never;

  // Missing project folder: nothing is created.
  const t1 = mkT(j(root, '.claude', 'settings.json'));
  await assert.rejects(writeTarget(t1, '{}', hashOf(null), backups, root), (e: WriteError) => e.code === 'noproject');
  await assert.rejects(st(root));
  // No project selected at all.
  await assert.rejects(writeTarget(t1, '{}', hashOf(null), backups, null), (e: WriteError) => e.code === 'noproject');

  // Existing project folder: one new subfolder (.claude) is fine.
  await mk(root);
  await writeTarget(t1, '{}', hashOf(null), backups, root);
  assert.ok((await st(j(root, '.claude', 'settings.json'))).isFile());
  // Two new levels are refused.
  const t2 = mkT(j(root, 'a', 'b', 'c.json'));
  await assert.rejects(writeTarget(t2, '{}', hashOf(null), backups, root), (e: WriteError) => e.code === 'noproject');

  const s = await projectStatus(root);
  assert.deepEqual([s.exists, s.writable, s.folders], [true, true, ['.claude']]);
  assert.deepEqual(await projectStatus(j(base, 'nope')), { exists: false, writable: false, folders: [] });
});

test('restore: a deleted project file can be restored from its backup (project folder exists)', async () => {
  const { mkdtemp, mkdir: mk, rm: rmf, readFile: rf } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join: j } = await import('node:path');
  const base = await mkdtemp(j(tmpdir(), 'acm-proj-'));
  const backups = j(base, 'backups');
  const root = j(base, 'proj');
  await mk(root);
  const path = j(root, 'CLAUDE.md');
  const mkT = (exists: boolean) => ({ id: 'claude.project.memory', tool: 'claude', scope: 'project', label: 'x', kind: 'markdown', schema: null, readonly: false, path, exists }) as never;
  const w1 = await writeTarget(mkT(false), 'v1\n', hashOf(null), backups, root); // root-level new file is allowed
  const w2 = await writeTarget(mkT(true), 'v2\n', w1.hash, backups, root);
  const [name] = await listBackups(mkT(true), backups);
  await rmf(path);
  const r = await restoreBackup(mkT(false), name, hashOf(null), backups, root);
  assert.equal(await rf(path, 'utf8'), 'v1\n');
  assert.ok(r.hash && w2.hash);
});

test('conflict recovery: re-reading the disk hash lets my edits overwrite, with the disk content backed up', async () => {
  await sandbox(async (home, backups) => {
    const dir = join(home, '.claude');
    await mkdir(dir, { recursive: true });
    const path = join(dir, 'settings.json');
    await writeFile(path, '{"a":1}');
    const t = findTarget({ home, project: null }, 'claude.user.settings')!;
    const loaded = await readTarget(t);
    await writeFile(path, '{"a":2}'); // someone else changes the file
    await assert.rejects(writeTarget(t, '{"a":3}', loaded.hash, backups), (e: WriteError) => e.code === 'conflict' && /디스크와 비교/.test(e.message));
    assert.equal(await readFile(path, 'utf8'), '{"a":2}'); // nothing overwritten

    const fresh = await readTarget(t); // what "compare" does
    await writeFile(path, '{"a":4}'); // changes again before the user confirms
    await assert.rejects(writeTarget(t, '{"a":3}', fresh.hash, backups), (e: WriteError) => e.code === 'conflict');

    const again = await readTarget(t);
    const r = await writeTarget(t, '{"a":3}', again.hash, backups);
    assert.equal(await readFile(path, 'utf8'), '{"a":3}');
    assert.equal(await readFile(r.backupPath!, 'utf8'), '{"a":4}');
  });
});

test('write: a failed write leaves no new backup and does not rotate old ones out', { skip: process.getuid?.() === 0 }, async () => {
  await sandbox(async (home, backups) => {
    const dir = join(home, '.claude');
    await mkdir(dir, { recursive: true });
    const path = join(dir, 'settings.json');
    await writeFile(path, '{"a":1}');
    const t = findTarget({ home, project: null }, 'claude.user.settings')!;
    await writeFile(path, '{"a":1}');
    const before = await listBackups(t, backups);
    // A folder without write permission makes the temp-file write fail after the backup step.
    await chmod(dir, 0o555);
    try {
      await assert.rejects(writeTarget(t, '{"a":2}', hashOf('{"a":1}'), backups));
    } finally {
      await chmod(dir, 0o755);
    }
    assert.equal(await readFile(path, 'utf8'), '{"a":1}');
    assert.deepEqual(await listBackups(t, backups), before);
  });
});

test('write: a file without write permission (0444) is refused, content and backups untouched', async () => {
  await sandbox(async (home, backups) => {
    const t = findTarget({ home, project: null }, 'claude.user.settings')!;
    const w = await writeTarget(t, '{"model": "opus"}\n', hashOf(null), backups);
    await chmod(t.path, 0o444);
    await assert.rejects(writeTarget({ ...t, exists: true }, '{"model": "x"}\n', w.hash, backups), (e: WriteError) => e.code === 'readonly');
    assert.equal(await readFile(t.path, 'utf8'), '{"model": "opus"}\n');
    assert.equal((await listBackups(t, backups)).length, 0);
    await chmod(t.path, 0o644);
  });
});

test('encoding: a file with invalid UTF-8 is refused instead of being rewritten with U+FFFD', async () => {
  await sandbox(async (home, backups) => {
    const t = findTarget({ home, project: null }, 'claude.user.settings')!;
    await mkdir(join(home, '.claude'), { recursive: true });
    const raw = Buffer.concat([Buffer.from('{"a":"'), Buffer.from([0xff, 0xfe]), Buffer.from('"}')]);
    await writeFile(t.path, raw);
    await assert.rejects(readTarget(t), (e: WriteError) => e.code === 'encoding');
    await assert.rejects(writeTarget({ ...t, exists: true }, '{}', hashOf('x'), backups), (e: WriteError) => e.code === 'encoding');
    assert.deepEqual(await readFile(t.path), raw); // untouched, no backup made
    assert.deepEqual(await listBackups(t, backups), []);
  });
});

test('encoding: a BOM and multi-byte text survive; an invalid-UTF-8 backup cannot be restored', async () => {
  await sandbox(async (home, backups) => {
    const t = findTarget({ home, project: null }, 'claude.user.settings')!;
    await mkdir(join(home, '.claude'), { recursive: true });
    await writeFile(t.path, '\uFEFF{"a":"한글"}');
    const r = await readTarget(t);
    assert.equal(r.text, '\uFEFF{"a":"한글"}'); // BOM kept by the strict decode
    const w = await writeTarget({ ...t, exists: true }, '{"a":"b"}', r.hash, backups);
    const [name] = await listBackups(t, backups);
    // Corrupt the backup on disk: restore and compare must refuse rather than decode lossily.
    await writeFile(w.backupPath!, Buffer.from([0x7b, 0xff, 0x7d]));
    await assert.rejects(readBackup(t, name, backups), (e: WriteError) => e.code === 'encoding');
    await assert.rejects(restoreBackup(t, name, w.hash, backups), (e: WriteError) => e.code === 'encoding');
    assert.equal(await readFile(t.path, 'utf8'), '{"a":"b"}');
  });
});

test('backups: the first backed-up content is pinned and survives the 30-backup rotation', async () => {
  await sandbox(async (home, backups) => {
    const t = findTarget({ home, project: null }, 'claude.user.settings')!;
    await mkdir(join(home, '.claude'), { recursive: true });
    await writeFile(t.path, '{"n":0}');
    let hash = (await readTarget(t)).hash;
    for (let i = 1; i <= 35; i++) {
      const text = `{"n":${i}}`;
      hash = (await writeTarget({ ...t, exists: true }, text, hash, backups)).hash;
    }
    const names = await listBackups(t, backups);
    assert.equal(names.length, 31); // 30 rotating + the pinned original
    const pinned = names[names.length - 1];
    assert.ok(pinned.startsWith('original~'));
    assert.equal(await readBackup(t, pinned, backups), '{"n":0}');
    // Restoring the pinned one works through the normal path and does not create another pinned file.
    await restoreBackup(t, pinned, hash, backups);
    assert.equal(await readFile(t.path, 'utf8'), '{"n":0}');
    assert.equal((await listBackups(t, backups)).filter((n) => n.startsWith('original~')).length, 1);
  });
});

test('project check: syntax errors and duplicate CLAUDE.md are reported; managed path only on macOS', async () => {
  const { mkdtemp, mkdir: mk, writeFile: wf } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join: j } = await import('node:path');
  const { projectIssues } = await import('../electron/core/fileops.ts');
  const { resolveTargets } = await import('../electron/core/registry.ts');
  const base = await mkdtemp(j(tmpdir(), 'acm-chk-'));
  const root = j(base, 'proj');
  await mk(j(root, '.claude'), { recursive: true });
  await wf(j(root, '.claude', 'settings.json'), '{ "model": ');
  await wf(j(root, '.mcp.json'), '{}');
  await wf(j(root, 'CLAUDE.md'), 'a');
  await wf(j(root, '.claude', 'CLAUDE.md'), 'b');
  const env = { home: j(base, 'home'), project: root, platform: 'linux' as const };
  const issues = await projectIssues(resolveTargets(env), root);
  assert.deepEqual(issues.map((i) => [i.id, i.kind]).sort(), [['claude.project.memory', 'duplicate'], ['claude.project.settings', 'syntax']]);
  assert.ok(!JSON.stringify(issues).includes('"model"'));
  assert.equal(resolveTargets(env).some((t) => t.scope === 'managed'), false);
  assert.equal(resolveTargets({ ...env, platform: 'darwin' }).some((t) => t.scope === 'managed'), true);
});

test('write: changedSince detects a change between the hash check and the rename', async () => {
  const { changedSince } = await import('../electron/core/fileops.ts');
  await sandbox(async (home) => {
    const p = join(home, 'f.json');
    assert.equal(await changedSince(p, null), false);
    await writeFile(p, '{"a":1}');
    const h = hashOf('{"a":1}');
    assert.equal(await changedSince(p, h), false);
    await writeFile(p, '{"a":2}');
    assert.equal(await changedSince(p, h), true);
    assert.equal(await changedSince(p, null), true);
    await rm(p);
    assert.equal(await changedSince(p, h), true);
  });
});

const mkJson = (path: string, kind: 'json' | 'jsonc') => ({ id: 'claude.user.settings', tool: 'claude', scope: 'user', label: 'x', kind, schema: null, readonly: false, path, exists: true }) as never as Parameters<typeof readTarget>[0];

test('BOM files pass the syntax check, keep their BOM through setAt, and can be saved', async () => {
  const { setAt, parseLoose, renameKey } = await import('../src/lib/jsonc.ts');
  const bom = '﻿{\n  "a": 1\n}\n';
  assert.equal(syntaxError(bom, 'json'), null);
  assert.ok(syntaxError('﻿{"a":', 'json'));
  assert.equal(parseLoose(bom).error, false);
  const edited = setAt(bom, ['b'], 2);
  assert.ok(edited.startsWith('﻿{'));
  assert.equal(syntaxError(edited, 'json'), null);
  assert.equal(renameKey(bom, [], 'a', 'z'), '\uFEFF{\n  "z": 1\n}\n');
  await sandbox(async (home, backups) => {
    const t = mkJson(join(home, 'bom.json'), 'json');
    await writeFile(t.path, bom);
    const r = await readTarget(t);
    await writeTarget(t, edited, r.hash, backups);
    const bytes = await readFile(t.path);
    assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
    assert.match(bytes.toString('utf8'), /"b": 2/);
  });
});

test('restoring a backup with a syntax error needs allowSyntax; normal saves still reject it', async () => {
  await sandbox(async (home, backups) => {
    const t = mkJson(join(home, 'x.jsonc'), 'jsonc');
    await writeFile(t.path, '{"a":1}');
    const r0 = await readTarget(t);
    await writeTarget(t, '{"a":2}', r0.hash, backups); // backs up {"a":1}
    const broken = '{"a":';
    const names = await listBackups(t, backups);
    const bad = names.find((n) => !n.startsWith('original~'))!;
    await writeFile(join(backups, t.tool, t.id, bad), broken);
    const cur = await readTarget(t);
    await assert.rejects(restoreBackup(t, bad, cur.hash, backups), (e: WriteError) => e.code === 'syntax');
    await assert.rejects(writeTarget(t, broken, cur.hash, backups), (e: WriteError) => e.code === 'syntax');
    const before = (await listBackups(t, backups)).length;
    await restoreBackup(t, bad, cur.hash, backups, null, true);
    assert.equal(await readFile(t.path, 'utf8'), broken);
    assert.ok((await listBackups(t, backups)).length > before); // pre-restore content backed up
    const stale = await readTarget(t);
    await assert.rejects(restoreBackup(t, bad, 'wrong-hash', backups, null, true), (e: WriteError) => e.code === 'conflict');
    assert.equal(stale.text, broken);
  });
});
