import { describe, expect, it } from 'vitest';
import { countOf, rowsOf } from '../../src/lib/metronome/bar-view';
import { barsOf, clock, inWords, numbered, secondsTo, temposOf, widths, type Climb } from '../../src/lib/metronome/climb';
import { between, degreesOf, Wheel } from '../../src/lib/metronome/dial';
import { beatsOf, clampTempo, countedNotes, groupings, meterOf, spokenNote, tempoName, type Bottom } from '../../src/lib/metronome/meter';
import * as p from '../../src/lib/metronome/pattern';
import { Sequencer, type Place, type Program } from '../../src/lib/metronome/sequencer';
import { clickSounds, cutClips, CLICK_SOUNDS, DRUMS, drumSounds, type ClickSound, type Drum } from '../../src/lib/metronome/sounds';
import { Taps } from '../../src/lib/metronome/tap';

const RATE = 48000;
/** Plays block by block, as a sound card does, and returns the sample that every click starts on. */
function record(rate = RATE) {
  const hits: { at: number; lanes: number }[] = [];
  const places: Place[] = [];
  let frame = 0;
  let ended = 0;
  const sequencer = new Sequencer(rate, {
    hit: (offset, lanes) => hits.push({ at: frame + offset, lanes }),
    place: (place) => places.push(place),
    end: () => (ended = frame),
  });
  return {
    hits,
    places,
    sequencer,
    at: () => frame,
    ended: () => ended,
    play(seconds: number) {
      for (const end = frame + seconds * rate; frame < end; frame += 128) sequencer.run(frame, 128);
    },
  };
}
const steady = (steps = 1): Program => ({ beats: [{ length: 1, bar: true, hits: Array.from({ length: steps }, (_, i) => ({ at: i / steps, lanes: 1 })) }] });
const bar = (beats: number, steps = 1): Program => ({ beats: Array.from({ length: beats }, (_, b) => ({ ...steady(steps).beats[0], bar: b === 0 })) });
const state = (change: Partial<p.State> = {}): p.State => ({ ...p.usual(), ...change });

