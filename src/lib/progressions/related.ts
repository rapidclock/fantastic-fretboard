import { DECADES } from '../../data/progression-decades';
import { PROGRESSIONS, SONGS, type Genre, type Part, type Progression, type Use } from '../../data/progressions';
import { chordKey, readNumeral, romanName, type Numeral } from './roman';

/** The chords of each bar. */
export const barsOf = (progression: Progression): Numeral[][] =>
  progression.bars.map((bar) => bar.split(' ').map(readNumeral));

/** The loop as a list of changes: a chord held for several bars counts once. */
export function changesOf(progression: Progression): Numeral[] {
  const all = barsOf(progression).flat();
  const changes = all.filter((chord, i) => i === 0 || chordKey(chord) !== chordKey(all[i - 1]));
  if (changes.length > 1 && chordKey(changes[0]) === chordKey(changes.at(-1)!)) changes.pop();
  return changes;
}

/* What a progression is known for */

const TWO = 2; // a badge needs at least this many checked songs

function counted<T extends string>(items: T[]): T[] {
  const totals = new Map<T, number>();
  for (const item of items) totals.set(item, (totals.get(item) ?? 0) + 1);
  return [...totals].filter(([, n]) => n >= TWO).sort((a, b) => b[1] - a[1]).map(([item]) => item);
}

/** Genres with at least two checked songs, the commonest first. The blues forms are blues by definition. */
export function genresOf(progression: Progression): Genre[] {
  const genres = counted(progression.uses.flatMap((use) => SONGS[use.song].genres));
  return progression.blues ? ['blues', ...genres.filter((genre) => genre !== 'blues')] : genres;
}

export type Place = 'verse' | 'chorus' | 'bridge' | 'intro' | 'ending';
export const PLACES: Place[] = ['verse', 'chorus', 'bridge', 'intro', 'ending'];

/** A whole song counts as verse and chorus, but a blues goes round as one long verse. */
function placesIn(use: Use, { blues }: Progression): Place[] {
  const whole: Part[] = blues ? ['verse'] : ['verse', 'chorus'];
  return [...new Set(use.parts.flatMap((part) => (part === 'whole' ? whole : [part])))]
    .filter((part): part is Place => (PLACES as string[]).includes(part));
}

/** Song parts with at least two checked songs. */
export const placesOf = (progression: Progression): Place[] =>
  counted(progression.uses.flatMap((use) => placesIn(use, progression)));

/** The decades in which it was unusually common, for example "1980s" or "2000s–2010s". They always follow one another. */
export function decadesOf(progression: Progression): string {
  const decades = DECADES[progression.id] ?? [];
  return [...new Set([decades[0], decades.at(-1)])].filter(Boolean).map((decade) => `${decade}s`).join('–');
}

/* Swaps: worked out from the chords, so they are right by construction */

export interface Swap {
  to: Progression;
  /** Why it is close, for example "ii instead of vi". */
  why: string;
  /** Half steps from this home chord to the other one: 0, or the relative key. */
  shift: number;
}

const RELATIVE = { major: 9, minor: 3 };

const keysOf = (progression: Progression, shift = 0) =>
  changesOf(progression).map((chord) => chordKey({ ...chord, semitones: (chord.semitones + shift) % 12 }));

const turned = (loop: string[], by: number) => [...loop.slice(by), ...loop.slice(0, by)];
const same = (a: string[], b: string[]) => a.length === b.length && a.every((chord, i) => chord === b[i]);
const sameSet = (a: string[], b: string[]) => same([...new Set(a)].sort(), [...new Set(b)].sort());
/** One name for a loop, wherever it starts. */
const loopOf = (keys: string[]) => keys.map((_, by) => turned(keys, by).join(' ')).sort()[0];
const hasOwnBass = (progression: Progression) => changesOf(progression).some((chord) => chord.bass);

type Close = Swap & {
  /** Smaller is closer. */
  rank: number;
  /** Progressions of one family say the same thing, so only the closest of them is shown. */
  family: string;
};

