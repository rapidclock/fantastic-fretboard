/**
 * Where a song can go from here. Every chord stands under what it does: it comes home, keeps moving, builds tension or
 * surprises. A few words say how it ties in with the chords around it. Chords that hold the notes of the tune come first.
 * All of it is music theory. Nothing here counts songs.
 */
import { chordOn, symbolOf, type Chord } from '../harmony/chords';
import { chordAt, keyName, keyNotes, parallelOf, type Key } from '../harmony/keys';
import { pitchOf } from '../harmony/notes';
import { entriesIn, entryChord } from '../harmony/palette';
import { kindOf } from '../harmony/songs';
import { targetOf } from '../harmony/why';
import { isBlues } from './homes';
import { nameIn } from './names';
import { completes } from './patterns';

export interface Option {
  chord: Chord;
  says: string;
  /** Which of the tune's notes it has. */
  held: number[];
  /** Only shown when someone asks for more. */
  isFar: boolean;
}
export interface Column {
  title: string;
  feels: string;
  options: Option[];
}
export interface Spot {
  /** The chords right before and right after this place, if there are any. */
  before: Chord | null;
  after: Chord | null;
  /** All the other chords of the song, and those from its start up to here without a gap. */
  others: readonly Chord[];
  lead: readonly Chord[];
  /** It is the very first place. */
  isStart: boolean;
  homes: readonly Key[];
  tune: readonly number[];
}

/* ---------- how two chords tie in with each other ---------- */

const up = (from: Chord, to: Chord) => (pitchOf(to.root) - pitchOf(from.root) + 12) % 12;
const isMinor = (c: Chord) => kindOf(c) === 'minor';
const isBright = (c: Chord) => ['major', 'dominant'].includes(kindOf(c) ?? '');
/** Music can come to rest on it. */
const rests = (c: Chord) => isMinor(c) || isBright(c);
/** The same root, and both major or both minor: C and C7 are. */
const alike = (a: Chord, b: Chord) => !up(a, b) && (isBright(a) ? isBright(b) : kindOf(a) === kindOf(b));
const same = (a: Chord, b: Chord | null) => !!b && !up(a, b) && a.type.id === b.type.id;
/** A dominant 7, or a major chord that could have one. A major 7 takes the pull away. */
const canPull = (c: Chord) => kindOf(c) === 'dominant' || (kindOf(c) === 'major' && !c.type.formula.includes('7'));
const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven'];
/** What sounds in a chord, its bass included. */
const soundsOf = (c: Chord) => new Set([...c.notes, ...(c.bass ? [c.bass.note] : [])].map(pitchOf));
/** How many notes of `c` sound in the chord next to it. */
const sharing = (c: Chord, next: Chord): number => {
  const has = soundsOf(next);
  return c.notes.filter((n) => has.has(pitchOf(n))).length;
};
const notes = (n: number) => `${NUMBERS[n]} ${n > 1 ? 'notes' : 'note'}`;

