import { describe, expect, it } from 'vitest';
import { heard } from '../../src/lib/chord-card';
import { chord, chordOn, chordType, SCALE_ONLY, soundsLike, symbolOf } from '../../src/lib/harmony/chords';
import { chordFromHash, chordHash, patternFromHash, patternHash, type PatternPage } from '../../src/lib/harmony/links';
import { bestRoot, noteAt, pitchOf, rootNames, semitonesOf } from '../../src/lib/harmony/notes';
import { patternOf, REACH, ROOT_STRINGS, routeOf, SIDES, type RootString, type Side } from '../../src/lib/harmony/patterns';
import { basicChords, blueNoteOf, changesOf, chordIn, nameInText, relativeOf, scaleNotes, SCALES, scaleOf, unitOf } from '../../src/lib/harmony/scales';
import { isMoved, moveableShapes, shapesFor } from '../../src/lib/harmony/shapes';
import { ARPEGGIOS } from '../../src/lib/patterns/arpeggio-kinds';
import { CHART, CHART_IDS } from '../../src/lib/patterns/chart-kinds';
import { canWrite, relativeIn } from '../../src/lib/patterns/scales';

const OPEN = [40, 45, 50, 55, 59, 64];
const arpeggios = ARPEGGIOS.map(chordType);
const everywhere = ROOT_STRINGS.flatMap((root) => SIDES.map((side) => ({ root, side })));
/** "5 8, 5 7, ..." from the low E string up, with the root at this fret. */
const onNeck = (formula: readonly string[], root: RootString, side: Side, fret: number, fromRoot = false) =>
  OPEN.map((_, string) => patternOf(formula, root, side, fromRoot).filter((s) => s.string === string).map((s) => fret + s.away).join(' ')).join(', ');

