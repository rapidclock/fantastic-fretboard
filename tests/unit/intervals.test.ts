import { describe, expect, it } from 'vitest';
import { bracketsFrom, brief, pairsIn, tonesOf, upTo } from '../../src/lib/chord-lookup/brackets';
import { soundOf } from '../../src/lib/chord-lookup/places';
import { chord, CHORD_TYPES, chordOn, over, symbolOf, type Chord } from '../../src/lib/harmony/chords';
import { betweenNotes, degreeOf, interval, isEveryday, noteAbove, soundsLike, tintAt, tintOf, turned, TWELVE, upFrom, withArticle, type Interval } from '../../src/lib/harmony/intervals';
import { intervalFromHash, intervalHash, mapFromHash, mapHash, pairHash } from '../../src/lib/harmony/links';
import { bestRoot, noteAt, pitchOf, rootNames, semitonesOf } from '../../src/lib/harmony/notes';
import { SCALES, scaleOf } from '../../src/lib/harmony/scales';
import { shapesFor, type Frets } from '../../src/lib/harmony/shapes';
import { timesOf } from '../../src/lib/intervals/cards';
import { IN_CHORD, LEVELS, levelOf, MEET, PRESETS, roughnessOf, TUNES } from '../../src/lib/intervals/facts';
import { drawShape, drawString, drawSwap, drawWider, fretsUp, pairsOf, SHAPE_FRET, skipsFor } from '../../src/lib/intervals/figures';
import { lowOf, pairFrom, pairOn, stringsFor, type Spot } from '../../src/lib/intervals/hear';
import { measure } from '../../src/lib/intervals/measure';
import { inTheory, nameCard, NAMES } from '../../src/lib/intervals/names';
import { STEP_NAMES, stepsOf } from '../../src/lib/patterns/steps';
import { midiAt } from '../../src/lib/theory';

// Everything is worked out a second way here, from letters and half steps alone.
const LETTERS = 'CDEFGAB';
const HALF = [0, 2, 4, 5, 7, 9, 11];
const SIGN: Record<string, number> = { '♯': 1, '♭': -1, '𝄪': 2 };
const signs = (text: string) => [...text].reduce((sum, c) => sum + (SIGN[c] ?? 0), 0);
interface Place { letter: number; half: number }
const noteOf = (name: string): Place => ({ letter: LETTERS.indexOf(name[0]), half: HALF[LETTERS.indexOf(name[0])] + signs(name) });
const stepOf = (degree: string): Place => {
  const number = Number(degree.replace(/\D/g, '')) - 1;
  return { letter: number, half: HALF[number % 7] + 12 * Math.floor(number / 7) + signs(degree) };
};
/** "m3", from the letters and the half steps between two places. */
function shortName(a: Place, b: Place, octaves = 0): string {
  let [letters, half] = [b.letter - a.letter, b.half - a.half];
  if (letters < 0) [letters, half] = [letters + 7, half + 12];
  [letters, half] = [letters + 7 * octaves, half + 12 * octaves];
  const off = half - HALF[letters % 7] - 12 * Math.floor(letters / 7);
  const isPerfect = [0, 3, 4].includes(letters % 7);
  const flat = isPerfect ? ['P', 'd', 'dd', 'ddd'] : ['M', 'm', 'd', 'dd', 'ddd'];
  return (off > 0 ? 'A'.repeat(off) : flat[-off]) + (letters + 1);
}
const NOTES = [...LETTERS].flatMap((l) => ['♭', '', '♯'].map((s) => l + s));
const ROOTS = Array.from({ length: 12 }, (_, pitch) => rootNames(pitch)).flat();
const pitches = (spots: readonly Spot[]) => spots.map((s) => midiAt(...s));

