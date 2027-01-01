import { describe, expect, it } from 'vitest';
import { chord, chordOn, CHORD_TYPES, degreeOf, nameOf, otherSpelling, over, spokenChord, symbolOf } from '../../src/lib/harmony/chords';
import { favoriteOf, setFavorite } from '../../src/lib/harmony/favorites';
import { alsoCalled, identify, midisOf } from '../../src/lib/harmony/identify';
import { chordFromHash, chordHash } from '../../src/lib/harmony/links';
import { noteAt, pitchOf, semitonesOf } from '../../src/lib/harmony/notes';
import { barresOf, SHAPE_FRETS, shapesFor, voicesOf } from '../../src/lib/harmony/shapes';
import { fingering } from '../../src/lib/harmony/slash';
import { groupOf, slashOf } from '../../src/lib/chord-card';
import type { Preferences } from '../../src/lib/account/preferences';

const OPEN = [40, 45, 50, 55, 59, 64];
const line = (list: readonly (number | null)[]) => list.map((v) => v ?? 'x').join(list.some((v) => v! > 9) ? '.' : '');
/** "D/F♯" or "Am/G". */
function slash(name: string) {
  const [, root, id, bass] = /^([A-G][♭♯]?)(\w*)\/([A-G][♭♯]?)$/.exec(name)!;
  return over(chord(root, id || 'maj'), pitchOf(bass));
}

const everyChord = CHORD_TYPES.flatMap((t) => Array.from({ length: 12 * 12 }, (_, i) => ({ root: i % 12, bass: (i / 12) | 0, t })))
  .filter(({ root, bass }) => root !== bass)
  .map(({ root, bass, t }) => ({ root, bass, c: over(chordOn(root, t), bass) }));
const everyShape = everyChord.flatMap(({ c, root, bass }) => shapesFor(c).map((s) => ({ c, root, bass, s, where: `${symbolOf(c)} ${line(s.frets)}` })));

