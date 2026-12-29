/**
 * Names the chord in a handful of notes. Most sets of notes have more than one
 * right name, so every name that fits is given a cost, and the cheapest comes
 * first. The costs are judgment calls: the tests hold them to what guitarists
 * call these chords.
 */
import { OPEN_STRINGS, type PitchClass } from '../theory';
import { chordOn, CHORD_TYPES, degreeOf, nameOf, overBass, type Chord, type ChordType } from './chords';
import { noteAt, plainly, rootNames, semitonesOf, type Degree, type NoteName } from './notes';
import type { Frets } from './shapes';

export interface Guess {
  chord: Chord;
  /** The lowest note, when it isn't the root: the E of C/E. */
  bass: NoteName | null;
  /** The bass is under the chord and not part of it, as in F/G. */
  outside: boolean;
  /** "Am7", "C/E". */
  symbol: string;
  name: string;
  /** Degrees of the chord that nobody plays. */
  missing: Degree[];
  /** Lower is likelier. For sorting only. */
  cost: number;
}

/** What it costs to leave a note out, use another bass than the root, and so on, next to a type's own rarity. */
const COST = { noFifth: 1.2, noFifthSixth: 2.5, noFifthSus: 2.5, noExtension: 0.3, noThird: 2, noRoot: 6, bassInTriad: 2, bassSeventh: 2.4, bassExtension: 3, bassSus: 0.7, bassOutside: 3.6 };
/** The same chord with its own 7 as the only low note, as in Am/G, is far more common than other notes in the bass. */
const BASS_WALKS_DOWN = 2;
/** Names much less likely than the best one only get in the way. */
const FAR = 5;
/** Beyond this, a name says less than the notes do. */
const TOO_FAR = 9;
export const MOST_GUESSES = 6;

/** Chords that stay recognizable without a 3, by their 7. They are written "C7 (no 3)". */
const WITHOUT_THIRD = new Set(['7', 'maj7']);
/** Chords that people write over a foreign bass. */
const OVER_BASS = new Set(['maj', 'm', '7', 'maj7', 'm7']);

function costOfMissing(t: ChordType, d: Degree): number {
  if (d === '1') return COST.noRoot;
  if (d === '3' && WITHOUT_THIRD.has(t.id)) return COST.noThird;
  if (!t.optional.includes(d)) return Infinity;
  if (d === '3') return COST.noThird;
  // C E A is A minor over C before it is a C6 without its fifth
  if (d === '5') return t.formula.includes('4') ? COST.noFifthSus : t.formula.includes('6') ? COST.noFifthSixth : COST.noFifth;
  return COST.noExtension;
}
const costOfBass = (t: ChordType, d: Degree): number =>
  (/^[♭♯]?[35]$/.test(d) ? COST.bassInTriad : /7$/.test(d) ? COST.bassSeventh : COST.bassExtension) + (t.family === 'suspended' ? COST.bassSus : 0);

const uniq = <T>(list: T[]): T[] => [...new Set(list)];

/** Chord names for these pitches, likeliest first. `midis` in any order. */
export function identify(midis: readonly number[]): Guess[] {
  const low = Math.min(...midis);
  const bass: PitchClass = low % 12;
  const all = uniq(midis.map((m) => m % 12));
  /** Without the lowest note, unless a higher string plays it as well. */
  const upper = uniq(midis.filter((m) => m !== low).map((m) => m % 12));
  if (all.length < 2) return [];
  const guesses: Guess[] = [];

  const add = (c: Chord, cost: number, outside: boolean, missing: Degree[]) => {
    const degree = degreeOf(c, bass);
    const atRoot = degree === '1';
    // a bass outside the chord is spelled by its distance from the root, with the simplest sign
    const note = atRoot ? null : degree ? plainly(noteAt(c.root, degree)) : spellOutside(c, bass);
    guesses.push({ chord: c, bass: note, outside, symbol: overBass(c, note), name: nameOf(c) + (note ? ` over ${note}` : ''), missing, cost });
  };

  for (const t of CHORD_TYPES)
    for (let root = 0; root < 12; root++) {
      const tones = t.formula.map((d) => (root + semitonesOf(d)) % 12);
      const missing = t.formula.filter((_, i) => !all.includes(tones[i]));
      const holds = (set: PitchClass[]) => set.every((p) => tones.includes(p));

      // without its root, a chord needs three notes to be recognized at all
      if (holds(all) && !(missing.includes('1') && all.length < 3)) {
        // with neither a 3 nor a 5, a 7 could belong to anything
        if (WITHOUT_THIRD.has(t.id) && missing.includes('3') && missing.length > 1) continue;
        const cost = t.rarity + missing.reduce((sum, d) => sum + costOfMissing(t, d), 0);
        const at = tones.indexOf(bass);
        const bassCost = at ? costOfBass(t, t.formula[at]) : 0;
        if (cost < Infinity) add(chordOn(root, t), cost + bassCost, false, missing);
      } else if (!tones.includes(bass) && OVER_BASS.has(t.id) && holds(upper) && tones.every((p) => upper.includes(p))) {
        const below = (bass - root + 12) % 12;
        const isTriad = t.id === 'maj' || t.id === 'm';
        add(chordOn(root, t), t.rarity + (isTriad && below > 9 ? BASS_WALKS_DOWN : COST.bassOutside), true, []);
      }
    }

  // C/D already says what Cadd9/D says, and Am/G what Am7/G says. Only a sixth is known by its own name: Am7 is C6, more than it is C/A
  const inside = (g: Guess) => (g.bass && !g.outside ? degreeOf(g.chord, bass)! : '1');
  const isSixth = (g: Guess) => inside(g) === '6' && /^m?6$/.test(g.chord.type.id);
  const alike = (g: Guess, test: (o: Guess) => boolean) => guesses.some((o) => o.chord.root === g.chord.root && test(o));
  const said = (g: Guess) => (g.outside ? alike(g, isSixth) : !isSixth(g) && !/^[♭♯]*[135]$/.test(inside(g)) && alike(g, (o) => o.outside));
  const best = Math.min(...guesses.map((g) => g.cost));
  return guesses
    .filter((g) => !said(g) && g.cost <= Math.min(best + FAR, TOO_FAR))
    .sort((a, b) => a.cost - b.cost)
    .slice(0, MOST_GUESSES);
}

function spellOutside(c: Chord, pitch: PitchClass): NoteName {
  // the letters that the chord leaves free, then the plainer sign
  const used = new Set(c.notes.map((n) => n[0]));
  const names = [...rootNames(pitch)].sort((a, b) => Number(used.has(a[0])) - Number(used.has(b[0])) || a.length - b.length);
  return names[0];
}

export const midisOf = (frets: Frets): number[] => frets.flatMap((f, s) => (f == null ? [] : [OPEN_STRINGS[s] + f]));
