/** Progress as text: checking it, keeping a copy in the browser, and merging two copies. */
import { freshState, GAPS, NOTES, realWorld, type Progress, type Saved, type Spot, type Syllabus } from './engine';
import { INTERVALS } from './shapes';

/** Where the trainer kept progress before it had accounts. */
const BEFORE_ACCOUNTS = 'fantastic-fretboard.trainer';
/** Each account has its own copy, so that people who share a computer don't mix theirs. */
export const placeFor = (uid: string): string => `${BEFORE_ACCOUNTS}.${uid}`;
/**
 * Where the browser keeps the notes, and where the intervals. They are apart
 * because a tab that has been open since before the intervals came saves only
 * what it knows, and would erase them.
 */
export const placesOf = (place: string): [notes: string, intervals: string] => [place, place.replace('.trainer', '.intervals')];

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isDay = (v: unknown): v is string => typeof v === 'string' && DAY.test(v) && !Number.isNaN(Date.parse(v));
/** One day more than the rules give: a spot answered just after midnight once got a date that was a day too far. */
const LONGEST_GAP = (Math.max(...GAPS) + 1) * 864e5;

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const whole = (v: unknown, min: number, max: number): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? Math.round(v) : null;
const pick = <T extends string | number>(v: unknown, allowed: readonly T[], otherwise: T): T => (allowed.includes(v as T) ? (v as T) : otherwise);

/** What a record holds, in the order of a list that leaves the names out. A new one goes to the end: a tab from before reads the rest. */
const FIELDS = ['lv', 'n', 'k', 'rt', 'born', 'd', 'need', 'miss', 'due', 'u', 'kn', 'late'] as const satisfies readonly (keyof Spot)[];
/** Most records have none of the last two, so their lists end before them. */
const lengthOf = ({ kn, late }: Spot): number => FIELDS.length - (late ? 0 : kn ? 1 : 2);

/**
 * Progress as the text that is saved. The notes keep the form that they had in
 * the first backups. The intervals are plain lists, which take little more than
 * half the room: all of it has to fit the size that firestore.rules allows.
 */
export function toText(s: Saved): string {
  const lists = Object.entries(s.iv.it).map(([id, spot]) => [id, FIELDS.slice(0, lengthOf(spot)).map((name) => spot[name] ?? 0)]);
  return JSON.stringify({ ...s, iv: { ...s.iv, it: Object.fromEntries(lists) } });
}

function readSpot(v: unknown, own: boolean): Spot | null {
  const o = Array.isArray(v) ? Object.fromEntries(FIELDS.map((name, i) => [name, v[i]])) : v;
  if (!isObject(o)) return null;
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
    ...(o.late ? { late: 1 } : {}),
  };
  // the learner's own practice, on a device whose clock was wrong: count it as today's
  return wrong ? { ...spot, born: spot.born > today ? today : spot.born, d: today, due: realWorld.day(GAPS[lv]) } : spot;
}

/** Reads the notes or the intervals. What is missing is as in `fresh`. */
function readProgress(o: Record<string, unknown>, { order }: Syllabus, fresh: Progress, own: boolean): Progress {
  const known = new Set(order);
  const it: Progress['it'] = {};
  for (const [id, v] of Object.entries(isObject(o.it) ? o.it : {})) {
    const r = known.has(id) ? readSpot(v, own) : null;
    if (r) it[id] = r;
  }
  const set = isObject(o.set) ? o.set : {};
  const x = isObject(o.x) ? o.x : {};
  const extra = whole(x.n, 0, order.length);
  return {
    rs: whole(o.rs, 0, 1e15) ?? 0,
    it,
    set: {
      per: pick(set.per, [2, 4, 6, 10], fresh.set.per),
      mode: pick(set.mode, ['mix', 'name', 'find', 'play'] as const, fresh.set.mode),
      u: whole(set.u, 0, 1e15) ?? 0,
    },
    x: extra != null && isDay(x.d) ? { d: x.d, n: extra } : null,
  };
}

/**
 * Reads saved data of any origin. Anything unreadable is dropped; null means it isn't trainer data at all.
 * `own` is for the learner's own copies, where a spot with impossible dates is repaired instead of dropped.
 */
export function readState(raw: unknown, own = false): Saved | null {
  if (!isObject(raw) || raw.v !== 1 || !isObject(raw.it)) return null;
  const fresh = freshState();
  const notes = readProgress(raw, NOTES, fresh, own);
  const set = isObject(raw.set) ? raw.set : {};
  return {
    v: 1,
    ...notes,
    set: {
      ...notes.set,
      snd: pick(set.snd, ['acoustic', 'clean', 'crunch', 'off'] as const, 'acoustic'),
      hand: pick(set.hand, ['r', 'l'] as const, 'r'),
    },
    iv: readProgress(isObject(raw.iv) ? raw.iv : {}, INTERVALS, fresh.iv, own),
  };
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
    const [notes, intervals] = placesOf(place).map((at) => parseState(localStorage.getItem(at), true) ?? freshState());
    return { ...notes, iv: intervals.iv };
  } catch {
    return freshState();
  }
}

