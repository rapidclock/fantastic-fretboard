import { DECADES } from '../../data/progression-decades';
import { PROGRESSIONS, SONGS, type Genre, type Part, type Progression, type Use } from '../../data/progressions';
import { chordKey, isMinor, plainName, readNumeral, romanName, seventhName, type Numeral } from './roman';

/** The chords of each bar. */
export const barsOf = (progression: Progression): Numeral[][] =>
  progression.bars.map((bar) => bar.split(' ').map(readNumeral));

/** The loop as a list of changes: a chord held for several bars counts once. A new seventh or bass note is a change too. */
export function changesOf(progression: Progression): Numeral[] {
  const changes = apart(barsOf(progression).flat(), ({ text }) => text);
  if (changes.length > 1 && changes[0].text === changes.at(-1)!.text) changes.pop();
  return changes;
}

/** Leaves out what is the same as the one before it. */
const apart = <T>(all: T[], name: (one: T) => string): T[] => all.filter((one, i) => !i || name(one) !== name(all[i - 1]));

/* What a progression is known for */

const TWO = 2; // a badge needs at least this many checked songs

function counted<T extends string>(items: T[]): T[] {
  const totals = new Map<T, number>();
  for (const item of items) totals.set(item, (totals.get(item) ?? 0) + 1);
  return [...totals].filter(([, n]) => n >= TWO).sort((a, b) => b[1] - a[1]).map(([item]) => item);
}

/** Genres with at least two checked songs, the commonest first. The blues forms are blues by definition, whoever plays them. */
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

const hasGenre = ({ song }: Use, { blues }: Progression, genre: Genre) => SONGS[song].genres.includes(genre) || (genre === 'blues' && !!blues);
/** Whether a song has the genre, and in this part, that were asked for. */
const fits = (use: Use, progression: Progression, { genre, place }: Search) =>
  (!genre || hasGenre(use, progression, genre)) && (!place || placesIn(use, progression).includes(place));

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
const same = <T>(a: T[], b: T[]) => a.length === b.length && a.every((one, i) => one === b[i]);
const sameSet = (a: string[], b: string[]) => same([...new Set(a)].sort(), [...new Set(b)].sort());
/** One name for a loop, wherever it starts. */
const loopOf = (keys: string[]) => keys.map((_, by) => turned(keys, by).join(' ')).sort()[0];
/** Whether a line that moves inside or below the chords is the point of it: I, Imaj7, I7, or I, V over 7, vi. */
const hasLine = (progression: Progression) => keysOf(progression).some((key, i, all) => key === all[i - 1]) || changesOf(progression).some((chord) => chord.bass);
/** How long each chord is held, in twelfths of a bar. */
function lengthsOf(progression: Progression): number[] {
  const all = barsOf(progression).flatMap((bar) => bar.map(({ text }) => ({ text, units: 12 / bar.length })));
  return all.reduce<number[]>((lengths, { text, units }, i) => {
    if (text === all[i - 1]?.text) lengths[lengths.length - 1] += units;
    else lengths.push(units);
    return lengths;
  }, []);
}
/** The chords that only one of the two has, sevenths included. */
const onlyIn = (one: Progression, other: Progression): Numeral[] =>
  changesOf(one).filter(({ text }, i, all) => all.findIndex((chord) => chord.text === text) === i && !changesOf(other).some((chord) => chord.text === text));

type Close = Swap & {
  /** Smaller is closer. */
  rank: number;
  /** Progressions of one family say the same thing, so only the closest of them is shown. */
  family: string;
};

