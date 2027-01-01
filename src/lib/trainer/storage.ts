/** Progress as text: checking it, keeping a copy in the browser, and merging two copies. */
import { freshState, GAPS, ORDER, realWorld, type Saved, type Spot } from './engine';

/** Where the trainer kept progress before it had accounts. */
const BEFORE_ACCOUNTS = 'fantastic-fretboard.trainer';
/** Each account has its own copy, so that people who share a computer don't mix theirs. */
export const placeFor = (uid: string): string => `${BEFORE_ACCOUNTS}.${uid}`;

const known = new Set(ORDER);
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isDay = (v: unknown): v is string => typeof v === 'string' && DAY.test(v) && !Number.isNaN(Date.parse(v));
/** One day more than the rules give: a spot answered just after midnight once got a date that was a day too far. */
const LONGEST_GAP = (Math.max(...GAPS) + 1) * 864e5;

const whole = (v: unknown, min: number, max: number): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? Math.round(v) : null;
const pick = <T extends string | number>(v: unknown, allowed: readonly T[], otherwise: T): T => (allowed.includes(v as T) ? (v as T) : otherwise);

function readSpot(v: unknown, own: boolean): Spot | null {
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
  const wrong = Date.parse(o.due as string) - last > LONGEST_GAP || last > Date.now() + 2 * 864e5;
  if (wrong && !own) return null;
  const today = realWorld.day();
  const spot: Spot = {
    lv, n, k: Math.min(k, n), need,
    rt: whole(o.rt, 0, 20000) ?? 0,
    born: o.born as string, d: o.d as string, due: o.due as string,
    miss: o.miss ? 1 : 0,
    u: whole(o.u, 0, 1e15) ?? 0,
    ...(o.kn ? { kn: 1 } : {}),
  };
  // the learner's own practice, on a device whose clock was wrong: count it as today's
  return wrong ? { ...spot, born: spot.born > today ? today : spot.born, d: today, due: realWorld.day(GAPS[lv]) } : spot;
}

/**
 * Reads saved data of any origin. Anything unreadable is dropped; null means it isn't trainer data at all.
 * `own` is for the learner's own copies, where a spot with impossible dates is repaired instead of dropped.
 */
export function readState(raw: unknown, own = false): Saved | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (o.v !== 1 || !o.it || typeof o.it !== 'object' || Array.isArray(o.it)) return null;
  const s = freshState();
  for (const [id, v] of Object.entries(o.it)) {
    const r = known.has(id) ? readSpot(v, own) : null;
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

/** Reads progress that was saved as text. */
export function parseState(text: string | null, own = false): Saved | null {
  try {
    return readState(JSON.parse(text ?? 'null'), own);
  } catch {
    return null;
  }
}

export function load(place: string): Saved {
  try {
    return parseState(localStorage.getItem(place), true) ?? freshState();
  } catch {
    return freshState();
  }
}

/** False when the browser refuses, as in some private windows. */
export function save(place: string, s: Saved): boolean {
  try {
    localStorage.setItem(place, JSON.stringify(s));
    return true;
  } catch {
    return false;
  }
}

export function forget(place: string): void {
  rememberMicrophone(place, false);
  try {
    localStorage.removeItem(place);
  } catch {}
}

/** Names the account that last turned the microphone on in this browser. */
const MICROPHONE = 'fantastic-fretboard.microphone';
export function wantsMicrophone(place: string): boolean {
  try {
    return localStorage.getItem(MICROPHONE) === place;
  } catch {
    return false;
  }
}
export function rememberMicrophone(place: string, on: boolean): void {
  try {
    if (on) localStorage.setItem(MICROPHONE, place);
    else if (wantsMicrophone(place)) localStorage.removeItem(MICROPHONE);
  } catch {}
}

/** Progress from before there were accounts, if this browser has any. */
export function loadBeforeAccounts(): Saved | null {
  const s = load(BEFORE_ACCOUNTS);
  return Object.keys(s.it).length ? s : null;
}
export const forgetBeforeAccounts = (): void => forget(BEFORE_ACCOUNTS);

const newerExtra = (a: Saved['x'], b: Saved['x']) => (!a ? b : !b ? a : b.d > a.d || (b.d === a.d && b.n > a.n) ? b : a);

/**
 * Merges the progress of two devices. Each spot keeps its newest record, and
 * starting over on one device also clears what the other had until then.
 */
export function mergeDevices(a: Saved, b: Saved): Saved {
  const rs = Math.max(a.rs, b.rs);
  const it: Saved['it'] = {};
  for (const id of ORDER) {
    const [p, q] = [a.it[id], b.it[id]];
    const newest = !q || (p && p.u >= q.u) ? p : q;
    if (newest && newest.u > rs) it[id] = newest;
  }
  return {
    v: 1,
    rs,
    it,
    set: b.set.u > a.set.u ? b.set : a.set,
    x: a.rs === b.rs ? newerExtra(a.x, b.x) : (a.rs > b.rs ? a : b).x,
  };
}

/** True when two copies hold the same progress and settings. Every change moves a time forward, so comparing those is enough. */
export function isSame(a: Saved, b: Saved): boolean {
  const mark = (s: Saved) => [s.rs, s.set.u, s.x?.d, s.x?.n, ...ORDER.map((id) => s.it[id]?.u)].join();
  return mark(a) === mark(b);
}

/**
 * Adds a backup to what is here. Each spot keeps whichever record is newer, so
 * restoring an old file never undoes later practice. Unlike a merge, it also
 * brings back what was erased, since that is what the learner asked for. The
 * settings stay as they are here, unless nobody has practiced or chosen any yet.
 */
export function mergeBackup(here: Saved, backup: Saved): { state: Saved; restored: number } {
  const it = { ...here.it };
  let restored = 0;
  for (const id of ORDER) {
    const theirs = backup.it[id];
    if (theirs && (!it[id] || theirs.u > it[id].u)) {
      // marked as newer than the last time everything was erased, or the next merge would erase it again
      it[id] = theirs.u > here.rs ? theirs : { ...theirs, u: here.rs + 1 };
      restored++;
    }
  }
  return { state: { ...here, it, set: here.set.u || Object.keys(here.it).length ? here.set : backup.set, x: newerExtra(here.x, backup.x) }, restored };
}
