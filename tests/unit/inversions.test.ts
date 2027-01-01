import { describe, expect, it } from 'vitest';
import { canHold, gridOf, isOutside, isPlayable, rowFor, stopsOf, turnOf, type Row } from '../../src/lib/chord-lookup/inversions';
import { sideBySide } from '../../src/lib/chord-lookup/rungs';
import { chord, chordOn, chordType, CHORD_TYPES, degreeOf, over, symbolOf, type Chord } from '../../src/lib/harmony/chords';
import { chordFromHash, chordHash } from '../../src/lib/harmony/links';
import { pitchOf, semitonesOf } from '../../src/lib/harmony/notes';
import { fingersOf, SHAPE_FRETS, shapesFor } from '../../src/lib/harmony/shapes';

const OPEN = [40, 45, 50, 55, 59, 64];
const line = (list: readonly (number | null)[]) => list.map((v) => v ?? 'x').join(' ');
const pitches = (c: Chord) => c.type.formula.map((d) => (pitchOf(c.root) + semitonesOf(d)) % 12);
/** The notes that sound, from the lowest string up. */
const heard = (frets: readonly (number | null)[]) => frets.flatMap((f, s) => (f == null ? [] : [OPEN[s] + f]));

const roots = Array.from({ length: 12 }, (_, i) => i);
const own = CHORD_TYPES.flatMap((t) => roots.map((root) => chordOn(root, t)));
const outside = own.flatMap((c) => roots.filter((bass) => !pitches(c).includes(bass)).map((bass) => over(c, bass)));
const stops = (chords: readonly Chord[]) => chords.flatMap((c) => gridOf(c).rows.flatMap((row, at) => row.cells.flatMap((cell, column) => cell.map((s, place) => ({ c, row, at, column, place, s, where: `${symbolOf(c)}, ${row.title}: ${line(s.frets)}` })))));
const inside = stops(own);
const below = stops(outside);
const isSmall = (c: Chord) => gridOf(c).size > 0;

/** All ways to hold each inversion, by its lowest string. */
const shown = (c: Chord) => gridOf(c).rows.map((r) => `${r.name}: ${r.cells.map((cell) => cell.map((s) => line(s.frets)).join(' or ') || 'none').join(', ')}`);

// Worked out by hand from the notes of the chord and of the strings
it('puts a triad on each set of three strings', () => {
  expect(shown(chord('C', 'maj'))).toEqual([
    'Root position: 8 7 5 x x x, x 3 2 0 x x or x 15 14 12 x x, x x 10 9 8 x, x x x 5 5 3',
    '1st inversion: 12 10 10 x x x, x 7 5 5 x x, x x 2 0 1 x or x x 14 12 13 x, x x x 9 8 8',
    '2nd inversion: 3 3 2 x x x or 15 15 14 x x x, x 10 10 9 x x, x x 5 5 5 x, x x x 0 1 0 or x x x 12 13 12',
  ]);
});
it('puts four notes on each set of four strings, with the second from the top an octave lower', () => {
  expect(shown(chord('C', 'maj7'))).toEqual([
    'Root position: 8 10 9 9 x x, x 3 5 4 5 x, x x 10 12 12 12',
    '1st inversion: 12 14 10 12 x x, x 7 9 5 8 x, x x 2 4 1 3', // an octave up, it would be past the last fret
    '2nd inversion: 3 3 2 4 x x, x 10 10 9 12 x, x x 5 5 5 7',
    '3rd inversion: 7 7 5 5 x x, x 2 2 0 1 x or x 14 14 12 13 x, x x 9 9 8 8',
  ]);
});
it('turns a power chord upside down', () => {
  expect(shown(chord('A', '5'))).toEqual(['Root position: 5 7 x x x x, x 0 2 x x x or x 12 14 x x x, x x 7 9 x x', 'Inverted: 0 0 x x x x or 12 12 x x x x, x 7 7 x x x, x x 2 2 x x or x x 14 14 x x']);
});
it('puts a bass from outside below each inversion', () => {
  expect(shown(over(chord('C', 'maj'), pitchOf('D')))).toEqual(['Root position: 10 x 10 9 8 x, x 5 x 5 5 3, x x 0 5 5 3', '1st inversion: none, none, x x 0 9 8 8', '2nd inversion: 10 10 10 9 x x, x 5 5 5 5 x, x x 0 0 1 0']);
});
it('takes the shapes of a big chord from the chart', () => {
  const grid = gridOf(over(chord('B♭', '9'), pitchOf('G♭')));
  expect(grid.rows.map((r) => `${r.title} ${symbolOf(r.chord)}`)).toEqual(['Over G♭ B♭9/G♭', 'Root position B♭9', '1st inversion B♭9/D', '2nd inversion B♭9/F', '3rd inversion B♭9/A♭', '9 in the bass B♭9/C']);
  for (const row of grid.rows)
    for (const cell of row.cells)
      for (const s of cell) expect(shapesFor(row.chord).map((known) => `${line(known.frets)} / ${line(known.fingers)}`)).toContain(`${line(s.frets)} / ${line(s.fingers)}`);
});

