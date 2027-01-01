import { describe, expect, it } from 'vitest';
import { Engine, freshState } from '../../src/lib/trainer/engine';
import { degreeOf, hook, INTERVALS, moveLine, nameOf, placeFor, placeNear, rootFrets, SHAPE_ORDER, SHAPE_STEPS, shapeLine, SHAPES, titleOf, tour, whyLine, type Shape } from '../../src/lib/trainer/shapes';

// Everything is worked out a second way here, from the open strings and a table of intervals written by hand.
const OPEN: Record<string, number> = { 'low E': 40, A: 45, D: 50, G: 55, B: 59, 'high E': 64 };
const NAMES = Object.keys(OPEN);
const MIDI = Object.values(OPEN);
const TABLE: Record<number, [degree: string, name: string]> = {
  1: ['♭2', 'minor 2nd'], 2: ['2', 'major 2nd'], 3: ['♭3', 'minor 3rd'], 4: ['3', 'major 3rd'], 5: ['4', 'perfect 4th'], 6: ['♯4/♭5', 'tritone'],
  7: ['5', 'perfect 5th'], 8: ['♭6', 'minor 6th'], 9: ['6', 'major 6th'], 10: ['♭7', 'minor 7th'], 11: ['7', 'major 7th'], 12: ['8', 'octave'],
};
const FRETS: Record<number, string> = { 0: 'same fret', 1: 'one fret up', 2: 'two frets up', 3: 'three frets up', 4: 'four frets up', [-1]: 'one fret back', [-2]: 'two frets back', [-3]: 'three frets back' };
/** Between these two the strings are four half steps apart and not five. */
const isAcross = (a: number, b: number) => Math.min(a, b) <= 3 && Math.max(a, b) >= 4;
const all = SHAPE_ORDER.map((id) => SHAPES.get(id)!);
/** Half steps from the root to the note, worked out on the strings. */
const wayOf = (s: Shape) => MIDI[s.from[0] + s.over] + s.frets - MIDI[s.from[0]];
const sameStrings = (s: Shape, semis: number) => all.find((t) => t.over === s.over && t.crosses === s.crosses && t.lower === s.lower && t.semis === semis)!;

describe('the shapes', () => {
  it('cover every note within an octave and in reach of the hand, each pair of strings once', () => {
    const wanted = new Map<string, number>();
    for (let a = 0; a < 6; a++)
      for (let b = Math.max(0, a - 2); b <= Math.min(5, a + 2); b++)
        for (let frets = -3; frets <= 4; frets++) {
          const way = MIDI[b] + frets - MIDI[a];
          if (way && Math.abs(way) <= 12) wanted.set(`${a} ${b} ${frets}`, way);
        }
    const found = new Map<string, number>();
    for (const s of SHAPES.values())
      for (const a of s.from) {
        const key = `${a} ${a + s.over} ${s.frets}`;
        expect(found.has(key), key).toBe(false);
        found.set(key, MIDI[a + s.over] + s.frets - MIDI[a]);
        // the number counts up from the root, also to a note below it
        expect((found.get(key)! + 12) % 12, key).toBe(s.semis % 12);
        expect(found.get(key)! < 0, key).toBe(s.lower);
      }
    expect([...found].sort()).toEqual([...wanted].sort());
    expect(found.size).toBe(177);
  });

  it('are 66, and all the higher ones come before the lower ones', () => {
    expect(SHAPES.size).toBe(66);
    expect([...SHAPE_ORDER].sort()).toEqual([...SHAPES.keys()].sort());
    expect(new Set(SHAPE_ORDER).size).toBe(66);
    expect(all.map((s) => s.lower)).toEqual([...Array(33).fill(false), ...Array(33).fill(true)]);
  });

  it('are a fret off where they cross between G and B, and nowhere else', () => {
    for (const s of all) {
      const usual = wayOf(s) - 5 * s.over;
      for (const a of s.from) expect(isAcross(a, a + s.over), s.id).toBe(s.crosses);
      expect(s.frets - usual, s.id).toBe(s.crosses ? Math.sign(s.over) : 0);
      if (s.crosses) expect(whyLine(s)).toBe(`G and B are tuned one fret closer than the other strings, so everything moves ${s.frets > usual ? 'up' : 'back'} one fret.`);
    }
    expect(all.filter((s) => s.crosses)).toHaveLength(30);
  });
});

