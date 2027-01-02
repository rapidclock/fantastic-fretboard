import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PROGRESSIONS } from '../../src/data/progressions';
import { CHORD_TYPES, chord, over, symbolOf, type Chord } from '../../src/lib/harmony/chords';
import { pitchOf, semitonesOf } from '../../src/lib/harmony/notes';
import { newHand, walk } from '../../src/lib/jam/bass';
import { Clock, ROUND, type Beat, type Plan } from '../../src/lib/jam/clock';
import { INSTRUMENTS } from '../../src/lib/jam/instruments';
import { aroundOf, barsIn, jamOf, keyOf, tilesOf, type Jam, type Slot } from '../../src/lib/jam/jam';
import { fitted } from '../../src/lib/jam/lengths';
import { seeded, type BarToPlay, type Lane, type Note } from '../../src/lib/jam/parts';
import { play } from '../../src/lib/jam/play';
import { OUTPUTS, Sampler, type Clip } from '../../src/lib/jam/sampler';
import { songFor, type Song } from '../../src/lib/jam/song';
import { STYLES, likeIn, stylesIn, type Style } from '../../src/lib/jam/styles';
import { TIMES, timeOf } from '../../src/lib/jam/times';
import { midiAt } from '../../src/lib/theory';
import measured from './band-recordings.json';

const beatsIn = (style: Style) => timeOf(STYLES.find((x) => x.id === style)!.time).beats;
const songOf = (jam: Jam, home: number, style: Style): Song => songFor(tilesOf(keyOf(jam, home), jam), barsIn(jam), style, keyOf(jam, home));
const byId = (id: string) => PROGRESSIONS.find((p) => p.id === id)!;
const inTimeOf = (style: Style, jam: Jam) => fitted(jam, beatsIn(style));
/** Two rounds of a song, bar by bar. */
function rounds(song: Song, style: Style, each: (notes: Note[], bar: BarToPlay, b: number) => void): void {
  const hand = newHand();
  for (let b = 0; b < 2 * song.bars.length; b++) {
    const bar: BarToPlay = { parts: song.bars[b % song.bars.length], count: b, fill: b % 5 === 4, crash: b % 5 === 0 };
    each(play(style, bar, hand), bar, b % song.bars.length);
  }
}
const pitchesOf = (c: Chord) => new Set([...c.notes, ...(c.bass ? [c.bass.note] : [])].map(pitchOf));
const rootOf = (c: Chord) => pitchOf(c.bass?.note ?? c.root);
const fifthOf = (c: Chord) => c.notes.filter((_, i) => /5$/.test(c.type.formula[i])).map(pitchOf);

/** What is wrong with what the band plays, by what every teacher would say. */
function faults(name: string, jam: Jam, home: number, style: Style): string[] {
  const wrong: string[] = [];
  const key = keyOf(jam, home);
  const walks = style === 'jazz' || style === 'jazz3';
  const beats = beatsIn(style);
  rounds(songOf(jam, home, style), style, (notes, { parts }, b) => {
    const say = (what: string) => wrong.push(`${name} in ${key.tonic}, ${style}, bar ${b}: ${what}`);
    if (!notes.some((n) => n.who === 'drums')) say('no drums');
    for (const n of notes) {
      if (n.at < 0 || n.at >= beats) say(`a note on ${n.at}`);
      if (n.who === 'drums') continue;
      const part = parts.find((p) => n.at >= p.at - 1e-6 && n.at < p.at + p.beats - 1e-6);
      if (!part) {
        say(`${n.who} on ${n.at} where there is a rest`);
        continue;
      }
      const c = part.chord;
      if (!(n.len! > 0.1) || n.at + n.len! > part.at + part.beats + 0.01) say(`${n.who} on ${n.at} rings for ${n.len} beats, and ${symbolOf(c)} ends after ${part.beats}`);
      const pitch = n.midi! % 12;
      if (n.who === 'guitar') {
        if (!pitchesOf(c).has(pitch)) say(`the guitar's ${n.midi} isn't in ${symbolOf(c)}`);
        if (n.midi !== midiAt(n.string!, n.fret!) || n.fret! > 15) say(`string ${n.string}, fret ${n.fret} isn't ${n.midi}`);
        continue;
      }
      if (n.midi! < 28 || n.midi! > 49) say(`the bass has no good ${n.midi}`);
      // a walking line steps into the next root, and the blues has its 6
      const more = style === 'soul' || style === 'country' ? aroundOf(key, jam, c, 'scale').map(pitchOf) : null;
      const isFree = (walks && !!part.then) || style === 'blues' || style === 'slow' || c.type.id === '5';
      if (!pitchesOf(c).has(pitch) && !(more ? more.includes(pitch) : isFree)) say(`the bass's ${n.midi} on ${n.at} isn't in ${symbolOf(c)}`);
    }
    for (const part of parts) {
      const first = notes.find((n) => n.who === 'bass' && Math.abs(n.at - part.at) < 1e-6);
      const isFifth = style === 'waltz' && part.since % 2 === 1 && !!first && fifthOf(part.chord).includes(first.midi! % 12);
      if (first?.midi === undefined || (first.midi % 12 !== rootOf(part.chord) && !isFifth)) say(`the bass doesn't begin ${symbolOf(part.chord)} with its root`);
      const heard = notes.some((n) => n.who === 'guitar' && (['blues', 'slow', 'soul'].includes(style) ? n.at >= part.at && n.at < part.at + part.beats : Math.abs(n.at - part.at) < 1e-6));
      if (!heard) say(`no guitar for ${symbolOf(part.chord)}`);
    }
  });
  return wrong;
}

