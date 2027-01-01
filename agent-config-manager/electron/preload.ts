// The only bridge between the page and the file system: named calls, target ids, no paths.
import { contextBridge, ipcRenderer } from 'electron';

const call = (channel: string, ...args: unknown[]) => ipcRenderer.invoke(channel, ...args);

contextBridge.exposeInMainWorld('acm', {
  setDirty: (dirty: boolean) => ipcRenderer.send('app:dirty', dirty),
  listTargets: () => call('targets:list'),
  read: (id: string) => call('target:read', id),
  write: (id: string, text: string, expectedHash: string) => call('target:write', id, text, expectedHash),
  backups: (id: string) => call('target:backups', id),
  readBackup: (id: string, name: string) => call('target:backup-read', id, name),
  restore: (id: string, name: string, expectedHash: string, allowSyntax?: boolean) => call('target:restore', id, name, expectedHash, allowSyntax === true),
  reveal: (id: string) => call('target:reveal', id),
  revealBackups: () => call('backups:reveal'),
  pickProject: () => call('project:pick'),
  selectProject: (index: number | null) => call('project:select', index),
});
