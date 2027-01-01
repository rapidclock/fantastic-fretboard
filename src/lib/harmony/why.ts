/**
 * Why a chord fits a key, in one or two short sentences. Every note named here
 * is worked out from the chords themselves, so a reason can't disagree with
 * what is on the page.
 */
import { chord, symbolOf, type Chord } from './chords';
import { chordAt, keyName, keyNotes, parallelOf, relativeOf, type Key } from './keys';
import { noteAt, pitchOf, type NoteName } from './notes';
import { awayOf, entryChord, findEntry, isMinorStep, paletteOf, type Entry } from './palette';
import { romanOf, scaleNotes } from './scales';
import { kindOf } from './songs';

/** "C", "C and E", "C, E and G". */
export const listed = (names: readonly string[]): string => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : (names[0] ?? ''));
/** The notes of one chord that also sound in another, as the first one spells them. */
export function shared(a: Chord, b: Chord): NoteName[] {
  const there = new Set(b.notes.map(pitchOf));
  return a.notes.filter((n) => there.has(pitchOf(n)));
}
/**
 * The same in words: "C and E". Where the other chord spells a note differently,
 * its name for it comes first: "D♭ (C♯ here) and A♭ (G♯ here)".
 */
export const sharedNotes = (a: Chord, b: Chord): string =>
  listed(
    shared(a, b).map((n) => {
      const there = b.notes.find((o) => pitchOf(o) === pitchOf(n))!;
      return there === n ? n : `${there} (${n} here)`;
    }),
  );
/** A major chord has the same symbol as its root, so next to notes it is called "F major". */
export const called = (c: Chord): string => (c.type.id === 'maj' ? `${c.root} major` : symbolOf(c));
const plainOf = (c: Chord): Chord => chord(c.root, c.type.formula.includes('♭5') ? 'dim' : c.type.formula.includes('♭3') ? 'm' : 'maj');
const added = (c: Chord, plain: Chord): NoteName[] => c.notes.filter((n) => !plain.notes.includes(n));

/** The chord on a step of the key: its triad, or with a 7. */
const step = (key: Key, degree: string, type: string) => chordAt(key, degree, type);

/** "Its C♯ rises to D and its G falls to F": how the 3 and the 7 of a dominant move into the chord that it leads to. */
function pull(from: Chord, to: Chord): string {
  const [third, seventh] = [noteAt(from.root, '3'), noteAt(from.root, '♭7')];
  return `Its ${third} rises to ${to.root} and its ${seventh} falls to ${to.notes[1]}.`;
}

function mainMajor(key: Key, c: Chord, degree: string): string {
  const [I, IV, V] = [step(key, '1', 'maj'), step(key, '4', 'maj'), step(key, '5', 'maj')];
  const seventh = noteAt(key.tonic, '7');
  const why: Record<string, string> = {
    1: 'Home, where the music comes to rest.',
    2: `Often moves on to ${symbolOf(V)}. Shares ${listed(shared(c, IV))} with ${called(IV)}.`,
    3: `Shares ${listed(shared(c, I))} with home, and ${listed(shared(c, V))} with ${called(V)}.`,
    4: `Moves on to ${symbolOf(V)}, or straight home.`,
    5: `The dominant. Its ${seventh} is a half step below ${key.tonic} and pulls home.`,
    6: `The relative minor. Shares ${listed(shared(c, I))} with home.`,
    7: `All of it is in ${symbolOf(step(key, '5', '7'))}, so it pulls home the same way.`,
  };
  return why[degree];
}
function mainMinor(key: Key, c: Chord, degree: string): string {
  const i = step(key, '1', 'm');
  const dominant = step(key, '5', 'maj');
  const V = symbolOf(dominant);
  const iv = step(key, '4', 'm');
  const relative = relativeOf(key).tonic;
  const why: Record<string, string> = {
    1: 'Home, where the music comes to rest.',
    2: `Often moves on to ${V}. Shares ${listed(shared(c, iv))} with ${symbolOf(iv)}.`,
    '♭3': `The relative major. Shares ${listed(shared(c, i))} with home.`,
    4: `Moves on to ${V}, or straight home.`,
    5: `It has ${noteAt(key.tonic, '♭7')} where ${called(dominant)} has ${noteAt(key.tonic, '7')}, so it pulls home less.`,
    '♭6': `Shares ${listed(shared(c, i))} with home.`,
    '♭7': `A whole step below home. Also the dominant of ${relative}, the relative major.`,
  };
  return why[degree];
}

