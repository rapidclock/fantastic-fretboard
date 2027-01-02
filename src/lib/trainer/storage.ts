/** Progress as text: checking it, keeping a copy in the browser, and merging two copies. */
import { freshState, GAPS, NOTES, realWorld, type Progress, type Saved, type Spot, type Syllabus } from './engine';
import { INTERVALS } from './shapes';
import { eachSkill, freshEar, PER_DAY, SOUNDS, type EarProgress, type SkillProgress, type Sound } from '../ear/saved';

/** Where the trainer kept progress before it had accounts. */
const BEFORE_ACCOUNTS = 'fantastic-fretboard.trainer';
/** Each account has its own copy, so that people who share a computer don't mix theirs. */
export const placeFor = (uid: string): string => `${BEFORE_ACCOUNTS}.${uid}`;
/**
 * Where the browser keeps the notes, the intervals, and Ear Training. They are
 * apart because a tab that has been open since before one of them came saves
 * only what it knows, and would erase the others.
 */
export const placesOf = (place: string): [notes: string, intervals: string, ear: string] => [place, place.replace('.trainer', '.intervals'), place.replace('.trainer', '.ear')];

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
/** The same for a sound of Ear Training. */
const EAR_FIELDS = ['lv', 'n', 'k', 'born', 'd', 'need', 'miss', 'due', 'u', 'kn', 'late'] as const satisfies readonly (keyof Sound)[];

/** All records as lists, without what is missing at the end of one. */
function asLists<T>(it: Record<string, T>, fields: readonly (keyof T)[]): Record<string, unknown[]> {
  return Object.fromEntries(Object.entries(it).map(([id, record]) => [id, fields.slice(0, fields.findLastIndex((name) => record[name]) + 1).map((name) => record[name] ?? 0)]));
}
/**
 * Progress as the text that is saved. The notes keep the form that they had in
 * the first backups. All else are plain lists, which take little more than half
 * the room: everything has to fit the size that firestore.rules allows.
 */
export function toText(s: Saved): string {
  const ear = eachSkill((id) => ({ ...s.ear[id], it: asLists(s.ear[id].it, EAR_FIELDS) }));
  return JSON.stringify({ ...s, iv: { ...s.iv, it: asLists(s.iv.it, FIELDS) }, ear });
}

/** What spots and sounds have in common, and everything else as it was found. */
function readRecord(v: unknown, fields: readonly string[], own: boolean) {
  const o = Array.isArray(v) ? Object.fromEntries(fields.map((name, i) => [name, v[i]])) : v;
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
  const born = o.born as string;
  return {
    raw: o,
    lv, n, k: Math.min(k, n), need,
    // the learner's own practice, on a device whose clock was wrong: count it as today's
    ...(wrong ? { born: born > today ? today : born, d: today, due: realWorld.day(GAPS[lv]) } : { born, d: o.d as string, due: o.due as string }),
    miss: o.miss ? 1 : 0,
    u: whole(o.u, 0, 1e15) ?? 0,
    ...(o.kn ? { kn: 1 } : {}),
  };
}
function readSpot(v: unknown, own: boolean): Spot | null {
  const record = readRecord(v, FIELDS, own);
  if (!record) return null;
  const { raw, ...spot } = record;
  return { ...spot, rt: whole(raw.rt, 0, 20000) ?? 0, ...(raw.late ? { late: 1 } : {}) };
}
function readSound(v: unknown, own: boolean): Sound | null {
  const record = readRecord(v, EAR_FIELDS, own);
  if (!record) return null;
  const { raw, ...sound } = record;
  return { ...sound, ...(raw.late === sound.d && { late: sound.d }) }; // on any other day it has no meaning
}
/** The records that can be read, of what is known. */
function readAll<T>(raw: unknown, order: readonly string[], read: (v: unknown) => T | null): Record<string, T> {
  const known = new Set(order);
  return Object.fromEntries(Object.entries(isObject(raw) ? raw : {}).flatMap(([id, v]) => {
    const record = known.has(id) ? read(v) : null;
    return record ? [[id, record]] : [];
  }));
}
function readExtra(raw: unknown, most: number): Progress['x'] {
  const x = isObject(raw) ? raw : {};
  const n = whole(x.n, 0, most);
  return n != null && isDay(x.d) ? { d: x.d, n } : null;
}

/** Reads the notes or the intervals. What is missing is as in `fresh`. */
function readProgress(o: Record<string, unknown>, { order }: Syllabus, fresh: Progress, own: boolean): Progress {
  const set = isObject(o.set) ? o.set : {};
  return {
    rs: whole(o.rs, 0, 1e15) ?? 0,
    it: readAll(o.it, order, (v) => readSpot(v, own)),
    set: {
      per: pick(set.per, [2, 4, 6, 10], fresh.set.per),
      mode: pick(set.mode, ['mix', 'name', 'find', 'play'] as const, fresh.set.mode),
      u: whole(set.u, 0, 1e15) ?? 0,
    },
    x: readExtra(o.x, order.length),
  };
}
function readEar(raw: unknown, own: boolean): EarProgress {
  const fresh = freshEar();
  return eachSkill((id): SkillProgress => {
    const all = isObject(raw) ? raw[id] : null;
    const o = isObject(all) ? all : {};
    const set = isObject(o.set) ? o.set : {};
    return {
      rs: whole(o.rs, 0, 1e15) ?? 0,
      it: readAll(o.it, SOUNDS[id], (v) => readSound(v, own)),
      set: { per: pick(set.per, PER_DAY, fresh[id].set.per), u: whole(set.u, 0, 1e15) ?? 0 },
      x: readExtra(o.x, SOUNDS[id].length),
    };
  });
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
    ear: readEar(raw.ear, own),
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
    const [notes, intervals, ear] = placesOf(place).map((at) => parseState(localStorage.getItem(at), true) ?? freshState());
    return { ...notes, iv: intervals.iv, ear: ear.ear };
  } catch {
    return freshState();
  }
}