describe('patterns on the neck', () => {
  // written out by hand; the first two are the boxes that every guitarist learns first
  it.each([
    ['A minor pentatonic', 'minor-pentatonic', 0, 'higher', 5, '5 8, 5 7, 5 7, 5 7, 5 8, 5 8'],
    ['A minor pentatonic', 'minor-pentatonic', 0, 'lower', 5, '3 5, 3 5, 2 5, 2 5, 3 5, 3 5'],
    ['G major', 'major', 0, 'lower', 3, '0 2 3, 0 2 3, 0 2, 0 2, 0 1 3, 0 2 3'],
    ['D minor', 'minor', 1, 'higher', 5, '5 6 8, 5 7 8, 5 7 8, 5 7, 5 6 8, 5 6 8'],
  ] as const)('puts %s where it belongs (%s, string %i, %s)', (_name, id, root, side, fret, frets) => {
    const real = onNeck(scaleOf(id).formula, root, side, fret);
    // the G major one starts below the nut, so only what is on the neck counts
    expect(real.split(', ').map((s) => s.split(' ').filter((f) => Number(f) >= 0).join(' ')).join(', ')).toBe(frets);
  });
  it('puts an A major arpeggio where it belongs, from the root up', () => {
    expect(onNeck(chordType('maj').formula, 0, 'higher', 5, true)).toBe('5 9, 7, 7, 6, 5, 5 9');
    expect(onNeck(chordType('maj').formula, 1, 'higher', 12, true)).toBe(', 12 16, 14, 14, 14, 12');
  });

  it('has every note of the scale from the lowest string to the highest, each of them once', () => {
    for (const { id, formula } of [...SCALES, ...arpeggios])
      for (const { root, side } of everywhere) {
        const where = `${id} ${root} ${side}`;
        const spots = patternOf(formula, root, side);
        const [from, to] = side === 'lower' ? [-REACH, 0] : [0, REACH];
        for (const s of spots) {
          expect(s.away, where).toBeGreaterThanOrEqual(from);
          expect(s.away, where).toBeLessThanOrEqual(to);
          expect(s.above, where).toBe(OPEN[s.string] + s.away - OPEN[root]);
          expect(Math.abs((s.above - semitonesOf(s.degree)) % 12), where).toBe(0);
        }
        const inScale = new Set(formula.map((d) => semitonesOf(d) % 12));
        const [low, high] = [OPEN[0] + from - OPEN[root], OPEN[5] + to - OPEN[root]];
        const all = Array.from({ length: high - low + 1 }, (_, i) => low + i).filter((n) => inScale.has(((n % 12) + 12) % 12));
        expect(spots.map((s) => s.above).sort((a, b) => a - b), where).toEqual(all);
        expect(spots, where).toContainEqual({ string: root, away: 0, degree: '1', above: 0 });
      }
  });

  it('starts an arpeggio at its root, and leaves out nothing above it', () => {
    for (const { id, formula } of arpeggios)
      for (const { root, side } of everywhere) {
        const all = patternOf(formula, root, side);
        expect(patternOf(formula, root, side, true), `${id} ${root} ${side}`).toEqual(all.filter((s) => s.above >= 0));
      }
  });

  it('plays up from the lowest root and back, without skipping a note', () => {
    for (const { id, formula, arpeggio } of [...SCALES.map((s) => ({ ...s, arpeggio: false })), ...arpeggios.map((a) => ({ ...a, arpeggio: true }))])
      for (const root of ROOT_STRINGS)
        for (const side of [...SIDES, 'both'] as const) {
          const where = `${id} ${root} ${side}`;
          const route = routeOf(formula, root, side, arpeggio);
          const heights = route.map((n) => n.spot.above);
          const top = heights.indexOf(Math.max(...heights));
          const patterns = SIDES.filter((s) => side === 'both' || s === side).map((s) => patternOf(formula, root, s, arpeggio));
          const roots = patterns.map((p) => p.filter((n) => n.degree === '1').map((n) => n.above)).reduce((a, b) => a.filter((r) => b.includes(r)));
          expect(heights[0], where).toBe(Math.min(...roots));
          // a scale turns around on a root, an arpeggio on the highest note of its shape
          expect(heights[top], where).toBe(Math.max(...(arpeggio ? patterns.flat().map((n) => n.above) : roots)));
          const up = heights.slice(0, top + 1);
          expect([route[0].spot.degree, route[route.length - 1].spot.degree], where).toEqual(['1', '1']);
          expect(heights[heights.length - 1], where).toBe(heights[0]);
          expect(heights.slice(top).reverse(), where).toEqual(up);
          const steps = formula.map((d) => semitonesOf(d) % 12).sort((a, b) => a - b);
          up.forEach((h, i) => i && expect((steps.indexOf(((h % 12) + 12) % 12) - steps.indexOf(((up[i - 1] % 12) + 12) % 12) + steps.length) % steps.length, where).toBe(1));
          expect(up.length, where).toBeGreaterThan(formula.length); // at least an octave
          const reach = Math.max(...patterns[0].map((n) => n.above)); // of the lower frets
          route.forEach((n, i) => expect(n.side, where).toBe(side !== 'both' ? side : i <= top || n.spot.above > reach ? 'higher' : 'lower'));
        }
  });
  // written out by hand
  it.each([
    ['two octaves of A minor pentatonic', 'minor-pentatonic', 0, 'higher', 5, '0-5 0-8 1-5 1-7 2-5 2-7 3-5 3-7 4-5 4-8 5-5'], // and not on to the C at fret 8
    ['one octave of D major', 'major', 1, 'higher', 5, '1-5 1-7 1-9 2-5 2-7 2-9 3-6 3-7'],
    ['two octaves of G major from the low E string', 'major', 2, 'lower', 5, '0-3 0-5 1-2 1-3 1-5 2-2 2-4 2-5 3-2 3-4 3-5 4-3 4-5 5-2 5-3'],
  ] as const)('turns a scale around on its highest root: %s', (_name, id, root, side, fret, up) => {
    const played = routeOf(scaleOf(id).formula, root, side).map((n) => `${n.spot.string}-${fret + n.spot.away}`);
    expect(played.join(' ')).toBe([...up.split(' '), ...up.split(' ').reverse().slice(1)].join(' '));
  });
  it.each([
    ['A major from the low E string', 'maj', 0, 'higher', 5, '0-5 0-9 1-7 2-7 3-6 4-5 5-5 5-9', '5-5 4-5 3-6 2-7 1-7 0-9 0-5'],
    ['D major from the A string', 'maj', 1, 'both', 5, '1-5 1-9 2-7 3-7 4-7 5-5', '5-2 4-3 3-2 2-4 1-5'],
    ['G diminished from the D string', 'dim', 2, 'both', 5, '2-5 2-8 3-6 4-8 5-6 5-9', '5-6 5-3 4-2 3-3 2-5'], // the lower frets end at the G,
  ] as const)('plays an arpeggio up to the highest note of its shape: %s', (_name, id, root, side, fret, up, down) => {
    const played = routeOf(chordType(id).formula, root, side, true).map((n) => `${n.spot.string}-${fret + n.spot.away}`);
    expect(played.join(' ')).toBe(`${up} ${down}`);
  });
});

