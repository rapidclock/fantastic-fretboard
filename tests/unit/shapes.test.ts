import { describe, expect, it } from 'vitest';
import { chord, chordOn, CHORD_TYPES, symbolOf } from '../../src/lib/harmony/chords';
import { clearFavorite, favoriteIndex, favoriteOf, setFavorite } from '../../src/lib/harmony/favorites';
import { semitonesOf } from '../../src/lib/harmony/notes';
import { barresOf, fingersOf, moveableShapes, SHAPE_FRETS, shapesFor, type Shape } from '../../src/lib/harmony/shapes';
import { fretsOf, groupOf, slashOf } from '../../src/lib/chord-card';
import type { Preferences } from '../../src/lib/account/preferences';

const OPEN = [40, 45, 50, 55, 59, 64];
const everyChord = CHORD_TYPES.flatMap((t) => Array.from({ length: 12 }, (_, p) => ({ c: chordOn(p, t), root: p })));
const everyShape = everyChord.flatMap(({ c, root }) => shapesFor(c).map((s) => ({ c, root, s, where: `${symbolOf(c)} ${s.id} ${s.frets.map((f) => f ?? 'x').join('-')}` })));
const line = (list: readonly (number | null)[]) => list.map((v) => v ?? 'x').join('');

describe('every chord shape in every key', () => {
  it('there are thousands, and each chord has some', () => {
    expect(everyShape.length).toBeGreaterThan(4000);
    for (const { c } of everyChord) expect(shapesFor(c).length, symbolOf(c)).toBeGreaterThan(1);
  });

  it('plays only notes of the chord, and leaves out only what may be left out', () => {
    for (const { c, root, s, where } of everyShape) {
      const tones = new Map(c.type.formula.map((d) => [(root + semitonesOf(d)) % 12, d]));
      const played = s.frets.flatMap((f, i) => (f == null ? [] : [OPEN[i] + f]));
      for (const midi of played) expect(tones.has(midi % 12), where).toBe(true);
      const missing = [...tones].filter(([p]) => !played.some((m) => m % 12 === p)).map(([, d]) => d);
      expect(s.missing, where).toEqual(missing);
      for (const d of missing) expect(c.type.optional, where).toContain(d);
      expect(s.bass, where).toBe(tones.get(Math.min(...played) % 12));
    }
  });

  it('has its root in the bass on the string it is listed under', () => {
    for (const { s, where } of everyShape) {
      const lowest = s.frets.findIndex((f) => f != null);
      if (s.group === 'E' || s.group === 'A' || s.group === 'D') {
        expect(lowest, where).toBe({ E: 0, A: 1, D: 2 }[s.group]);
        expect(s.bass, where).toBe('1');
        expect(s.frets, where).not.toContain(0);
      }
    }
  });

  it('stays on the neck and within reach of one hand', () => {
    for (const { s, where } of everyShape) {
      const pressed = s.frets.filter((f): f is number => !!f);
      expect(Math.min(...s.frets.map((f) => f ?? 0)), where).toBeGreaterThanOrEqual(0);
      expect(Math.max(...pressed, 0), where).toBeLessThanOrEqual(SHAPE_FRETS);
      expect(Math.max(...pressed, 0) - Math.min(...pressed, 99), where).toBeLessThanOrEqual(4);
    }
  });

  it('can be fingered: a finger for each pressed note, none on an open one, and none crossing', () => {
    for (const { s, where } of everyShape) {
      s.frets.forEach((f, i) => (f == null ? expect(s.fingers[i], where).toBeNull() : f === 0 ? expect(s.fingers[i], where).toBe(0) : expect([1, 2, 3, 4], where).toContain(s.fingers[i])));
      const held = s.frets.flatMap((f, i) => (f ? [{ f, g: s.fingers[i]! }] : []));
      for (const a of held)
        for (const b of held) {
          if (a.g === b.g) expect(a.f, where).toBe(b.f);
          else if (a.g < b.g) expect(a.f, where).toBeLessThanOrEqual(b.f);
        }
      // a finger lying across strings would stop an open string, or one that is pressed below it
      for (const [, fret, from, to] of barresOf(s)) for (let i = from; i <= to; i++) if (s.frets[i] != null) expect(s.frets[i], where).toBeGreaterThanOrEqual(fret);
    }
  });

  it('puts the same fingers on the same frets, whatever the chord is called', () => {
    const fingers = new Map<string, string>();
    for (const { s, where } of everyShape) {
      const frets = line(s.frets);
      expect(line(s.fingers), where).toBe(fingers.get(frets) ?? line(s.fingers));
      fingers.set(frets, line(s.fingers));
      expect(line(fingersOf(s.frets)!), where).toBe(line(s.fingers));
    }
  });

  it('lists nothing twice, open ones first', () => {
    for (const { c } of everyChord) {
      const shapes = shapesFor(c);
      expect(new Set(shapes.map((s) => s.id)).size).toBe(shapes.length);
      expect(new Set(shapes.map((s) => s.frets.join())).size).toBe(shapes.length);
      const groups = shapes.map((s) => ['open', 'E', 'A', 'D', 'inversion'].indexOf(s.group));
      expect(groups).toEqual([...groups].sort((a, b) => a - b));
    }
  });

  it('has moveable shapes with the root on low E, A and D for every kind the Theory pages need', () => {
    for (const id of ['maj', 'm', '6', 'maj7', 'm6', 'm7', '7', 'dim', 'dim7', 'm7b5', 'aug', '7s5', 'sus2', 'sus4', '9', 'maj9', 'm9'])
      expect(new Set(moveableShapes(id).map((s) => s.group)), id).toEqual(new Set(['E', 'A', 'D']));
    for (const t of CHORD_TYPES)
      for (const s of moveableShapes(t)) {
        const root = { E: 0, A: 1, D: 2 }[s.group];
        expect(s.frets[root], s.id).toBe(0);
        expect(s.degrees[root], s.id).toBe('1');
        s.frets.forEach((f, i) => expect(s.degrees[i] == null, s.id).toBe(f == null));
      }
  });

  // as printed in any beginner's chord book
  it.each([
    ['C', 'maj', 'x32010', 'x32010'], ['A', 'maj', 'x02220', 'x01230'], ['G', 'maj', '320003', '210003'], ['E', 'maj', '022100', '023100'], ['D', 'maj', 'xx0232', 'xx0132'],
    ['A', 'm', 'x02210', 'x02310'], ['E', 'm', '022000', '023000'], ['D', 'm', 'xx0231', 'xx0231'],
    ['F', 'maj', '133211', '134211'], ['B', 'm', 'x24432', 'x13421'], ['F♯', 'm', '244222', '134111'],
    ['G', '7', '320001', '320001'], ['C', '7', 'x32310', 'x32410'], ['B', '7', 'x21202', 'x21304'], ['D', '7', 'xx0212', 'xx0213'], ['E', 'm7', '022030', '023040'], ['A', 'm7', 'x02010', 'x02010'],
    ['A', '6', 'x02222', 'x01111'], ['E', 'm6', '022020', '012030'], ['A', '7', 'x02223', 'x01112'], ['C', 'add11', 'x33010', 'x34010'], ['G', '69', '322233', '211134'], ['E', '7s9', 'x7678x', 'x2134x'], ['E', '7s5s9', 'x76788', 'x21344'],
    ['G', 'maj7', '320002', '320001'], ['F', 'maj', 'xxx211', 'xxx211'], ['B', 'm9', 'x20222', 'x10234'], ['B♭', '9', 'x10111', 'x10234'], ['A', 'aug', 'x03221', 'x04231'], ['A', 'madd9', 'x02410', 'x02410'],
    ['D', 'sus4', 'xx0233', 'xx0134'], ['D', '7sus4', 'xx0213', 'xx0214'], ['G', '7b9', '353434', '141213'], ['A', 'madd11', 'x00210', 'x00210'], ['E', 'madd11', '002000', '002000'],
  ])('knows %s%s as %s', (root, type, frets, fingers) => {
    const found = shapesFor(chord(root, type)).find((s) => line(s.frets) === frets);
    expect(found && line(found.fingers)).toBe(fingers);
  });
});

