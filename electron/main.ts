import { readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { app, BrowserWindow, dialog, ipcMain, Menu, shell } from 'electron';

import { listBackups, readTarget, restoreBackup, WriteError, writeTarget } from './core/fileops.ts';
import { findTarget, resolveTargets, type Env } from './core/registry.ts';

const backupRoot = () => join(app.getPath('userData'), 'backups');
const stateFile = () => join(app.getPath('userData'), 'state.json');
const MAX_RECENT = 8;

interface State {
  recentProjects: string[];
}

async function loadState(): Promise<State> {
  try {
    const s = JSON.parse(await readFile(stateFile(), 'utf8')) as Partial<State>;
    return { recentProjects: Array.isArray(s.recentProjects) ? s.recentProjects.filter((x) => typeof x === 'string') : [] };
  } catch {
    return { recentProjects: [] };
  }
}

async function saveState(s: State) {
  await writeFile(stateFile(), JSON.stringify(s, null, 2));
}

// The project folder is chosen in a native dialog in this process; the renderer can only pick one of
// those (by index into the recent list), never pass an arbitrary path.
let state: State = { recentProjects: [] };
let project: string | null = null;

const env = (): Env => ({ home: homedir(), project, xdgConfig: process.env.XDG_CONFIG_HOME || null, opencodeConfigDir: process.env.OPENCODE_CONFIG_DIR || null });

function target(id: unknown) {
  if (typeof id !== 'string') throw new Error('bad target id');
  const t = findTarget(env(), id);
  if (!t) throw new Error(`unknown target ${id}`);
  return t;
}

/** Errors cross IPC as plain objects so the renderer can show the Korean message. */
async function guarded<T>(fn: () => Promise<T>): Promise<{ ok: true; value: T } | { ok: false; error: string; code?: string }> {
  try {
    return { ok: true, value: await fn() };
  } catch (e) {
    if (e instanceof WriteError) return { ok: false, error: e.message, code: e.code };
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

function registerIpc() {
  ipcMain.handle('targets:list', () =>
    guarded(async () => ({ project, recentProjects: state.recentProjects, targets: resolveTargets(env()), home: homedir() })),
  );

  ipcMain.handle('target:read', (_e, id: unknown) =>
    guarded(async () => {
      const t = target(id);
      return { target: t, ...(await readTarget(t)) };
    }),
  );

  ipcMain.handle('target:write', (_e, id: unknown, text: unknown, expectedHash: unknown) =>
    guarded(async () => {
      if (typeof text !== 'string' || typeof expectedHash !== 'string') throw new Error('bad arguments');
      return writeTarget(target(id), text, expectedHash, backupRoot());
    }),
  );

  ipcMain.handle('target:backups', (_e, id: unknown) => guarded(async () => listBackups(target(id), backupRoot())));

  ipcMain.handle('target:restore', (_e, id: unknown, name: unknown, expectedHash: unknown) =>
    guarded(async () => {
      if (typeof name !== 'string' || typeof expectedHash !== 'string') throw new Error('bad arguments');
      return restoreBackup(target(id), name, expectedHash, backupRoot());
    }),
  );

  ipcMain.handle('target:reveal', (_e, id: unknown) =>
    guarded(async () => {
      const t = target(id);
      if (t.exists) shell.showItemInFolder(t.path);
      else await shell.openPath(join(t.path, '..'));
      return null;
    }),
  );

  ipcMain.handle('backups:reveal', () => guarded(async () => shell.openPath(backupRoot())));

  ipcMain.handle('project:pick', () =>
    guarded(async () => {
      const win = BrowserWindow.getFocusedWindow();
      const r = await (win
        ? dialog.showOpenDialog(win, { properties: ['openDirectory'], title: '프로젝트 폴더 선택' })
        : dialog.showOpenDialog({ properties: ['openDirectory'], title: '프로젝트 폴더 선택' }));
      if (r.canceled || !r.filePaths[0]) return project;
      setProject(r.filePaths[0]);
      return project;
    }),
  );

  ipcMain.handle('project:select', (_e, index: unknown) =>
    guarded(async () => {
      if (index === null) project = null;
      else if (typeof index === 'number' && state.recentProjects[index]) setProject(state.recentProjects[index]);
      return project;
    }),
  );
}

function setProject(dir: string) {
  project = dir;
  state.recentProjects = [dir, ...state.recentProjects.filter((p) => p !== dir)].slice(0, MAX_RECENT);
  saveState(state).catch(() => {});
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1180,
    height: 780,
    minWidth: 860,
    minHeight: 560,
    title: 'Agent Config Manager',
    titleBarStyle: 'hiddenInset',
    backgroundColor: '#1e1e1e',
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  // Links in descriptions open in the browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.loadFile(join(__dirname, '..', 'dist', 'index.html'));
}

app.whenReady().then(async () => {
  state = await loadState();
  registerIpc();
  if (process.platform === 'darwin') Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'viewMenu' }, { role: 'windowMenu' }]));
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