describe('the way that Play goes', () => {
  it('starts with every note of the scale in turn, up to the octave', () => {
    for (const { id, formula } of SCALES)
      for (const root of ROOT_STRINGS)
        for (const side of [...SIDES, 'both'] as const) {
          const route = routeOf(formula, root, side).slice(0, formula.length + 1);
          const [low] = route;
          expect(route.map(({ spot }) => spot.degree), `${id} ${root} ${side}`).toEqual([...formula, '1']);
          expect(route.map(({ spot }) => spot.above - low.spot.above), `${id} ${root} ${side}`).toEqual([...formula.map(semitonesOf), 12]);
        }
  });
});

describe('scales next to each other', () => {
  it.each([
    ['major', 'I ii iii IV V vi vii°', 'Imaj7 ii7 iii7 IVmaj7 V7 vi7 viiø7'],
    ['melodic-minor', 'i ii ♭III+ IV V vi° vii°', 'i(maj7) ii7 ♭III+maj7 IV7 V7 viø7 viiø7'],
    // Wikipedia names these for B: Bm(maj7), C♯7♭5, Dmaj7♯5, E♯6sus2♭5, F♯maj7, Gmaj7 and A♯m6
    ['hungarian-minor', 'i II(♭5) ♭III+ ♯IVsus2♭5 V ♭VI vii', 'i(maj7) II7♭5 ♭III+maj7 ♯IV6sus2♭5 Vmaj7 ♭VImaj7 vii(add6)'],
    ['double-harmonic-major', 'I ♭II iii iv V(♭5) ♭VI+ VIIsus2♭5', 'Imaj7 ♭IImaj7 iii(add6) iv(maj7) V7♭5 ♭VI+maj7 VII6sus2♭5'],
    ['major-pentatonic', 'I vi', 'vi7'],
    ['minor-pentatonic', 'i ♭III', 'i7'],
    ['major-blues', 'I i vi vi°', 'vi7 viø7'],
    ['minor-blues', 'i i° ♭III ♭iii', 'i7 iø7'],
    // those alike stand together
    ['whole-tone', 'I+ II+ III+ ♯IV+ ♯V+ ♭VII+', 'I+7 II+7 III+7 ♯IV+7 ♯V+7 ♭VII+7 I7♭5 II7♭5 III7♭5 ♯IV7♭5 ♯V7♭5 ♭VII7♭5'],
    ['half-whole-diminished', 'I ♭III ♯IV VI i ♭iii ♯iv vi i° ♭iii° ♯iv° vi° ♭ii° iii° v° ♭vii°', 'i7 ♭iii7 ♯iv7 vi7 I7 ♭III7 ♯IV7 VI7 I7♭5 ♭III7♭5 ♯IV7♭5 VI7♭5 iø7 ♭iiiø7 ♯ivø7 viø7 i°7 ♭iii°7 ♯iv°7 vi°7 ♭ii°7 iii°7 v°7 ♭vii°7'],
    ['whole-half-diminished', 'i° ♭iii° ♭v° vi° II IV ♭VI VII ii iv ♭vi vii ii° iv° ♭vi° vii°', 'i°7 ♭iii°7 ♭v°7 vi°7 ii7 iv7 ♭vi7 vii7 II7 IV7 ♭VI7 VII7 II7♭5 IV7♭5 ♭VI7♭5 VII7♭5 iiø7 ivø7 ♭viø7 viiø7 ii°7 iv°7 ♭vi°7 vii°7'],
  ])('finds the basic chords of %s', (id, triads, sevenths) => {
    const found = basicChords(id);
    expect(found.triads.map((c) => c.roman).join(' ')).toBe(triads);
    expect(found.sevenths.map((c) => c.roman).join(' ')).toBe(sevenths);
  });
  it('keeps the notes of every one of them in the scale', () => {
    for (const s of SCALES) {
      const inScale = new Set(s.formula.map(semitonesOf));
      const { triads, sevenths } = basicChords(s);
      for (const c of [...triads, ...sevenths]) for (const d of c.type.formula) expect(inScale, `${s.id} ${c.degree} ${d}`).toContain((semitonesOf(c.degree) + semitonesOf(d)) % 12);
    }
  });

  it('gives a mode the chords of the scale that it is a mode of', () => {
    for (const s of SCALES.filter((s) => s.formula.length === 7)) {
      const group = SCALES.filter((other) => other.group === s.group);
      const by = group.indexOf(s);
      for (const size of ['triads', 'sevenths'] as const) {
        const parent = basicChords(group[0])[size].map((c) => c.type.id);
        expect(basicChords(s)[size].map((c) => c.type.id), s.id).toEqual([...parent.slice(by), ...parent.slice(0, by)]);
      }
    }
  });

  it('calls the chords of a symmetrical scale by names that people use', () => {
    const names = (root: string, id: string, size: 'triads' | 'sevenths') => basicChords(id)[size].map((c) => symbolOf(chordIn(root, scaleOf(id), c))).join(' ');
    expect(names('C', 'whole-tone', 'triads')).toBe('Caug Daug Eaug F♯aug A♭aug B♭aug');
    expect(names('B', 'whole-tone', 'triads')).toBe('Baug D♭aug E♭aug Faug Gaug Aaug'); // not E♯aug and F𝄪aug
    expect(names('C', 'half-whole-diminished', 'triads')).toBe('C E♭ F♯ A Cm E♭m F♯m Am Cdim E♭dim F♯dim Adim C♯dim Edim Gdim B♭dim');
    expect(names('C', 'whole-half-diminished', 'triads')).toBe('Cdim E♭dim F♯dim Adim D F A♭ B Dm Fm G♯m Bm Ddim Fdim G♯dim Bdim');
    expect(names('E', 'half-whole-diminished', 'sevenths')).toBe('Em7 Gm7 B♭m7 C♯m7 E7 G7 B♭7 D♭7 E7♭5 G7♭5 B♭7♭5 D♭7♭5 Em7♭5 Gm7♭5 B♭m7♭5 C♯m7♭5 Edim7 Gdim7 B♭dim7 C♯dim7 Fdim7 G♯dim7 Bdim7 Ddim7');
    // the others keep their own notes, whatever those are called
    expect(names('G♯', 'harmonic-minor', 'triads')).toBe('G♯m A♯dim Baug C♯m D♯ E F𝄪dim');
    // the root is always the note on that step, under one of its names
    for (const s of SCALES.filter(unitOf))
      for (let pitch = 0; pitch < 12; pitch++)
        for (const c of Object.values(basicChords(s)).flat()) expect(pitchOf(chordIn(rootNames(pitch)[0], s, c).root)).toBe((pitch + semitonesOf(c.degree)) % 12);
  });

  it('spells each of them with the notes of the scale, in every key', () => {
    for (const s of SCALES)
      for (let pitch = 0; pitch < 12; pitch++) {
        const root = bestRoot(pitch, s.formula);
        const { triads, sevenths } = basicChords(s);
        if (s.formula.length === 7) for (const c of [...triads, ...sevenths]) for (const note of chord(noteAt(root, c.degree), c.type).notes) expect(scaleNotes(root, s), `${root} ${s.id} ${c.roman}`).toContain(note);
      }
  });
  it('starts a scale in the key that its plain minor or major has, where two names take as much reading', () => {
    const roots = (id: string) => [1, 3, 6, 8, 10].map((p) => bestRoot(p, scaleOf(id).formula)).join(' ');
    expect(roots('major')).toBe('D♭ E♭ F♯ A♭ B♭');
    expect(roots('minor')).toBe('C♯ E♭ F♯ G♯ B♭');
    for (const id of ['melodic-minor', 'hungarian-minor', 'harmonic-minor', 'dorian', 'minor-pentatonic']) expect(roots(id).split(' ')[0], id).toBe('C♯');
    expect(symbolOf(chordOn(1, 'mmaj7'))).toBe('C♯m(maj7)');
    expect(symbolOf(chordOn(8, 'm6'))).toBe('G♯m6');
  });

  it('knows which scale has the same notes, and where that one starts', () => {
    const relatives = Object.fromEntries(
      SCALES.map((s) => {
        const relative = relativeOf(s);
        return [s.id, relative && `${relative.scale.id} on ${relative.degree}`];
      }),
    );
    expect(relatives).toEqual({
      major: 'minor on 6', dorian: 'major on ♭7', phrygian: 'major on ♭6', lydian: 'major on 5', mixolydian: 'major on 4', minor: 'major on ♭3', locrian: 'major on ♭2',
      'major-pentatonic': 'minor-pentatonic on 6', 'minor-pentatonic': 'major-pentatonic on ♭3', 'major-blues': 'minor-blues on 6', 'minor-blues': 'major-blues on ♭3',
      'melodic-minor': null, 'dorian-b2': 'melodic-minor on ♭7', 'lydian-augmented': 'melodic-minor on 6', 'lydian-dominant': 'melodic-minor on 5',
      'mixolydian-b6': 'melodic-minor on 4', 'locrian-n2': 'melodic-minor on ♭3', 'super-locrian': 'melodic-minor on ♭2',
      'harmonic-minor': null, 'locrian-n6': 'harmonic-minor on ♭7', 'ionian-s5': 'harmonic-minor on 6', 'dorian-s4': 'harmonic-minor on 5',
      'phrygian-dominant': 'harmonic-minor on 4', 'lydian-s2': 'harmonic-minor on 3', 'super-locrian-bb7': 'harmonic-minor on ♭2',
      'harmonic-major': null, 'dorian-b5': 'harmonic-major on ♭7', 'phrygian-b4': 'harmonic-major on ♭6', 'lydian-b3': 'harmonic-major on 5',
      'mixolydian-b2': 'harmonic-major on 4', 'lydian-s2-s5': 'harmonic-major on 3', 'locrian-bb7': 'harmonic-major on ♭2',
      'hungarian-minor': 'double-harmonic-major on 5', 'mixolydian-b2-b5': 'hungarian-minor on ♭7', 'ionian-s2-s5': 'hungarian-minor on 6', 'locrian-bb3-bb7': 'hungarian-minor on ♭5',
      'double-harmonic-major': 'hungarian-minor on 4', 'lydian-s2-s6': 'hungarian-minor on 3', ultraphrygian: 'hungarian-minor on ♭2',
      'whole-tone': null, 'half-whole-diminished': 'whole-half-diminished on ♭2', 'whole-half-diminished': 'half-whole-diminished on 2',
    });
  });

  it('says "same notes" only of scales that write them the same', () => {
    let same = 0;
    for (const s of SCALES)
      for (const pitch of Array(12).keys())
        for (const key of rootNames(pitch).filter((name) => canWrite(s, name))) {
          const relative = relativeIn(s, key);
          if (!relative) continue;
          const [mine, other] = [scaleNotes(key, s), scaleNotes(relative.key, relative.scale)].map((notes) => [...notes].sort());
          expect(other.map(pitchOf).sort(), `${key} ${s.id}`).toEqual(mine.map(pitchOf).sort());
          if (relative.same) {
            expect(other, `${key} ${s.id}`).toEqual(mine);
            same++;
          } else expect(unitOf(s) || noteAt(key, relativeOf(s)!.degree).length > 2, `${key} ${s.id}`).toBeTruthy();
        }
    expect(same).toBeGreaterThan(500);
  });

  it('says truly how each scale differs from another', () => {
    const number = (d: string) => d.replace(/[♭♯]/g, '');
    for (const s of SCALES) {
      const changes = changesOf(s);
      if (!changes) {
        expect(s.id === 'major' || s.group === 'symmetrical', s.id).toBe(true);
        continue;
      }
      const { from, how, degrees } = changes;
      let made = [...from.formula];
      for (const d of degrees) {
        const was = made.findIndex((m) => number(m) === number(d));
        if (how === 'added') made.push(d);
        else if (how === 'left out') made = made.filter((m) => m !== d);
        else {
          expect(semitonesOf(d) - semitonesOf(made[was]), `${s.id} ${d}`).toBe(how === 'raised' ? 1 : -1);
          made[was] = d;
        }
      }
      expect(made.sort((a, b) => semitonesOf(a) - semitonesOf(b)), s.id).toEqual([...s.formula]);
    }
    expect(SCALES.flatMap((s) => (blueNoteOf(s) ? [`${s.id} ${blueNoteOf(s)}`] : []))).toEqual(['major-blues ♭3', 'minor-blues ♭5']);
  });

  it('can be written in all twelve keys, with their chords', () => {
    for (const s of SCALES)
      for (let pitch = 0; pitch < 12; pitch++) {
        const root = bestRoot(pitch, s.formula);
        const notes = scaleNotes(root, s);
        if (notes.length === 7) expect(new Set(notes.map((n) => n[0])).size, `${root} ${s.id}`).toBe(7);
        const { triads, sevenths } = basicChords(s);
        for (const c of [...triads, ...sevenths]) expect(shapesFor(chordIn(root, s, c)).length, `${root} ${s.id} ${c.degree}`).toBeGreaterThan(0);
      }
    const inText = (ids: string[]) => ids.map((id) => nameInText(scaleOf(id)));
    expect(inText(['dorian', 'minor-pentatonic', 'hungarian-minor', 'major'])).toEqual(['Dorian', 'minor pentatonic', 'Hungarian minor', 'major']);
    expect(inText(['harmonic-major', 'super-locrian', 'mixolydian-b2-b5', 'whole-tone', 'half-whole-diminished'])).toEqual(['harmonic major', 'Super Locrian', 'Mixolydian ♭2 ♭5', 'whole tone', 'half-whole diminished']);
  });
});