/** Strongest first: a pull, a soft landing, a fifth down, notes in common, a step, and next to nothing. */
interface Tie {
  rank: number;
  says: string;
}
/** How `x`, the chord before, gets to `y`. */
function from(x: Chord, y: Chord, isHome: boolean): Tie {
  const X = symbolOf(x);
  const by = up(x, y);
  const both = sharing(y, x);
  if (!by) {
    if (isBright(x) && isMinor(y)) return { rank: 3, says: `${X} turned dark.` };
    if (isMinor(x) && isBright(y)) return { rank: 3, says: `${X} turned bright.` };
    if (/sus/.test(x.type.id) && rests(y)) return { rank: 0, says: `${X} settles here.` };
    return { rank: 3, says: `The same root as ${X}.` };
  }
  if (by === 5 && rests(y) && (kindOf(x) === 'dominant' || (isHome && canPull(x)))) return { rank: 0, says: `${X} pulls here.` };
  if (by === 1 && rests(y) && kindOf(x) === 'diminished') return { rank: 0, says: `${X} pulls up here.` };
  if (by === 7 && isHome && rests(x)) return { rank: 1, says: `${X} lands here softly.` };
  if (by === 5 && rests(y) && rests(x)) return { rank: 1, says: 'A strong move, a fifth down.' };
  if (both > 1) return { rank: 2, says: `Shares ${notes(both)} with ${X}.` };
  if (by === 7) return { rank: 3, says: `A fifth up from ${X}.` };
  const step = { 1: 'A half step up', 2: 'One step up', 10: 'One step down', 11: 'A half step down' }[by];
  if (step) return { rank: 3, says: `${step} from ${X}.` };
  return both ? { rank: 4, says: `Shares one note with ${X}.` } : { rank: 5, says: `Far away from ${X}.` };
}
/** How `y` leads on to `z`, the chord after it. */
function onto(y: Chord, z: Chord, isHome: boolean): Tie {
  const Z = `your ${symbolOf(z)}`;
  const turned = (how: string) => `${Z[0].toUpperCase()}${Z.slice(1)} turned ${how}.`;
  const by = up(y, z);
  const both = sharing(y, z);
  if (!by) return { rank: 3, says: isBright(z) && isMinor(y) ? turned('dark') : isMinor(z) && isBright(y) ? turned('bright') : `The same root as ${Z}.` };
  if (by === 5 && rests(z) && (kindOf(y) === 'dominant' || (isHome && canPull(y)))) return { rank: 0, says: `Pulls to ${Z}.` };
  if (by === 1 && rests(z) && kindOf(y) === 'diminished') return { rank: 0, says: `Pulls up to ${Z}.` };
  if (by === 11 && rests(z) && kindOf(y) === 'dominant') return { rank: 0, says: `Falls a half step to ${Z}.` };
  if (by === 7 && isHome && rests(y)) return { rank: 1, says: `Leads softly to ${Z}.` };
  if (by === 5 && rests(y) && rests(z)) return { rank: 1, says: `Falls a fifth to ${Z}.` };
  if (both > 1) return { rank: 2, says: `Shares ${notes(both)} with ${Z}.` };
  if (by === 7) return { rank: 3, says: `A fifth below ${Z}.` };
  const step = { 1: 'A half step below', 2: 'One step below', 10: 'One step above', 11: 'A half step above' }[by];
  if (step) return { rank: 3, says: `${step} ${Z}.` };
  return both ? { rank: 4, says: `Shares one note with ${Z}.` } : { rank: 5, says: '' };
}

/* ---------- the four columns ---------- */

const homeChord = (key: Key, blues: boolean) => chordAt(key, '1', key.mode === 'minor' ? 'm' : blues ? '7' : 'maj');
/** What is near home and what moves away from it. The dominant isn't here: it builds tension. */
const NEAR = { major: ['6', '3'], minor: ['♭3', '♭6'] } as const;
const AWAY = { major: ['4', '2'], minor: ['4', '♭7'] } as const;
/** What a dominant can lead to besides home, the closest first. */
const TARGETS = { major: ['5', '6', '2', '4', '3'], minor: ['♭3', '4', '5', '♭6', '♭7'] } as Record<'major' | 'minor', string[]>;
/** What a key borrows, the softest surprise first. */
const BORROWS = { major: ['4:m', '♭6:maj', '♭7:maj', '♭3:maj', '5:m', '1:m'], minor: ['4:maj', '♭2:maj', '1:maj', '2:m'] } as const;

interface Draft {
  chord: Chord;
  says: string;
  isFar?: boolean;
  /** Lower comes first, after the chords that hold more of the tune. */
  rank: number;
}