describe('every chord over every other bass', () => {
  it('has thousands of shapes, and the usual chords have some over all twelve notes', () => {
    expect(everyChord).toHaveLength(CHORD_TYPES.length * 12 * 11);
    expect(everyShape.length).toBeGreaterThan(25_000);
    for (const { c } of everyChord)
      if (c.type.formula.length < 5) expect(shapesFor(c).length, symbolOf(c)).toBeGreaterThan(c.type.formula.length === 3 ? 1 : 0);
  });

  it('has the right lowest note, no strange notes, and leaves out only what may be left out', () => {
    for (const { c, root, bass, s, where } of everyShape) {
      const tones = new Map(c.type.formula.map((d) => [(root + semitonesOf(d)) % 12, d]));
      const played = s.frets.flatMap((f, i) => (f == null ? [] : [OPEN[i] + f])).sort((a, b) => a - b);
      expect(played[0] % 12, where).toBe(bass);
      expect(played[0], where).toBeLessThan(played[1]);
      expect(OPEN[s.frets.findIndex((f) => f != null)] + s.frets.find((f) => f != null)!, where).toBe(played[0]); // on the lowest string that sounds
      for (const midi of played.slice(1)) expect(tones.has(midi % 12), where).toBe(true); // a bass from outside the chord is there once
      const missing = [...tones].filter(([p]) => !played.some((m) => m % 12 === p)).map(([, d]) => d);
      expect(s.missing, where).toEqual(missing);
      for (const d of missing) expect(c.type.optional, where).toContain(d);
      expect(s.bass, where).toBe(c.bass!.degree);
      expect((root + semitonesOf(c.bass!.degree)) % 12, where).toBe(bass);
      if (tones.has(bass)) expect(s.bass, where).toBe(tones.get(bass));
    }
  });

  it('names what each string plays', () => {
    for (const { c, s, where } of everyShape)
      voicesOf(c, s.frets).forEach((v, i) => {
        if (s.frets[i] == null) return expect(v, where).toBeNull();
        expect(pitchOf(v!.note), where).toBe((OPEN[i] + s.frets[i]!) % 12);
        expect((pitchOf(c.root) + semitonesOf(v!.degree)) % 12, where).toBe((OPEN[i] + s.frets[i]!) % 12);
      });
  });

  it('can be held: four frets at most, a finger for each note, none crossing, and nothing under a flat finger', () => {
    for (const { s, where } of everyShape) {
      const pressed = s.frets.filter((f): f is number => !!f);
      expect(Math.max(...pressed, 0), where).toBeLessThanOrEqual(SHAPE_FRETS);
      if (s.group !== 'inversion') expect(Math.max(...pressed, 0) - Math.min(...pressed, 99), where).toBeLessThanOrEqual(3);
      const held = s.frets.flatMap((f, i) => (f ? [{ f, i, g: s.fingers[i]! }] : []));
      s.frets.forEach((f, i) => expect(s.fingers[i] ?? -1, where).toBe(f == null ? -1 : f ? held.find((h) => h.i === i)!.g : 0));
      for (const h of held) expect([1, 2, 3, 4], where).toContain(h.g);
      for (const a of held) for (const b of held) expect(a.g === b.g ? a.f === b.f : a.g > b.g || a.f < b.f || (a.f === b.f && a.i < b.i) || s.group === 'inversion', where).toBe(true);
      for (const [finger, fret, from, to] of barresOf(s))
        for (let i = from; i <= to; i++) {
          if (s.frets[i] != null) expect(s.frets[i], where).toBeGreaterThanOrEqual(fret);
          if (finger > 1) expect(s.frets[i], where).toBe(fret); // only the index finger can lie below others
        }
      // a finger that lies flat also stops the strings above it: only a fingertip on two of them can stay clear
      for (const [finger, fret, from, to] of barresOf(s))
        if (finger === 1 || to - from > 1) for (const f of s.frets.slice(to + 1)) expect(f ?? 99, where).toBeGreaterThanOrEqual(fret);
      // fingers next to each other are at most two frets apart
      if (s.group !== 'inversion') for (const a of held) for (const b of held) if (b.g > a.g) expect(b.f - a.f, where).toBeLessThanOrEqual(b.g - a.g + 1);
    }
  });

  it('is under a heading that says where the bass is, with nothing twice', () => {
    for (const { c } of everyChord) {
      const shapes = shapesFor(c);
      expect(new Set(shapes.map((s) => s.id)).size, symbolOf(c)).toBe(shapes.length);
      expect(new Set(shapes.map((s) => s.frets.join())).size, symbolOf(c)).toBe(shapes.length);
      const groups = shapes.map((s) => s.group);
      expect(groups.filter((g, i) => g !== groups[i - 1]), symbolOf(c)).toHaveLength(new Set(groups).size);
      if (groups.includes('inversion')) expect(groups.at(-1)).toBe('inversion');
      for (const s of shapes) {
        const lowest = s.frets.findIndex((f) => f != null);
        if (s.group === 'open') expect(s.frets, symbolOf(c)).toContain(0);
        else if (s.group !== 'inversion') expect(s.frets, symbolOf(c)).not.toContain(0);
        if (s.group.length === 1) expect(groupOf(s), symbolOf(c)).toBe(`Bass on the ${['low E', 'A', 'D'][lowest]} string`);
        expect(slashOf(c, s)).toBe(symbolOf(c));
      }
    }
  });

  // C/B♭ and C7/B♭ can be the same notes. The reverse lookup then says the simpler one
  it('agrees with the reverse lookup', () => {
    for (const { c, s, where } of everyShape) {
      if (c.type.formula.length > 4 || s.missing.length) continue;
      const names = identify(midisOf(s.frets));
      if (degreeOf(c, pitchOf(c.bass!.note))) expect(names.some((g) => pitchOf(g.chord.root) === pitchOf(c.root) && pitchOf(g.chord.bass!.note) === pitchOf(c.bass!.note)), where).toBe(true);
      if (['maj', 'm'].includes(c.type.id)) expect(names.some((g) => g.symbol === symbolOf(c) || (alsoCalled(c) && pitchOf(g.chord.root) === pitchOf(c.bass!.note))), where).toBe(true);
    }
  });
});

