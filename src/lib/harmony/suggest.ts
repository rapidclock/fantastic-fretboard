/**
 * What to play next to a few chords, and what to play in place of one.
 *
 * Companions are sorted by how many real songs with those chords also have
 * them. Swaps are sorted by how much of the chord they keep: the same chord
 * with more notes, then chords that share most of its notes, then plainer and
 * borrowed ones, then those that keep only its pull.
 */
import type { PitchClass } from '../theory';
import { chord, chordOn, symbolOf, type Chord } from './chords';
import { chordAt, keyNotes, parallelOf, type Key } from './keys';
import { bestRoot, noteAt, pitchOf, rootNames, type NoteName } from './notes';
import { awayOf, entriesIn, entryChord, paletteOf, type Entry, type Group } from './palette';
import { kindOf, songsWith } from './songs';
import { called, listed, plainOn, readIn, romanLike, shared, sharedNotes, targetOf, tritone, whyInKey } from './why';

export interface Idea {
  chord: Chord;
  /** What it is in the key: "ii", "V7/ii". Empty for a chord from outside. */
  roman: string;
  why: string;
}
export interface Companion extends Idea {
  /** Out of 100 songs, how many have it. */
  share: number;
}
export interface Companions {
  ideas: Companion[];
  /** The chosen chords that every song counted has. Empty if all songs were counted. */
  having: Chord[];
}

const pitches = (c: Chord) => c.notes.map(pitchOf);
const away = (key: Key, c: Chord) => (pitchOf(c.root) - pitchOf(key.tonic) + 12) % 12;
const sameSound = (a: Chord, b: Chord) => pitchOf(a.root) === pitchOf(b.root) && a.type.id === b.type.id;
/** Same root, and both major, both minor or both diminished. Their sevenths don't matter. */
function sameBase(a: Chord, b: Chord): boolean {
  const base = (c: Chord) => (kindOf(c) === 'dominant' ? 'major' : kindOf(c));
  return pitchOf(a.root) === pitchOf(b.root) && (base(a) === base(b) || !kindOf(a) || !kindOf(b));
}

/** Roots that are only easy to read in a key that has them. */
const ODD = /^([CF]♭|[EB]♯|.𝄪)$/u;
export const isOdd = (root: NoteName): boolean => ODD.test(root);
/** Whether this kind of chord has no double signs on a root. */
function isPlain(root: NoteName, { type }: Chord): boolean {
  try {
    return !chord(root, type).notes.some((n) => /𝄪|♭♭/u.test(n));
  } catch {
    return false;
  }
}
/** A chord with its root named the way the key would: G♯m in E major, and A♭m in G♭ major. */
export function spelledIn(key: Key, c: Chord): Chord {
  const there = paletteOf(key.mode)
    .filter((e) => awayOf(e.degree) === away(key, c))
    .sort((a, b) => Number(a.group === 'further') - Number(b.group === 'further')) // F♯ in C, as in F♯dim7, and not G♭
    .map((e) => ({ e, o: entryChord(key, e) }));
  // a major chord is spelled like the dominant 7 that it could be: A♯ in G♯ minor, where A♯7 leads to D♯
  const near = there.find(({ o }) => o.type.id === c.type.id) ?? there.find(({ o }) => kindOf(o) === kindOf(c)) ?? (kindOf(c) ? there.find(({ e, o }) => e.group === 'leads' && sameBase(o, c)) : undefined);
  // the key may have the note under this name for another kind of chord: D♯dim7 in A minor, but E♭ major
  const other = there.find(({ o }) => (!isOdd(o.root) || keyNotes(key).includes(o.root)) && isPlain(o.root, c));
  // without a third it is named like the major chord on that note, or like its dominant 7: G5 in E major, although F𝄪dim7 is there too
  const likeMajor = () => {
    const names = (c.type.formula.includes('♭7') ? ['7', 'maj'] : ['maj', '7']).map((type) => spelledIn(key, chordOn(pitchOf(c.root), type)).root);
    return names.find((name) => isPlain(name, c)) ?? names[0];
  };
  const root = near || kindOf(c) ? ((near ?? other)?.o.root ?? bestRoot(pitchOf(c.root), c.type.formula)) : likeMajor();
  for (const name of [root, ...rootNames(pitchOf(c.root))])
    try {
      return chord(name, c.type);
    } catch {} // it would need three signs
  return c;
}