export function optionsFor(spot: Spot): Column[] {
  const { before, after, others, homes, tune, lead, isStart } = spot;
  const [key] = homes;
  const isClear = homes.length === 1;
  const blues = isBlues(key, others);
  const home = (k: Key) => homeChord(k, blues && k === key);
  const isHome = (c: Chord) => homes.some((k) => alike(c, home(k)));
  const main = (k: Key, degree: string) => chordAt(k, degree, blues && degree === '4' ? '7' : entriesIn(k.mode, 'main').find((e) => e.degree === degree)!.type);
  const pattern = !after && lead.length > 1 ? completes(key, lead, blues) : () => '';
  const taken: Chord[] = [];
  /** Not the chord next to it again, and nothing twice. */
  const isNew = (c: Chord) => !same(c, before) && !same(c, after) && !taken.some((t) => same(c, t));
  const put = (drafts: Draft[]): Draft[] => drafts.filter(({ chord: c }) => isNew(c) && taken.push(c));
  const isLess = (c: Chord) => !!before && c.type.id === 'maj' && kindOf(before) === 'dominant' && !up(before, c);

  /** What ties it to its neighbors, in two short sentences at most: the strongest tie if there is something to say first. */
  function ties(c: Chord, first = ''): { says: string; rank: number } {
    const a = before && from(before, c, isHome(c));
    const b = after && onto(c, after, isHome(after));
    const rank = Math.min(a?.rank ?? 9, b?.rank ?? 9);
    const all = [a, b].filter((t): t is Tie => !!t && !!t.says);
    const strong = all.filter((t) => t.rank < 4);
    const same = a && b && a.rank === 2 && b.rank === 2 && sharing(c, before!) === sharing(c, after!);
    if (same) return { says: `${first} Shares ${notes(sharing(c, before!))} with both.`.trim(), rank };
    const best = [...strong].sort((x, y) => x.rank - y.rank || (x === b ? -1 : 1));
    const words = first ? [first, ...best.slice(0, 1).map((t) => t.says)] : (strong.length ? strong : all.slice(0, 1)).map((t) => t.says);
    return { says: words.join(' '), rank };
  }

  /* home */
  const hasFlat7 = (k: Key) => others.some((c) => soundsOf(c).has((pitchOf(k.tonic) + 10) % 12));
  const atHome = !!before && isClear && alike(before, home(key));
  const color = (k: Key) => (k.mode === 'minor' ? 'Dark.' : hasFlat7(k) ? 'Bluesy.' : 'Bright.');
  /** Why this one could be home: what leads to it, or that the song started there. */
  function reason(c: Chord): string {
    const tie = before && from(before, c, true);
    if (tie && !tie.rank) return tie.says;
    if (!isStart && others[0] && alike(others[0], c)) return 'Back to the start.';
    if (tie && tie.rank === 1) return tie.says;
    const five = others.find((o) => o !== before && up(o, c) === 5 && canPull(o));
    return five ? `Your ${symbolOf(five)} leads here.` : (tie?.says ?? '');
  }
  const coming: Draft[] = homes.map((k, i) => {
    const c = home(k);
    const word = isClear ? 'Home.' : color(k);
    return { chord: c, says: pattern(c) || (after ? ties(c, word).says : `${word} ${reason(c)}`.trim()), rank: i };
  });
  const near = (degrees: readonly string[]): Draft[] => degrees.map((d, i) => { const c = main(key, d); return { chord: c, says: pattern(c) || ties(c, 'Almost home.').says, rank: 10 + i }; });
  const first = put(coming);
  if (isClear || first.length < 2) first.push(...put(near(atHome || first.length + (isClear ? 1 : 0) < 2 ? NEAR[key.mode] : NEAR[key.mode].slice(0, 1))));

  /* tension: what pulls to a chord that the song can go to */
  const pulls = (to: Chord): string => {
    if (same(to, after) || (after && alike(to, after))) return `Pulls to your ${symbolOf(after!)}.`;
    if (before && alike(to, before)) return `Pulls back to ${symbolOf(before)}.`;
    return isClear && isHome(to) ? 'Pulls home.' : `Pulls to ${symbolOf(to)}.`;
  };
  const toward: Draft[] = [];
  const aim = (c: Chord, to: Chord, rank: number) => toward.push({ chord: c, says: (c.type.id === 'maj' && pattern(c)) || pulls(to), rank });
  if (after && rests(after)) aim(chordOn((pitchOf(after.root) + 7) % 12, '7'), after, 0);
  if (isClear) aim(chordAt(key, '5', blues ? '7' : 'maj'), home(key), 1);
  else homes.forEach((k, i) => aim(chordAt(k, '5', '7'), home(k), 1 + i));
  const leads = entriesIn(key.mode, 'leads').filter((e) => e.type === '7');
  for (const e of leads) {
    const [c, to] = [entryChord(key, e), targetOf(key, e)!];
    const isStrong = !!before && from(before, c, false).rank < 2;
    if (!homes.some((k) => alike(to, home(k))) && !(after && alike(to, after))) aim(c, to, (isStrong ? 9 : 10) + TARGETS[key.mode].indexOf(e.target!) / 10);
  }
  if (isClear && !blues) aim(chordAt(key, '5', '7'), home(key), 20);
  if (after && rests(after)) {
    // C, C♯dim7, Dm: the bass climbs by half steps
    const c = chordOn((pitchOf(after.root) + 11) % 12, 'dim7');
    const climbs = !!before && up(before, c) === 1;
    toward.push({ chord: c, says: climbs ? `Climbs by half steps to your ${symbolOf(after)}.` : `Pulls up to your ${symbolOf(after)}.`, rank: climbs ? 2 : 15 });
  }
  const tense = put(toward.filter((d) => !isLess(d.chord)).sort((a, b) => a.rank - b.rank));

  /* surprises: what the key borrows, with a note that it doesn't have itself */
  const own = new Set(keyNotes(key).map(pitchOf));
  const homeName = isClear ? 'home' : symbolOf(home(key));
  const turned = (degree: string, c: Chord): string => {
    const usual = degree === '5' && key.mode === 'minor' ? null : entriesIn(key.mode, 'main').find((e) => e.degree === degree);
    if (!usual || usual.type === c.type.id || usual.type === 'dim') return '';
    const was = entryChord(key, usual);
    return [before, after].some((n) => n && alike(was, n)) ? '' : `${symbolOf(was)} turned ${isMinor(c) ? 'dark' : 'bright'}.`;
  };
  const strange: Draft[] = BORROWS[key.mode].map((pair, i) => {
    const [degree, type] = pair.split(':');
    const c = entryChord(key, { degree, type, group: 'borrowed' });
    const was = turned(degree, c);
    const soft = degree === '4' && key.mode === 'major' && !after ? `Leads softly ${isClear ? 'home' : `to ${homeName}`}.` : '';
    const plain = degree === '♭2' ? `A half step above ${homeName}.` : `Borrowed from ${keyName(parallelOf(key))}.`;
    const tie = ties(c, was);
    const says = was ? (soft ? `${was} ${soft}` : tie.says) : tie.rank < 4 ? `${tie.says}${soft && ` ${soft}`}` : `${plain} ${soft}`;
    return { chord: c, says: pattern(c) || says.trim(), rank: (tie.rank < 2 ? 0 : 10) + i };
  });
  if (key.mode === 'major') {
    const c = chordAt(key, '♭2', 'maj');
    const on = after && onto(c, after, isHome(after));
    strange.push({ chord: c, says: `A half step above ${homeName}.${on && on.rank < 3 ? ` ${on.says}` : ''}`, rank: 30 });
  }
  if (after && rests(after)) {
    const c = chordOn((pitchOf(after.root) + 1) % 12, '7');
    strange.push({ chord: c, says: `Falls a half step to your ${symbolOf(after)}.`, rank: 5 });
  }
  const odd = put(strange.filter(({ chord: c }) => c.notes.some((n) => !own.has(pitchOf(n)))));

  /* all else that the key has */
  const moving: Draft[] = [];
  homes.forEach((k) => {
    for (const d of [...AWAY[k.mode], ...NEAR[k.mode]]) {
      const c = main(k, d);
      if (homes.some((h) => up(home(h), c) === 7 && isBright(c))) continue;
      const tie = ties(c);
      const isFar = c.notes.some((x) => !own.has(pitchOf(x)));
      moving.push({ chord: c, says: pattern(c) || tie.says || `Part of ${keyName(k)}.`, rank: 10 * Number(isFar) + tie.rank, isFar });
    }
  });
  const on = put(moving);

  const finish = (drafts: Draft[]): Option[] =>
    drafts
      .map((d) => ({ ...d, held: tune.filter((p) => d.chord.notes.some((n) => pitchOf(n) === p)) }))
      .sort((a, b) => b.held.length - a.held.length || Number(/^(Completes|Continues|Starts)/.test(b.says)) - Number(/^(Completes|Continues|Starts)/.test(a.says)) || a.rank - b.rank)
      .map(({ chord: c, says, held, isFar }) => ({ chord: nameIn(key, c, after), says, held, isFar: !!isFar && !held.length }))
      .sort((a, b) => Number(a.isFar) - Number(b.isFar));
  const names: [string, string][] = isStart
    ? [['At home', 'it feels settled'], ['On the move', 'it feels open'], ['With tension', 'it wants an answer'], ['With a surprise', 'an unexpected note']]
    : [atHome ? ['Stay near home', 'it still feels like home'] : ['Come home', 'it can rest there'], ['Keep moving', 'it stays open'], ['Build tension', 'it wants an answer'], ['Surprise', 'an unexpected note']];
  return [first, on, tense, odd].map((drafts, i) => ({ title: names[i][0], feels: names[i][1], options: finish(drafts) }));
}

