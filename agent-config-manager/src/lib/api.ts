// Typed wrapper over the preload bridge (window.acm).
export type ToolId = 'claude' | 'pi' | 'omo' | 'omoc';
export type Scope = 'user' | 'project' | 'managed' | 'legacy';
export type Kind = 'json' | 'jsonc' | 'markdown';
export type SchemaId = 'claude-settings' | 'pi-settings' | 'pi-models' | 'omo' | 'omoc' | 'mcp' | null;

export interface Target {
  id: string;
  tool: ToolId;
  scope: Scope;
  label: string;
  kind: Kind;
  schema: SchemaId;
  readonly: boolean;
  note?: string;
  path: string;
  exists: boolean;
}

export interface ProjectStatus {
  exists: boolean;
  writable: boolean;
  folders: string[];
}

export interface ProjectIssue {
  id: string;
  kind: 'syntax' | 'duplicate';
  text: string;
}

export interface TargetList {
  project: string | null;
  projectStatus: ProjectStatus | null;
  projectIssues: ProjectIssue[];
  /** False when this OS's managed-policy path is not known to the app. */
  managedPathKnown: boolean;
  recentProjects: string[];
  targets: Target[];
  home: string;
}

type Result<T> = { ok: true; value: T } | { ok: false; error: string; code?: string };

interface Bridge {
  setDirty?(dirty: boolean): void;
  listTargets(): Promise<Result<TargetList>>;
  read(id: string): Promise<Result<{ target: Target; text: string | null; hash: string }>>;
  write(id: string, text: string, expectedHash: string): Promise<Result<{ hash: string; backupPath: string | null }>>;
  backups(id: string): Promise<Result<string[]>>;
  readBackup(id: string, name: string): Promise<Result<string>>;
  restore(id: string, name: string, expectedHash: string, allowSyntax?: boolean): Promise<Result<{ hash: string; backupPath: string | null }>>;
  reveal(id: string): Promise<Result<null>>;
  revealBackups(): Promise<Result<string>>;
  pickProject(): Promise<Result<string | null>>;
  selectProject(index: number | null): Promise<Result<string | null>>;
}

declare global {
  interface Window {
    acm?: Bridge;
  }
}

export class BridgeError extends Error {
  constructor(
    message: string,
    readonly code?: string,
  ) {
    super(message);
  }
}

function bridge(): Bridge {
  if (!window.acm) throw new BridgeError('앱 안에서 실행해야 합니다 (window.acm 없음).');
  return window.acm;
}

async function unwrap<T>(p: Promise<Result<T>>): Promise<T> {
  const r = await p;
  if (!r.ok) throw new BridgeError(r.error, r.code);
  return r.value;
}

export const api = {
  listTargets: () => unwrap(bridge().listTargets()),
  read: (id: string) => unwrap(bridge().read(id)),
  write: (id: string, text: string, hash: string) => unwrap(bridge().write(id, text, hash)),
  backups: (id: string) => unwrap(bridge().backups(id)),
  readBackup: (id: string, name: string) => unwrap(bridge().readBackup(id, name)),
  restore: (id: string, name: string, hash: string, allowSyntax?: boolean) => unwrap(bridge().restore(id, name, hash, allowSyntax)),
  reveal: (id: string) => unwrap(bridge().reveal(id)),
  revealBackups: () => unwrap(bridge().revealBackups()),
  pickProject: () => unwrap(bridge().pickProject()),
  selectProject: (i: number | null) => unwrap(bridge().selectProject(i)),
};
