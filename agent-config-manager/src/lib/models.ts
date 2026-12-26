/**
 * Soft checks for model ids ("provider/model"). Results are hints only: the app never blocks
 * saving or rewrites the value, because there is no authoritative list of valid models.
 */

function distance(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

export interface ModelCheck {
  /** Short text shown under the cell (never colour only). */
  label: string;
  /** Full explanation for the tooltip. */
  message: string;
  /** A model id from the same file that the value probably meant. */
  suggestion?: string;
}

/** Returns a Korean check result when the id looks wrong, or null. `known` = other model ids seen in the file. */
export function modelCheck(value: string, known: readonly string[]): ModelCheck | null {
  const v = value.trim();
  if (!v) return null;
  if (/\s/.test(v)) return { label: '공백이 있음', message: '모델 ID에 공백이 있습니다. 오타일 수 있습니다.' };
  if (!v.includes('/') || v.startsWith('/') || v.endsWith('/')) return { label: 'provider/model 형식 확인', message: '보통 "provider/model" 형식입니다 (예: anthropic/claude-opus-4-5). 의도한 값이면 그대로 두세요.' };
  if (known.includes(v)) return null;
  let best: string | null = null;
  let bestD = 3;
  const letters = (x: string) => x.toLowerCase().replace(/[\d.]/g, "");
  for (const k of known) {
    // Ids that differ only in digits are usually real sibling versions (gpt-5.1 vs gpt-5.2).
    if (letters(k) === letters(v)) continue;
    const d = distance(v.toLowerCase(), k.toLowerCase());
    if (d < bestD) (bestD = d), (best = k);
  }
  return best ? { label: '오타 의심', message: `이 파일의 다른 모델 "${best}"과(와) 거의 같습니다. 오타일 수 있습니다.`, suggestion: best } : null;
}

export function modelHint(value: string, known: readonly string[]): string | null {
  return modelCheck(value, known)?.message ?? null;
}

/** Rows of an agents/categories map whose `model` equals `from` (exact match; the caller edits only those). */
export function rowsWithModel(entries: Record<string, unknown>, from: string): string[] {
  return Object.keys(entries).filter((k) => {
    const e = entries[k];
    return !!e && typeof e === 'object' && (e as Record<string, unknown>).model === from;
  });
}

/** fallback_models as a plain list of model ids; null when it holds objects or other shapes (keep the JSON editor). */
export function fallbackList(value: unknown): string[] | null {
  if (value === undefined) return [];
  if (typeof value === 'string') return [value];
  if (Array.isArray(value) && value.every((x) => typeof x === 'string')) return value as string[];
  return null;
}

/** Number of fallback entries (any supported shape) for the table badge. */
export function fallbackCount(value: unknown): number {
  if (typeof value === 'string') return 1;
  return Array.isArray(value) ? value.length : 0;
}

/** Value to store after editing the list: empty strings are dropped and an empty list removes the key. */
export function fallbackValue(items: readonly string[]): string[] | undefined {
  const out = items.map((s) => s.trim()).filter(Boolean);
  return out.length ? out : undefined;
}