describe('what the band plays', () => {
  it.each(STYLES.map((x) => x.id))('%s: is right for every progression of the site in every key', (style) => {
    const wrong = PROGRESSIONS.flatMap((p) => {
      const jam = inTimeOf(style, jamOf(p));
      return Array.from({ length: 12 }, (_, home) => faults(p.id, jam, home, style)).flat();
    });
    expect(wrong).toEqual([]);
  });

  it('is right for every way to divide a bar between chords and rests', () => {
    const kinds = ['7', 'm7b5', 'dim7', 'maj7', 'sus4', 'm', 'aug', '5', '6', 'm6', 'm7'];
    const words = (n: number): string[] => (n ? words(n - 1).flatMap((w) => [...'ABC-'].map((c) => w + c)) : ['']);
    const wrong: string[] = [];
    for (const { id: style } of STYLES) {
      const beats = beatsIn(style);
      const all = words(beats);
      all.forEach((one, n) => {
        const two = all[(n * 7 + 3) % all.length];
        const kind = (i: number) => kinds[(n + i) % kinds.length];
        const slots: Record<string, Slot> = { A: { degree: '1', type: kind(0) }, B: { degree: '4', type: kind(1), ...(n % 3 ? {} : { bass: '5' }) }, C: { degree: '♭7', type: kind(2) } };
        const bars = [one, two].map((w) => [...w].map((c) => slots[c] ?? null));
        if (bars.flat().some(Boolean)) wrong.push(...faults(`${one} ${two}`, { mode: 'major', per: beats, bars, ...(n % 5 ? {} : { times: 2 }) }, n % 12, style));
      });
    }
    expect(wrong).toEqual([]);
  });

  it('keeps the drums going while the others rest', () => {
    for (const { id: style } of STYLES) {
      const beats = beatsIn(style);
      const song = songOf({ mode: 'major', per: beats, bars: [Array(beats).fill({ degree: '1', type: 'maj' }), Array(beats).fill(null)] }, 7, style);
      rounds(song, style, (notes, _, b) => b === 1 && expect(new Set(notes.map((n) => n.who)), style).toEqual(new Set(['drums'])));
    }
  });

  /** When a drum, or the bass or the guitar plays in the first bars of I V vi IV in G. */
  const on = (style: Style, who: Lane | 'bass' | 'guitar', bar = 0) => {
    const hand = newHand();
    const song = songOf(inTimeOf(style, jamOf(byId('I-V-vi-IV'))), 7, style);
    let notes: Note[] = [];
    for (let b = 0; b <= bar; b++) notes = play(style, { parts: song.bars[b], count: b, fill: false, crash: false }, hand);
    return [...new Set(notes.filter((n) => (n.who === 'drums' ? n.lane === who : n.who === who)).map((n) => Math.round(n.at * 100) / 100))].sort((a, b) => a - b);
  };
  it('has the accents that each style is known by', () => {
    // counted from 0, so that 1 and 3 are the second and the fourth beat
    for (const style of ['rock', 'soul', 'blues'] as const) expect(on(style, 'snare'), style).toEqual([1, 3]);
    for (const style of ['country', 'ballad12'] as const) expect(on(style, 'rim'), style).toEqual([1, 3]);
    for (const style of ['rock6', 'slow'] as const) expect(on(style, 'snare')[0], style).toBe(1);
    expect(on('jazz', 'ride')).toEqual([0, 1, 1.67, 2, 3, 3.67]);
    expect(on('jazz', 'foot')).toEqual([1, 3]);
    expect(on('jazz3', 'ride')).toEqual([0, 1, 1.67, 2]);
    expect(on('bossa', 'kick')).toEqual([0, 1.5, 2, 3.5]);
    expect([...on('bossa', 'rim', 0), ...on('bossa', 'rim', 1).map((at) => at + 4)]).toEqual([0, 1.5, 3, 5, 6.5]);
    expect(on('soul', 'kick', 1)).toEqual([0, 2.5]);
    expect(on('country', 'kick')).toEqual([0, 2]);
  });
  it('has the bass and the guitar on the beats that lessons teach', () => {
    expect(on('rock', 'bass')).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]);
    expect(on('soul', 'bass')).toEqual([0, 1.5, 2, 2.5]);
    expect(on('country', 'bass')).toEqual([0, 2]);
    expect(on('blues', 'bass')).toEqual([0, 0.67, 1, 1.67, 2, 2.67, 3, 3.67]);
    expect(on('jazz', 'bass')).toEqual([0, 1, 2, 3]);
    expect(on('bossa', 'bass')).toEqual([0, 1.5, 2, 3.5]);
    expect(on('waltz', 'bass')).toEqual([0]);
    expect(on('jazz3', 'bass')).toEqual([0, 1, 2]);
    expect(on('rock6', 'bass')).toEqual([0, 1, 1.67]);
    for (const style of ['soul', 'blues', 'slow'] as const) expect(on(style, 'guitar'), style).toEqual([1, 3]);
    expect(on('country', 'guitar')).toEqual([0, 1, 2, 3]);
    expect(on('jazz3', 'guitar')).toEqual([0, 1.67]);
    expect(on('waltz', 'guitar')).toEqual([0, 1, 2]);
  });
  it('plays root and 5 in turn in country, and 1 3 5 6 in a blues', () => {
    const notes = (style: Style, type: string, home: number) => {
      const song = songOf({ mode: 'major', per: 4, bars: [Array(4).fill({ degree: '1', type }), Array(4).fill({ degree: '4', type })] }, home, style);
      return play(style, { parts: song.bars[0], count: 0, fill: false, crash: false }, newHand());
    };
    for (let home = 0; home < 12; home++) {
      const above = (n: Note) => (n.midi! - home + 120) % 12;
      expect(notes('country', 'maj', home).filter((n) => n.who === 'bass').map(above), `${home}`).toEqual([0, 7]);
      expect(notes('blues', '7', home).filter((n) => n.who === 'bass').map(above)).toEqual([0, 0, 4, 4, 7, 7, 9, 9]);
      const guitar = notes('country', 'maj', home).filter((n) => n.who === 'guitar');
      const alone = [0, 2].map((at) => guitar.filter((n) => n.at === at));
      expect(alone.map((all) => all.map(above))).toEqual([[0], [7]]);
      expect(guitar.filter((n) => n.at === 1).length).toBeGreaterThan(2);
    }
  });
  it('has everything that tells a chord from others: its bass note in the bass, and the rest in the guitar', () => {
    const roots = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
    const key = { tonic: 'C', mode: 'major' } as const;
    const wrong: string[] = [];
    for (const [s, { id: style, time }] of STYLES.entries()) {
      const { beats } = timeOf(time);
      CHORD_TYPES.forEach((type, t) => roots.forEach((root, r) => {
        const plain = chord(root, type);
        const pitch = (half: number) => (pitchOf(root) + half) % 12;
        // over each of its own notes, and over two that it mostly doesn't have
        for (const low of new Set([0, 2, 10, ...type.formula.map((d) => semitonesOf(d) % 12)])) {
          const c = over(plain, pitch(low));
          // the time it lasts comes around with the roots
          const len = 1 + ((r + t + s) % beats);
          const tile = { slot: { degree: '1' as const, type: type.id }, chord: c, bar: 0, from: 0, len, at: 0, beats: len };
          const song = songFor([tile, ...(len < beats ? [{ slot: null, chord: null, bar: 0, from: len, len: beats - len, at: len, beats: beats - len }] : [])], 1, style, key);
          const notes = play(style, { parts: song.bars[0], count: 0, fill: false, crash: false }, newHand());
          const heard = new Set(notes.flatMap((n) => (n.who === 'guitar' || (n.who === 'bass' && n.midi! % 12 === pitch(low)) ? n.midi! % 12 : [])));
          const needed = type.formula.filter((d) => d === '1' || !type.optional.includes(d));
          // four strings don't have room for everything that the biggest chords have to tell, nor three in a short ballad. Even then the root, the 3 and the 7 are there
          const fits = needed.filter((d) => pitch(semitonesOf(d)) !== pitch(low)).length <= (len === 1 && style.startsWith('ballad') ? 3 : 4);
          for (const d of needed) if (!heard.has(pitch(semitonesOf(d))) && (fits || /^(1|[♭♯]*[23467])$/u.test(d))) wrong.push(`${style}: no ${d} in ${len} beats of ${symbolOf(c)}`);
          // someone can leave out the bass, and small speakers do. What everybody plays is still major or minor then
          const alone = new Set(notes.flatMap((n) => (n.who === 'guitar' ? n.midi! % 12 : [])));
          if (['maj', 'm', '7', 'maj7', 'm7'].includes(type.id)) for (const d of type.formula) if (/[37]$/.test(d) && !alone.has(pitch(semitonesOf(d)))) wrong.push(`${style}: no ${d} in the guitar in ${len} beats of ${symbolOf(c)}`);
        }
      }));
    }
    expect(wrong).toEqual([]);
  });
  it('walks with a half step into every next root', () => {
    for (let n = 0; n < 2000; n++) {
      const random = seeded(n + 1);
      const pick = <T>(all: readonly T[]) => all[Math.floor(random() * all.length)];
      const [now, next] = [0, 1].map(() => chord(pick(['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']), pick(['maj7', 'm7', '7', 'm7b5', 'dim7', '6'])));
      const from = 28 + ((pitchOf(now.root) - 28 + 120) % 12);
      const fits = new Set([...now.notes.map(pitchOf), 0, 2, 4, 5, 7, 9, 11]);
      for (const beats of [2, 3, 4]) {
        const line = walk(now, beats, next, from, fits, random);
        const name = `${symbolOf(now)} ${symbolOf(next)}: ${line}`;
        expect(line, name).toHaveLength(beats);
        expect(line[0]).toBe(from);
        expect(line.every((m) => m >= 28 && m <= 48), name).toBe(true);
        expect(line.slice(0, -1).every((m) => fits.has(m % 12)), name).toBe(true);
        const gap = Math.abs(((line[beats - 1] - pitchOf(next.root) + 126) % 12) - 6);
        // from the lowest F there is no other half step into the lowest E
        if (beats === 2 && line[0] === 29 && next.root === 'E') expect(pitchesOf(now).has(line[1] % 12), name).toBe(true);
        else expect(gap, name).toBe(1);
      }
    }
  });
  it('never leaps to a note that is hard to sing where the country bass walks', () => {
    const leaps = new Set<number>();
    for (const [i, p] of PROGRESSIONS.entries()) {
      rounds(songOf(inTimeOf('country', jamOf(p)), i % 12, 'country'), 'country', (notes, { parts }) => {
        const [one, three, four] = notes.filter((n) => n.who === 'bass');
        if (parts.length === 1 && four?.at === 3) leaps.add(Math.abs(three.midi! - one.midi!));
      });
    }
    expect(leaps.size).toBeGreaterThan(3);
    expect(leaps).not.toContain(6);
  });
  it('adds a fill where a round ends and a crash where the next one begins', () => {
    const bar = (fill: boolean, crash: boolean) => play('rock', { parts: [], count: 1, fill, crash }, newHand());
    expect(bar(true, false).filter((n) => n.at >= 3).map((n) => n.lane)).toEqual(['snare', 'snare', 'snare', 'snare']);
    expect(bar(false, true).filter((n) => n.lane === 'crash').map((n) => n.at)).toEqual([0]);
    expect(bar(false, false).some((n) => n.lane === 'crash')).toBe(false);
  });
  it('has something like it for every style in every time signature', () => {
    for (const { id } of STYLES) for (const { id: time } of TIMES) expect(stylesIn(time).map((x) => x.id)).toContain(likeIn(id, time));
  });
});