function borrowed(key: Key, e: Entry, c: Chord): string {
  const { tonic } = key;
  const V7 = step(key, '5', '7');
  if (key.mode === 'major') {
    const minor = parallelOf(key);
    const from = `From ${keyName(minor)}`;
    if (e.degree === '1') return `The home chord of ${keyName(minor)}.`;
    if (e.type === '7b9') return `${symbolOf(V7)} with ${c.notes[4]} added, the ♭6 of ${tonic}, which falls to ${noteAt(tonic, '5')}.`;
    if (e.degree === '♭7' && e.type === '7') return `The backdoor dominant. Shares ${sharedNotes(c, V7)} with ${symbolOf(V7)}, but steps up to ${tonic}.`;
    if (e.degree === '♭7') return `${from}. A whole step below home.`;
    if (e.degree === '5') return `${from}. ${noteAt(minor.tonic, '♭7')} in place of ${noteAt(tonic, '7')}, so it pulls home less.`;
    // the minor 6 falls to the 5, a half step
    if (e.degree === '4' || e.degree === '2') return `${from}. Its ${noteAt(minor.tonic, '♭6')} falls to ${noteAt(tonic, '5')}.`;
    return `${from}. Shares ${sharedNotes(c, step(key, '1', 'maj'))} with home.`;
  }
  const home = symbolOf(step(key, '1', 'm'));
  if (e.degree === '1') return `${home} made major. As the last chord it is called a Picardy third.`;
  if (e.degree === '♭2') return `From ${tonic} Phrygian, a half step above home. Also called the Neapolitan, in classical music usually with ${c.notes[1]} in the bass.`;
  if (e.degree === '6') return `${home} with ${c.root}, the 6 of ${tonic} Dorian, below it.`;
  return `From ${tonic} Dorian: ${noteAt(tonic, '6')} in place of ${noteAt(tonic, '♭6')}.`;
}