describe('chords that only the unusual scales have', () => {
  it('say what they sound like', () => {
    expect(SCALE_ONLY.map(soundsLike)).toEqual(['', '♭♭7 sounds like 6', '♭♭3 sounds like 2', '♭♭3 sounds like 2, ♭♭7 like 6']);
    expect(soundsLike(chordType('dim7'))).toBe(''); // where ♭♭7 is the usual name
  });
  it('have shapes with every note, the root in the bass and a finger for each note', () => {
    for (const type of SCALE_ONLY) {
      const all = moveableShapes(type);
      expect(new Set(all.map((s) => s.group)), type.id).toEqual(new Set(['E', 'A', 'D']));
      for (const s of all) {
        const root = { E: 0, A: 1, D: 2 }[s.group];
        expect(s.degrees[root], s.id).toBe('1');
        expect(new Set(s.degrees.filter((d) => d != null)), s.id).toEqual(new Set(type.formula));
        const played = s.frets.flatMap((f, i) => (f == null ? [] : [OPEN[i] + f]));
        expect(Math.min(...played), s.id).toBe(OPEN[root]);
        s.frets.forEach((f, i) => expect(f == null, s.id).toBe(s.fingers[i] == null));
        s.frets.forEach((f, i) => s.frets.forEach((g, j) => f != null && g != null && (s.fingers[i]! < s.fingers[j]! ? expect(f, s.id).toBeLessThanOrEqual(g) : s.fingers[i] === s.fingers[j] && expect(f, s.id).toBe(g))));
      }
      for (let pitch = 0; pitch < 12; pitch++) expect(shapesFor(chordOn(pitch, type)).length, `${type.id} ${pitch}`).toBeGreaterThan(2);
    }
  });
});