describe('the clock', () => {
  it.each([
    [500, 8, 44100],
    [500, 8, 48000],
    [133, 7, 44100],
    [10, 1, 48000],
  ])('puts every click of %i beats a minute, %i to a beat, on the nearest sample for ten minutes', (bpm, steps, rate) => {
    const run = record(rate);
    run.sequencer.start(steady(steps), bpm, 1000);
    run.play(600);
    expect(run.hits.length).toBeGreaterThanOrEqual((bpm / 60) * steps * 599);
    let worst = 0;
    run.hits.forEach(({ at }, i) => (worst = Math.max(worst, Math.abs(at - (1000 + (i * 60 * rate) / bpm / steps)))));
    expect(worst).toBeLessThan(0.501);
  });

  it('keeps its place in the beat when the tempo changes', () => {
    const run = record();
    run.sequencer.start(steady(), 60, 0);
    run.play(1.5); // halfway from the second click to the third
    const now = run.at();
    run.sequencer.tempo(120, now);
    run.play(2);
    expect(run.hits.slice(0, 4).map((h) => h.at)).toEqual([0, 48000, now + Math.round((96000 - now) / 2), now + Math.round((96000 - now) / 2) + 24000]);
  });

  it('never loses or doubles a click while a tempo slides', () => {
    const run = record();
    run.sequencer.start(steady(4), 60, 0);
    for (let bpm = 60; bpm <= 500; bpm++) {
      run.sequencer.tempo(bpm, run.at());
      run.play(0.01);
    }
    const gaps = run.hits.slice(1).map((h, i) => h.at - run.hits[i].at);
    gaps.slice(1).forEach((gap, i) => expect(gap).toBeLessThanOrEqual(gaps[i] + 1));
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual((RATE * 60) / 500 / 4 - 1);
  });

  it('stays on the beat when the pattern changes', () => {
    const run = record();
    run.sequencer.start(bar(4), 100, 0);
    for (const steps of [2, 3, 8, 1, 5, 7, 4]) {
      run.play(0.77);
      run.sequencer.change(bar(4, steps), run.at());
    }
    run.play(3);
    const beat = (RATE * 60) / 100;
    for (let b = 0; b * beat < run.at() - 128; b++) expect(run.hits.filter((h) => Math.abs(h.at - b * beat) < 2)).toHaveLength(1);
    expect(new Set(run.hits.map((h) => h.at)).size).toBe(run.hits.length);
  });

  it('keeps its place in the bar when a pattern changes, and a shorter bar ends in time', () => {
    const two = (beats: number): Program => ({ beats: [...bar(beats).beats, ...bar(beats).beats] });
    /** How many beats there are between one "1" and the next if the pattern changes in this beat. */
    const apart = (from: Program, to: Program, beat: number): number => {
      const run = record();
      run.sequencer.start(from, 60, 0);
      run.play(beat + 0.5);
      run.sequencer.change(to, run.at());
      run.play(16);
      const ones = run.places.filter((x, i, all) => x.bar !== all[i - 1]?.bar).map((x) => Math.round(x.frame / RATE));
      const next = ones.findIndex((at) => at > beat);
      return ones[next] - ones[next - 1];
    };
    for (let beat = 0; beat < 8; beat++) {
      expect(apart(two(4), bar(4), beat), `two bars to one in beat ${beat + 1}`).toBe(4);
      expect(apart(two(4), two(4), beat), `two bars to two in beat ${beat + 1}`).toBe(4);
      if (beat < 4) expect(apart(bar(4), two(4), beat), `one bar to two in beat ${beat + 1}`).toBe(4);
    }
    // three beats or more of the old bar have gone by: the new one has had its three
    expect([0, 1, 2, 3].map((beat) => apart(bar(4), bar(3), beat))).toEqual([3, 3, 3, 4]);
    expect([0, 1, 2].map((beat) => apart(bar(3), bar(4), beat))).toEqual([4, 4, 4]);
  });

  it('climbs from tempo to tempo at the start of a bar, and stays at the last', () => {
    const run = record();
    run.sequencer.start({ ...bar(2), climb: { tempos: [60, 67, 74, 80], every: 2 } }, 60, 0);
    run.play(300);
    for (const beat of [0, 1]) {
      const tempos = run.places.filter((x) => x.beat === beat).map((x) => x.bpm);
      expect(tempos.slice(0, 6)).toEqual([60, 60, 67, 67, 74, 74]);
      expect(tempos.length).toBeGreaterThan(190);
      expect(new Set(tempos.slice(6))).toEqual(new Set([80]));
    }
    expect(run.sequencer.running).toBe(true);
    expect(run.places.at(-1)!.climb).toEqual({ passed: run.places.at(-1)!.bar, since: run.places.find((x) => x.bpm === 80)!.frame });
  });

  // 80 to 120, up 5 every 4 bars, is at 105 from bar 21 to 24. Something changes in the second of these
  it.each<[string, Partial<Climb>, rest: string, climbed: number]>([
    ['nothing, or only the pattern', {}, '105x3 110x4 115x4 120', 21],
    ['fewer bars at each', { every: 2 }, '105x1 110x2 115x2 120', 11],
    ['more bars at each', { every: 8 }, '105x7 110x8 115x8 120', 41],
    ['bigger steps', { add: 10 }, '105x1 110x4 120', 11],
    ['smaller steps', { add: 1, to: 107 }, '105x3 106x4 107', 101],
    ['a higher start', { from: 100 }, '105x3 110x4 115x4 120', 5],
    ['a start that is higher than now', { from: 118, add: 1 }, '105x1 118x4 119x4 120', -1],
    ['a higher end', { to: 125 }, '105x3 110x4 115x4 120x4 125', 21],
    ['an end at what plays', { to: 105 }, '105', 21],
    ['a lower end', { to: 100 }, '105x1 100', 15],
    ['another tempo for good', { from: 90, to: 90 }, '105x1 90', -1],
  ])('goes on from the tempo that plays when the climb changes meanwhile: %s', (_, change, rest, climbed) => {
    const before: Climb = { from: 80, to: 120, add: 5, every: 4 };
    const after = { ...before, ...change };
    const run = record();
    run.sequencer.start({ ...bar(2), climb: { tempos: temposOf(before), every: before.every } }, 80, 0);
    while (run.places.at(-1)!.bar < 21) run.play(0.1);
    expect(run.places.at(-1)).toMatchObject({ bpm: 105, bar: 21, climb: { passed: 21 } });
    // twice, because every change of the pattern sends the climb again
    for (let i = 0; i < 2; i++) run.sequencer.change({ ...bar(2, 2), climb: { tempos: temposOf(after), every: after.every } }, run.at());
    const now = run.places.at(-1)!;
    expect(now.climb!.passed).toBe(climbed);
    const bars = () => [...new Map(run.places.filter((x) => x.bar >= 21).map((x) => [x.bar, x])).values()];
    run.play(200);
    expect(run.sequencer.running).toBe(true);
    const counts = new Map<number, number>();
    for (const { bpm } of bars()) counts.set(bpm, (counts.get(bpm) ?? 0) + 1);
    expect([...counts].map(([bpm, n]) => (bpm === after.to ? bpm : `${bpm}x${n}`)).join(' ')).toBe(rest);
    // it says which tempo comes next if this one isn't part of the climb, and otherwise the last one comes when it says so
    const later = run.places.filter((x) => x.frame >= now.frame);
    expect(now.climb!.next).toBe(temposOf(after).includes(105) ? undefined : later.find((x) => x.bar > now.bar)!.bpm);
    for (const { frame, beat, phase, bpm, climb } of later) {
      expect(climb!.next === undefined).toBe(temposOf(after).includes(bpm));
      if (climb!.next || climb!.passed >= barsOf(after)) continue;
      const left = secondsTo(after, 2) - secondsTo(after, 2, climb!.passed + (beat + phase) / 2);
      expect(frame + left * RATE).toBeCloseTo(later.find((x) => x.bpm === after.to)!.frame, 3);
    }
  });

  it('stays at the last tempo, or goes on from there when the climb gets a higher one', () => {
    const run = record();
    const climb = (tempos: number[]) => ({ ...bar(2), climb: { tempos, every: 2 } });
    run.sequencer.start(climb([100, 120]), 100, 0);
    run.play(60);
    const { bar: before } = run.places.at(-1)!;
    // another pattern leaves the count as it was
    run.sequencer.change({ ...climb([100, 120]), beats: bar(2, 3).beats }, run.at());
    expect(run.places.at(-1)).toMatchObject({ bpm: 120, bar: before, climb: { passed: before } });
    run.sequencer.change(climb([100, 120, 140]), run.at());
    expect(run.places.at(-1)).toMatchObject({ bpm: 120, bar: before, climb: { passed: 3 } });
    run.play(60);
    expect(run.places.filter((x) => x.bar > before).every((x) => x.bpm === 140)).toBe(true);
  });

  it('knows since when it is at the last tempo, whatever the bars were', () => {
    const run = record();
    const climb = { tempos: [100, 120], every: 2 };
    run.sequencer.start({ ...bar(4), climb }, 100, 0);
    run.play(20);
    const since = (2 * 4 * 60 * RATE) / 100;
    expect(run.places.at(-1)!.climb!.since).toBeCloseTo(since, 3);
    run.sequencer.change({ ...bar(3), climb }, run.at());
    run.play(20);
    expect(run.places.at(-1)!.climb!.since).toBeCloseTo(since, 3);
  });

  it('goes silent for whole bars and comes back in time', () => {
    const run = record();
    run.sequencer.start({ ...bar(4), gaps: { play: 2, rest: 1 } }, 240, 0);
    run.play(6.1);
    const beats = run.hits.map((h) => h.at / 12000);
    expect(beats).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 12, 13, 14, 15, 16, 17, 18, 19, 24]);
    expect(run.places.filter((x) => x.silent).map((x) => x.bar)).toEqual([2, 2, 2, 2, 5, 5, 5, 5]);
  });

  it('ends with the bar once its time is over', () => {
    const run = record();
    run.sequencer.start({ ...bar(4), seconds: 5 }, 120, 0); // bars of two seconds
    run.play(9);
    expect(run.hits).toHaveLength(12);
    expect(run.ended() / RATE).toBeCloseTo(6, 1);
    const exact = record();
    exact.sequencer.start({ ...bar(4), seconds: 6 }, 120, 1234);
    exact.play(9);
    expect(exact.hits).toHaveLength(12);
  });

  it('ends after a number of bars, and says how many are left', () => {
    const run = record();
    run.sequencer.start({ ...bar(4), bars: 3 }, 120, 0); // bars of two seconds
    run.play(20);
    expect(run.hits).toHaveLength(12);
    expect(run.ended() / RATE).toBeCloseTo(6, 1);
    expect(run.places.map((x) => x.left)).toEqual([3, 3, 3, 3, 2, 2, 2, 2, 1, 1, 1, 1]);
    // silent bars count as well
    const gaps = record();
    gaps.sequencer.start({ ...bar(2), bars: 10, gaps: { play: 1, rest: 1 } }, 200, 0);
    gaps.play(60);
    expect(gaps.places.at(-1)).toMatchObject({ bar: 9, silent: true, left: 1 });
    expect(gaps.sequencer.running).toBe(false);
  });
});