describe('the clock of the band', () => {
  const RATE = 48_000;
  function record(rate = RATE) {
    const beats: Beat[] = [];
    const notes: (Note & { frame: number })[] = [];
    const counts: [at: number, weight: string][] = [];
    const rests: number[] = [];
    const clock = new Clock(rate, {
      note: (note, _, frame) => notes.push({ ...note, frame }),
      rest: (at) => rests.push(at),
      count: (at, weight) => counts.push([at, weight]),
      beat: (beat) => beats.push(beat),
    });
    let now = 0;
    return {
      beats, notes, counts, rests, clock,
      /** In blocks, as the sound's own thread does it. */
      play(seconds: number) {
        for (const end = now + seconds * rate; now < end; now += 128) clock.run(now + 128);
      },
      /** Bar and beat of everything after the count. */
      places: () => beats.filter((b) => b.bar >= 0).map((b) => `${b.bar}.${b.beat}`),
    };
  }
  const jam = (...degrees: string[]): Jam => ({ mode: 'major', per: 4, bars: degrees.map((degree) => Array(4).fill(degree ? { degree, type: 'maj' } : null)) });
  const plan = (one: Jam, style: Style = 'rock', bpm = 120, form = 0): Plan => ({ song: songOf(one, 7, style), bpm, form });

  it.each([[40, 44_100], [133, 44_100], [117, 48_000], [240, 48_000]])('keeps time at %i beats a minute for ten minutes', (bpm, rate) => {
    const run = record(rate);
    run.clock.start(plan(jam('1', '5', '6', '4'), 'rock', bpm), 0, 1000);
    run.play(600);
    expect(run.beats.length).toBeGreaterThanOrEqual(bpm * 10 - 1);
    const worst = run.beats.reduce((most, { frame }, i) => Math.max(most, Math.abs(frame - (1000 + (i * 60 * rate) / bpm))), 0);
    expect(worst).toBeLessThan(0.01);
  });
  it('plays every note of every bar once, on its own beat', () => {
    for (const { id: style } of STYLES) {
      const one = inTimeOf(style, jam('1', '', '5', '6'));
      const p = plan(one, style);
      const run = record();
      run.clock.start(p, 0, 0);
      run.play(40);
      const { beats, lead } = p.song.time;
      const long = RATE / 2;
      const hand = newHand();
      const bars = Math.floor(run.beats.length / beats) - lead - 1;
      const due = Array.from({ length: bars }, (_, b) => play(style, { parts: p.song.bars[b % 4], count: b, fill: b % 8 === 7, crash: b > 0 && b % 8 === 0 }, hand).map((n) => ({ ...n, frame: Math.round(((lead + b) * beats + n.at) * long) })));
      const key = (n: Note & { frame: number }) => `${n.frame} ${n.who} ${n.lane ?? ''} ${n.midi ?? ''} ${n.string ?? ''} ${n.vel.toFixed(3)} ${n.len?.toFixed(3) ?? ''}`;
      const end = (lead + bars) * beats * long - 1;
      expect(run.notes.map((n) => ({ ...n, frame: Math.round(n.frame) })).filter((n) => n.frame < end).map(key).sort(), style).toEqual(due.flat().map(key).sort());
    }
  });
  it('counts in with one bar, and with two in 6/8', () => {
    for (const { id, beats, inside, lead } of TIMES) {
      const style = stylesIn(id)[0].id;
      const run = record();
      run.clock.start(plan(inTimeOf(style, jam('1', '5')), style, 60), 1, 0);
      run.play(beats * lead + 1);
      expect(run.counts.map(([at]) => Math.round((at / RATE) * 1000)), id).toEqual(Array.from({ length: lead * beats * inside }, (_, i) => Math.round((i / inside) * 1000)));
      expect(run.counts.filter(([, weight]) => weight === 'bar').length).toBe(lead);
      expect(run.counts.filter(([, weight]) => weight !== 'inside').length).toBe(lead * beats);
      expect(run.notes.every((n) => n.frame >= beats * lead * RATE - 1)).toBe(true);
      expect(run.places()[0]).toBe('1.0');
    }
  });
  it('plays a change from the next beat on, without losing its place', () => {
    const run = record();
    run.clock.start(plan(jam('1', '5')), 0, 0);
    run.play(2 + 0.75); // the second beat of the first bar, after a bar of counting
    run.clock.change(plan(jam('1', '4'), 'country', 60));
    run.play(3);
    expect(run.places().slice(0, 5)).toEqual(['0.0', '0.1', '0.2', '0.3', '1.0']);
    expect(run.beats.slice(4).map((b) => b.style)).toEqual(['rock', 'rock', ...Array(run.beats.length - 6).fill('country')]);
    expect(run.beats.slice(4, 9).map((b) => b.length / RATE)).toEqual([0.5, 0.5, 1, 1, 1]);
  });
  it('goes on in the same bar when a bar before it comes or goes', () => {
    const run = record();
    run.clock.start(plan(jam('1', '5', '6')), 1, 0);
    run.play(2 + 0.75);
    run.clock.change(plan(jam('4', '1', '5', '6'), 'rock', 120, 1), 1, [1, 2, 3]);
    run.play(4);
    expect(run.places().slice(0, 9)).toEqual(['1.0', '1.1', '2.2', '2.3', '3.0', '3.1', '3.2', '3.3', '0.0']);
    expect(run.beats.slice(4, 8).map((b) => b.moves)).toEqual([0, 0, 1, 1]);
  });
  it('lets another song in at the next bar, from its beginning', () => {
    const run = record();
    run.clock.start(plan(jam('1', '5', '6')), 1, 0);
    run.play(2 + 0.75);
    run.clock.follow(plan(jam('4', '4'), 'jazz', 120, 5));
    run.play(3);
    expect(run.beats.slice(4).map((b) => `${b.form}:${b.bar}.${b.beat}`).slice(0, 7)).toEqual(['0:1.0', '0:1.1', '0:1.2', '0:1.3', '5:0.0', '5:0.1', '5:0.2']);
  });
  it('can be told that nothing else comes in after all', () => {
    const run = record();
    run.clock.start(plan(jam('1', '5', '6')), 1, 0);
    run.play(2.75);
    run.clock.follow(plan(jam('4', '4'), 'jazz', 120, 5));
    run.clock.follow(null);
    run.play(3);
    expect(new Set(run.beats.map((b) => b.form))).toEqual(new Set([0]));
  });
  it('goes to the bar that someone wants once the one that plays is over', () => {
    const run = record();
    run.clock.start(plan(jam('1', '5', '6', '4')), 0, 0);
    run.play(2.75);
    run.clock.jump(3, 7);
    run.play(4);
    expect(run.places().slice(0, 9)).toEqual(['0.0', '0.1', '0.2', '0.3', '3.0', '3.1', '3.2', '3.3', '0.0']);
    expect(run.beats.map((b) => b.wishes).slice(4, 10)).toEqual([0, 0, 0, 0, 7, 7]);
  });
  it('begins a bar again when its chords are divided in another way', () => {
    const run = record();
    run.clock.start(plan(jam('1', '5')), 0, 0);
    run.play(2.75);
    run.clock.change(plan(inTimeOf('waltz', jam('1', '5')), 'waltz', 120, 1), 0, undefined, 0);
    run.play(3);
    expect(run.places().slice(0, 7)).toEqual(['0.0', '0.1', '0.0', '0.1', '0.2', '1.0', '1.1']);
  });
  it('marks a round of eight bars or more with a fill and a crash', () => {
    const run = record();
    run.clock.start(plan(jam('1', '5', '6', '4')), 0, 0);
    run.play(2 + 2 * (2 * ROUND + 2));
    const bar = (frame: number) => Math.floor((frame / RATE - 2) / 2 + 1e-6);
    expect(run.notes.filter((n) => n.lane === 'crash').map((n) => bar(n.frame))).toEqual([8, 16]);
    const last = run.notes.filter((n) => n.lane === 'snare' && Math.abs(((n.frame / RATE - 2) % 2) - 1.625) < 1e-6);
    expect(last.map((n) => bar(n.frame))).toEqual([7, 15]);
  });
  it('tells bass and guitar to stop on every beat that rests', () => {
    const run = record();
    run.clock.start(plan({ mode: 'major', per: 4, bars: [[{ degree: '1', type: 'maj' }, null, null, { degree: '5', type: 'maj' }]] }), 0, 0);
    run.play(4);
    expect(run.rests.map((at) => at / RATE)).toEqual([2.5, 3]);
  });
});

