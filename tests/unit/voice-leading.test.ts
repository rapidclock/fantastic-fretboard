import { describe, expect, it, test } from 'vitest';
import { PROGRESSIONS, type Progression } from '../../src/data/progressions';
import { homeName } from '../../src/lib/progressions/keys';
import { barsOf, byId } from '../../src/lib/progressions/related';
import { headsHtml, sayChange } from '../../src/lib/voice-leading/heads';
import { levelsOf } from '../../src/lib/voice-leading/loudness';
import { barreLoop, changesIn, easiest, gripsOf, isSameSet, loopsOn, middleOf, movement, nearest, placesOf, SETS, stopsIn, stringsFor, type Grip, type Stop, type Strings } from '../../src/lib/voice-leading/paths';
import { tileHtml } from '../../src/lib/voice-leading/tile';

const get = (id: string): Progression => byId(id)!;
const stopsOf = (progression: Progression, home: number): Stop[] => stopsIn(changesIn(progression).changes, homeName(progression, home));
const [GBE, DGBE]: Strings[] = [{ low: 3, count: 3 }, { low: 2, count: 4 }];
const fretsOf = (loop: readonly Grip[]) => loop.map(({ frets }) => frets.join(' ')).join(' | ');

/* What is right is worked out here once more, from a guitar's tuning and the steps in each chord, and not with the code under test. */
const TUNING = [40, 45, 50, 55, 59, 64];
const STEPS = { maj: [0, 4, 7], m: [0, 3, 7], '7': [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11] };
const DEGREES: Record<number, string> = { 0: '1', 3: '♭3', 4: '3', 7: '5', 10: '♭7', 11: '7' };
const LETTERS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const SIGNS: Record<string, number> = { '♯': 1, '♭': -1, '𝄪': 2, '𝄫': -2 };
const pitchOfName = (name: string) => [...name].slice(1).reduce((sum, sign) => sum + SIGNS[sign], LETTERS[name[0]] + 24) % 12;
/** The third above any C is some E, and the seventh some B. */
const letterAbove = (name: string, degree: string) => 'CDEFGAB'[('CDEFGAB'.indexOf(name[0]) + Number(degree.at(-1)) - 1) % 7];
const sorted = (all: Iterable<number>) => [...all].sort((a, b) => a - b);

/** Everything that is wrong with one way to hold a chord. */
function wrongWith({ low, frets, tones }: Grip, { numeral }: Stop, home: number, tonic: string, { low: lowest, count }: Strings): string[] {
  const root = (home + numeral.semitones) % 12;
  const letter = letterAbove(tonic, numeral.degree);
  const steps: number[] = STEPS[numeral.quality];
  const bass = numeral.bass === undefined ? undefined : (home + numeral.bassSemitones! - root + 24) % 12;
  const all = bass === undefined || steps.includes(bass) ? steps : [...steps, bass];
  const wanted = all.length > count ? all.filter((step) => step !== 7) : all;
  const heights = frets.map((fret, i) => TUNING[low + i] + fret);
  const has = heights.map((height) => (height - root + 120) % 12);
  const pressed = frets.filter(Boolean);
  return [
    (low !== lowest || frets.length !== count) && 'other strings',
    frets.some((fret) => !Number.isInteger(fret) || fret < 0 || fret > 12) && 'off the neck',
    sorted(new Set(has)).join() !== sorted(wanted).join() && 'other notes',
    wanted.length < count && has[0] !== has.at(-1) && 'the wrong note twice',
    bass !== undefined && has[0] !== bass && 'the wrong bass',
    heights.some((height, i) => i > 0 && height <= heights[i - 1]) && 'strings that cross',
    Math.max(...pressed) - Math.min(...pressed) > 4 && 'too wide for a hand',
    tones.some(({ note }, i) => pitchOfName(note) !== heights[i] % 12) && 'a wrong name',
    tones.some(({ note }, i) => note[0] !== (has[i] in DEGREES ? letterAbove(letter, DEGREES[has[i]]) : letterAbove(tonic, numeral.bass!))) && 'a wrong letter',
    tones.some(({ degree }, i) => has[i] in DEGREES && degree !== DEGREES[has[i]]) && 'a wrong degree',
  ].filter((what) => what !== false);
}