describe('every inversion of every chord', () => {
  it('is there: each note of the chord is the lowest in one of them', () => {
    expect(inside.length).toBeGreaterThan(5000);
    for (const c of own) {
      const { rows, isOutside: out, chord: whole } = gridOf(c);
      expect(out).toBe(false);
      expect(symbolOf(whole)).toBe(symbolOf(c));
      expect(rows.map((r) => r.degree), symbolOf(c)).toEqual(c.type.formula);
      for (const r of rows) {
        expect(r.chord.bass?.degree ?? '1', symbolOf(r.chord)).toBe(r.degree);
        if (r.degree === '1') expect(symbolOf(r.chord)).toBe(symbolOf(c));
        else expect(symbolOf(r.chord).endsWith(`/${r.chord.bass!.note}`), symbolOf(r.chord)).toBe(true);
        if (isSmall(c)) expect(canHold(r), `${symbolOf(c)} ${r.name}`).toBe(true);
      }
    }
  });

  it('has the right lowest note and only notes of the chord', () => {
    for (const { c, row, s, where } of inside) {
      const notes = heard(s.frets);
      const want = (pitchOf(c.root) + semitonesOf(row.degree)) % 12;
      expect(Math.min(...notes) % 12, where).toBe(want);
      expect(Math.min(...notes), where).toBe(notes[0]);
      expect(s.bass, where).toBe(row.degree);
      const gone = c.type.formula.filter((_, i) => !notes.some((m) => m % 12 === pitches(c)[i]));
      expect(s.missing, where).toEqual(gone);
      for (const m of notes) expect(pitches(c), where).toContain(m % 12);
      if (isSmall(c)) expect([gone.length, notes.length], where).toEqual([0, c.type.formula.length]);
      else for (const d of gone) expect(c.type.optional, where).toContain(d);
    }
  });

  it('has the notes of a small chord on strings next to each other, as close as they get, or with the second from the top an octave lower', () => {
    for (const { c, column, s, where } of inside) {
      if (!isSmall(c)) continue;
      const size = c.type.formula.length;
      expect(s.frets.flatMap((f, string) => (f == null ? [] : [string])), where).toEqual(Array.from({ length: size }, (_, i) => column + i));
      const notes = heard(s.frets);
      // put back up, the second note from the top makes it close: everything lies within an octave
      const close = size === 4 ? [...notes.slice(1), notes[0] + 12].sort((a, b) => a - b) : notes;
      expect(notes, where).toEqual([...notes].sort((a, b) => a - b));
      expect(close.at(-1)! - close[0], where).toBeLessThan(12);
      if (size === 4) expect(close.indexOf(notes[0] + 12), where).toBe(2);
    }
  });

  it('is on every set of strings, wherever a hand can hold it, from the lowest place on the neck up', () => {
    const none: string[] = [];
    for (const c of own)
      for (const r of gridOf(c).rows) {
        if (!isSmall(c)) continue;
        expect(r.cells, symbolOf(c)).toHaveLength(c.type.formula.length === 3 ? 4 : 3);
        r.cells.forEach((cell, column) => {
          if (!cell.length) none.push(`${c.type.id} ${r.name} ${column}`);
          const lows = cell.map((s) => s.frets[column]!);
          lows.forEach((f, i) => i && expect(f).toBe(lows[i - 1] + 12));
          // the same an octave lower would have been off the neck
          if (cell.length) expect(Math.min(...cell[0].frets.flatMap((f) => (f == null ? [] : [f])))).toBeLessThan(12);
        });
      }
    expect([...new Set(none)]).toEqual(['maj7s5 1st inversion 1']);
  });
});