describe('names', () => {
  it('names the way up between any two notes, and finds the note again', () => {
    for (const from of NOTES)
      for (const to of NOTES) {
        const n = betweenNotes(from, to);
        // B♯ up to C♭ goes down in half steps, so it is taken an octave higher
        const [a, b] = [noteOf(from), noteOf(to)];
        const isBelow = (b.letter < a.letter ? b.half + 12 : b.half) < a.half;
        expect(n.short, `${from} to ${to}`).toBe(shortName(a, b, isBelow ? 1 : 0));
        expect(noteAbove(from, n), `${n.name} above ${from}`).toBe(to);
      }
  });

  it('knows both names of every sound', () => {
    const shorts = (octave: number) => NAMES[octave].map((two) => two.map((n) => n.short).join(' '));
    expect(shorts(0)).toEqual(['P1 d2', 'm2 A1', 'M2 d3', 'm3 A2', 'M3 d4', 'P4 A3', 'A4 d5', 'P5 d6', 'm6 A5', 'M6 d7', 'm7 A6', 'M7 d8', 'P8 A7']);
    expect(shorts(1)).toEqual(['P8 d9', 'm9 A8', 'M9 d10', 'm10 A9', 'M10 d11', 'P11 A10', 'A11 d12', 'P12 d13', 'm13 A12', 'M13 d14', 'm14 A13', 'M14 d15', 'P15 A14']);
    expect([interval(1, 0), interval(8, 12), interval(15, 24), interval(5, 7), interval(8, 11), interval(15, 23)].map((n) => n!.name)).toEqual(['unison', 'octave', 'double octave', 'perfect 5th', 'diminished octave', 'diminished 15th']);
    NAMES.forEach((all, octave) => all.forEach((two, step) => two.forEach((n) => {
      expect(n.semis).toBe(step + 12 * octave);
      expect(shortName({ letter: 0, half: 0 }, stepOf(degreeOf(n))), n.name).toBe(n.short);
      expect(semitonesOf(degreeOf(n))).toBe(n.semis);
    })));
    expect(NAMES[0].map((two) => two.filter(isEveryday).length)).toEqual([1, 1, 1, 1, 1, 1, 2, 1, 1, 1, 1, 1, 1]);
    // of all pairs of notes, only the usual ones have an everyday name: F♭ up to A♯ sounds like a tritone, but nobody calls it a doubly augmented 3rd
    const usual = new Set(NOTES.flatMap((from) => NOTES.map((to) => betweenNotes(from, to))).filter(isEveryday).map((n) => n.short));
    expect([...usual].sort()).toEqual(['A4', 'M2', 'M3', 'M6', 'M7', 'P1', 'P4', 'P5', 'd5', 'm2', 'm3', 'm6', 'm7']);
    expect([['F♭', 'A♯'], ['A♯', 'F♭']].map(([from, to]) => betweenNotes(from, to)).map((n) => `${n.name}, like ${withArticle(soundsLike(n)!.name)}`)).toEqual(['doubly augmented 3rd, like an augmented 4th', 'doubly diminished 6th, like an augmented 4th']);
    expect(['augmented 4th', 'octave', 'unison', '11th', '8th', 'perfect 5th', 'minor 7th'].map(withArticle)).toEqual(['an augmented 4th', 'an octave', 'a unison', 'an 11th', 'an 8th', 'a perfect 5th', 'a minor 7th']);
  });

  it('turns an interval around: the numbers make 9 and the half steps 12', () => {
    const swapped: Record<string, string> = { P: 'P', M: 'm', m: 'M', A: 'd', d: 'A' };
    for (const n of NAMES[0].flat()) {
      if (n.semis > 12 || (n.number === 8 && n.semis < 12) || n.short === 'A7') continue;
      expect(turned(n).short, n.name).toBe(swapped[n.short[0]] + (9 - n.number));
      expect(turned(n).semis).toBe(12 - n.semis);
    }
    expect(NAMES[0].flat().every((n) => turned(n))).toBe(true); // also those of the last two columns
  });

  it('knows the everyday interval with the same sound, as wide', () => {
    const like = (number: number, semis: number) => soundsLike(interval(number, semis)!)?.short ?? null;
    expect([like(6, 10), like(5, 8), like(2, 3), like(9, 15), like(7, 12), like(7, 9), like(1, 1)]).toEqual(['m7', 'm6', 'm3', 'm10', 'P8', 'M6', 'm2']);
    expect([like(4, 6), like(5, 6), like(3, 4), like(12, 18)]).toEqual([null, null, null, null]);
  });

  it('gives every sound the color of its everyday name, and the tritone that of its number', () => {
    expect(TWELVE.map((names) => names.map(tintAt).join(' and '))).toEqual(['i1', 'i2 alt', 'i2', 'i3 alt', 'i3', 'i4', 'i4 alt and i5 alt', 'i5', 'i6 alt', 'i6', 'i7 alt', 'i7']);
    expect(['♯5', '♯9', '♭♭7', '♯11', '♭13', '13', '♭9'].map(tintAt)).toEqual(['i6 alt', 'i3 alt', 'i6', 'i4 alt', 'i6 alt', 'i6', 'i2 alt']);
    for (const n of NAMES.flat(2)) expect(tintOf(n).replace(' alt', '')).toMatch(/^i[1-7]$/);
  });

  it('works out every card for every root', () => {
    for (const root of ROOTS)
      for (const n of NAMES.flat(2)) {
        const to = noteAbove(root, n, 3)!;
        expect(shortName(noteOf(root), noteOf(to), 3).replace(/\d+/, ''), `${n.name} above ${root}`).toBe(n.short.replace(/\d+/, ''));
        const card = nameCard(n, root, to);
        expect(card).not.toMatch(/undefined|null|NaN/);
        expect(card).toContain(`<b>${n.semis}</b>${n.quality}</span>`);
        // one box for each letter
        expect(card.match(/<div class="letters.*?<\/div>/)![0].match(/<span(?! class="one")/g), n.name).toHaveLength(n.number === 1 && to !== root ? 2 : n.number);
      }
  });
});

describe('examples', () => {
  it('are the intervals they stand for', () => {
    const steps = 'm2 3 4, m2 7 1, A1 ♭3 3, M2 1 2, m3 1 ♭3, A2 ♭6 7, M3 1 3, d4 7 ♭3, A4 4 7, A4 1 ♯4, d5 1 ♭5, d5 3 ♭7, P5 1 5, m6 3 1, m6 1 ♭6, A5 1 ♯5, M6 1 6, d7 1 ♭♭7, m7 1 ♭7, A6 ♭6 ♯4, M7 1 7, m9 1 ♭9, M9 1 9, A9 1 ♯9, P11 1 11, A11 1 ♯11, M13 1 13';
    for (const line of steps.split(', ')) {
      const [short, from, to] = line.split(' ');
      expect(shortName(stepOf(from), stepOf(to)), line).toBe(short);
      for (const degree of [from, to]) if (degree !== '1') expect(MEET[short], line).toContain(degree);
    }
    const notes = 'd2 G♯ A♭, d3 F♯ A♭, A3 A♭ C♯, d6 C♯ A♭, d8 C♯ C 1, A7 A♭ G♯';
    for (const line of notes.split(', ')) {
      const [short, from, to, octave] = line.split(' ');
      expect(shortName(noteOf(from), noteOf(to), Number(octave ?? 0)), line).toBe(short);
      expect(MEET[short], line).toMatch(new RegExp(`${from} (and|up to) ${to}`));
    }
    // the open strings, and the root at fret 5
    expect([1, 2, 3, 4, 5].map((s) => midiAt(s, 0) - midiAt(s - 1, 0))).toEqual([5, 5, 5, 4, 5]);
    expect([midiAt(0, 5) - midiAt(1, 0), midiAt(0, 12) - midiAt(0, 0), midiAt(5, 0) - midiAt(0, 0)]).toEqual([0, 12, 24]);
    const known = NAMES.flat(2).map((n) => n.short);
    for (const short of Object.keys(MEET)) expect(known).toContain(short);
  });

  it('have a tune for every interval within an octave, with two marked syllables', () => {
    expect(Object.keys(TUNES).map(Number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    for (const [semis, { words }] of Object.entries(TUNES)) {
      const marked = [...words.matchAll(/\[(.+?)\]/g)].map((m) => m[1]);
      expect(marked, words).toHaveLength(2);
      if (/\d/.test(words)) expect(semitonesOf(marked[1]) - semitonesOf(marked[0]), words).toBe(Number(semis));
    }
  });

  it('say which ones are extensions', () => {
    IN_CHORD.forEach((says, step) => {
      const extensions = [...says.matchAll(/<b>(.+?)<\/b>/g)].map((m) => m[1]);
      for (const degree of extensions) expect(semitonesOf(degree), says).toBe(step + 12);
      for (const [, degree] of says.matchAll(/just the ([♭♯]?\d)/g)) expect(semitonesOf(degree), says).toBe(step);
    });
    expect(IN_CHORD.flatMap((says) => [...says.matchAll(/<b>(.+?)<\/b>/g)].map((m) => m[1]))).toEqual(['♭9', '9', '♯9', '11', '♯11', '♭13', '13']);
  });

  it('choose the right notes on the Interval Map', () => {
    for (const [name, shown] of PRESETS) if (/^1/.test(name)) expect(shown, name).toEqual(name.split(' ').map(semitonesOf));
  });
});

describe('from consonant to dissonant', () => {
  it('has every sound once', () => {
    expect(LEVELS.flatMap((l) => l.steps).sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect([0, 3, 6, 12, 13, 17, 18, 24].map((semis) => levelOf(semis).name)).toEqual(['Open consonance', 'Soft consonance', 'Neutral or restless', 'Open consonance', 'Sharp dissonance', 'Depends on the bass', 'Neutral or restless', 'Open consonance']);
  });

  it('knows how rough each one is, also past the octave', () => {
    const order = LEVELS.flatMap((l) => l.steps).map(roughnessOf);
    expect([order[0], order.at(-1)]).toEqual([0, 1]);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect([13, 21, 24].map(roughnessOf)).toEqual([1, 9, 12].map(roughnessOf));
  });

  it('adds what theory says about augmented and diminished ones', () => {
    const named = [[4, 6], [5, 6], [5, 8], [7, 9], [9, 15], [4, 5], [6, 9], [9, 13], [1, 1], [8, 11]].map(([number, semis]) => interval(number, semis)!);
    expect(named.filter((n) => inTheory(n)).map((n) => n.short)).toEqual(['A4', 'd5', 'A5', 'd7', 'A9']);
  });

  it('plays the notes that the examples show', () => {
    const named: Record<string, string> = { '3rd': 'M3', '4th': 'P4', '5th': 'P5', '6th': 'm6', tritone: 'A4' };
    for (const level of LEVELS)
      for (const example of level.cases) {
        for (const { notes, from, to, name } of example.rows) {
          for (const [degree, semis] of notes) expect((semis - semitonesOf(degree)) % 12 + 0, `${example.title} ${degree}`).toBe(0);
          expect(notes.every(([, semis], i) => !i || semis > notes[i - 1][1]), example.title).toBe(true); // from low to high
          if (!name) continue;
          const [a, b] = [notes[from], notes[to]];
          const n = interval(((Number(b[0].replace(/\D/g, '')) - Number(a[0].replace(/\D/g, '')) + 7) % 7) + 1, b[1] - a[1])!;
          expect(named[name] ?? name, example.title).toBe(named[name] ? n.short : n.name);
        }
        for (const root of ROOTS)
          for (const { notes } of example.rows) {
            const wanted = notes.map(([, semis]) => lowOf(root) + semis);
            const spots = stringsFor(wanted);
            expect(pitches(spots), `${example.title} in ${root}`).toEqual(wanted);
            expect(new Set(spots.map(([string]) => string)).size).toBe(spots.length);
            const frets = spots.map(([, fret]) => fret);
            expect(Math.max(...frets)).toBeLessThanOrEqual(12);
          }
      }
  });

  it('shows the tense 4th note by note, then the chord it leads to', () => {
    const [tense, stable] = LEVELS[1].cases;
    expect(timesOf(tense).map((t) => t.at)).toEqual([0, 450, 900, 2300, 2330, 2360]);
    expect(timesOf(tense).map((t) => t.row)).toEqual([0, 0, 0, 1, 1, 1]);
    expect(timesOf(stable).map((t) => t.at)).toEqual([0, 450, 900, 1350]);
  });

  it('fills in the notes of the chosen root', () => {
    for (const root of ROOTS) for (const { cases } of LEVELS) for (const { words } of cases) for (const [, degree] of words.matchAll(/\{(.+?)\}/g)) expect(shortName(noteOf(root), noteOf(noteAt(root, degree)), 2).replace(/\d+/, '')).toBe(shortName(stepOf('1'), stepOf(degree)).replace(/\d+/, ''));
  });
});

describe('what is heard', () => {
  it('is always the right two notes, on two strings', () => {
    for (const root of ROOTS)
      for (let semis = 0; semis <= 24; semis++)
        for (const spots of [pairFrom(root, semis, semis > 12), pairFrom(root, semis), ...(semis <= 12 ? [pairOn(lowOf(root), semis), pairOn(lowOf(root) + semis, 12 - semis)] : [])]) {
          const [low, high] = pitches(spots);
          expect(spots[0][0], `${root} ${semis}`).not.toBe(spots[1][0]);
          for (const [, fret] of spots) expect(fret >= 0 && fret <= 12).toBe(true);
          expect([semis, 12 - semis]).toContain(high - low);
        }
    for (const root of ROOTS) expect(pitches(pairFrom(root, 7))[0] % 12).toBe(pitchOf(root));
  });

  it('has shapes that are the interval on every pair of strings, within reach', () => {
    for (let semis = 0; semis <= 24; semis++) {
      const skips = skipsFor(semis);
      expect(skips.length, `${semis} half steps`).toBeGreaterThan(0);
      for (const skip of skips)
        for (const s of pairsOf(skip)) {
          const up = fretsUp(semis, s, skip);
          expect(midiAt(s + skip, SHAPE_FRET + up) - midiAt(s, SHAPE_FRET)).toBe(semis);
          expect(Math.abs(up)).toBeLessThanOrEqual(5);
        }
    }
  });
});

describe('the drawings', () => {
  it('point the arrow of the octave the way its line comes down, with its head on the end', () => {
    for (const width of [284, 320, 393, 560, 693, 742, 1000])
      for (const step of [0, 3, 6, 12]) {
        const { inner } = drawSwap('a', width, 'C', step);
        const numbers = (name: string) => inner.match(new RegExp(`class="${name}"[^>]* d="([^"]+)"`))![1].match(/-?[\d.]+/g)!.map(Number);
        const [, , , , nearX, nearY, endX, endY] = numbers('lift');
        const [tipX, tipY, ax, ay, bx, by] = numbers('lift-end');
        const [baseX, baseY] = [(ax + bx) / 2, (ay + by) / 2];
        const angle = (x: number, y: number) => (Math.atan2(y, x) * 180) / Math.PI;
        const where = `${step} at ${width}`;
        expect(Math.abs(angle(endX - nearX, endY - nearY) - angle(tipX - baseX, tipY - baseY)), where).toBeLessThan(1.5);
        // the end of the line is inside the head
        const long = Math.hypot(tipX - baseX, tipY - baseY);
        const along = ((endX - baseX) * (tipX - baseX) + (endY - baseY) * (tipY - baseY)) / long;
        expect(along, where).toBeGreaterThan(2);
        expect(along, where).toBeLessThan(long - 2);
        expect(Math.hypot(endX - baseX, endY - baseY) - along, where).toBeLessThan(0.3);
        // and so is the last of its dots, which are 2 long and 9 apart
        expect((Number(inner.match(/pathLength="(\d+)"/)![1]) - 2) % 9, where).toBe(0);
      }
  });

  it('have every number they need, at any width', () => {
    for (const width of [300, 357, 560, 800, 1300])
      for (const root of ['C', 'F♯', 'A♭'])
        for (const wide of [0, 1] as const)
          for (let step = 0; step <= 12; step++) {
            const all = [drawString('a', width, root, wide), drawSwap('b', width, root, step), drawWider('c', width, root, step), ...skipsFor(step + 12 * wide).map((skip) => drawShape('d', width / 4, width < 500, wide, step, 0, skip))];
            for (const { inner, height } of all) {
              expect(inner).not.toMatch(/NaN|undefined|null|Infinity/);
              expect(height).toBeGreaterThan(0);
            }
          }
  });
});

describe('the Interval Map', () => {
  const spots = [0, 1, 2, 3, 4, 5].flatMap((s) => Array.from({ length: 13 }, (_, f): Spot => [s, f]));
  it('measures any two spots of the neck in every key', () => {
    for (const root of ['C', 'F♯', 'G♭', 'A♭', 'B', null])
      for (const one of spots.filter(([, f]) => f < 5))
        for (const two of spots) {
          const m = measure(root, root ? pitchOf(root) : 9, one, two);
          expect(m.up).toBe(Math.abs(midiAt(...two) - midiAt(...one)));
          if (!root || !m.simple || !(m.up % 12)) continue;
          const [low, high] = midiAt(...one) <= midiAt(...two) ? [one, two] : [two, one];
          const [a, b] = [low, high].map((s) => noteOf(m.as.get(s)!));
          expect(shortName(a, b, a.letter === b.letter && b.half < a.half ? 1 : 0), `${root}: ${m.as.get(low)} to ${m.as.get(high)}`).toBe(m.simple.short);
        }
  });
  it('gives the tritone the name that makes the plainer interval', () => {
    // in A, from the open B string up to its fret 4
    const m = measure('A', 9, [4, 0], [4, 4]);
    expect([m.name, ...m.as.values()]).toEqual(['major 3rd', 'B', 'D♯']);
    expect(measure('A', 9, [1, 0], [2, 1])).toMatchObject({ name: 'tritone', simple: null, up: 6 });
    expect(measure('A', 9, [0, 5], [5, 5])).toMatchObject({ name: '2 octaves', up: 24 });
    expect(measure('A', 9, [0, 5], [4, 1])).toMatchObject({ name: 'minor 10th', parts: 'an octave and a minor 3rd', up: 15 });
    expect(upFrom('2', '♭2')!.short).toBe('d8');
  });
});

describe('the brackets of a chord', () => {
  it('name the interval between any two notes of every chord, over every bass', () => {
    let count = 0;
    for (const type of CHORD_TYPES)
      for (let root = 0; root < 12; root++)
        for (let bass = 0; bass < 12; bass++) {
          const tones = tonesOf(over(chordOn(root, type.id), bass), []);
          tones.forEach((a, i) => tones.slice(i + 1).forEach((b) => {
            const [low, high] = b.apart ? [b, a] : [a, b];
            const n = upTo(low, high);
            const kind = shortName(noteOf(low.note), noteOf(high.note), 2).replace(/\d+/, '');
            expect(n.short.replace(/\d+/, ''), `${low.note} up to ${high.note}`).toBe(kind);
            expect(n.semis % 12).toBe((pitchOf(high.note) - pitchOf(low.note) + 12) % 12);
            if (!b.apart) expect(n.semis).toBe(semitonesOf(high.degree) - semitonesOf(low.degree));
            count++;
          }));
        }
    expect(count).toBeGreaterThan(20000);
  });

  it('go from one note to each of the others, once', () => {
    for (const type of CHORD_TYPES)
      for (const bass of [0, 1, 4]) {
        const tones = tonesOf(over(chordOn(0, type.id), bass), []);
        for (const hasRoof of [true, false])
          tones.forEach((_, from) => {
            const all = bracketsFrom(from, tones, hasRoof);
            expect(all.map((x) => (x.a === from ? x.b : x.a)).sort((x, y) => x - y)).toEqual(tones.map((_, i) => i).filter((i) => i !== from));
            expect(all.every((x) => x.a < x.b && (x.a === from || x.b === from))).toBe(true);
            if (!hasRoof) expect(all.some((x) => x.above)).toBe(false);
          });
      }
  });

  /** Plays a bracket: the frets of its two notes, low one first. */
  const heard = (c: Chord, frets: Frets, from: string, to: string) => {
    const tones = tonesOf(c, []);
    const at = (degree: string) => tones.findIndex((t) => t.degree === degree);
    return pairsIn(tones, frets)(at(from), at(to)).map((spot) => spot.join('-')).join(' ');
  };

  it('start all intervals from one note at the same pitch, in every shape of every chord over every bass', () => {
    let count = 0;
    let own = 0;
    let shapes = 0;
    let distant = 0;
    for (const type of CHORD_TYPES)
      for (let root = 0; root < 12; root++)
        for (let bass = 0; bass < 12; bass++) {
          const c = over(chordOn(root, type.id), bass);
          for (const { frets, missing } of shapesFor(c)) {
            const tones = tonesOf(c, missing);
            const pairs = pairsIn(tones, frets);
            const says = `${symbolOf(c)} ${frets.map((f) => f ?? 'x').join(' ')}`;
            const isIn = ([s, f]: Spot) => frets[s] === f;
            const mine = new Map<number, string>();
            tones.forEach((a, from) => {
              const places = new Set<string>();
              tones.forEach((b, to) => {
                if (to === from) return;
                const [low, high] = pairs(from, to);
                const [bottom, top] = b.apart || (!a.apart && to < from) ? [b, a] : [a, b];
                if (midiAt(...high) - midiAt(...low) !== upTo(bottom, top).semis || midiAt(...low) % 12 !== pitchOf(bottom.note) || low[1] < 0 || high[1] < 0) expect.fail(`${says}: ${bottom.note} up to ${top.note} is played at ${low} and ${high}`);
                // a note of the shape is used where it is
                for (const spot of [low, high]) if (!isIn(spot) && frets.some((f, s) => f != null && midiAt(s, f) === midiAt(...spot))) expect.fail(`${says}: the shape has the note of ${spot} elsewhere`);
                places.add((bottom === a ? low : high).join('-'));
                // both must ring, so they never sound on one string if there is another for one of them
                const [one, two] = soundOf([low, high], bottom === a ? 0 : 1);
                if (midiAt(...one) !== midiAt(...low) || midiAt(...two) !== midiAt(...high) || (one[0] === two[0] && midiAt(...high) >= midiAt(1, 0) && midiAt(...low) <= midiAt(4, 19))) expect.fail(`${says}: ${low} and ${high} sound at ${one} and ${two}`);
                // beside the bass from outside, each note has one place whichever note the interval starts from
                if (!a.apart && !b.apart) for (const [i, spot] of [[Math.min(from, to), low], [Math.max(from, to), high]] as const) {
                  if ((mine.get(i) ?? spot.join('-')) !== spot.join('-')) expect.fail(`${says}: ${tones[i].note} is at ${mine.get(i)} and at ${spot}`);
                  mine.set(i, spot.join('-'));
                }
                count++;
              });
              if (places.size > 1) expect.fail(`${says}: the intervals of ${a.note} start at ${[...places]}`);
            });
            const [start] = pairs(0, tones.length > 1 && !tones[1].apart ? 1 : 0);
            const far = tones.map((t, i) => (i && !t.apart ? pairs(0, i)[1] : start)).filter((spot) => !isIn(spot) || !isIn(start)).map((spot) => Math.abs(spot[1] - start[1]));
            if (!c.bass) {
              shapes++;
              if (isIn(start)) own++;
              // near enough to see, also for the few that start at a root outside the shape
              expect(Math.max(0, ...far), says).toBeLessThanOrEqual(6);
            } else if (Math.max(0, ...far) > 6) distant++;
          }
        }
    expect(count).toBeGreaterThan(600_000);
    expect(own / shapes).toBeGreaterThan(0.94);
    expect(distant).toBeLessThan(700); // of 29,225 with another bass: mostly 11ths and 13ths, which are far above the root
  }, 60_000);

  it('choose the root from which most notes are in the shape', () => {
    // from the A on the open A string only F is in the shape, but from the one on the G string both are
    const aug = chord('B♭♭', 'aug');
    expect(shapesFor(aug)[0].frets).toEqual([null, 0, 3, 2, 2, 1]);
    expect([heard(aug, [null, 0, 3, 2, 2, 1], '1', '3'), heard(aug, [null, 0, 3, 2, 2, 1], '1', '♯5'), heard(aug, [null, 0, 3, 2, 2, 1], '3', '♯5')]).toEqual(['3-2 4-2', '3-2 5-1', '4-2 5-1']);
    // x32010: the low C. The E and G above the high one aren't all in the shape
    const c = chordOn(0, 'maj');
    expect([heard(c, [null, 3, 2, 0, 1, 0], '1', '3'), heard(c, [null, 3, 2, 0, 1, 0], '1', '5'), heard(c, [null, 3, 2, 0, 1, 0], '3', '5')]).toEqual(['1-3 2-2', '1-3 3-0', '2-2 3-0']);
    // as many from both roots of an open D: the lower one
    const d = chordOn(2, 'maj');
    expect(['3', '5'].map((to) => heard(d, [null, null, 0, 2, 3, 2], '1', to))).toEqual(['2-0 2-4', '2-0 3-2']);
    // and of an open G7. Its F is a 7th above it on the D string, not the F that the shape has an octave higher
    const g7 = chordOn(7, '7');
    expect(['3', '5', '♭7'].map((to) => heard(g7, [3, 2, 0, 0, 0, 1], '1', to))).toEqual(['0-3 1-2', '0-3 2-0', '0-3 2-3']);
    expect(heard(g7, [3, 2, 0, 0, 0, 1], '♭7', '5')).toBe('2-0 2-3');
  });

  it('go down an octave from a root that has no room above it', () => {
    // C on the high E string, fret 8: the G above it would be 7 frets further up
    const c = chordOn(0, 'maj');
    expect([heard(c, [null, null, null, 9, 8, 8], '1', '3'), heard(c, [null, null, null, 9, 8, 8], '1', '5')]).toEqual(['2-10 3-9', '2-10 4-8']);
  });

  it('find a place for a note that nobody plays, and for a bass from outside the chord', () => {
    // A minor 7 without its root, as the reverse lookup can find it
    const am7 = chordOn(9, 'm7');
    const pairs = pairsIn(tonesOf(am7, ['1']), [null, 3, 2, 0, null, null]);
    expect([1, 2, 3].map((to) => midiAt(...pairs(0, to)[0]))).toEqual([45, 45, 45]);
    expect([1, 2, 3].map((to) => pairs(0, to)[1].join('-'))).toEqual(['1-3', '2-2', '3-0']);
    // D/E: the open E sounds below all of it, and D stays the same D
    const de = over(chordOn(2, 'maj'), 4);
    const frets = [0, 0, 0, 2, 3, 2];
    expect(['3', '5', '2'].map((to) => heard(de, frets, '1', to))).toEqual(['2-0 2-4', '2-0 3-2', '0-0 2-0']);
    expect(['1', '3', '5'].map((to) => heard(de, frets, '2', to))).toEqual(['0-0 2-0', '0-0 0-2', '0-0 1-0']);
  });

  it('sound on two strings, also when they are drawn on one', () => {
    expect(soundOf([[2, 0], [2, 3]], 0)).toEqual([[2, 0], [1, 8]]);
    expect(soundOf([[2, 7], [2, 10]], 1)).toEqual([[1, 12], [2, 10]]);
    expect(soundOf([[2, 0], [3, 2]], 0)).toEqual([[2, 0], [3, 2]]);
    expect(soundOf([[0, 0], [0, 4]], 0)).toEqual([[0, 0], [0, 4]]); // no other string goes that low
  });

  it('say the name in short', () => {
    expect([interval(3, 3)!, interval(5, 7)!, interval(9, 15)!, interval(5, 6)!, interval(8, 12)!].map(brief)).toEqual(['min 3rd', '5th', 'aug 9th', 'dim 5th', 'octave']);
  });
});

describe('the steps of a scale', () => {
  const letters = (id: string) => stepsOf(scaleOf(id).formula).map(({ is }) => STEP_NAMES[is.semis][0]).join(' ');
  const names = (id: string) => stepsOf(scaleOf(id).formula).map(({ is }) => is.short).join(' ');

  // written out by hand
  it.each([
    ['major', 'W W H W W W H', 'M2 M2 m2 M2 M2 M2 m2'],
    ['minor', 'W H W W H W W', 'M2 m2 M2 M2 m2 M2 M2'],
    ['locrian', 'H W W H W W W', 'm2 M2 M2 m2 M2 M2 M2'],
    ['major-pentatonic', 'W W 1½ W 1½', 'M2 M2 m3 M2 m3'],
    ['minor-pentatonic', '1½ W W 1½ W', 'm3 M2 M2 m3 M2'],
    ['major-blues', 'W H H 1½ W 1½', 'M2 m2 A1 m3 M2 m3'],
    ['minor-blues', '1½ W H H 1½ W', 'm3 M2 m2 A1 m3 M2'],
    ['melodic-minor', 'W H W W W W H', 'M2 m2 M2 M2 M2 M2 m2'],
    ['harmonic-minor', 'W H W W H 1½ H', 'M2 m2 M2 M2 m2 A2 m2'],
    ['phrygian-dominant', 'H 1½ H W H W W', 'm2 A2 m2 M2 m2 M2 M2'],
    ['harmonic-major', 'W W H W H 1½ H', 'M2 M2 m2 M2 m2 A2 m2'],
    ['hungarian-minor', 'W H 1½ H H 1½ H', 'M2 m2 A2 m2 m2 A2 m2'],
    ['double-harmonic-major', 'H 1½ H W H 1½ H', 'm2 A2 m2 M2 m2 A2 m2'],
    ['whole-tone', 'W W W W W W', 'M2 M2 M2 M2 d3 M2'],
    ['half-whole-diminished', 'H W H W H W H W', 'm2 M2 A1 M2 m2 M2 m2 M2'],
    ['whole-half-diminished', 'W H W H W H W H', 'M2 m2 M2 m2 M2 A1 M2 m2'],
  ])('are right for %s', (id, short, intervals) => {
    expect(letters(id)).toBe(short);
    expect(names(id)).toBe(intervals);
  });

  it('are named by the letters and the half steps, in every key', () => {
    let count = 0;
    for (const { id, formula } of SCALES) {
      const steps = stepsOf(formula);
      expect(steps.map(({ low }) => low)).toEqual(formula);
      expect(steps.reduce((sum, { is }) => sum + is.semis, 0), id).toBe(12);
      expect(steps[steps.length - 1].high).toBe('1');
      for (let pitch = 0; pitch < 12; pitch++) {
        const key = bestRoot(pitch, formula);
        for (const { low, high, is } of steps) {
          expect(is.short, `${id} from ${low} to ${high}`).toBe(shortName(stepOf(low), stepOf(high)));
          expect(is.short, `${id} in ${key} from ${low} to ${high}`).toBe(shortName(noteOf(noteAt(key, low)), noteOf(noteAt(key, high))));
          expect(STEP_NAMES[is.semis], `${id} from ${low} to ${high}`).toBeDefined();
          count++;
        }
      }
    }
    expect(count).toBe(289 * 12);
  });
});

describe('addresses', () => {
  it('come back as they were', () => {
    for (const root of ROOTS) {
      for (const semis of [0, 6, 12, 13, 24]) expect(intervalFromHash(intervalHash(root, semis))).toEqual({ root, semis });
      for (const shown of [[], [0], [0, 4, 7], TWELVE.map((_, i) => i)]) expect(mapFromHash(mapHash(root, shown))).toEqual({ key: root, shown });
    }
    for (const from of NOTES) for (const to of NOTES) expect(intervalFromHash(pairHash(from, to))).toEqual({ from, to });
    expect(mapFromHash(mapHash(null, [0, 3]))).toEqual({ key: null, shown: [0, 3] });
    for (const bad of ['', '#', '#interval=', '#interval=C', '#interval=C-25', '#interval=H-3', '#interval=C-3x', '#pair=C', '#pair=C-Hb', '#notes=x-3-2-0-1-0']) expect(intervalFromHash(bad), bad).toBeNull();
    for (const bad of ['', '#map=', '#map=H', '#map=A-12', '#map=A-a', '#map=<b>', '#mapped', '#map=genericX', '#map=generic-foo']) expect(mapFromHash(bad), bad).toBeNull();
  });
});