function closeness(from: Progression, to: Progression): Close | undefined {
  const a = keysOf(from);
  if (hasOwnBass(from) !== hasOwnBass(to)) return undefined; // a walking bass is the point of those
  if (from.mode === to.mode) {
    const b = keysOf(to);
    if (same(a, b)) return { to, why: 'Same chords, other timing', shift: 0, rank: 3, family: to.id };
    for (let by = 1; by < a.length; by++) {
      if (same(turned(a, by), b)) return { to, why: `Same loop, starting on ${romanName(changesOf(to)[0])}`, shift: 0, rank: 0, family: to.id };
    }
    if (a.length > 2 && sameSet(a, b)) return { to, why: 'Same chords, other order', shift: 0, rank: 4, family: `order ${loopOf(b)}` };
    if (a.length === b.length) {
      const changed = a.flatMap((chord, i) => (chord === b[i] ? [] : [i]));
      if (changed.length === 1) {
        const [i] = changed;
        return { to, why: `${romanName(changesOf(to)[i])} instead of ${romanName(changesOf(from)[i])}`, shift: 0, rank: 2, family: to.id };
      }
    }
    return undefined;
  }
  const shift = RELATIVE[from.mode];
  const b = keysOf(to, shift);
  if (a.length > 2 && loopOf(a) === loopOf(b)) {
    const why = `Same chords, with ${from.mode === 'major' ? 'vi' : '♭III'} as home`;
    return { to, why, shift, rank: same(a, b) ? 1 : 1.5, family: `relative ${loopOf(b)}` };
  }
  return undefined;
}

/** The nearest progressions to try instead, closest first. */
export function swapsFor(from: Progression, most = 4): Swap[] {
  return PROGRESSIONS.filter((to) => to !== from && !to.blues === !from.blues)
    .flatMap((to) => closeness(from, to) ?? [])
    .sort((a, b) => a.rank - b.rank)
    .filter((swap, i, all) => all.findIndex((other) => other.family === swap.family) === i)
    .filter((swap, _, all) => swap.rank < 4 || from.blues || all.filter((other) => other.rank === 4).indexOf(swap) < 2)
    .slice(0, most)
    .map(({ to, why, shift }) => ({ to, why, shift }));
}

/* Partners: one song that plays this progression in one part and the other in another part */

export interface Partner {
  to: Progression;
  song: string;
  /** The part of the song that plays this progression, and the one that plays the other. */
  mine: Part;
  its: Part;
  shift: number;
}

const ORDER: Part[] = ['intro', 'verse', 'pre-chorus', 'chorus', 'bridge', 'ending'];

function pairs(): { a: Progression; b: Progression; first: Part; second: Part; song: string; relative: boolean }[] {
  const all = PROGRESSIONS.flatMap((progression) => progression.uses.filter((use) => !use.ownKey)
    .flatMap((use) => use.parts.map((part) => ({ progression, part, use, at: ORDER.indexOf(part) })))
    .filter(({ at }) => at >= 0));
  return all.flatMap((one) => {
    const later = all.filter((next) => next.use.song === one.use.song && next.at > one.at);
    const nearest = Math.min(...later.map((next) => next.at));
    return later
      .filter((next) => next.at === nearest && next.progression !== one.progression && (one.part !== 'intro' || next.part === 'verse'))
      .map((next) => ({
        a: one.progression, b: next.progression, first: one.part, second: next.part, song: one.use.song,
        relative: !!(one.use.relative || next.use.relative),
      }));
  });
}

let known: ReturnType<typeof pairs> | undefined;

/** What songs put beside this progression: first the parts that come later in the song, then the earlier ones. */
export function partnersOf(progression: Progression): Partner[] {
  known ??= pairs();
  const shift = (relative: boolean) => (relative ? RELATIVE[progression.mode] : 0);
  return [
    ...known.filter(({ a }) => a === progression).map(({ b, first, second, song, relative }) => ({ to: b, song, mine: first, its: second, shift: shift(relative) })),
    ...known.filter(({ b }) => b === progression).map(({ a, first, second, song, relative }) => ({ to: a, song, mine: second, its: first, shift: shift(relative) })),
  ];
}

/* Finding one */

export interface Search {
  sound?: 'major' | 'minor' | 'blues';
  genre?: Genre;
  place?: Place;
  /** A song, an artist, a name, or chords: "Am F C G", "vi IV I V" or "6 4 1 5". */
  words?: string;
}

export interface Found {
  progression: Progression;
  /** When chord names were typed: half steps from C to the home note that fits them. */
  home?: number;
}

const plain = (text: string) =>
  text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/(?<=\w)!(?=\w)/g, 'i') // P!nk
    .replace(/&/g, ' and ').replace(/[-–—/]/g, ' ').replace(/[^\w ]/g, '').replace(/\s+/g, ' ').trim();

const textOf = ({ song }: Use) => `${SONGS[song].title} ${SONGS[song].artist}`;
/** AC/DC and Blink-182 are also found as one word. */
const plainly = (text: string) => [plain(text), plain(text.replace(/[-/]/g, ''))];

/** What can be typed to find it. */
const wordsOf = (progression: Progression) => [
  progression.name ?? '',
  ...(DECADES[progression.id] ?? []).map((decade) => `${decade}s`),
  ...progression.uses.map(textOf),
].flatMap(plainly);