// what songbooks print for these, with the fingers where they agree
it.each([
  ['C/E', '032010', '032010'], ['C/G', '332010', '342010'], ['C/B', 'x22010'], ['C/B♭', 'x12010'], ['C/D', 'xx0010'], ['D/F♯', '200232', '100243'], ['D/A', 'x00232', 'x00132'], ['D/C', 'x30232'],
  ['G/B', 'x20003'], ['G/D', 'xx0003'], ['G/F', '120003'], ['G/F♯', '220003'], ['A/C♯', 'x42220'], ['A/E', '002220'], ['A/G', '302220'], ['A/D', 'xx0220'], ['E/G♯', '422100', '423100'], ['E/B', 'x22100'], ['E/D', 'xx0100'],
  ['F/A', 'x03211', 'x03211'], ['F/C', 'x33211', 'x34211'], ['F/G', '303211'], ['F/E♭', 'xx1211', 'xx1211'], ['C/F', 'xx3010'], ['B♭/F', '113331'], ['D♭/A♭', '446664'], ['Gm/F', 'xx3333', 'xx1111'], ['Bm/F♯', '224432', '113421'], ['D♭7/F', '123121', '124131'], ['B♭/C', 'x3333x', 'x1111x'], ['B♭/D', 'xx0331'], ['A♭/B♭', 'x1111x', 'x1111x'], ['B/D♯', 'x6444x', 'x3111x'],
  ['Am/G', '302210'], ['Am/E', '002210'], ['Am/C', 'x32210', 'x42310'], ['Am/F♯', '202210'], ['Am/F', 'xx3210'], ['Dm/A', 'x00231'], ['Dm/C', 'x30231'], ['Em/D', 'xx0000'], ['Em/B', 'x22000'], ['Em/G', '322000'], ['Bm/A', 'x00432'], ['Cm/G', '335543', '113421'],
  ['D7/F♯', '200212'], ['G7/B', 'x20001'], ['Cmaj7/E', '032000'], ['A♭maj7/C', 'x31113'],
])('shows %s as %s first', (name, frets, fingers?: string) => {
  const [first] = shapesFor(slash(name));
  expect(line(first.frets)).toBe(frets);
  if (fingers) expect(line(first.fingers)).toBe(fingers);
});

it.each([
  ['C/D', 'x5555x'], ['A/B', 'x2222x'], ['A/C♯', 'x4222x'], ['G/B', 'x20033'], ['G/D', 'xx0433'], ['F/G', 'x.10.10.10.10.x'], ['C/G', 'x.10.10.9.8.8'], ['Bm/F♯', '224432'], ['Bm/A', 'x04432'], ['Fm/A♭', '433111'], ['C7/B♭', 'x12310'], ['A7/C♯', 'x42223'], ['E7/G♯', '420100'], ['Am7/G', '302010'], ['Fmaj7/A', 'x03210'],
])('also has %s as %s', (name, frets) => expect(shapesFor(slash(name)).map((s) => line(s.frets))).toContain(frets));

it('does not show a stretch before an easy shape', () => {
  for (const name of ['E♭/B♭', 'E♭maj7/F', 'E♭maj7/B♭', 'A♭maj7/C', 'A♭maj7/G♭']) {
    const pressed = shapesFor(slash(name))[0].frets.filter((f): f is number => !!f);
    expect(Math.max(...pressed) - Math.min(...pressed), name).toBeLessThan(3);
  }
});

describe('fingers', () => {
  it.each([
    ['133211', '134211'], ['x35553', 'x12341'], ['x32010', 'x32010'], ['022100', '023100'], ['x24432', 'x13421'], ['xx0232', 'xx0132'], ['000000', '000000'], ['x5555x', 'x1111x'], ['x45555', 'x13333'], ['435555', '213333'],
  ])('hold %s with %s', (frets, fingers) => expect(line(fingering([...frets].map((f) => (f === 'x' ? null : Number(f))))!.fingers)).toBe(fingers));
  it('do not reach over six frets', () => expect(fingering([1, null, 6, null, null, null])).toBeNull());
});