describe('every chord over a bass from outside', () => {
  it('has that bass below an inversion that keeps its order', () => {
    expect(below.length).toBeGreaterThan(10_000);
    for (const { c, row, column, s, where } of below) {
      const notes = heard(s.frets);
      expect(notes[0] % 12, where).toBe(row.chord.bass ? pitchOf(row.chord.bass.note) : pitchOf(c.root));
      expect(s.frets.findIndex((f) => f != null), where).toBe(column);
      if (!isSmall(c)) continue;
      const [bass, ...chordNotes] = notes;
      expect(bass % 12, where).toBe(pitchOf(c.bass!.note));
      expect(chordNotes[0] % 12, where).toBe((pitchOf(c.root) + semitonesOf(row.degree)) % 12);
      expect(chordNotes, where).toHaveLength(c.type.formula.length);
      expect(new Set(chordNotes.map((m) => m % 12)), where).toEqual(new Set(pitches(c)));
      for (const m of chordNotes) expect(m, where).toBeGreaterThan(bass);
      const pressed = s.frets.filter((f): f is number => !!f);
      expect(Math.max(...pressed, 0) - Math.min(...pressed, 99), where).toBeLessThanOrEqual(3);
      expect(s.missing, where).toEqual([]);
    }
  });
  it('can be played in some way, if the bass can be chosen at all', () => {
    for (const c of outside) {
      const grid = gridOf(c);
      expect(isPlayable(c), symbolOf(c)).toBe(grid.size ? grid.rows.some(canHold) : canHold(grid.rows[0]));
      expect(grid.rows.some(canHold), symbolOf(c)).toBe(true);
      expect([grid.isOutside, grid.isLadder, isOutside(c)], symbolOf(c)).toEqual([true, false, true]);
      // triads always have some, whatever the bass
      if (c.type.formula.length === 3) expect(grid.rows.flatMap((r) => r.cells.flat()).length, symbolOf(c)).toBeGreaterThanOrEqual(4);
    }
  });
});

it('has the same fingers as the chart for the same frets', () => {
  for (const { s, where } of [...inside, ...below]) expect(line(s.fingers), where).toBe(line(fingersOf(s.frets)!));
  const over5 = gridOf(over(chord('C', 'maj'), pitchOf('A'))).rows[2].cells[0][0];
  expect([line(over5.frets), line(over5.fingers)]).toEqual(['5 x 5 5 5 x', '2 x 3 3 3 x']); // the string between them can stay quiet
});

it('can be held: a finger for each note, none crossing, and not past the last fret', () => {
  for (const { c, s, where } of [...inside, ...below]) {
    const held = s.frets.flatMap((f, i) => (f ? [{ f, i, g: s.fingers[i]! }] : []));
    s.frets.forEach((f, i) => expect(f == null ? s.fingers[i] === null : f ? s.fingers[i]! > 0 : s.fingers[i] === 0, where).toBe(true));
    for (const h of held) expect(h.f, where).toBeLessThanOrEqual(SHAPE_FRETS);
    if (!isSmall(c)) continue; // the shapes of the chart have tests of their own
    for (const a of held)
      for (const b of held) {
        if (a.g === b.g) expect(a.f, where).toBe(b.f);
        else if (a.g < b.g) expect(a.f < b.f || (a.f === b.f && a.i < b.i), where).toBe(true);
      }
  }
});