/** The triad that a key has on each of the twelve notes, or a major one where it has none. A minor key has its dominant on the 5 and the chord on its raised 7. */
export function usualOn(key: Key, pitch: PitchClass): Chord {
  const onIt = (e: Entry) => awayOf(e.degree) === (pitch - pitchOf(key.tonic) + 12) % 12;
  const own = key.mode === 'minor' && entriesIn('minor', 'raised').find((e) => onIt(e) && ['5:maj', '7:dim'].includes(`${e.degree}:${e.type}`));
  const e = own || entriesIn(key.mode, 'main').find(onIt);
  return e ? entryChord(key, e) : spelledIn(key, chordOn(pitch, 'maj'));
}

/* What goes well with some chords */

const COMPANY: readonly Group[] = ['main', 'raised', 'borrowed', 'leads', 'further'];
/** Kinds in the palette that are only another form of a chord that is offered already. */
const EXTRAS = new Set(['maj7', 'mmaj7', '7b9', 'aug', 'm6']);

export function companionsOf(key: Key, chosen: readonly Chord[]): Companions {
  const songs = songsWith(key, chosen);
  const ideas: Companion[] = [];
  // one blues chord calls for the other
  const blues = entriesIn(key.mode, 'blues');
  const isBlues = blues.some((e) => chosen.some((o) => sameSound(entryChord(key, e), o)));
  for (const group of [...COMPANY, ...(isBlues ? (['blues'] as const) : [])])
    for (const e of entriesIn(key.mode, group)) {
      const c = entryChord(key, e);
      const same = group === 'blues' ? sameSound : sameBase;
      if (EXTRAS.has(e.type) || ideas.some((i) => same(i.chord, c)) || chosen.some((o) => same(o, c))) continue;
      const to = targetOf(key, e);
      const leadsToChosen = !!to && (e.target === '1' || chosen.some((o) => sameBase(o, to) || (e.target === '5' && pitchOf(o.root) === pitchOf(to.root))));
      // the rarest kinds only where they have something to lead to
      if (e.group === 'further' && e.type === '7' && !leadsToChosen) continue;
      if (e.type === 'dim7' && !leadsToChosen) continue;
      ideas.push({ chord: c, roman: e.roman, why: beside(key, e, c, chosen), share: songs.share(c) });
    }
  return { ideas: ideas.sort((a, b) => b.share - a.share), having: songs.having };
}

/** The reason in the key, and what ties the chord to the ones already there. */
function beside(key: Key, e: Entry, c: Chord, chosen: readonly Chord[]): string {
  const why = whyInKey(key, e);
  if (/ [Ss]hares /.test(` ${why}`) || ['leads', 'blues', 'further'].includes(e.group)) return why;
  const others = chosen.filter((o) => pitchOf(o.root) !== pitchOf(c.root) && !why.includes(symbolOf(o)));
  const [best] = others.map((o) => ({ o, notes: shared(c, o) })).filter((t) => t.notes.length > 1).sort((a, b) => b.notes.length - a.notes.length);
  if (best) return `${why} Shares ${sharedNotes(c, best.o)} with ${called(best.o)}.`;
  // roots that fall by a fifth are the strongest way from chord to chord
  const down = others.find((o) => (pitchOf(o.root) - pitchOf(c.root) + 12) % 12 === 7);
  return down ? `${why} ${symbolOf(down)} falls a fifth to it.` : why;
}

/* What can take the place of a chord */

export type Closeness = 'color' | 'shares' | 'plain' | 'borrowed' | 'bold';
export interface Swap extends Idea {
  closeness: Closeness;
}

/** What a chord without a third becomes with one, where the key has no chord on its root to go by. */
const WITH_THIRD: Record<string, readonly string[]> = { '7sus4': ['7', 'm7'], '9sus4': ['9', 'm9', '7'], '13sus4': ['13', 'm13', '7'] };
/** Notes to add to a chord, most usual first. Only those that fit the key are offered, if there are any. */
const RICHER: Record<'major' | 'dominant' | 'minor' | 'diminished', readonly string[]> = {
  major: ['maj7', 'add9', '6', 'maj9', 'sus4'],
  dominant: ['9', '7sus4', '7b9', '13', '9sus4', '7s5'],
  minor: ['m7', 'm9', 'm6', 'm11'],
  diminished: ['m7b5'],
};
const BLUES = ['9', '13', '7s9'];
const PLAIN: Record<string, string> = { major: 'maj', dominant: 'maj', minor: 'm', diminished: 'dim' };
const SEVENTH: Record<string, string> = { major: 'maj7', dominant: '7', minor: 'm7' };