function closeness(from: Progression, to: Progression): Close | undefined {
  const a = keysOf(from);
  if (hasLine(from) !== hasLine(to)) return undefined;
  if (from.mode === to.mode) {
    const b = keysOf(to);
    if (same(a, b)) return { to, why: 'Same chords, other timing', shift: 0, rank: 3, family: to.id };
    for (let by = 1; by < a.length; by++) {
      if (same(turned(a, by), b)) return { to, why: `Same loop, starting on ${romanName(changesOf(to)[0])}`, shift: 0, rank: 0, family: to.id };
    }
    if (a.length > 2 && sameSet(a, b)) {
      const [[now], [before]] = [onlyIn(to, from), onlyIn(from, to)];
      const why = now && before ? `${plainName(now)} instead of ${plainName(before)}, other order` : 'Same chords, other order';
      return { to, why, shift: 0, rank: 4, family: `order ${loopOf(b)}` };
    }
    if (a.length === b.length) {
      const changed = a.flatMap((chord, i) => (chord === b[i] ? [] : [i]));
      if (changed.length === 1) {
        const [i] = changed;
        const why = `${romanName(changesOf(to)[i])} instead of ${romanName(changesOf(from)[i])}${same(lengthsOf(from), lengthsOf(to)) ? '' : ', other timing'}`;
        return { to, why, shift: 0, rank: 2, family: to.id };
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
    .replace(/(\w)!(?=\w)/g, '$1i') // P!nk. Safari before 16.4 can't read a page's script that looks back with (?<=)
    .replace(/&/g, ' and ').replace(/[-–—/]/g, ' ').replace(/[^\w ]/g, '').replace(/\s+/g, ' ').trim();

const textOf = ({ song }: Use) => `${SONGS[song].title} ${SONGS[song].artist}`;
/** What is known about a progression besides its songs. */
const aboutIt = (progression: Progression) => [progression.name ?? '', ...(DECADES[progression.id] ?? []).map((decade) => `${decade}s`)].join(' ');

const plainly = new Map<string, string[]>(); // the search runs again with every letter that is typed
/** How well a text answers what was typed: 2 when it is in there as it stands, 1 when every word is, in any order, 0 when not. */
function says(text: string, typed: string): number {
  // AC/DC and Blink-182 are also found as one word
  const texts = plainly.get(text) ?? [plain(text), plain(text.replace(/[-/]/g, ''))];
  plainly.set(text, texts);
  if (texts.some((one) => one.includes(typed))) return 2;
  const words = typed.split(' ').filter((word) => !/^(the|by)$/.test(word));
  return words.length && texts.some((one) => words.every((word) => ` ${one}`.includes(` ${word}`))) ? 1 : 0;
}

interface Typed {
  /** Half steps above C for a chord name, above the key's first note otherwise. */
  at: number;
  /** The same in a minor key, where VI usually means ♭VI. */
  inMinor?: number;
  /** Left out when it could be either: 6 can mean VI or vi, AM is often Am in capitals, and A5 has no third. */
  minor?: boolean;
  /** As seventhName has it. Left out for what the progressions here don't tell apart, such as a 6 or a sus4. */
  seventh?: string;
  /** Half steps above C, or above the key's first note, of the note after a slash. */
  bass?: number;
}

const LETTERS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const NUMBERS = [0, 2, 4, 5, 7, 9, 11];
const BEND: Record<string, number> = { '': 0, b: -1, '#': 1 };
const pitchIn = (name: string) => (LETTERS[name[0].toUpperCase()] + BEND[name.slice(1)] + 12) % 12;

/** Reads a chord name in the spellings that are common: Am7, Amin7, A-7, CMaj7, CΔ, E7#9, Am(add9), F5, c/e. */
function readName(word: string): Typed | undefined {
  const [, root, kind, bass] = /^([A-Ga-g][b#]?)(.*?)(?:\/([A-Ga-g][b#]?))?$/.exec(word.replace(/[()]/g, '').replace(/[Δ△]7?/, 'maj7')) ?? [];
  if (!root) return undefined;
  const [, third, more] = /^(5$|[Mm](?:in?|IN)|m(?!aj)|M(?![\daA]))?(.*)$/.exec(kind)!;
  if (!/^(?:maj|Maj|MAJ|M|dom|sus|add|aug|\+|[b#]?\d+|\/\d)*$/.test(more)) return undefined;
  const [, major, seventh] = /^(?:(maj|M)|dom)?(7|9|11|13)?(?!\d)/i.exec(more) ?? [];
  const open = third === 'M' || third === '5';
  return {
    at: pitchIn(root),
    ...(open ? {} : { minor: !!third }),
    ...(seventh ? { seventh: major ? 'maj7' : '7' } : open || (more && !major) ? {} : { seventh: '' }),
    ...(bass ? { bass: pitchIn(bass) } : {}),
  };
}

/** Reads typed text as chords, or gives nothing when it isn't all chords. One word alone is a search for a song, unless it is like 1564. */
export function readChords(words: string): { chords: Typed[]; named: boolean } | undefined {
  const written = words.trim().replace(/♭/g, 'b').replace(/♯/g, '#').replace(/−/g, '-');
  // a minus after a root means minor in A-7, and in "A- F C G" where no chord has an m. Elsewhere it parts two chords
  const minus = /[A-Ga-g][b#]?m(?!aj)/.test(written) ? /(^|[^\w#])([A-Ga-g][b#]?)-(?=\d)/g : /(^|[^\w#])([A-Ga-g][b#]?)-(?=\d|\s|$)/g;
  const parts = written.replace(minus, '$1$2m').split(/[\s,|>→–—-]+/).filter(Boolean);
  const typed = parts.length === 1 && /^[1-7]{3,}$/.test(parts[0]) ? [...parts[0]] : parts;
  if (typed.length < 2) return undefined;
  const all = (read: (word: string) => Typed | undefined) => {
    const chords = typed.map(read);
    return chords.every((chord) => chord !== undefined) ? (chords as Typed[]) : undefined;
  };
  const named = all(readName);
  if (named) return { chords: named, named: true };
  const degrees = all((word) => {
    const [, sign, number, minor] = /^([b#]?)([1-7])(m)?$/.exec(word) ?? [];
    if (number) return { at: (NUMBERS[Number(number) - 1] + BEND[sign] + 12) % 12, ...(minor ? { minor: true } : {}), ...(!sign && /[367]/.test(number) ? { inMinor: NUMBERS[Number(number) - 1] - 1 } : {}) };
    try {
      const numeral = readNumeral(word);
      const { degree, semitones, bassSemitones } = numeral;
      return {
        at: semitones,
        ...(/^[367]$/.test(degree) ? { inMinor: semitones - 1 } : {}),
        minor: isMinor(numeral),
        seventh: seventhName(numeral),
        ...(bassSemitones === undefined ? {} : { bass: bassSemitones }),
      };
    } catch {
      return undefined;
    }
  });
  return degrees && { chords: degrees, named: false };
}

type Chords = NonNullable<ReturnType<typeof readChords>>;
/**
 * Where typed chords sit in a loop: 0 is the whole loop from its start, 1 the
 * whole loop from another chord, 2 a part of it. Loops with the very sevenths
 * and bass notes that were typed come before the others, at 3 less.
 */
function fit(progression: Progression, { chords, named }: Chords): { home?: number; rank: number } | undefined {
  const at = ({ at, inMinor }: Typed) => (progression.mode === 'minor' ? (inMinor ?? at) : at);
  const place = (typed: Typed[], loop: Numeral[], exactly: boolean) => {
    for (let start = 0; start < loop.length; start++) {
      const home = named ? (at(typed[0]) - loop[start].semitones + 12) % 12 : 0;
      const fits = typed.every((chord, i) => {
        const mine = loop[(start + i) % loop.length];
        if ((mine.semitones + home) % 12 !== at(chord) || (chord.minor ?? isMinor(mine)) !== isMinor(mine)) return false;
        const low = mine.bassSemitones === undefined ? undefined : (mine.bassSemitones + home) % 12;
        return !exactly || ((chord.seventh ?? seventhName(mine)) === seventhName(mine) && chord.bass === low);
      });
      if (fits) return { ...(named ? { home } : {}), rank: (typed.length < loop.length ? 2 : start ? 1 : 0) - (exactly ? 3 : 0) };
    }
    return undefined;
  };
  const exactly = chords.some(({ seventh, bass }) => seventh || bass !== undefined)
    ? place(apart(chords, (chord) => JSON.stringify(chord)), changesOf(progression), true)
    : undefined;
  return exactly ?? place(apart(chords, ({ at, minor }) => `${at} ${minor}`), plainLoop(progression), false);
}

/** The loop without what only changes a seventh or the bass. */
function plainLoop(progression: Progression): Numeral[] {
  const loop = apart(changesOf(progression), chordKey);
  return loop.length > 1 && chordKey(loop[0]) === chordKey(loop.at(-1)!) ? loop.slice(0, -1) : loop;
}

/** One song that fits everything asked for is enough. Progressions that are known for the genre and the part come first. */
export function find({ sound, genre, place, words = '' }: Search): Found[] {
  const chords = readChords(words);
  const typed = chords ? '' : plain(words);
  const found = PROGRESSIONS.flatMap((progression) => {
    if (sound === 'blues' ? !progression.blues : sound && (progression.mode !== sound || progression.blues)) return [];
    const about = typed ? says(aboutIt(progression), typed) : 2;
    const answers = progression.uses.filter((use) => fits(use, progression, { genre, place })).map((use) => Math.max(about, typed ? says(textOf(use), typed) : 0));
    const best = Math.max(0, ...answers);
    const where = best && chords ? fit(progression, chords) : { rank: -best };
    if (!best || !where) return [];
    const known = (!genre || genresOf(progression).includes(genre)) && (!place || placesOf(progression).includes(place));
    return [{ ...where, progression, rank: where.rank * 2 + (known ? 0 : 1) }];
  });
  return found.sort((a, b) => a.rank - b.rank).map(({ rank: _, ...rest }) => rest);
}

/** The songs of a progression, with the ones that were searched for first. */
export function usesFor(progression: Progression, { genre, place, words = '' }: Search): Use[] {
  const typed = readChords(words) ? '' : plain(words);
  const worth = (use: Use) =>
    (typed ? says(textOf(use), typed) * 4 : 0)
    + (genre && hasGenre(use, progression, genre) ? 2 : 0)
    + (place && placesIn(use, progression).includes(place) ? 1 : 0);
  return [...progression.uses].sort((a, b) => worth(b) - worth(a));
}

export const byId = (id: string) => PROGRESSIONS.find((progression) => progression.id === id);