describe('every progression in every key', () => {
  const keys = Array.from({ length: 12 }, (_, home) => home);
  const nameOf = ({ low, count }: Strings) => ['low E', 'A', 'D', 'G', 'B', 'high E'].slice(low, low + count).join(' ');
  test.each(SETS.map((set) => [nameOf(set), set] as const))('is right on %s', (_, set) => {
    const wrong: string[] = [];
    let held = 0;
    for (const progression of PROGRESSIONS)
      for (const home of keys) {
        const stops = stopsOf(progression, home);
        const loops = loopsOn(stops, set);
        if (!loops.length) continue;
        held++;
        const barred = barreLoop(stops, set);
        const say = (what: string) => wrong.push(`${progression.id} in ${home}: ${what}`);
        for (const loop of [...loops, barred]) {
          if (loop.length !== stops.length) say(`${loop.length} chords`);
          loop.forEach((grip, i) => wrongWith(grip, stops[i], home, homeName(progression, home), set).forEach((what) => say(`${stops[i].numeral.text} at ${grip.frets}: ${what}`)));
        }
        if (Math.min(...loops.map(movement)) > movement(barred)) say('moves more than without voice leading');
        // without it every root is on one string, if there is one that can have them all. A chord with a bass of its own goes by that
        const voices = Array.from({ length: set.count }, (_, voice) => voice);
        const isRoot = ({ tones }: Grip, voice: number) => tones[voice].degree === '1';
        const plain = stops.map(({ numeral }) => numeral.bass === undefined);
        if (voices.some((voice) => stops.every(({ chord }, i) => !plain[i] || gripsOf(chord, set).some((grip) => isRoot(grip, voice)))) &&
          !voices.some((voice) => barred.every((grip, i) => !plain[i] || isRoot(grip, voice)))) say('its roots leave their string');
        // two places differ in more than half of their chords
        const places = [...placesOf(stops, set).values()];
        if (places.some((a, i) => places.slice(0, i).some((b) => a.filter((grip, at) => grip.frets.join() === b[at].frets.join()).length * 2 >= a.length))) say('two places are much the same');
        if (new Set(places.map((loop) => movement(loop) < movement(barred))).size > 1) say('the switch makes no difference at one of the places');
      }
    expect(wrong).toEqual([]);
    expect(held).toBeGreaterThan(PROGRESSIONS.length * 12 * 0.9);
  });

  it('opens somewhere, on four strings where a chord has four notes', () => {
    for (const progression of PROGRESSIONS)
      for (const home of keys) {
        const stops = stopsOf(progression, home);
        const strings = stringsFor(stops);
        const places = placesOf(stops, strings);
        expect(places.size, `${progression.id} in ${home}`).toBeGreaterThan(0);
        expect(places.size).toBeLessThanOrEqual(3);
        const least = movement(places.get(easiest(places))!);
        for (const set of SETS.filter(({ count }) => count === strings.count))
          for (const loop of loopsOn(stops, set)) expect(movement(loop), `${progression.id} in ${home}`).toBeGreaterThanOrEqual(least);
        const most = Math.max(...stops.map(({ numeral }) => STEPS[numeral.quality].length));
        if (most === 4) expect(strings.count, progression.id).toBe(4);
      }
  });
});