/* ---------- a tune without any chord yet ---------- */

const COLORS: [title: string, feels: string, kinds: string[]][] = [
  ['Bright', 'major chords', ['maj']],
  ['Dark', 'minor chords', ['m']],
  ['Tense', 'they want an answer', ['7', 'dim']],
  ['Soft', 'maj7, m7, add9 and sus', ['maj7', 'm7', 'add9', 'sus4', 'sus2']],
];
const MOST = 6;
/** Every chord that holds the notes, by how it sounds. Those made of the tune's own scale come first, once there is enough of it. */
export function holding(tune: readonly number[], homes: readonly Key[]): Column[] {
  const scales = homes.map((k) => new Set(keyNotes(k).map(pitchOf)));
  return COLORS.map(([title, feels, kinds]) => {
    const found = kinds.flatMap((id, k) =>
      Array.from({ length: 12 }, (_, p) => {
        const plain = chordOn(p, id);
        const c = homes.length ? nameIn(homes[0], plain) : plain;
        const held = tune.filter((t) => c.notes.some((n) => pitchOf(n) === t));
        const places = held.map((t) => c.notes.findIndex((n) => pitchOf(n) === t));
        const fits = !scales.length || scales.some((s) => c.notes.every((n) => s.has(pitchOf(n))));
        return { chord: c, held, fits, rank: places.reduce((a, b) => a + b, 0) / (places.length || 1) + k * 0.1, places };
      }),
    );
    const options = found
      .filter((f) => f.held.length)
      .sort((a, b) => b.held.length - a.held.length || Number(b.fits) - Number(a.fits) || a.rank - b.rank)
      .slice(0, MOST)
      .map(({ chord: c, held, places }) => {
        const roles = places.map((at, i) => `${c.notes[at]} ${i ? '' : 'is '}its ${c.type.formula[at] === '1' ? 'root' : c.type.formula[at]}`);
        return { chord: c, held, isFar: false, says: held.length > 3 ? `Holds ${NUMBERS[held.length]} of them.` : `${roles.length > 1 ? `${roles.slice(0, -1).join(', ')}, ${roles[roles.length - 1]}` : roles[0]}.` };
      });
    return { title, feels, options };
  });
}