describe('arpeggios', () => {
  it('are the ten that were asked for', () => {
    expect(arpeggios.map((t) => `${t.name}: ${t.formula.join(' ')}`)).toEqual([
      'major: 1 3 5', 'minor: 1 ♭3 5', 'diminished: 1 ♭3 ♭5', 'augmented: 1 3 ♯5',
      'major 7: 1 3 5 7', 'minor 7: 1 ♭3 5 ♭7', 'dominant 7: 1 3 5 ♭7', 'diminished 7: 1 ♭3 ♭5 ♭♭7', 'augmented 7: 1 3 ♯5 ♭7', 'minor 7 flat 5: 1 ♭3 ♭5 ♭7',
    ]);
  });
});

describe('the chord chart', () => {
  it('has moveable shapes from the low E, A and D string for every kind', () => {
    expect(new Set(CHART_IDS).size).toBe(CHART_IDS.length);
    expect(CHART.map((g) => g.title)).toEqual(['Major', 'Minor', 'Dominant', 'Diminished', 'Augmented', 'Suspended and power']);
    for (const id of CHART_IDS) expect(new Set(moveableShapes(id).map((s) => s.group)), id).toEqual(new Set(['E', 'A', 'D']));
  });
  it('finds each of them again in every key', () => {
    for (const id of CHART_IDS)
      for (let pitch = 0; pitch < 12; pitch++) {
        const c = chordOn(pitch, id);
        for (const s of moveableShapes(id)) {
          const real = shapesFor(c).filter((r) => isMoved(r.frets, s.frets));
          expect(real.length, `${symbolOf(c)} ${s.id}`).toBeGreaterThan(0);
          const root = { E: 0, A: 1, D: 2 }[s.group];
          expect((OPEN[root] + real[0].frets[root]!) % 12, `${symbolOf(c)} ${s.id}`).toBe(pitch);
        }
      }
  });
  it('can sound every shape without a key', () => {
    for (const id of CHART_IDS) for (const s of moveableShapes(id)) for (const f of heard(s.frets)) if (f != null) expect(f, s.id).toBeGreaterThanOrEqual(0);
  });
  it('tells a shape that was moved from another one', () => {
    expect(isMoved([1, 3, 3, 2, 1, 1], [5, 7, 7, 6, 5, 5])).toBe(true);
    expect(isMoved([1, 3, 3, 2, 1, 1], [5, 7, 7, 5, 5, 5])).toBe(false);
    expect(isMoved([null, 3, 2, 0, 1, null], [null, 5, 4, 2, 3, null])).toBe(true);
    expect(isMoved([null, 3, 2, 0, 1, 0], [null, 5, 4, 2, 3, null])).toBe(false);
  });
});