describe('the words', () => {
  it('name every shape', () => {
    for (const s of all) {
      const [degree, name] = TABLE[s.semis];
      expect([degreeOf(s.semis), nameOf(s.semis)]).toEqual([degree, name]);
      const way = s.lower ? 'lower' : 'higher';
      const across = s.lower ? 'B to G' : 'G to B';
      const strings = Math.abs(s.over);
      const far = strings === 2 && s.crosses;
      // a note a 4th below the root is its 5, so below the root only the number is true
      const where = [
        `on the same string${s.lower ? `, ${FRETS[s.frets]}` : ''}`,
        s.crosses ? `from the ${across.replace('to', 'to the')} string` : `on the next ${way} string`,
        `two strings ${way}${far ? ` from the ${s.from.map((a) => NAMES[a]).join(' or ')} string` : ''}`,
      ];
      expect(titleOf(s)).toBe(`${s.lower ? `the ${degree}${strings === 2 ? ',' : ''}` : name} ${where[strings]}`);
      const first = s.lower ? (far ? 'Two strings lower' : 'Lower than the root') : name[0].toUpperCase() + name.slice(1) + (far ? ', two strings higher' : '');
      expect(shapeLine(s)).toBe(`${first}, ${FRETS[s.frets]}.`);
      expect(moveLine(s)).toBe(`${['Same string', s.crosses ? across : `Next ${way} string`, `Two strings ${way}`][strings]}, ${FRETS[s.frets]}.`);
    }
    expect(new Set(all.map(titleOf)).size).toBe(66);
  });

  it('only point to shapes that were met before', () => {
    const semisOf = (degree: string) => (degree === 'octave' ? 12 : Number(Object.keys(TABLE).find((k) => TABLE[Number(k)][0] === degree)));
    all.forEach((s, i) => {
      const says = hook(s);
      const isMet = (semis: number) => expect(all.indexOf(sameStrings(s, semis)), says).toBeLessThan(i);
      const step = /^(One fret|Two frets) (above|below) the (\S+)\.$/.exec(says);
      if (step) {
        const other = semisOf(step[3]);
        isMet(other);
        expect(s.frets - sameStrings(s, other).frets, `${titleOf(s)}: ${says}`).toBe((step[1] === 'One fret' ? 1 : 2) * (step[2] === 'above' ? 1 : -1));
      } else if (says === 'Right between the 4 and the 5.') {
        isMet(5);
        isMet(7);
        expect([sameStrings(s, 5).frets + 1, sameStrings(s, 7).frets - 1]).toEqual([s.frets, s.frets]);
      } else if (s.crosses) expect(says).toBe(`One fret ${s.lower ? 'lower' : 'higher'} than on the other strings.`);
      else if (says === 'On one string, every fret is a half step.') expect([s.over, s.frets]).toEqual([0, wayOf(s)]);
      else {
        const five = SHAPES.get('7/-1')!;
        // the notes of a chord, from its lowest up, in half steps
        const chord = [0, wayOf(s), wayOf(five)].sort((a, b) => a - b).map((n, _, [low]) => n - low);
        const facts: Record<string, () => unknown> = {
          'Root and 5 together are a power chord.': () => wayOf(s) === 7,
          'The same note, an octave higher.': () => wayOf(s) === 12,
          'The same note, an octave lower.': () => wayOf(s) === -12,
          'These strings are tuned in 4ths.': () => s.from.every((a) => MIDI[a + 1] - MIDI[a] === 5) && wayOf(s) === 5,
          'A power chord with the 5 at the bottom.': () => wayOf(s) === -5,
          // turned around, it is the very first shape: next string, two frets up
          'From the 4 up to the root is the power chord shape.': () => wayOf(s) === -7 && -s.over === SHAPES.get('7/1')!.over && -s.frets === SHAPES.get('7/1')!.frets,
          // C and the A below it
          'In a major key, this is the root of the relative minor.': () => wayOf(s) === -3,
          // 3 5 1 of a major chord is a minor 3rd and a 4th, and ♭3 5 1 of a minor one a major 3rd and a 4th
          'With the 5 on the string between them, a major chord.': () => s.over === -2 && five.over === -1 && chord.join() === '0,3,8',
          'With the 5 on the string between them, a minor chord.': () => s.over === -2 && five.over === -1 && chord.join() === '0,4,9',
        };
        expect(facts[says]?.(), `${titleOf(s)}: ${says}`).toBe(true);
      }
    });
  });

  it('say what is in each step', () => {
    for (const { name, ids, lower } of SHAPE_STEPS) {
      const inside = ids.map((id) => SHAPES.get(id)!);
      const across = /^(G to B|B to G): /.exec(name)?.[1];
      for (const s of inside) {
        expect(s.lower, name).toBe(!!lower);
        expect(s.crosses, name).toBe(!!across);
      }
      if (across) expect(across).toBe(lower ? 'B to G' : 'G to B');
      expect(name.includes('along one string')).toBe(inside.every((s) => s.over === 0));
      expect(name.includes('three frets back')).toBe(inside.every((s) => s.frets === -3));
      const said = name.replace(/^(G to B|B to G): |, three frets back$/g, '').toLowerCase();
      // below the root there are numbers, and above it names: "3rds" for the major and the minor one
      const words = (semis: number) => (lower ? TABLE[semis][0] : TABLE[semis][1].split(' ').at(-1)!);
      const listed = lower ? said.match(/♯4\/♭5|♭?\d/g)! : said.match(/\d(?:st|nd|rd|th)|octave|tritone/g)!;
      expect([...new Set(inside.map((s) => words(s.semis)))].sort(), name).toEqual([...new Set(listed)].sort());
    }
  });
});