export function swapsFor(key: Key, c: Chord): Swap[] {
  const swaps: Swap[] = [];
  const entries = paletteOf(key.mode).map((e) => ({ e, chord: entryChord(key, e) }));
  /** Another kind of chord on the same root, under its everyday name if the note names would need three signs. */
  const onRoot = (type: string) => chordAt({ tonic: c.root }, '1', type);
  const atRoot = entries.filter((o) => pitchOf(o.chord.root) === pitchOf(c.root));
  const here = kindOf(c) ? readIn(key, c).entry : (plainOn(key, atRoot.map((o) => o.e)) ?? null);
  const like = !kindOf(c) && here ? entryChord(key, here) : c;
  const kind = kindOf(like);
  const add = (closeness: Closeness, next: Chord, why: string, roman = readIn(key, next).roman) => {
    if (!sameSound(next, c) && !swaps.some((s) => sameSound(s.chord, next))) swaps.push({ closeness, chord: next, roman, why });
  };
  const count = (closeness: Closeness) => swaps.filter((s) => s.closeness === closeness).length;
  const isLeading = !!here?.target;
  const isSub = here?.group === 'further' && here.type === '7';
  /** Its 1, 3, 5 and 7. What is on top of those says little about what it does: G13 has an E, but doesn't rest like C. */
  const core = c.notes.filter((_, i) => Number(c.type.formula[i].replace(/\D/g, '')) < 8);

  // the same chord with other notes on top
  const family = (g: Group) => (g === 'seventh' || g === 'color' ? 'main' : g);
  const own = atRoot
    .filter((o) => here && sameBase(o.chord, like) && (family(o.e.group) === family(here.group) || (here.group === 'raised' && o.e.group === 'color')))
    .sort((a, b) => Number(b.e.group === here?.group) - Number(a.e.group === here?.group))
    .map((o) => o.e.type);
  const around = new Set([...keyNotes(key), ...keyNotes(parallelOf(key))].map(pitchOf));
  if (key.mode === 'minor') for (const n of ['♯4', '6', '3']) around.delete(pitchOf(noteAt(key.tonic, n)));
  // a major chord that leads to another is on its way to a dominant 7, not to a major one
  const more = kind ? (here?.group === 'blues' ? BLUES : RICHER[isLeading && kind === 'major' ? 'dominant' : kind]).filter((type) => onRoot(type).notes.every((n) => pitches(c).includes(pitchOf(n)) || around.has(pitchOf(n)))) : [];
  const richer = [...(kindOf(c) || !here ? [] : [here.type]), ...own, ...(own.length < 3 ? more : [])];
  const color = (type: string) => add('color', onRoot(type), difference(c, onRoot(type)), (here && romanLike(key, here, onRoot(type))) || undefined);
  // first without the notes on top, and then with others
  if (kind) {
    if (c.notes.length > 3 || c.type.id === 'aug') color(PLAIN[kind]);
    // G9sus4 has a ♭7, so it goes back to G7
    const seventh = SEVENTH[kind === 'major' && c.type.formula.includes('♭7') ? 'dominant' : kind];
    if (seventh && c.type.formula.some((d) => /7$/.test(d))) color(seventh);
  }
  const most = count('color') ? 5 : 4;
  if (!kind) for (const type of WITH_THIRD[c.type.id] ?? ['maj', 'm']) color(type);
  for (const type of richer.length ? richer : kind ? RICHER[kind].slice(0, 2) : []) {
    const next = onRoot(type);
    // a dominant keeps its ♭7, and a substitute its 3 as well: those two are what pulls
    if (kind === 'dominant' && (!next.type.formula.includes('♭7') || (isSub && !next.type.formula.includes('3')))) continue;
    if (count('color') < most && next.notes.length >= c.notes.length && !losing(c, next)) color(type);
  }

  // chords on other roots that keep most of the notes
  if (kind === 'diminished') {
    const under = chordAt({ tonic: c.root }, '♭6', '7');
    if (shared(under, c).length === 3) add('shares', under, `Shares ${sharedNotes(under, c)} with ${called(c)}.`);
  }
  /** How many notes to share. A chord with a 6 is another one upside down: C6 has the notes of Am7. */
  const enough = c.type.formula.includes('6') ? 4 : core.length > 3 ? 3 : 2;
  const groups: Group[] = c.notes.length > 3 ? ['seventh', 'raised', 'main'] : ['main', 'raised'];
  if (here?.group === 'borrowed') groups.push('borrowed');
  const near = groups
    .flatMap((group) => entries.filter((o) => o.e.group === group))
    .filter(({ chord: next }) => {
      const apart = (pitchOf(next.root) - pitchOf(c.root) + 12) % 12;
      const kept = next.notes.filter((n) => core.some((o) => pitchOf(o) === pitchOf(n))).length;
      // and more than half of all its notes
      return ![0, 1, 11].includes(apart) && next.type.id !== 'aug' && (c.notes.length > 3 || next.notes.length === 3) && kept >= enough && 2 * shared(next, c).length > c.notes.length;
    });
  for (const { e, chord: next } of near) if (count('shares') < 4 && !swaps.some((s) => s.closeness === 'shares' && sameBase(s.chord, next))) add('shares', next, `${relation(c, next)}Shares ${sharedNotes(next, c)} with ${called(c)}.`, e.roman);

  /** The palette's own chord with its own reason. */
  const fromPalette = (closeness: Closeness, is: (e: Entry) => boolean, why?: (made: Chord, e: Entry) => string) => {
    const found = entries.find((o) => is(o.e));
    if (found) add(closeness, found.chord, why?.(found.chord, found.e) ?? whyInKey(key, found.e), found.e.roman);
  };
  const isBackdoor = here?.group === 'borrowed' && here.degree === '♭7' && kind === 'dominant';

  // what the chord stands in for: the usual dominant, or the key's own chord on that root
  if (isSub || isBackdoor) fromPalette('plain', (e) => e.group === 'leads' && e.type === '7' && e.target === (here.target ?? '1'));
  else if (here?.group === 'leads' || here?.group === 'blues') {
    const group = like.notes.length > 3 ? 'seventh' : 'main';
    fromPalette('plain', (e) => e.group === group && e.degree === here.degree && here.type === '7', (next) => (sameSound(next, like) ? '' : `The key’s own chord on ${c.root}. ${difference(like, next)}`));
  }

  // the same step from another scale on the same home note, or from the key itself if the chord is borrowed
  const isHome = here?.degree === '5' && (kind === 'dominant' || kind === 'major');
  if (here && !isLeading)
    for (const group of ['borrowed', 'main', 'raised'] as const) {
      const there = entries
        .filter((o) => o.e.group === group && o.e.step === here.step && o.e.type !== 'aug')
        .filter((o) => (o.e.type === '7b9' ? isHome : !sameBase(o.chord, like)))
        .sort((a, b) => Math.abs(a.chord.notes.length - like.notes.length) - Math.abs(b.chord.notes.length - like.notes.length));
      if (group !== here.group || group === 'borrowed') for (const o of there) if (!swaps.some((s) => s.closeness === 'borrowed' && sameBase(s.chord, o.chord))) add('borrowed', o.chord, whyInKey(key, o.e), o.e.roman);
    }

  // chords that keep only what it does: its pull, or its place before the dominant
  const isDominant = kind === 'dominant' || (kind === 'major' && c.type.id !== 'maj7');
  /** The step that it falls to: a fifth down for a dominant, a half step down for its substitute. */
  const aim = !here || !isDominant ? undefined : isHome ? '1' : here.target ?? (here.group === 'blues' && here.degree === '1' ? '4' : key.mode === 'minor' && here.degree === '♭7' && kind === 'dominant' ? '♭3' : undefined);
  if (aim) {
    const to = noteAt(c.root, isSub ? '7' : '4');
    if (isHome) fromPalette(key.mode === 'minor' ? 'borrowed' : 'bold', (e) => e.degree === '♭7' && (key.mode === 'minor' ? e.group === 'main' : e.type === '7'));
    fromPalette('bold', (e) => e.group === 'leads' && e.type === 'dim7' && e.target === aim, isSub ? undefined : (dim) => {
      // it stands on the 3 of the dominant. Going by its name finds E♯7♭9 for G𝄪dim7, also in place of F7♯9
      const whole = chord(noteAt(dim.root, '♭6'), '7b9');
      return `All of it is in ${symbolOf(whole)}, so it pulls to ${noteAt(whole.root, '4')} the same way.`;
    });
    if (isHome) fromPalette('bold', (e) => e.type === 'aug');
    if (!isSub) fromPalette('bold', (e) => e.group === 'further' && e.type === '7' && e.target === aim, (sub) => `A tritone away from ${symbolOf(onRoot('7'))}: both have ${tritone(onRoot('7'), sub)}. Falls a half step to ${to}.`);
  } else {
    // with a major 3 and a ♭7 it becomes the dominant of the chord a fifth below
    if (kind !== 'dominant') fromPalette('bold', (e) => e.group === 'leads' && e.type === '7' && !!here && e.degree === here.degree, (lead, e) => `${difference(c, lead)} That makes it the dominant of ${symbolOf(targetOf(key, e)!)}.`);
    if (here?.group === 'blues') fromPalette('bold', (e) => e.group === 'leads' && e.type === 'dim7' && e.target === '5', (dim) => `Shares ${sharedNotes(dim, like)} with ${symbolOf(like)}. A half step above it, and a half step below ${noteAt(key.tonic, '5')}.`);
    else if (here && !isLeading && ['2', '4'].includes(here.degree)) fromPalette('bold', (e) => e.degree === '♭2' && e.type === 'maj', () => `The Neapolitan chord, a half step above ${key.tonic}. In classical music it moves on to ${noteAt(key.tonic, '5')}, like ${symbolOf(like)}.`);
  }
  return swaps;
}