describe('a favorite shape', () => {
  const memory = () => {
    const kept = new Map<string, unknown>();
    return { get: (k: string, otherwise: unknown) => kept.get(k) ?? otherwise, set: (k: string, v: unknown) => void kept.set(k, v) } as unknown as Preferences;
  };
  const named = (shapes: Shape[], id: string) => shapes.find((s) => s.id === id)!;

  it('counts for every root when it can be moved', () => {
    const kept = memory();
    const [f, g] = [chord('F', 'm7'), chord('G', 'm7')];
    expect(favoriteIndex(kept, g, shapesFor(g))).toBe(0);
    setFavorite(kept, f, named(shapesFor(f), 'm7:A1'));
    expect(shapesFor(g)[favoriteIndex(kept, g, shapesFor(g))].id).toBe('m7:A1');
    expect(favoriteOf(kept, chord('G', '7'))).toBe('');
    clearFavorite(kept, g);
    expect(favoriteOf(kept, f)).toBe('');
  });
  it('counts for one chord when it is open, and goes before the moveable one', () => {
    const kept = memory();
    const [c, d] = [chord('C', 'maj'), chord('D', 'maj')];
    setFavorite(kept, d, named(shapesFor(d), 'maj:A1'));
    setFavorite(kept, c, named(shapesFor(c), 'maj:open1'));
    expect(favoriteOf(kept, c)).toBe('maj:open1');
    expect(favoriteOf(kept, d)).toBe('maj:A1');
    clearFavorite(kept, c);
    expect(favoriteOf(kept, c)).toBe('maj:A1');
  });
});

it('says where a shape is', () => {
  const c = chord('C', 'maj');
  const byId = (id: string) => shapesFor(c).find((s) => s.id === id)!;
  expect([fretsOf(byId('maj:open1')), fretsOf(byId('maj:E1')), fretsOf({ frets: [null, null, 0, 2, 2, 2] }), fretsOf({ frets: [0, null, 0, 0, null, null] })]).toEqual(['frets 1 to 3', 'frets 8 to 10', 'fret 2', 'open strings']);
  expect(groupOf(byId('maj:E1'))).toBe('Root on the low E string');
  const small = shapesFor(c).find((s) => s.group === 'inversion' && s.bass === '3')!;
  expect(slashOf(c, small)).toBe('C/E');
  expect(groupOf({ ...small, frets: [5, 5, 5, null, null, null] })).toBe('Low E, A and D strings');
});