describe('addresses of patterns', () => {
  const ids: Record<PatternPage, readonly string[]> = { scale: SCALES.map((s) => s.id), arpeggio: ARPEGGIOS, chart: ['', ...CHART_IDS] };
  it('lead back to the same pattern', () => {
    const keys = [null, ...Array.from({ length: 12 }, (_, p) => rootNames(p)).flat()];
    for (const page of Object.keys(ids) as PatternPage[]) for (const id of ids[page]) for (const key of keys) expect(patternFromHash(page, patternHash(page, key, id), ids[page]), patternHash(page, key, id)).toEqual({ key, id });
    expect(patternHash('scale', 'C♯', 'minor-pentatonic')).toBe('#scale=Cs-minor-pentatonic');
    // the chords of a scale can start on a note with a double sign, such as F𝄪 in G♯ harmonic minor
    for (const root of ['F𝄪', 'B♭♭']) {
      expect(patternFromHash('arpeggio', patternHash('arpeggio', root, 'maj7'), ids.arpeggio)).toEqual({ key: root, id: 'maj7' });
      expect(symbolOf(chordFromHash(chordHash({ root, type: chordType('dim') }))!)).toBe(`${root}dim`);
    }
  });
  it('ignore anything they cannot read', () => {
    for (const bad of ['', '#scale=', '#scale=H-major', '#scale=C-nothing', '#scale=Cmajor', '#arpeggio=C-maj', '#scale=C-major<b>', '#scale=C']) expect(patternFromHash('scale', bad, ids.scale), bad).toBeNull();
  });
});
