import { describe, expect, it } from 'vitest';
import { chordOn, CHORD_TYPES, symbolOf } from '../../src/lib/harmony/chords';
import { identify, midisOf } from '../../src/lib/harmony/identify';
import { shapesFor } from '../../src/lib/harmony/shapes';

const names = (frets: string) => identify(midisOf(frets.split(' ').map((f) => (f === 'x' ? null : Number(f))))).map((g) => g.symbol);

describe('naming the notes on the neck', () => {
  // what a guitarist would call each of these, in order
  it.each([
    ['x 3 2 0 1 0', 'C'], ['0 2 2 1 0 0', 'E'], ['x 0 2 2 1 0', 'Am'], ['1 3 3 2 1 1', 'F'], ['x x 0 2 3 2', 'D'], ['3 2 0 0 0 3', 'G'],
    ['x 0 2 0 2 0', 'A7'], ['x 0 2 0 1 0', 'Am7 C6/A'], ['x 3 2 0 0 0', 'Cmaj7'], ['x x 3 2 1 0', 'Fmaj7'], ['8 x 7 9 8 x', 'C6 Am7/C'],
    ['x 3 2 0 3 3', 'Cadd9'], ['x 0 2 2 3 0', 'Asus4 Dsus2/A'], ['x 0 2 2 0 0', 'Asus2 Esus4/A'],
    ['0 3 2 0 1 0', 'C/E'], ['3 3 2 0 1 0', 'C/G'], ['x 0 2 2 2 3', 'A7'], ['2 0 0 2 3 2', 'D/F♯'],
    ['3 5 5 x x x', 'G5'], ['x 3 4 5 4 x', 'Cdim'], ['x 3 4 2 x x', 'F♯dim/C'], ['x 3 2 1 1 x', 'Caug'], ['x 7 6 7 8 x', 'E7♯9'], ['x 2 3 2 3 x', 'Bm7♭5'], ['3 x 3 2 1 1', 'F/G'],
    ['x x 0 1 0 1', 'Ddim7'], ['x 3 5 4 4 3', 'Cm(maj7)'], ['x 3 2 3 3 3', 'C9'], ['3 x 3 4 5 x', 'G13'],
  ])('%s is %s', (frets, expected) => {
    const list = expected.split(' ');
    expect(names(frets).slice(0, list.length)).toEqual(list);
  });

  it('gives every inversion of a diminished 7 the names of all four roots', () => expect(names('x x 0 1 0 1')).toHaveLength(4));
  it('needs two different notes', () => {
    expect(names('0 x x x x 0')).toEqual([]);
    expect(names('x x x x x x')).toEqual([]);
    expect(names('0 2 x x x x')).toEqual(['E5']);
  });
  it('has no name for a cluster', () => expect(names('0 1 x 5 7 11')).toEqual([]));
  it('writes a bass note without double signs', () => {
    for (const t of CHORD_TYPES) for (let p = 0; p < 12; p++) for (const s of shapesFor(chordOn(p, t))) for (const g of identify(midisOf(s.frets))) expect(g.bass ?? '').not.toMatch(/♭♭|𝄪/);
  });

  it('knows every chord in the chart when its root is in the bass, nearly always before any other name', () => {
    const second: string[] = [];
    for (const t of CHORD_TYPES)
      for (let p = 0; p < 12; p++)
        for (const s of shapesFor(chordOn(p, t))) {
          if (s.bass !== '1') continue;
          const at = identify(midisOf(s.frets)).findIndex((g) => g.symbol === symbolOf(chordOn(p, t)));
          expect(at, `${symbolOf(chordOn(p, t))} ${s.frets}`).toBeGreaterThanOrEqual(0);
          if (at) second.push(`${t.id}:${s.id.split(':')[1]}`);
        }
    // the same notes are at least as often called something else: A minor over C, and a chord over the bass of another, as in F/G
    expect([...new Set(second)].sort()).toEqual(['11:A1', '11:D1', '6:open1', '9sus4:D1', '9sus4:E2']);
  });
});
