/** Saving progress in the browser, and moving it with a backup file. */
import { freshState, GAPS, ORDER, type Saved, type Spot } from './engine';

export const STORAGE_KEY = 'fantastic-fretboard.trainer';
const known = new Set(ORDER);
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isDay = (v: unknown): v is string => typeof v === 'string' && DAY.test(v) && !Number.isNaN(Date.parse(v));
const LONGEST_GAP = Math.max(...GAPS) * 864e5;

const whole = (v: unknown, min: number, max: number): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? Math.round(v) : null;
const pick = <T extends string | number>(v: unknown, allowed: readonly T[], otherwise: T): T => (allowed.includes(v as T) ? (v as T) : otherwise);

function readSpot(v: unknown): Spot | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const lv = whole(o.lv, 0, 5);
  const n = whole(o.n, 0, 1e7);
  const k = whole(o.k, 0, 1e7);
  const need = whole(o.need, 0, 3);
  const days = [o.born, o.d, o.due];
  if (lv == null || n == null || k == null || need == null || !days.every(isDay)) return null;
  // a date this far off would keep the spot away for good
  const last = Date.parse(o.d as string);
  if (Date.parse(o.due as string) - last > LONGEST_GAP || last > Date.now() + 2 * 864e5) return null;
  return {
    lv, n, k: Math.min(k, n), need,
    rt: whole(o.rt, 0, 20000) ?? 0,
    born: o.born as string, d: o.d as string, due: o.due as string,
    miss: o.miss ? 1 : 0,
    u: whole(o.u, 0, 1e15) ?? 0,
    ...(o.kn ? { kn: 1 } : {}),
  };
}

/** Reads saved data of any origin. Anything unreadable is dropped; null means it isn't trainer data at all. */
export function readState(raw: unknown): Saved | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (o.v !== 1 || !o.it || typeof o.it !== 'object' || Array.isArray(o.it)) return null;
  const s = freshState();
  for (const [id, v] of Object.entries(o.it)) {
    const r = known.has(id) ? readSpot(v) : null;
    if (r) s.it[id] = r;
  }
  s.rs = whole(o.rs, 0, 1e15) ?? 0;
  const set = (o.set ?? {}) as Record<string, unknown>;
  s.set = {
    per: pick(set.per, [2, 4, 6, 10], 4),
    snd: pick(set.snd, ['acoustic', 'clean', 'crunch', 'off'] as const, 'acoustic'),
    hand: pick(set.hand, ['r', 'l'] as const, 'r'),
    mode: pick(set.mode, ['mix', 'name', 'find', 'play'] as const, 'mix'),
    u: whole(set.u, 0, 1e15) ?? 0,
  };
  const x = o.x as Record<string, unknown> | null | undefined;
  const extra = x ? whole(x.n, 0, 72) : null;
  if (x && extra != null && isDay(x.d)) s.x = { d: x.d, n: extra };
  return s;
}

export function load(): Saved {
  try {
    return readState(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')) ?? freshState();
  } catch {
    return freshState();
  }
}

/** False when the browser refuses, as in some private windows. */
export function save(s: Saved): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    return true;
  } catch {
    return false;
  }
}

/**
 * Adds a backup to what is here. Each spot keeps whichever record is newer, so
 * restoring an old file never undoes later practice.
 */
export function mergeBackup(here: Saved, backup: Saved): { state: Saved; restored: number } {
  const it = { ...here.it };
  let restored = 0;
  for (const id of ORDER) {
    const theirs = backup.it[id];
    if (theirs && (!it[id] || theirs.u > it[id].u)) {
      it[id] = theirs;
      restored++;
    }
  }
  const newer = (a: Saved['x'], b: Saved['x']) => (!a ? b : !b ? a : b.d > a.d || (b.d === a.d && b.n > a.n) ? b : a);
  return { state: { ...here, it, set: backup.set.u > here.set.u ? backup.set : here.set, x: newer(here.x, backup.x) }, restored };
}