const degreeIn = (c: Chord, n: NoteName) => Number(c.type.formula[c.notes.indexOf(n)].replace(/\D/g, ''));
interface Change {
  /** Notes that take the place of the one nearest to them: [new, old]. */
  swapped: [NoteName, NoteName][];
  added: NoteName[];
  lost: NoteName[];
}
function change(from: Chord, to: Chord): Change {
  const had = new Set(pitches(from));
  const has = new Set(pitches(to));
  const added = to.notes.filter((n) => !had.has(pitchOf(n)));
  const swapped: Change['swapped'] = [];
  const lost: NoteName[] = [];
  for (const gone of from.notes.filter((n) => !has.has(pitchOf(n)))) {
    const i = added.findIndex((n) => Math.abs(degreeIn(to, n) - degreeIn(from, gone)) <= 1);
    if (i < 0) lost.push(gone);
    else swapped.push([added.splice(i, 1)[0], gone]);
  }
  return { swapped, added, lost };
}
/** Whether a note of the first chord has no successor in the second. */
const losing = (from: Chord, to: Chord): boolean => change(from, to).lost.length > 0;

/** "Adds B.", or "F in place of E, and D added.": what changes between two chords on the same root. */
export function difference(from: Chord, to: Chord): string {
  const { swapped, added, lost } = change(from, to);
  if (!swapped.length && !lost.length) return `Adds ${listed(added)}.`;
  if (!swapped.length && !added.length) return `The same without ${listed(lost)}.`;
  const parts = [listed(swapped.map(([now, then]) => `${now} in place of ${then}`)), added.length ? `${listed(added)} added` : '', lost.length ? `no ${listed(lost).replace(' and ', ' or ')}` : ''].filter(Boolean);
  const text = parts.length > 1 ? `${parts.slice(0, -1).join(', ')}, and ${parts[parts.length - 1]}.` : `${parts[0]}.`;
  return text[0].toUpperCase() + text.slice(1);
}

/** What two roots a third apart are to each other, for a major and a minor triad. */
function relation(c: Chord, next: Chord): string {
  if (![c, next].every((o) => ['maj', 'm'].includes(o.type.id))) return '';
  const up = (pitchOf(next.root) - pitchOf(c.root) + 12) % 12;
  const [a, b] = [kindOf(c), kindOf(next)];
  if (a === 'major' && b === 'minor' && up === 9) return 'Its relative minor. ';
  if (a === 'minor' && b === 'major' && up === 3) return 'Its relative major. ';
  return '';
}