/** Why this chord fits this key. */
export function whyInKey(key: Key, e: Entry): string {
  const c = entryChord(key, e);
  const plain = plainOf(c);
  const { tonic } = key;
  const rich = `${symbolOf(plain)} with ${listed(added(c, plain))} added.`;
  switch (e.group) {
    case 'main':
      return (key.mode === 'major' ? mainMajor : mainMinor)(key, c, e.degree);
    case 'seventh':
      if (e.type === '7') {
        const to = key.mode === 'major' ? step(key, '1', 'maj') : step(key, '♭3', 'maj');
        return `${symbolOf(plain)} with ${listed(added(c, plain))} added: the dominant of ${symbolOf(to)}. ${pull(c, to)}`;
      }
      return rich;
    case 'color': {
      if (!c.type.formula.includes('3') && !c.type.formula.includes('♭3')) {
        const own = noteAt(c.root, isMinorStep(key.mode, e.degree) ? '♭3' : '3');
        const more = c.notes.slice(3);
        const note = noteAt(c.root, c.type.formula[1]);
        // the dominant of a minor key has a major third more often than its own minor one
        const next = key.mode === 'minor' && e.degree === '5' ? `${own} or ${noteAt(c.root, '3')}` : own;
        return `${note} in place of ${own}${more.length ? `, and ${listed(more)} added` : ''}. Neither major nor minor until ${note} moves to ${next}.`;
      }
      return rich;
    }
    case 'raised': {
      const V7 = step(key, '5', '7');
      const raised = noteAt(tonic, '7');
      const home = step(key, '1', 'm');
      if (e.degree === '5' && e.type === 'maj') return `The dominant. Its ${raised} is a half step below ${tonic} and pulls home.`;
      if (e.type === '7') return `The dominant with ${noteAt(tonic, '4')} added. ${pull(c, home)}`;
      if (e.type === '7b9') return `${symbolOf(V7)} with ${c.notes[4]} added, a half step above ${c.root}.`;
      if (e.type === 'dim') return `All of it is in ${symbolOf(V7)}, so it pulls home the same way.`;
      if (e.type === 'dim7') return `All of it is in ${symbolOf(step(key, '5', '7b9'))}, so it pulls home the same way.`;
      if (e.type === 'mmaj7') return `${symbolOf(home)} with ${raised} added.`;
      return `${symbolOf(chord(c.root, 'maj'))} with its 5 raised to ${raised}. Shares ${listed(shared(c, step(key, '5', 'maj')))} with ${called(step(key, '5', 'maj'))}.`;
    }
    case 'blues':
      if (e.degree === '4') return `${c.root} with ${c.notes[3]} added, the ♭3 of ${tonic}, as in the blues.`;
      return `Home with ${c.notes[3]} added, as in the blues. Also the dominant of ${symbolOf(step(key, '4', 'maj'))}.`;
    case 'leads': {
      const to = targetOf(key, e)!;
      if (e.type === '7') return `The dominant of ${symbolOf(to)}. ${pull(c, to)}`;
      return `A half step below ${to.root}. All of it is in ${symbolOf(chord(noteAt(to.root, '5'), '7b9'))}, the dominant of ${symbolOf(to)}.`;
    }
    case 'borrowed':
      return borrowed(key, e, c);
    case 'further': {
      if (e.type === 'aug') return `${c.root} with its 5 raised to ${c.notes[2]}, which rises on to ${noteAt(tonic, '3')}.`;
      if (e.type === 'maj') return `The Neapolitan chord, a half step above home. In classical music it usually has ${c.notes[1]} in the bass and moves on to ${symbolOf(step(key, '5', 'maj'))}. In songs it mostly falls straight home.`;
      const to = targetOf(key, e)!;
      const usual = chord(noteAt(to.root, '5'), '7');
      return `Takes the place of ${symbolOf(usual)}: both have ${tritone(usual, c)}. Falls a half step to ${symbolOf(to)}.`;
    }
  }
}

/**
 * What is said about a chord, as far as it is also true of a richer form of it:
 * B♭maj7 works like the B♭ that C major borrows from C minor, but it has an A,
 * so it isn't from there. Null if nothing of it is.
 */
function whyRicher(key: Key, e: Entry, c: Chord): string | null {
  const { tonic } = key;
  const isDominant = kindOf(c) === 'dominant';
  // the 3 and the 7 are what pulls, and it has both
  if (isDominant && e.target) return whyInKey(key, e);
  if (isDominant && ['seventh', 'raised'].includes(e.group)) {
    const home = key.mode === 'major' ? step(key, '1', 'maj') : e.group === 'raised' ? step(key, '1', 'm') : step(key, '♭3', 'maj');
    return `The dominant of ${symbolOf(home)}. ${pull(c, home)}`;
  }
  if (e.group === 'main' && !(key.mode === 'major' && e.degree === '7')) return (key.mode === 'major' ? mainMajor : mainMinor)(key, c, e.degree);
  if (e.group !== 'borrowed' || (key.mode === 'minor' && e.degree === '1')) return null;
  const from = key.mode === 'major' ? keyNotes(parallelOf(key)) : scaleNotes(tonic, e.degree === '♭2' ? 'phrygian' : 'dorian');
  return c.notes.every((n) => from.some((o) => pitchOf(o) === pitchOf(n))) ? borrowed(key, e, c) : null;
}

/** "B and F", with the other name where the two chords spell a note differently: "B (C♭ here) and F". */
export function tritone(usual: Chord, sub: Chord): string {
  return listed(
    [usual.notes[1], usual.notes[3]].map((n) => {
      const here = sub.notes.find((s) => pitchOf(s) === pitchOf(n))!;
      return here === n ? n : `${n} (${here} here)`;
    }),
  );
}

