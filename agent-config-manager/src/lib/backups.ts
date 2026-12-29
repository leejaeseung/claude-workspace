// Backup file names start with an ISO timestamp (UTC) where ':' and '.' became '-': 2026-12-20T09-34-12-345Z-name.
export function backupTime(name: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z-/.exec(name);
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6], +m[7]));
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Local-time label such as "2026-12-20 18:34"; falls back to the raw name when it isn't a backup stamp. */
export function backupLabel(name: string): string {
  if (name.startsWith('original~')) return '처음 보관한 내용(고정)';
  const d = backupTime(name);
  if (!d) return name;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