describe('a path', () => {
  it('has the least movement of all there are', () => {
    for (const id of ['I-vi-IV-V', 'i-bVII-bVI-V', 'I-VI7-II7-V7'])
      for (const home of [0, 5, 10])
        for (const set of SETS) {
          const stops = stopsOf(get(id), home);
          const choices = stops.map(({ chord }) => gripsOf(chord, set));
          const all = choices.reduce<Grip[][]>((loops, grips) => loops.flatMap((loop) => grips.map((grip) => [...loop, grip])), [[]]);
          expect(Math.min(...loopsOn(stops, set).map(movement)), `${id} in ${home} on ${set.low}, ${set.count}`).toBe(Math.min(...all.map(movement)));
        }
  });

  it('is one that is known', () => {
    const places = placesOf(stopsOf(get('I-vi-IV-V'), 0), GBE);
    expect([...places.keys()]).toEqual(['low', 'middle', 'high']);
    expect(easiest(places)).toBe('middle');
    expect(fretsOf(places.get('middle')!)).toBe('5 5 3 | 5 5 5 | 5 6 5 | 4 3 3');
    expect(movement(places.get('middle')!)).toBe(2 + 1 + 1 + 3 + 2 + 1 + 2);
    expect(fretsOf(places.get('low')!)).toBe('0 1 0 | 2 1 0 | 2 1 1 | 4 3 3');
  });

  it('opens in the middle, where no other place has less movement', () => {
    const [loop, more] = [[5, 4], [5, 3]].map((frets) => frets.map((fret): Grip => ({ low: 0, frets: [fret], tones: [] })));
    expect(easiest(new Map([['low', loop], ['middle', loop], ['high', loop]]))).toBe('middle');
    expect(easiest(new Map([['low', loop], ['middle', more], ['high', loop]]))).toBe('low');
    expect(easiest(new Map([['low', more], ['high', loop]]))).toBe('high');
  });

  it('is nowhere on strings where one of the chords cannot be held', () => {
    const stops = stopsOf(get('descending-bass-minor'), 9); // Am E/G♯ Am/G D/F♯ F G
    expect(SETS.filter((set) => loopsOn(stops, set).length)).toEqual([GBE, { low: 2, count: 3 }, DGBE, { low: 1, count: 4 }]);
    expect(gripsOf(stops[2].chord, { low: 1, count: 3 })).toEqual([]);
  });
});

describe('changes', () => {
  it('counts a chord once for as long as it lasts, and a loop that ends where it began is closed', () => {
    const blues = changesIn(get('12-bar'));
    expect(blues.changes.map(({ numeral }) => numeral.text)).toEqual(['I7', 'IV7', 'I7', 'V7', 'IV7']);
    expect(blues.end).toHaveLength(1);
    const pop = changesIn(get('I-V-vi-IV'));
    expect(pop.changes.map(({ spans }) => spans)).toEqual([[0], [1], [2], [3]]);
    expect(pop.end).toEqual([]);
  });

  it('keeps every cell of the page', () => {
    for (const progression of PROGRESSIONS) {
      const { changes, end } = changesIn(progression);
      const spans = [...changes.flatMap((change) => change.spans), ...end];
      expect(spans, progression.id).toEqual(spans.map((_, i) => i));
      expect(changes.length, progression.id).toBeGreaterThan(1);
    }
  });
});

it('goes to the nearest strings that can be played', () => {
  const free = SETS.filter(({ low, count }) => count === 3 || low === 2);
  expect(nearest(free, 1, 3)).toEqual({ low: 1, count: 3 });
  expect(nearest(free, 0, 4)).toEqual(DGBE);
  expect(nearest(free.filter(({ count }) => count === 3), 2, 4)).toEqual({ low: 2, count: 3 });
  expect(isSameSet(GBE, { low: 3, count: 3 })).toBe(true);
});

it('says every note of a chord and where it goes', () => {
  const loop = placesOf(stopsOf(get('I-vi-IV-V'), 0), GBE).get('low')!;
  expect(sayChange({ loop }, 0)).toBe('Open G string: G. B string, fret 1: C. Open high E string: E. Then G moves up 2 to A, C stays, E stays');
  expect(sayChange({ loop }, 3)).toMatch(/Then .* to C, /); // on to the first chord again
  expect(middleOf(loop)).toBeLessThan(3);
});