const FOLDER = 'src/audio/band';
const files = (who: string) => readdirSync(`${FOLDER}/${who}`).map((f) => f.slice(0, -4)).sort();

describe('the recordings of the band', () => {
  // Measured on 2027-01-01: every note is in tune to half a hundredth of a half step where it is heard, in the middle of its overtones.
  // After making new ones with scripts/build-band.py, measure their pitch and loudness before changing the checksums.
  it('are the ones that were measured', () => {
    const now = Object.fromEntries(readdirSync(FOLDER).map((who) => [who, Object.fromEntries(files(who).map((f) => [f, createHash('sha256').update(readFileSync(`${FOLDER}/${who}/${f}.mp3`)).digest('hex').slice(0, 16)]))]));
    expect(now).toEqual(measured);
  });
  it('are those that the bands ask for, and no others', () => {
    const asked = new Set<string>();
    const sampler = new Sampler(48_000);
    Object.assign(sampler, { clips: { get: (name: string) => void asked.add(name) } });
    const all = new Set<string>();
    const power: Jam = { mode: 'major', per: 4, bars: [Array(4).fill({ degree: '1', type: '5' })] };
    const jams = [...PROGRESSIONS.map(jamOf), ...Array<Jam>(12).fill(power)];
    for (const { id: style } of STYLES) {
      asked.clear();
      for (const [i, one] of jams.entries()) rounds(songOf(inTimeOf(style, one), i % 12, style), style, (notes) => notes.forEach((n) => sampler.note(n, style, 0, 1)));
      // the others don't come with this band
      expect(new Set([...asked].map((name) => name.split(' ')[0])), style).toEqual(new Set(INSTRUMENTS[style]));
      for (const name of asked) all.add(name);
    }
    asked.clear();
    for (let n = 0; n < 20; n++) for (const weight of ['bar', 'beat', 'inside'] as const) sampler.count(0, weight);
    for (const name of asked) all.add(name);
    const [nylon, own] = [true, false].map((isNylon) => [...all].filter((name) => name.startsWith('nylon') === isNylon).sort());
    expect(own).toEqual(readdirSync(FOLDER).flatMap((who) => files(who).map((f) => `${who} ${f}`)).sort());
    // the rest of the site has the first twelve frets
    expect(nylon.every((name) => /^nylon [0-5]-(\d|1[0-2])$/.test(name))).toBe(true);
  });
});