describe('their places', () => {
  it('are on the neck, up to fret 11, and sound right', () => {
    let places = 0;
    for (const s of all)
      for (const a of s.from)
        for (const f of rootFrets(s)) {
          const [root, note] = placeNear(s, [a, f]);
          expect(root).toEqual([a, f]);
          expect(MIDI[note[0]] + note[1] - MIDI[root[0]] - root[1]).toBe(wayOf(s));
          for (const fret of [root[1], note[1]]) expect(fret).toBeGreaterThanOrEqual(0);
          for (const fret of [root[1], note[1]]) expect(fret).toBeLessThanOrEqual(11);
          places++;
        }
    expect(places).toBe(1772);
  });

  /** What kind of question a shape gets when they take turns. */
  const kindOf = (s: Shape, asked: number) => {
    const engine = new Engine({ ...freshState().iv, set: { per: 2, mode: 'mix', u: 1 } }, undefined, INTERVALS);
    engine.meet(s.id, true);
    engine.state.it[s.id].n = asked;
    return engine.kindFor(s.id) as 'name' | 'find';
  };

  it('change with every question, and naming and finding each get everywhere before one comes again', () => {
    for (const s of all) {
      const frets = rootFrets(s);
      const everywhere = s.from.length * frets.length;
      const seen = { name: new Set<string>(), find: new Set<string>() };
      let before: number | undefined;
      for (let asked = 0; asked < 2 * everywhere; asked++) {
        const [root, note] = placeFor(s, asked);
        expect(s.from).toContain(root[0]);
        expect(frets).toContain(root[1]);
        expect(note).toEqual([root[0] + s.over, root[1] + s.frets]);
        expect(root[1], `${s.id}, question ${asked + 1}`).not.toBe(before);
        before = root[1];
        seen[kindOf(s, asked)].add(String(root));
      }
      expect([seen.name.size, seen.find.size], s.id).toEqual([everywhere, everywhere]);
    }
  });

  it('start on another fret than the shape that was new before', () => {
    const first = SHAPE_ORDER.map((id) => placeFor(SHAPES.get(id)!, 0)[0][1]);
    for (let i = 1; i < first.length; i++) expect(first[i], `${SHAPE_ORDER[i - 1]} and ${SHAPE_ORDER[i]}`).not.toBe(first[i - 1]);
  });

  it('are never on the fret of the question before', () => {
    for (const s of all)
      for (let asked = 0; asked < 60; asked++)
        for (let fret = 0; fret < 12; fret++) {
          const [root] = placeFor(s, asked, [3, fret]);
          expect(root[1]).not.toBe(fret);
          expect(rootFrets(s)).toContain(root[1]);
        }
  });

  it('use every string for both kinds of question in turn', () => {
    for (const s of all) {
      const strings = { name: [] as number[], find: [] as number[] };
      for (let asked = 0; asked < 2 * s.from.length; asked++) strings[kindOf(s, asked)].push(placeFor(s, asked)[0][0]);
      for (const kind of ['name', 'find'] as const) expect(strings[kind].sort(), `${s.id}, ${kind}`).toEqual(s.from);
    }
  });

  it('of an introduction are three different ones without open strings', () => {
    for (const s of all) {
      const places = tour(s);
      expect(new Set(places.map(String)).size, s.id).toBe(3);
      for (const [root, note] of places) {
        expect(s.from).toContain(root[0]);
        expect(note).toEqual([root[0] + s.over, root[1] + s.frets]);
        expect(Math.min(root[1], note[1])).toBeGreaterThanOrEqual(1);
        expect(Math.max(root[1], note[1])).toBeLessThanOrEqual(11);
      }
      expect(new Set(places.map(([root]) => root[0])).size).toBe(Math.min(3, s.from.length)); // on as many strings as there are
    }
  });

  it('follow a press as closely as they can', () => {
    const five = SHAPES.get('7/1')!; // its root can be on the low E, A, D and B string, up to fret 9
    expect(five.from).toEqual([0, 1, 2, 4]);
    expect(placeNear(five, [1, 4])).toEqual([[1, 4], [2, 6]]);
    expect(placeNear(five, [5, 12])).toEqual([[4, 9], [5, 11]]);
    expect(placeNear(five, [3, 0])).toEqual([[2, 0], [3, 2]]);
  });
});