describe('how loud each note is', () => {
  const grip = (...frets: number[]): Grip => ({ low: 2, frets, tones: [] });
  const power = (levels: number[]) => levels.reduce((sum, level) => sum + level ** 2, 0);

  it('is the same for all where nothing stands out', () => {
    expect(levelsOf(grip(5, 5, 3), null)).toEqual([1, 1, 1]);
    expect(levelsOf(grip(5, 5, 3), grip(5, 5, 3))).toEqual([1, 1, 1]);
    expect(levelsOf(grip(5, 5, 3), grip(4, 4, 2))).toEqual([1, 1, 1]);
    expect(power(levelsOf(grip(5, 5, 5, 3), null))).toBeCloseTo(3);
  });

  it('brings out the notes that move, in a strum that is no louder as a whole', () => {
    const [moves, stays, moves2] = levelsOf(grip(5, 6, 5), grip(4, 6, 3));
    expect(moves).toBe(moves2);
    expect(moves / stays).toBeGreaterThan(1.5);
    for (const [now, before] of [[grip(5, 6, 5), grip(4, 6, 3)], [grip(5, 5, 6, 5), grip(5, 5, 5, 3)], [grip(5, 5, 6, 5), grip(4, 5, 5, 3)]]) expect(power(levelsOf(now, before))).toBeCloseTo(3);
    // one that moves alone would have to be louder than any note on the other pages
    for (const frets of [[5, 5, 5], [5, 5, 5, 5]]) {
      const levels = levelsOf(grip(...frets), grip(...frets.slice(1), 3));
      expect(levels.at(-1)).toBe(1.36);
      expect(power(levels)).toBeLessThan(3);
    }
  });
});

it('marks every bar', () => {
  const barsIn = (progression: Progression) => {
    const { changes, end } = changesIn(progression);
    const stops = stopsIn(changes, homeName(progression, 0));
    const cells = [...headsHtml(progression, stops, end, { loop: placesOf(stops, stringsFor(stops)).values().next().value! }).matchAll(/--bars:([\d.]+)/g)].map(([, bars]) => Number(bars));
    return end.length ? cells : cells.slice(0, -1); // otherwise the last cell is the way back to the start
  };
  expect(barsIn(get('12-bar'))).toEqual([4, 2, 2, 1, 1, 2]);
  expect(barsIn(get('12-bar-quick'))).toEqual([1, 1, 2, 2, 2, 1, 1, 2]);
  for (const progression of PROGRESSIONS) {
    const bars = barsOf(progression);
    if (bars.every((chords) => chords.length === 1)) expect(barsIn(progression).reduce((a, b) => a + b), progression.id).toBe(bars.length);
  }
});

it('draws the first changes on the way in', () => {
  const all = (html: string, what: RegExp) => [...html.matchAll(what)].map(([, one]) => one);
  const marks = (progression: Progression) => all(tileHtml(progression, 0), /<(circle|rect)/g);
  // C E G, C E A, C F A, B D G and C E G again
  const known = tileHtml(get('I-vi-IV-V'), 0);
  expect(marks(get('I-vi-IV-V')).map((mark) => mark === 'rect')).toEqual([true, false, false, false, false, true, false, true, false, false, false, true, true, false, false]);
  expect(all(known, /class="(stays|moves)"/g)).toEqual(['stays', 'stays', 'moves', 'stays', 'moves', 'stays', 'moves', 'moves', 'moves', 'moves', 'moves', 'stays']);
  expect(all(known, /class="(tip)"/g)).toHaveLength(7);
  expect(marks(get('I-IV'))).toHaveLength(3 * 3);
  expect(marks(get('12-bar'))).toHaveLength(5 * 4);
  for (const progression of PROGRESSIONS) expect(tileHtml(progression, 0), progression.id).not.toMatch(/NaN|undefined|Infinity/);
});