/** The chord that a leading chord leads to. */
export function targetOf(key: Key, e: Entry): Chord | null {
  if (!e.target) return null;
  return chordAt(key, e.target, isMinorStep(key.mode, e.target) && e.target !== '5' ? 'm' : 'maj');
}

/**
 * The numeral of a chord that stands for one of the key's: "V7sus4/vi" for E7sus4
 * in place of E7. Without a third it is small where that chord is minor.
 */
export function romanLike(key: Key, e: Entry, c: Chord): string {
  const small = ['minor', 'diminished'].includes(kindOf(entryChord(key, e))!);
  if (!e.target) return romanOf(e.degree, c.type, small);
  const goal = /\/.*$/.exec(e.roman)?.[0] ?? '';
  if (e.group === 'leads') return romanOf(e.type === '7' ? '5' : '7', c.type, small) + goal;
  return kindOf(c) === 'dominant' ? `sub${romanOf('5', c.type)}${goal}` : '';
}
/** What a chord without a third stands for, out of the key's chords on its root: the triad, or the major dominant of a minor key. */
export const plainOn = (key: Key, there: readonly Entry[]): Entry | undefined => (key.mode === 'minor' ? there.find((e) => e.group === 'raised' && e.degree === '5' && e.type === 'maj') : undefined) ?? there.find((e) => e.group === 'main');

export interface Reading {
  /** The chord of the key that it is, or that it is another form of. */
  entry: Entry | null;
  roman: string;
  why: string;
}
/** What any chord is in a key, also one that isn't on the list. */
export function readIn(key: Key, c: Chord): Reading {
  const exact = findEntry(key, c);
  if (exact) return { entry: exact, roman: exact.roman, why: whyInKey(key, exact) };

  const kind = kindOf(c);
  const away = (pitchOf(c.root) - pitchOf(key.tonic) + 12) % 12;
  const there = paletteOf(key.mode).filter((e) => awayOf(e.degree) === away);
  const applied = ['maj', 'add9', '6'].includes(c.type.id) ? there.find((e) => e.group === 'leads' && e.type === '7') : undefined;
  const entry = (kind ? there.find((e) => e.type !== 'aug' && kindOf(entryChord(key, e)) === kind) : plainOn(key, there)) ?? applied ?? null;
  const roman = entry ? romanLike(key, entry, c) : '';
  if (applied && entry === applied) {
    const to = targetOf(key, applied)!;
    return { entry, roman, why: `The dominant of ${symbolOf(to)}. Its ${c.notes[1]} rises to ${to.root}.` };
  }

  const has = new Set(c.notes.map(pitchOf));
  const out = (scale: readonly NoteName[]) => c.notes.filter((n) => !scale.some((s) => pitchOf(s) === pitchOf(n)));
  const scale = keyNotes(key);
  const outside = out(scale);
  const like = entry && entryChord(key, entry);
  const works = like ? ` Works like ${called(like)}.` : '';
  // by name: F A♭ C sounds in A minor with a G♯, but its A♭ isn't in that scale
  const harmonic = key.mode === 'minor' && c.notes.every((n) => [...scale.slice(0, 6), noteAt(key.tonic, '7')].includes(n));
  if (!outside.length || harmonic) return { entry, roman, why: `Every note is in ${outside.length ? `${key.tonic} harmonic minor` : keyName(key)}.${works}` };
  if (kind && like && like.notes.every((n) => has.has(pitchOf(n)))) {
    const more = c.notes.filter((n) => !like.notes.some((o) => pitchOf(o) === pitchOf(n)));
    return { entry, roman, why: `${symbolOf(like)} with ${listed(more)} added.${whyRicher(key, entry!, c)?.replace(/^/, ' ') ?? works}` };
  }
  return { entry, roman, why: `${listed(outside)} ${outside.length > 1 ? 'are' : 'is'} not in ${keyName(key)}.${kind && !['aug', 'maj7s5'].includes(c.type.id) ? works : ''}` };
}