describe('options that are switched on while it plays', () => {
  it('count from that moment', () => {
    const run = record();
    run.sequencer.start(bar(2), 120, 0); // bars of one second
    run.play(5.2);
    run.sequencer.change({ ...bar(2), seconds: 3 }, run.at());
    run.play(1);
    run.sequencer.change({ ...bar(2, 2), seconds: 3 }, run.at()); // another pattern doesn't start it over
    run.play(5);
    expect(run.ended() / RATE).toBeCloseTo(9, 1);

    const bars = record();
    bars.sequencer.start(bar(2), 120, 0);
    bars.play(5.2); // in the sixth bar
    bars.sequencer.change({ ...bar(2), bars: 2 }, bars.at());
    expect(bars.places.at(-1)).toMatchObject({ bar: 5, left: 2 });
    bars.play(1);
    bars.sequencer.change({ ...bar(2, 2), bars: 3 }, bars.at()); // one more of them doesn't start it over
    expect(bars.places.at(-1)).toMatchObject({ bar: 6, left: 2 });
    bars.play(5);
    expect(bars.ended() / RATE).toBeCloseTo(8, 1);
    // fewer than have gone by: it ends with the bar
    const late = record();
    late.sequencer.start({ ...bar(2), bars: 9 }, 120, 0);
    late.play(5.2);
    late.sequencer.change({ ...bar(2), bars: 2 }, late.at());
    expect(late.places.at(-1)!.left).toBe(1);
    late.play(3);
    expect(late.ended() / RATE).toBeCloseTo(6, 1);
    // and from bars to seconds, which count from then
    const both = record();
    both.sequencer.start({ ...bar(2), bars: 9 }, 120, 0);
    both.play(5.2);
    both.sequencer.change({ ...bar(2), seconds: 4 }, both.at());
    expect(both.places.at(-1)!.left).toBeUndefined();
    both.play(9);
    expect(both.ended() / RATE).toBeCloseTo(10, 1);

    const other = record();
    other.sequencer.start(bar(2), 120, 0);
    other.play(3.2);
    other.sequencer.change({ ...bar(2), gaps: { play: 2, rest: 1 } }, other.at());
    other.play(4);
    expect(other.places.filter((x) => x.beat === 0 && x.silent).map((x) => x.bar)).toEqual([5]);
  });
});