/** False when the browser refuses, as in some private windows. */
export function save(place: string, s: Saved): boolean {
  const [notes, intervals] = placesOf(place);
  try {
    localStorage.setItem(intervals, toText({ ...freshState(), iv: s.iv }));
    localStorage.setItem(notes, JSON.stringify({ ...s, iv: undefined }));
    return true;
  } catch {
    return false;
  }
}

export function forget(place: string): void {
  rememberMicrophone(place, false);
  try {
    for (const at of placesOf(place)) localStorage.removeItem(at);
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

/** How many of the notes' spots and of the intervals' shapes someone has met. */
export const countMet = (s: Saved): { spots: number; shapes: number } => ({ spots: Object.keys(s.it).length, shapes: Object.keys(s.iv.it).length });
export const isPracticed = (s: Saved): boolean => Object.values(countMet(s)).some(Boolean);
/** "12 spots and 1 interval shape", without what there is none of. */
export const inWords = ({ spots, shapes }: { spots: number; shapes: number }): string =>
  ([[spots, 'spot'], [shapes, 'interval shape']] as const).flatMap(([n, one]) => (n ? `${n} ${one}${n === 1 ? '' : 's'}` : [])).join(' and ');

/** Progress from before there were accounts, if this browser has any. */
export function loadBeforeAccounts(): Saved | null {
  const s = load(BEFORE_ACCOUNTS);
  return isPracticed(s) ? s : null;
}
export const forgetBeforeAccounts = (): void => forget(BEFORE_ACCOUNTS);

const newerExtra = (a: Progress['x'], b: Progress['x']) => (!a ? b : !b ? a : b.d > a.d || (b.d === a.d && b.n > a.n) ? b : a);

function mergeProgress<P extends Progress>(a: P, b: P, { order }: Syllabus): P {
  const rs = Math.max(a.rs, b.rs);
  const it: Progress['it'] = {};
  for (const id of order) {
    const [p, q] = [a.it[id], b.it[id]];
    const newest = !q || (p && p.u >= q.u) ? p : q;
    if (newest && newest.u > rs) it[id] = newest;
  }
  return { ...a, rs, it, set: b.set.u > a.set.u ? b.set : a.set, x: a.rs === b.rs ? newerExtra(a.x, b.x) : (a.rs > b.rs ? a : b).x };
}
/**
 * Merges the progress of two devices. Each spot keeps its newest record, and
 * starting over on one device also clears what the other had until then. The
 * notes and the intervals don't touch each other.
 */
export const mergeDevices = (a: Saved, b: Saved): Saved => ({ ...mergeProgress(a, b, NOTES), iv: mergeProgress(a.iv, b.iv, INTERVALS) });

/** True when two copies hold the same progress and settings. Every change moves a time forward, so comparing those is enough. */
export function isSame(a: Saved, b: Saved): boolean {
  const mark = (p: Progress, { order }: Syllabus) => [p.rs, p.set.u, p.x?.d, p.x?.n, ...order.map((id) => p.it[id]?.u)].join();
  return mark(a, NOTES) === mark(b, NOTES) && mark(a.iv, INTERVALS) === mark(b.iv, INTERVALS);
}
/** True when nothing was ever practiced or set, so there is nothing to save. */
export const isUntouched = (s: Saved): boolean => !isPracticed(s) && !s.set.u && !s.iv.set.u;

function addBackup<P extends Progress>(here: P, backup: P, { order }: Syllabus): { progress: P; restored: number } {
  const it = { ...here.it };
  let restored = 0;
  for (const id of order) {
    const theirs = backup.it[id];
    if (theirs && (!it[id] || theirs.u > it[id].u)) {
      // marked as newer than the last time everything was erased, or the next merge would erase it again
      it[id] = theirs.u > here.rs ? theirs : { ...theirs, u: here.rs + 1 };
      restored++;
    }
  }
  return { progress: { ...here, it, set: here.set.u || Object.keys(here.it).length ? here.set : backup.set, x: newerExtra(here.x, backup.x) }, restored };
}
/**
 * Adds a backup to what is here. Each spot keeps whichever record is newer, so
 * restoring an old file never undoes later practice. Unlike a merge, it also
 * brings back what was erased, since that is what the learner asked for. The
 * settings stay as they are here, unless nobody has practiced or chosen any yet.
 * The notes and the intervals have their own, and share the sound and the hand.
 */
export function mergeBackup(here: Saved, backup: Saved): { state: Saved; spots: number; shapes: number } {
  const notes = addBackup(here, backup, NOTES);
  const intervals = addBackup(here.iv, backup.iv, INTERVALS);
  const { snd, hand } = (isUntouched(here) ? backup : here).set;
  const set = { ...notes.progress.set, snd, hand };
  return { state: { ...notes.progress, set, iv: intervals.progress }, spots: notes.restored, shapes: intervals.restored };
}