/**
 * False when the browser refuses, as in some private windows. It adds to what is
 * there: a page that the Back button brought back doesn't know yet what was
 * learned on another one since.
 */
export function save(place: string, mine: Saved): boolean {
  const [notes, intervals, ear] = placesOf(place);
  const s = mergeDevices(mine, load(place));
  try {
    localStorage.setItem(ear, toText({ ...freshState(), ear: s.ear }));
    localStorage.setItem(intervals, toText({ ...freshState(), iv: s.iv }));
    localStorage.setItem(notes, JSON.stringify({ ...s, iv: undefined, ear: undefined }));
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

/** How many of the notes' spots, of the intervals' shapes and of Ear Training's sounds there are. */
export interface Count {
  spots: number;
  shapes: number;
  sounds: number;
}
const total = (each: Record<string, number>): number => Object.values(each).reduce((sum, n) => sum + n, 0);
/** How many someone has met. */
export const countMet = (s: Saved): Count => ({
  spots: Object.keys(s.it).length, shapes: Object.keys(s.iv.it).length, sounds: total(eachSkill((id) => Object.keys(s.ear[id].it).length)),
});
export const isPracticed = (s: Saved): boolean => Object.values(countMet(s)).some(Boolean);
/** "12 spots, 1 interval shape and 9 sounds in Ear Training", without what there is none of. */
export function inWords({ spots = 0, shapes = 0, sounds = 0 }: Partial<Count>): string {
  const all = ([[spots, 'spot', ''], [shapes, 'interval shape', ''], [sounds, 'sound', ' in Ear Training']] as const).flatMap(([n, one, where]) => (n ? `${n} ${one}${n === 1 ? '' : 's'}${where}` : []));
  return [all.slice(0, -1).join(', '), ...all.slice(-1)].filter(Boolean).join(' and ');
}

/** Progress from before there were accounts, if this browser has any. */
export function loadBeforeAccounts(): Saved | null {
  const s = load(BEFORE_ACCOUNTS);
  return isPracticed(s) ? s : null;
}
export const forgetBeforeAccounts = (): void => forget(BEFORE_ACCOUNTS);

const newerExtra = (a: Progress['x'], b: Progress['x']) => (!a ? b : !b ? a : b.d > a.d || (b.d === a.d && b.n > a.n) ? b : a);

/** What the notes, the intervals and each exercise of Ear Training have in common. */
interface Part<T extends { u: number } = { u: number }> {
  rs: number;
  it: Record<string, T>;
  set: { u: number };
  x: Progress['x'];
}
function mergeProgress<P extends Part>(a: P, b: P, { order }: Pick<Syllabus, 'order'>): P {
  const rs = Math.max(a.rs, b.rs);
  const it: Part['it'] = {};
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
 * notes, the intervals and the exercises of Ear Training don't touch each other.
 */
export const mergeDevices = (a: Saved, b: Saved): Saved => ({
  ...mergeProgress(a, b, NOTES),
  iv: mergeProgress(a.iv, b.iv, INTERVALS),
  ear: eachSkill((id) => mergeProgress(a.ear[id], b.ear[id], { order: SOUNDS[id] })),
});

/** True when two copies hold the same progress and settings. Every change moves a time forward, so comparing those is enough. */
export function isSame(a: Saved, b: Saved): boolean {
  const mark = (p: Part, order: readonly string[]) => [p.rs, p.set.u, p.x?.d, p.x?.n, ...order.map((id) => p.it[id]?.u)].join();
  const marks = (s: Saved) => [mark(s, NOTES.order), mark(s.iv, INTERVALS.order), ...Object.values(eachSkill((id) => mark(s.ear[id], SOUNDS[id])))].join('|');
  return marks(a) === marks(b);
}
/** True when nothing was ever practiced or set, so there is nothing to save. */
export const isUntouched = (s: Saved): boolean => !isPracticed(s) && ![s, s.iv, ...Object.values(s.ear)].some(({ set }) => set.u);

function addBackup<P extends Part>(here: P, backup: P, { order }: Pick<Syllabus, 'order'>): { progress: P; restored: number } {
  const it: Part['it'] = { ...here.it };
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
 * The notes, the intervals and each exercise of Ear Training have their own. The
 * sound and the hand are for all of them.
 */
export function mergeBackup(here: Saved, backup: Saved): { state: Saved } & Count {
  const notes = addBackup(here, backup, NOTES);
  const intervals = addBackup(here.iv, backup.iv, INTERVALS);
  const { snd, hand } = (isUntouched({ ...here, ear: freshEar() }) ? backup : here).set; // Ear Training has neither to choose
  const set = { ...notes.progress.set, snd, hand };
  const ear = eachSkill((id) => addBackup(here.ear[id], backup.ear[id], { order: SOUNDS[id] }));
  return {
    state: { ...notes.progress, set, iv: intervals.progress, ear: eachSkill((id) => ear[id].progress) },
    spots: notes.restored, shapes: intervals.restored, sounds: total(eachSkill((id) => ear[id].restored)),
  };
}