describe('speed up', () => {
  const climb: Climb = { from: 80, to: 120, add: 5, every: 4 };
  it('goes through every tempo up to the last, also when the last step is smaller', () => {
    expect(temposOf(climb)).toEqual([80, 85, 90, 95, 100, 105, 110, 115, 120]);
    expect(barsOf(climb)).toBe(32);
    expect(temposOf({ ...climb, add: 15 })).toEqual([80, 95, 110, 120]);
    expect(temposOf({ ...climb, to: 80 })).toEqual([80]);
    expect(barsOf({ ...climb, to: 80 })).toBe(0);
  });

  it('knows how long that takes', () => {
    // four bars of four beats at each tempo before the last, by hand
    const seconds = [80, 85, 90, 95, 100, 105, 110, 115].reduce((sum, bpm) => sum + (16 * 60) / bpm, 0);
    expect(secondsTo(climb, 4)).toBeCloseTo(seconds, 9);
    expect(secondsTo(climb, 4, 32)).toBeCloseTo(seconds, 9);
    expect(secondsTo(climb, 4, 0)).toBe(0);
    expect(secondsTo(climb, 4, 4)).toBe(12);
    expect(secondsTo(climb, 4, 6.5)).toBeCloseTo(12 + (10 * 60) / 85, 9);
    expect(secondsTo(climb, 4, 99)).toBeCloseTo(seconds + (67 * 4 * 60) / 120, 9); // the last tempo has no end
    expect(secondsTo({ ...climb, to: 80 }, 4)).toBe(0);
  });

  it.each([
    ['4/4', climb, p.usual()],
    ['6/8 in dotted quarters', { from: 47, to: 131, add: 13, every: 3 }, p.withMeter(p.usual(), meterOf(6, 8))],
    ['7/8 in quarters', { from: 100, to: 143, add: 11, every: 1 }, p.withMeter(p.usual(), meterOf(7, 8))],
    ['7/8 in eighths', { from: 200, to: 300, add: 50, every: 2 }, p.withCounted(p.withMeter(p.usual(), meterOf(7, 8)), 1)],
    ['a clave of two bars', { from: 90, to: 180, add: 7, every: 1 }, p.withGroove(p.usual(), 'son32')],
    ['7 against 4', { from: 90, to: 120, add: 10, every: 3 }, p.withPolyrhythm(p.usual(), 7, 4)],
  ] as [string, Climb, p.State][])('foretells to the sample when the last tempo comes: %s', (_, how, it) => {
    const run = record();
    run.sequencer.start({ beats: p.beatsToPlay(it), climb: { tempos: temposOf(how), every: how.every } }, how.from, 0);
    const all = secondsTo(how, it.meter.top / it.counted);
    run.play(all + 60);
    const top = run.places.find((x) => x.bpm === how.to)!;
    expect(top).toMatchObject({ bar: barsOf(how), phase: 0, climb: { passed: barsOf(how) } });
    expect(p.beatsToPlay(it)[top.beat].bar).toBe(true);
    expect(top.frame).toBeCloseTo(all * RATE, 3);
    expect(top.climb!.since).toBe(top.frame);
  });

  it('writes times the way people read them', () => {
    expect([0, 4.2, 59.9995, 60, 87.4, 600, 3725].map(clock)).toEqual(['0:00', '0:05', '1:00', '1:00', '1:28', '10:00', '1:02:05']);
    expect([0, 41, 60, 87.4, 600, 3600, 3725, 7200].map(inWords)).toEqual(['0 s', '41 s', '1 min', '1 min 28 s', '10 min', '1 h', '1 h 3 min', '2 h']);
  });

  it('numbers as many steps as there is room for, and always the first and the last', () => {
    expect(numbered(1, 300)).toEqual([0]);
    expect(numbered(9, 900)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(numbered(9, 354)).toEqual([0, 2, 4, 6, 8]);
    expect(widths(1, 300)).toEqual({ each: 0, last: 300 });
    expect(widths(3, 300)).toEqual({ each: 100, last: 100 });
    for (const width of [250, 284, 354, 640, 1140])
      for (let steps = 2; steps <= 491; steps++) {
        const { each, last } = widths(steps, width);
        expect(each * (steps - 1) + last).toBeCloseTo(width, 6);
        expect(last).toBeGreaterThanOrEqual(42);
        const at = numbered(steps, width).map((i) => i * each);
        expect([numbered(steps, width)[0], numbered(steps, width).at(-1)]).toEqual([0, steps - 1]);
        at.slice(1).forEach((x, i) => expect(x - at[i], `${steps} steps in ${width}`).toBeGreaterThanOrEqual(41.999));
      }
  });
});

describe('time signatures', () => {
  it('groups bars the usual way first, and offers every other way', () => {
    const first = (top: number, bottom: Bottom) => groupings(top, bottom)[0].join('+');
    expect([[4, 4], [5, 4], [7, 4], [6, 8], [7, 8], [8, 8], [9, 8], [12, 8], [3, 8], [2, 8]].map(([a, b]) => first(a, b as Bottom))).toEqual(['4', '5', '7', '3+3', '2+2+3', '3+3+2', '3+3+3', '3+3+3+3', '3', '2']);
    expect(groupings(7, 8).map((g) => g.join('+')).sort()).toEqual(['2+2+3', '2+3+2', '3+2+2']);
    for (const bottom of [2, 4, 8, 16] as Bottom[])
      for (let top = 1; top <= 16; top++) for (const g of groupings(top, bottom)) expect(g.reduce((a, b) => a + b, 0)).toBe(top);
  });

  it('counts 6/8 in dotted quarters, 7/8 in quarters and 3/4 in quarters', () => {
    const counted = (top: number, bottom: Bottom) => spokenNote(countedNotes(meterOf(top, bottom))[0], bottom);
    expect([counted(6, 8), counted(7, 8), counted(3, 4), counted(2, 2), counted(6, 16)]).toEqual(['dotted quarter note', 'quarter note', 'quarter note', 'half note', 'dotted eighth note']);
    expect(beatsOf(meterOf(7, 8)).map((b) => b.length)).toEqual([2, 2, 3]);
    // simple ones, by their lower number, with the longer note as the other choice
    expect([counted(2, 8), counted(3, 8), counted(4, 8), counted(3, 16), counted(1, 8)]).toEqual(['eighth note', 'eighth note', 'eighth note', 'sixteenth note', 'eighth note']);
    expect(countedNotes(meterOf(3, 8))).toEqual([1, 3]);
    expect(p.withMeter(state({ bpm: 120 }), meterOf(3, 8))).toMatchObject({ bpm: 120, counted: 1 });
    for (const [top, bottom] of [[2, 8], [3, 8], [4, 8], [3, 16]] as [number, Bottom][]) expect(beatsOf(meterOf(top, bottom))).toEqual(beatsOf(meterOf(top, 4)));
    expect(beatsOf(meterOf(5, 4)).map((b) => b.weight)).toEqual([0, 1, 1, 1, 1]);
    expect(beatsOf(meterOf(5, 4, [3, 2])).map((b) => b.weight)).toEqual([0, 2, 2, 1, 2]);
  });

  it('names tempos as a Wittner metronome does, and nothing below its scale', () => {
    expect([39, 40, 59, 60, 66, 76, 107, 108, 119, 120, 167, 168, 199, 200, 208].map(tempoName)).toEqual(['', 'Largo', 'Largo', 'Larghetto', 'Adagio', 'Andante', 'Andante', 'Moderato', 'Moderato', 'Allegro', 'Allegro', 'Presto', 'Presto', 'Prestissimo', 'Prestissimo']);
    expect([0, 10.4, 499.6, 9000].map(clampTempo)).toEqual([10, 10, 500, 500]);
  });
});

describe('patterns', () => {
  const twelfths = (id: string, lane: number) => {
    const g = p.grooveOf(id)!;
    return p.gridOfGroove(g).flatMap((beat) => beat.map((lanes) => (lanes >> lane) & 1)).join('');
  };
  it('has the claves and the bell as they are written', () => {
    const son = '1001001000101000';
    const rumba = '1001000100101000';
    const turned = (s: string) => s.slice(8) + s.slice(0, 8);
    expect(twelfths('son32', 1)).toBe(son);
    expect(twelfths('son23', 1)).toBe(turned(son));
    expect(twelfths('rumba32', 1)).toBe(rumba);
    expect(twelfths('rumba23', 1)).toBe(turned(rumba));
    expect(twelfths('bossaclave', 1)).toBe('1001001000100100');
    expect(twelfths('tresillo', 1)).toBe('10010010');
    expect(twelfths('bell', 1)).toBe('101011010101');
    expect(twelfths('bossa', 1)).toBe(twelfths('bossaclave', 1));
  });

  it('fills every beat of every groove', () => {
    for (const g of p.GROOVES) {
      const beats = beatsOf(g.meter);
      expect(g.rows).toHaveLength(g.drums.length);
      for (const row of g.rows) {
        const steps = row.split(' ').map((b) => b.length);
        expect(steps).toHaveLength(beats.length * g.bars);
        steps.forEach((n, i) => expect(n % beats[i % beats.length].length).toBe(0));
      }
    }
  });

  it('writes figures that last exactly one beat', () => {
    const value = (note: string) => {
      const n = Number(note.replace(/\D/g, ''));
      return (note.endsWith('.') ? 1.5 : 1) / n;
    };
    for (const meter of [meterOf(2, 2), meterOf(4, 4), meterOf(6, 8), meterOf(7, 8), meterOf(6, 16), meterOf(5, 16)]) {
      const lengths = beatsOf(meter).map((b) => b.length);
      const shortest = Math.min(...lengths); // where the lengths differ, this one is drawn, and for beats alone both
      for (const f of p.figuresFor(meter)) {
        const notes = f.notes.split(' ').filter((n) => /\d/.test(n));
        const total = notes.reduce((sum, n) => sum + value(n), 0);
        // three in the time of two, and five, six and seven in the time of four
        const fits = f.tuplet ? (f.tuplet === 3 ? 2 / 3 : 4 / f.tuplet) : 1;
        const both = f.id === 'beat' && new Set(lengths).size > 1;
        expect(total * fits, `${f.name} in ${meter.top}/${meter.bottom}`).toBeCloseTo((shortest + (both ? 3 : 0)) / meter.bottom, 9);
        if (both) continue;
        const grid = p.gridOf(meter, f)[lengths.indexOf(shortest)];
        expect(grid.filter(Boolean)).toHaveLength(notes.filter((n) => !n.startsWith('r')).length);
      }
    }
  });

  it('takes each eighth of a short bar for a beat, whatever figure goes over them', () => {
    const of = (top: number, bottom: Bottom = 8) => Object.fromEntries(p.figuresFor(meterOf(top, bottom)).map((f) => [f.name, p.gridOf(meterOf(top, bottom), f).map((steps) => steps.join('')).join(' ')]));
    expect(of(3)).toEqual({ Eighths: '1 2 2', Sixteenths: '14 24 24', 'Dotted quarters': '1 0 0', 'Long, short': '1 0 2', Siciliana: '10 04 20' });
    expect(of(2)).toEqual({ Eighths: '1 2', Sixteenths: '14 24', Quarters: '1 0' });
    expect(of(4)).toEqual({ Eighths: '1 2 2 2', Sixteenths: '14 24 24 24', Quarters: '1 0 2 0' });
    expect(of(3, 16)).toEqual({ Sixteenths: '1 2 2', '32nds': '14 24 24', 'Dotted eighths': '1 0 0', 'Long, short': '1 0 2', Dotted: '10 04 20' });
    expect(of(1)).toEqual({ Eighths: '1', Sixteenths: '14' });
  });

  it('reads the short bars of the time when their beats were groups', () => {
    const now = (text: string) => p.toText(p.fromText(text)!);
    expect(now('120 click 3/8 3 3 e1 144 50 3 wood')).toBe('120 click 3/8 3 3 e1 1.2.2 50 3 wood');
    expect(now('90 click 3/8 3 1 siciliana 100440 50 3 wood')).toBe('90 click 3/8 3 1 siciliana 10.04.20 50 3 wood');
    expect(now('90 click 4/8 2+2 2 e2 1444.2444 60 3 beep')).toBe('90 click 4/8 2+2 2 e2 14.24.24.24 60 3 beep');
    expect(now('90 click 3/16 3 1 beat 100 50 3 wood')).toBe('90 click 3/16 3 1 beat 1.0.0 50 3 wood');
    expect(now('90 click 1/8 1 1 beat 1 50 3 wood')).toBe('90 click 1/8 1 1 e1 1 50 3 wood');
    for (const text of ['120 click 3/8 3 3 e1 144 50 3 wood', '90 click 4/8 2+2 2 beat 10.20 50 3 wood', '90 click 3/8 3 1 lilt 104 50 3 wood']) expect(p.isEdited(p.fromText(text)!)).toBe(false);
    // one that was changed stays changed
    expect(now('90 click 3/8 3 1 e1 104 50 3 wood')).toBe('90 click 3/8 3 1 e1 1.0.2 50 3 wood');
    expect(p.isEdited(p.fromText('90 click 3/8 3 1 e1 104 50 3 wood')!)).toBe(true);
    // three against the two quarters of 4/8, as fast as they were
    expect(now('90 poly 4/8 2+2 2 - 1.1 50 3 wood')).toBe('90 poly 2/4 2 1 - 1.1 50 3 wood');
    expect(now('180 poly 4/8 2+2 1 - 1.1 50 3 wood')).toBe('90 poly 2/4 2 1 - 1.1 50 3 wood');
  });

  it('swings the second of two, and nothing else', () => {
    const places = (steps: number, units: number, swing: number) => Array.from({ length: steps }, (_, i) => +p.placeOf(i, steps, units, swing).toFixed(4));
    expect(places(2, 1, 50)).toEqual([0, 0.5]);
    expect(places(2, 1, 67)).toEqual([0, 0.6667]);
    expect(places(2, 1, 75)).toEqual([0, 0.75]);
    expect(places(4, 1, 67)).toEqual([0, 0.3333, 0.5, 0.8333]);
    expect(places(3, 1, 75)).toEqual([0, 0.3333, 0.6667]);
    expect(places(6, 3, 75)).toEqual([0, 0.25, 0.3333, 0.5833, 0.6667, 0.9167]);
    expect(p.canSwing(p.withFigure(state(), '2'))).toBe(true);
    expect(p.canSwing(p.withFigure(state(), '3'))).toBe(false);
  });

  it.each(p.POLYRHYTHMS)('spreads %i evenly against %i', (across, beats) => {
    const played = p.beatsToPlay(p.withPolyrhythm(state(), across, beats));
    const at = (lane: number) => played.flatMap((b, i) => b.hits.filter((h) => h.lanes & lane).map((h) => i + h.at));
    expect(at(1)).toEqual(Array.from({ length: beats }, (_, i) => i));
    const other = at(2);
    expect(other).toHaveLength(across);
    other.forEach((x, i) => expect(x).toBeCloseTo((i * beats) / across, 9));
  });

  it('keeps two rhythms at once in another time signature, or goes back to clicks', () => {
    const three = p.withPolyrhythm(state(), 3, 2);
    for (const meter of [meterOf(3, 4), meterOf(4, 4), meterOf(2, 2), meterOf(6, 8), meterOf(9, 4), meterOf(16, 4), meterOf(7, 8), meterOf(1, 4), meterOf(1, 8), meterOf(3, 8)]) {
      const s = p.withMeter(three, meter);
      expect(p.fromText(p.toText(s)), `${meter.top}/${meter.bottom}`).toEqual(s);
      expect(s.grid).toHaveLength(beatsOf(meter).length);
      if (s.kind === 'poly') expect(s.across).not.toBe(s.grid.length);
      else expect([[16, 4], [7, 8], [1, 4], [1, 8]]).toContainEqual([meter.top, meter.bottom]);
    }
    expect([meterOf(3, 4), meterOf(3, 8)].map((m) => p.withMeter(three, m).across)).toEqual([4, 4]);
  });

  it('lasts as long as before when its beats are grouped in another way', () => {
    /** How long a bar lasts, in seconds. */
    const long = (s: p.State) => (p.beatsToPlay(s).reduce((sum, beat) => sum + beat.length, 0) * 60) / s.bpm;
    for (const [top, bottom] of [[5, 8], [7, 8], [8, 8], [11, 8], [5, 4], [7, 4]] as [number, Bottom][]) {
      const all = groupings(top, bottom).map((groups) => meterOf(top, bottom, groups));
      for (const first of all)
        for (const counted of countedNotes(first)) {
          const s = p.withCounted(p.withMeter(state({ bpm: 100 }), first), counted);
          for (const other of all) expect(long(p.withMeter(s, other)) / long(s), `${top}/${bottom} in ${first.groups} to ${other.groups}`).toBeCloseTo(1, 1);
        }
    }
  });

  it('keeps the speed when another note is counted', () => {
    const six = p.withMeter(state({ bpm: 100 }), meterOf(6, 8));
    const eighths = p.withCounted(six, 1);
    expect(eighths.bpm).toBe(300);
    const seconds = (s: p.State) => p.beatsToPlay(s).reduce((sum, b) => sum + b.length, 0) * (60 / s.bpm);
    expect(seconds(eighths)).toBeCloseTo(seconds(six), 9);
    expect(p.withCounted(eighths, 3).bpm).toBe(100);
  });

  it('keeps the beats as fast in another pattern or time signature', () => {
    const eighths = p.withCounted(p.withMeter(state({ bpm: 100 }), meterOf(6, 8)), 1);
    expect(eighths.bpm).toBe(300);
    expect(p.withMeter(eighths, meterOf(4, 4)).bpm).toBe(100);
    expect(p.withGroove(eighths, 'rock').bpm).toBe(100);
    expect(p.withPolyrhythm(eighths, 3, 2).bpm).toBe(100);
    expect(p.atTempoOf(eighths, state({ bpm: 50, sound: 'beep' }))).toMatchObject({ bpm: 150, counted: 1, sound: 'beep' });
  });

  it('changes one step at a time', () => {
    const loud = p.withStep(state(), 1, 0, 0);
    expect(loud.grid).toEqual([[1], [1], [2], [2]]);
    expect(p.isEdited(loud)).toBe(true);
    expect(p.withStep(loud, 1, 0, 0).grid[1]).toEqual([0]);
    expect(p.isEdited(p.withStep(loud, 1, 0, 1))).toBe(false);
    const rock = p.withGroove(state(), 'rock');
    expect(p.withStep(rock, 0, 0, 1).grid[0][0]).toBe(rock.grid[0][0] | 2);
  });

  it('comes back from its text unchanged, whatever it is', () => {
    const all = [
      state(),
      ...p.GROOVES.map((g) => p.withGroove(state({ bpm: 77 }), g.id)),
      ...p.POLYRHYTHMS.map(([a, b]) => p.withPolyrhythm(state({ sound: 'cowbell' }), a, b)),
      ...([2, 4, 8, 16] as Bottom[]).flatMap((bottom) => Array.from({ length: 16 }, (_, i) => meterOf(i + 1, bottom))).flatMap((m) => p.figuresFor(m).map((f) => p.withFigure(p.withMeter(state({ swing: 60 }), m), f.id))),
      p.withStep(p.withGroove(state(), 'bossa'), 7, 1, 2),
      p.withCounted(p.withMeter(state(), meterOf(7, 8, [3, 2, 2])), 1),
    ];
    for (const s of all) expect(p.fromText(p.toText(s))).toEqual(s);
    expect(Math.max(...all.map((s) => p.toText(s).length))).toBeLessThan(220);
  });

  it('takes nothing else for a saved one', () => {
    const good = p.toText(state());
    expect(p.fromText(good)).not.toBeNull();
    for (const [from, to] of [['120', '9'], ['120', '501'], ['120', '1e2'], ['click', 'clack'], ['4/4', '4/3'], ['4/4', '17/4'], ['4/4', '0/4'], ['4/4', '3/4'], ['1.2.2.2', '1.2.2'], ['1.2.2.2', '3.2.2.2'], ['1.2.2.2', '1.2.2.'], ['50', '80'], ['wood', 'toString']]) {
      expect(good).toContain(from);
      expect(p.fromText(good.replace(from, to)), `${from} to ${to}`).toBeNull();
    }
    for (const bad of ['', 'x', good + ' 1']) expect(p.fromText(bad)).toBeNull();
  });
});

describe('the dial', () => {
  it('has 60 beats a minute in a turn, so that 60, 120 and 180 are at the top', () => {
    expect([10, 60, 75, 90, 120, 121, 500].map(degreesOf)).toEqual([60, 0, 90, 180, 0, 6, 120]);
  });
  it('goes the short way round, also over the top', () => {
    expect([[350, 10], [10, 350], [0, 90], [90, 0], [-170, 170], [170, -170], [5, 5]].map(([a, b]) => between(a, b))).toEqual([20, -20, 90, -90, -20, 20, 0]);
  });
  /** What a row of events adds up to, with this many milliseconds between them. */
  const all = (ups: number[], apart: number) => {
    const wheel = new Wheel();
    return ups.map((up, i) => wheel.steps(up, i * apart)).reduce((sum, steps) => sum + steps, 0);
  };
  it('takes one step for each click of a wheel, however slow or quick', () => {
    for (const apart of [15, 100, 150, 300]) {
      expect(all(Array(8).fill(120), apart)).toBe(8);
      expect(all(Array(8).fill(-100), apart)).toBe(-8);
    }
    for (const apart of [100, 150, 300]) expect(all(Array(8).fill(4), apart)).toBe(8); // slow clicks on a Mac
    expect(all([120, 360], 15)).toBe(4); // quick clicks that came as one
  });
  it('goes evenly with fingers on a trackpad, slow and fast', () => {
    expect(all(Array(57).fill(5), 16)).toBe(1 + 14);
    expect(all(Array(57).fill(1), 90)).toBe(1 + 2);
    expect(all([8, ...Array(20).fill(49)], 16)).toBe(1 + 49);
    expect(all([8, ...Array(20).fill(50)], 16)).toBe(1 + 50);
    expect(all([8, 40, 90, 160, 90, 40, 8], 16)).toBe(1 + 21);
    expect(all([100, 5, 5, 5, 5], 16)).toBe(1 + 1); // the end of a movement isn't a row of clicks
    expect(all([-5, -15, 10, 10, 0], 16)).toBe(-1 + 1); // turning back starts from nothing
  });
});

describe('tapping', () => {
  const tapAll = (taps: Taps, times: number[]) => times.map((t) => taps.tap(t)).at(-1);
  it('finds the tempo, also from uneven taps', () => {
    expect(new Taps().tap(0)).toBeNull();
    expect(tapAll(new Taps(), [0, 500, 1000, 1500])).toBeCloseTo(120, 9);
    expect(tapAll(new Taps(), [0, 512, 995, 1490, 2008, 2499, 3003])!).toBeCloseTo(120, 0);
  });
  it('starts over after a pause or at a clearly different speed', () => {
    const taps = new Taps();
    tapAll(taps, [0, 500, 1000]);
    expect(taps.tap(5000)).toBeNull();
    expect(taps.tap(5400)).toBeCloseTo(150, 9);
    expect(tapAll(taps, [5600, 5800])).toBeCloseTo(300, 9);
  });
  it('follows a change of speed from the second tap on, and no single bad tap', () => {
    for (const [from, to] of [[500, 600], [600, 500], [500, 360], [1000, 1300]]) {
      const taps = new Taps();
      const before = tapAll(taps, [0, 1, 2, 3, 4, 5].map((i) => i * from));
      expect(before).toBeCloseTo(60_000 / from, 9);
      const now = 5 * from;
      expect(tapAll(taps, [1, 2, 3].map((i) => now + i * to)), `${from} to ${to}`).toBeCloseTo(60_000 / to, 9);
    }
    // a late one and then back in time: about the same tempo throughout
    for (const at of [[0, 500, 1000, 1590, 2000, 2500], [0, 500, 1000, 1410, 2000, 2500]]) expect(Math.abs(tapAll(new Taps(), at)! - 120)).toBeLessThan(4);
  });
  it('knows the slowest beats too', () => {
    for (const bpm of [10, 12, 15, 19, 25]) expect(tapAll(new Taps(), [0, 1, 2, 3].map((i) => (i * 60_000) / bpm)), `${bpm}`).toBeCloseTo(bpm, 9);
  });
});

describe('the drawn bar', () => {
  it('breaks a long bar into even rows, and never across bars', () => {
    const rows = (lengths: number[], bars: number, most: number) => rowsOf(lengths, bars, (a, b) => b - a <= most).map(({ from, to }) => to - from);
    expect(rows(Array(4).fill(1), 1, 4)).toEqual([4]);
    expect(rows(Array(4).fill(1), 1, 3)).toEqual([2, 2]);
    expect(rows(Array(8).fill(1), 2, 5)).toEqual([4, 4]);
    expect(rows(Array(7).fill(1), 1, 4)).toEqual([4, 3]);
    expect(rows(Array(4).fill(1), 1, 0)).toEqual([1, 1, 1, 1]);
  });
  it('counts the way players do', () => {
    const beat = (top: number, bottom: Bottom, steps: number, length = 1, before = 0, b = 0) => Array.from({ length: steps }, (_, s) => countOf(meterOf(top, bottom), before, b, s, steps, length).text).join(' ');
    expect(beat(4, 4, 4, 1, 1, 1)).toBe('2 e & a');
    expect(beat(4, 4, 3)).toBe('1 & a');
    expect(beat(4, 4, 2, 1, 3, 3)).toBe('4 &');
    expect(beat(6, 8, 3, 3, 3, 1)).toBe('4 5 6');
    expect(beat(7, 8, 6, 3, 4, 2)).toBe('5 & 6 & 7 &');
  });
});

describe('the sounds', () => {
  const clips = cutClips(new Float32Array(RATE * 1.2).map((_, i) => (i % 9600 < 4000 ? Math.sin(i / 5) * Math.exp(-(i % 9600) / 700) : 0)), RATE);
  const every = [...Object.keys(CLICK_SOUNDS).flatMap((s) => clickSounds(s as ClickSound, RATE, clips)), ...drumSounds(Object.keys(DRUMS) as Drum[], RATE, clips)];
  it('start at once, end in silence and never go over', () => {
    for (const x of every) {
      const peak = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      expect(peak).toBeGreaterThan(0.05);
      expect(peak).toBeLessThanOrEqual(0.951);
      expect(x.findIndex((v) => Math.abs(v) > peak * 0.1)).toBeLessThan(RATE * 0.002);
      expect(Math.abs(x[x.length - 1])).toBeLessThan(0.002);
      expect(x.every(Number.isFinite)).toBe(true);
    }
  });
});