describe('the bass row', () => {
  it('says which inversion a note makes', () => {
    const words = (id: string) => chordType(id).formula.map((d) => Object.values(turnOf(chordType(id), d)).join(' = '));
    expect(words('maj')).toEqual(['Root position = root', '1st inversion = 1st', '2nd inversion = 2nd']);
    expect(words('m7b5')).toEqual(['Root position = root', '1st inversion = 1st', '2nd inversion = 2nd', '3rd inversion = 3rd']);
    expect(words('5')).toEqual(['Root position = root', 'Inverted = inverted']);
    expect(words('13').slice(3)).toEqual(['3rd inversion = 3rd', '9 in the bass = ', '13 in the bass = ']);
    expect(words('add9').at(-1)).toBe('9 in the bass = ');
  });
  it('leads to the inversion with that note as the lowest', () => {
    for (const c of own)
      for (const bass of roots) {
        const low = over(c, bass);
        const grid = gridOf(low);
        const row: Row | undefined = grid.rows[rowFor(grid, low)];
        const degree = degreeOf(c, bass);
        if (degree) expect(row?.degree, symbolOf(low)).toBe(degree);
        else if (grid.size) expect(row, symbolOf(low)).toBeUndefined();
        else expect(symbolOf(row.chord), symbolOf(low)).toBe(symbolOf(low));
        if (degree && grid.size) expect(isPlayable(low), symbolOf(low)).toBe(true);
      }
  });
});

describe('the arrows', () => {
  it('go up the neck on the same strings', () => {
    for (const c of own) {
      const grid = gridOf(c);
      if (!grid.isLadder) continue;
      const columns = grid.rows[0].cells.length;
      for (let column = 0; column < columns; column++) {
        const way = stopsOf(grid, column);
        expect(way.length, symbolOf(c)).toBe(grid.rows.reduce((n, r) => n + r.cells[column].length, 0));
        way.forEach((s, i) => {
          expect(s.column).toBe(column);
          if (!i) return;
          // no note goes down, and the lowest one goes up
          const before = way[i - 1];
          expect(s.frets[column]!, `${symbolOf(c)} ${line(before.frets)} then ${line(s.frets)}`).toBeGreaterThan(before.frets[column]!);
          s.frets.forEach((f, string) => f != null && expect(f, `${symbolOf(c)} ${line(before.frets)} then ${line(s.frets)}`).toBeGreaterThan(before.frets[string]!));
        });
        // each inversion once before the first comes again
        const held = grid.rows.filter((r) => r.cells[column].length).length;
        expect(new Set(way.slice(0, held).map((s) => s.row)).size, symbolOf(c)).toBe(held);
      }
    }
  });
  it('go through all of them where they are not on the same strings', () => {
    for (const c of outside.filter((_, i) => i % 7 === 0)) expect(stopsOf(gridOf(c), 1)).toEqual(gridOf(c).rows.flatMap((r) => r.cells.flat()));
  });
});

it('leaves a full shape in the chart for every chord that has one', () => {
  for (const c of [...own, ...own.flatMap((one) => roots.map((bass) => over(one, bass)))]) {
    const shapes = shapesFor(c);
    if (shapes.length) expect(shapes.some((s) => s.group !== 'inversion'), symbolOf(c)).toBe(true);
  }
});

it('has an address', () => {
  for (const c of [...own, ...outside]) {
    expect(symbolOf(chordFromHash(chordHash(c, 'inversions'), 'inversions')!)).toBe(symbolOf(c));
    expect(chordFromHash(chordHash(c, 'inversions'))).toBeNull(); // the chart has another
    expect(chordFromHash(chordHash(c), 'inversions')).toBeNull();
  }
  expect(chordHash(over(chord('D', 'maj'), pitchOf('F♯')), 'inversions')).toBe('#inversions=D-maj-Fs');
});

describe('the names on the neck', () => {
  it('stay where they want to be as long as none touch', () => expect(sideBySide([100, 300, 500], [100, 100, 80], 800)).toEqual([100, 300, 500]));
  it('share the way when two would touch', () => expect(sideBySide([100, 180, 500], [100, 100, 100], 800)).toEqual([88, 192, 500]));
  it('stay on the neck', () => {
    expect(sideBySide([50, 760, 780], [90, 90, 90], 800)).toEqual([50, 657, 751]);
    expect(sideBySide([10, 20], [90, 90], 800)).toEqual([49, 143]);
  });
});