interface Typed {
  /** Half steps above C for a chord name, above the key's first note otherwise. */
  at: number;
  /** Left out when it could be either: 6 can mean VI or vi, and AM is often Am in capitals. */
  minor?: boolean;
}

const LETTERS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const NUMBERS = [0, 2, 4, 5, 7, 9, 11];
const BEND: Record<string, number> = { '': 0, b: -1, '#': 1 };

/** Reads typed text as chords, or gives nothing when it isn't all chords. One word alone is a search for a song, unless it is like 1564. */
export function readChords(words: string): { chords: Typed[]; named: boolean } | undefined {
  const parts = words.trim().replace(/♭/g, 'b').replace(/♯/g, '#').split(/[\s,|>→–—-]+/).filter(Boolean);
  const typed = parts.length === 1 && /^[1-7]{3,}$/.test(parts[0]) ? [...parts[0]] : parts;
  if (typed.length < 2) return undefined;
  const all = (read: (word: string) => Typed | undefined) => {
    const chords = typed.map(read);
    return chords.every((chord) => chord !== undefined) ? (chords as Typed[]) : undefined;
  };
  const named = all((word) => {
    const [, letter, sign, minor] = /^([A-G])([b#]?)(M(?!\d)|min|m(?!aj))?(?:maj|sus|add|M|\d)*(?:\/[A-G][b#]?)?$/.exec(word[0].toUpperCase() + word.slice(1)) ?? [];
    return letter ? { at: (LETTERS[letter] + BEND[sign] + 12) % 12, ...(minor === 'M' ? {} : { minor: !!minor }) } : undefined;
  });
  if (named) return { chords: named, named: true };
  const degrees = all((word) => {
    const [, sign, number, minor] = /^([b#]?)([1-7])(m)?$/.exec(word) ?? [];
    if (number) return { at: (NUMBERS[Number(number) - 1] + BEND[sign] + 12) % 12, ...(minor ? { minor: true } : {}) };
    try {
      const { semitones, quality } = readNumeral(word);
      return { at: semitones, minor: quality.startsWith('m') && quality !== 'maj' && quality !== 'maj7' };
    } catch {
      return undefined;
    }
  });
  return degrees && { chords: degrees, named: false };
}

/** Where typed chords sit in a loop: 0 is the whole loop from its start, 1 the whole loop from another chord, 2 a part of it. */
function fit(progression: Progression, { chords, named }: NonNullable<ReturnType<typeof readChords>>): { home?: number; rank: number } | undefined {
  const typed = chords.filter((chord, i) => i === 0 || chord.at !== chords[i - 1].at || chord.minor !== chords[i - 1].minor);
  const loop = changesOf(progression).map((chord) => ({ at: chord.semitones, minor: chordKey(chord).endsWith('m') }));
  for (let start = 0; start < loop.length; start++) {
    const home = named ? (typed[0].at - loop[start].at + 12) % 12 : 0;
    const fits = typed.every((chord, i) => {
      const mine = loop[(start + i) % loop.length];
      return (mine.at + home) % 12 === chord.at && (chord.minor === undefined || chord.minor === mine.minor);
    });
    if (fits) return { ...(named ? { home } : {}), rank: typed.length < loop.length ? 2 : start ? 1 : 0 };
  }
  return undefined;
}

export function find({ sound, genre, place, words = '' }: Search): Found[] {
  const chords = readChords(words);
  const typed = plain(words);
  const found = PROGRESSIONS.flatMap((progression) => {
    if (sound === 'blues' ? !progression.blues : sound && (progression.mode !== sound || progression.blues)) return [];
    if (genre && !genresOf(progression).includes(genre)) return [];
    if (place && !placesOf(progression).includes(place)) return [];
    if (chords) {
      const place = fit(progression, chords);
      return place ? [{ progression, ...place }] : [];
    }
    return !typed || wordsOf(progression).some((text) => text.includes(typed)) ? [{ progression, rank: 0 }] : [];
  });
  return found.sort((a, b) => a.rank - b.rank).map(({ rank: _, ...rest }) => rest);
}

/** The songs of a progression, with the ones that were searched for first. */
export function usesFor(progression: Progression, { genre, place, words = '' }: Search): Use[] {
  const typed = readChords(words) ? '' : plain(words);
  const worth = (use: Use) =>
    (typed && plainly(textOf(use)).some((text) => text.includes(typed)) ? 4 : 0)
    + (genre && SONGS[use.song].genres.includes(genre) ? 2 : 0)
    + (place && placesIn(use, progression).includes(place) ? 1 : 0);
  return [...progression.uses].sort((a, b) => worth(b) - worth(a));
}

export const byId = (id: string) => PROGRESSIONS.find((progression) => progression.id === id);