describe('the bass', () => {
  it('is spelled the way the chord spells it, or the way that is easiest to read', () => {
    const basses = (root: string, id: string) => Array.from({ length: 12 }, (_, i) => over(chord(root, id), (pitchOf(root) + i) % 12).bass?.note ?? root).join(' ');
    expect(basses('C', 'maj')).toBe('C D♭ D E♭ E F F♯ G A♭ A B♭ B');
    expect(basses('A', 'maj')).toBe('A B♭ B C C♯ D D♯ E F F♯ G G♯');
    expect(basses('E', 'maj')).toBe('E F F♯ G G♯ A A♯ B C C♯ D D♯');
    expect(basses('A♭', 'maj')).toBe('A♭ A B♭ B C D♭ D E♭ E F G♭ G');
    expect(basses('D♭', 'maj')).toBe('D♭ D E♭ E F G♭ G A♭ A B♭ C♭ C');
    expect(basses('C', 'm7b5')).toBe('C D♭ D E♭ E F G♭ G A♭ A B♭ B');
    expect(basses('C♯', 'm')).toBe('C♯ D D♯ E F F♯ G G♯ A A♯ B B♯');
    for (const { c } of everyChord) expect(c.bass!.note, symbolOf(c)).toMatch(/^[A-G][♭♯]?$/);
  });
  it('has the degree that its letter says: A is the ♯5 of D♭, because the ♭6 would be B♭♭', () => {
    expect(over(chord('D♭', 'maj'), 9).bass).toEqual({ degree: '♯5', note: 'A' });
    expect(over(chord('C', 'maj'), 8).bass).toEqual({ degree: '♭6', note: 'A♭' });
    for (const { c } of everyChord)
      for (const one of [c, otherSpelling(c)]) {
        if (!one?.bass) continue;
        const { degree, note } = one.bass;
        const steps = ('CDEFGAB'.indexOf(note[0]) - 'CDEFGAB'.indexOf(one.root[0]) + 7) % 7;
        // only a double sign is written as another letter: Cdim7/A, and not Cdim7/B♭♭
        if (noteAt(one.root, degree).length < 3) expect(steps + 1, `${symbolOf(one)} ${degree}`).toBe(((parseInt(degree.replace(/\D/g, '')) - 1) % 7) + 1);
        else expect((pitchOf(one.root) + semitonesOf(degree)) % 12, `${symbolOf(one)} ${degree}`).toBe(pitchOf(note));
      }
  });
  it('is part of every name of the chord', () => {
    const c = slash('D/F♯');
    expect([symbolOf(c), nameOf(c), spokenChord(c)]).toEqual(['D/F♯', 'D major over F♯', 'D major over F sharp']);
    expect(symbolOf(over(chord('C', '69'), 2))).toBe('C69/D');
    expect(symbolOf(over(c, 2))).toBe('D'); // its own root
    expect(symbolOf(over(c, 9))).toBe('D/A'); // one bass at a time
    expect(symbolOf(otherSpelling(over(chord('C♯', 'maj'), 5))!)).toBe('D♭/F');
  });
  it('can make it another chord', () => {
    const also = (name: string) => alsoCalled(slash(name));
    expect(['C/A', 'Am/F', 'Am/F♯', 'C6/A', 'Am7/C', 'Dm7/G', 'Cdim7/E♭', 'F♯/D♯', 'C/G', 'C/D', 'C/B♭'].map(also)).toEqual(['Am7', 'Fmaj7', 'F♯m7♭5', 'Am7', 'C6', 'G9sus4', 'E♭dim7', 'D♯m7', null, null, null]);
    for (const { c, root, bass } of everyChord) {
      const other = alsoCalled(c);
      if (!other) continue;
      const [t] = CHORD_TYPES.filter((o) => other.replace(/^[A-G][♭♯]?/, '') === o.symbol);
      const notes = (from: number, formula: readonly Parameters<typeof semitonesOf>[0][]) => formula.map((d) => (from + semitonesOf(d)) % 12);
      expect(new Set(notes(bass, t.formula)), `${symbolOf(c)} = ${other}`).toEqual(new Set([bass, ...notes(root, c.type.formula)]));
    }
  });
  it('is kept in the address', () => {
    for (const { c } of everyChord) expect(symbolOf(chordFromHash(chordHash(c))!)).toBe(symbolOf(c));
    expect(chordHash(slash('D/F♯'))).toBe('#chord=D-maj-Fs');
    expect(symbolOf(chordFromHash('#chord=D-maj-Gb')!)).toBe('D/F♯');
    expect(symbolOf(chordFromHash('#chord=D-maj-D')!)).toBe('D');
    for (const bad of ['#chord=D-maj-H', '#chord=D-maj-', '#chord=D-maj-Fs-A', '#chord=D-maj-Fsharp']) expect(chordFromHash(bad)).toBeNull();
  });
  it('has favorites of its own', () => {
    const map = new Map<string, unknown>();
    const kept = { get: (k: string, otherwise: unknown) => map.get(k) ?? otherwise, set: (k: string, v: unknown) => void map.set(k, v) } as unknown as Preferences;
    const [c, g] = [slash('C/E'), slash('G/B')];
    setFavorite(kept, chord('C', 'maj'), shapesFor(chord('C', 'maj'))[1]);
    expect(favoriteOf(kept, c)).toBe('');
    setFavorite(kept, c, shapesFor(c)[4]);
    expect(favoriteOf(kept, c)).toBe(shapesFor(c)[4].id);
    expect(favoriteOf(kept, g)).toBe('');
    expect(favoriteOf(kept, chord('C', 'maj'))).toBe(shapesFor(chord('C', 'maj'))[1].id);
  });
});