describe('the instruments', () => {
  const RATE = 48_000;
  /** Plays what is asked for, with recordings that are 1 all the time. */
  function desk(names: readonly string[], rate = RATE) {
    const sampler = new Sampler(RATE);
    const clip: Clip = { data: [new Float32Array(4 * rate).fill(1)], rate, from: 0 };
    for (const name of names) sampler.add(name, clip);
    let now = 0;
    return {
      sampler,
      /** The sound of everyone on one output, for so many seconds. */
      hear(out: (typeof OUTPUTS)[number], seconds: number): Float32Array {
        const all = new Float32Array(Math.round(seconds * RATE));
        for (let at = 0; at < all.length; at += 128, now += 128) {
          const block = OUTPUTS.map(() => [new Float32Array(128), new Float32Array(128)]);
          sampler.mix(block, now);
          all.set(block[OUTPUTS.indexOf(out)][0].subarray(0, Math.min(128, all.length - at)), at);
        }
        return all;
      },
    };
  }
  const first = (x: Float32Array) => x.findIndex((v) => v !== 0) / RATE;
  const last = (x: Float32Array) => x.findLastIndex((v) => Math.abs(v) > 0.01) / RATE;
  const bassNote = (midi: number, len = 1): Note => ({ who: 'bass', at: 0, midi, vel: 1, len });

  it('begin within a few thousandths of a second of the beat', () => {
    const { sampler, hear } = desk(['electric 33']);
    const each = 0.512; // whole blocks of 128
    for (let b = 1; b < 20; b++) sampler.note(bassNote(33), 'rock', (b * each + 0.02) * RATE, 0.1 * RATE);
    hear('bass', each);
    for (let b = 1; b < 20; b++) expect(Math.abs(first(hear('bass', each)) - 0.02), `${b}`).toBeLessThan(0.0045);
  });
  it('end a note after its length, and the one before it on the same string', () => {
    const { sampler, hear } = desk(['electric 33', 'electric 35']);
    sampler.note(bassNote(33), 'rock', 0.1 * RATE, RATE);
    sampler.note(bassNote(35), 'rock', 0.6 * RATE, RATE);
    const all = hear('bass', 3);
    // two notes at once would be louder than one
    expect(Math.max(...all.subarray(0.7 * RATE, 1.5 * RATE))).toBeCloseTo(all[0.4 * RATE], 1);
    expect(last(all)).toBeGreaterThan(1.6);
    expect(last(all)).toBeLessThan(1.85);
  });
  it('stop on a rest, and at once when someone presses Stop', () => {
    const { sampler, hear } = desk(['electric 33']);
    sampler.note(bassNote(33, 3), 'rock', 0, RATE);
    sampler.rest(0.5 * RATE);
    expect(last(hear('bass', 1))).toBeLessThan(0.67);
    sampler.note(bassNote(33, 3), 'rock', 1.5 * RATE, RATE);
    sampler.hush(RATE);
    expect(first(hear('bass', 1))).toBeLessThan(0); // it was on its way, and never comes
  });
  it('play the notes that weren’t recorded at another speed', () => {
    const { sampler, hear } = desk([]);
    // it is silent for a second, so the sound that comes then says how fast it is played
    const clip: Clip = { data: [new Float32Array(2 * RATE).fill(1, RATE)], rate: RATE, from: 0 };
    for (const name of ['guitar 48-0', 'guitar 48-1']) sampler.add(name, clip);
    sampler.note({ who: 'guitar', at: 0, midi: 47, string: 1, fret: 2, vel: 1, len: 8 }, 'rock', 0, RATE);
    expect(Math.abs(first(hear('guitar', 1.5)) - 2 ** (1 / 12))).toBeLessThan(0.0045);
  });
  it('play a hard hit harder than a soft one, however chance has it', () => {
    const levels = (vel: number) => {
      const { sampler, hear } = desk(files('drums').map((name) => `drums ${name}`));
      const half = 0.256; // whole blocks of 128
      return Array.from({ length: 200 }, (_, i) => {
        sampler.note({ who: 'drums', lane: 'snare', at: 0, vel }, 'rock', (2 * i * half + 0.02) * RATE, RATE);
        const level = hear('drums', half).at(-1)!;
        sampler.hush((2 * i + 1) * half * RATE);
        hear('drums', half);
        return level;
      });
    };
    const [soft, usual, hard] = [0.5, 0.75, 0.95].map(levels);
    for (const all of [soft, usual, hard]) expect(Math.min(...all) / Math.max(...all)).toBeGreaterThan(0.85);
    expect(Math.min(...hard)).toBeGreaterThan(Math.max(...usual));
  });
  it('can count in before the music, even with the drums off', () => {
    const { sampler, hear } = desk(['drums rim-1-0', 'drums rim-1-1', 'drums rim-0-0']);
    sampler.count(0.1 * RATE, 'bar');
    const sound = hear('count', 0.5);
    expect(first(sound)).toBeCloseTo(0.1, 4);
  });
});
