import { describe, expect, it } from 'vitest';
import { PROGRESSIONS } from '../../src/data/progressions';
import { chordsHash, MOST_CHORDS } from '../../src/lib/harmonizer/address';
import { CHORD_TYPES, chordOn, over, symbolOf, type Chord } from '../../src/lib/harmony/chords';
import { guessKeys } from '../../src/lib/harmony/guess-key';
import { keyName, keysOn } from '../../src/lib/harmony/keys';
import { jamHash } from '../../src/lib/harmony/links';
import { pitchOf } from '../../src/lib/harmony/notes';
import { spelledIn } from '../../src/lib/harmony/suggest';
import { askedFor } from '../../src/lib/jam/asked';
import { ideasFor } from '../../src/lib/jam/ideas';
import { MOST_BARS, aroundOf, chordOf, jamOf, keyOf, piecesOf, romanFor, sameBars, sameSlot, shared, slotOf, slotsOf, tilesOf, titleOf, toneOf, type Bar, type Jam, type Slot } from '../../src/lib/jam/jam';
import { canLast, evenLength, evenedOut, fitted, folded, movedTo, pull, stretch, toldApart, unfolded } from '../../src/lib/jam/lengths';
import { carry, goalAt, nextGoal, preview, type Goal, type Load } from '../../src/lib/jam/move';
import { seeded } from '../../src/lib/jam/parts';
import { STYLES } from '../../src/lib/jam/styles';
import { TEMPO, keyIn, tuneFrom, tuneText, type Tune } from '../../src/lib/jam/text';
import { TIMES, lasting } from '../../src/lib/jam/times';
import { isTooLong, readChord, readLine } from '../../src/lib/jam/typed';
import { nameFor, shapesForLoop } from '../../src/lib/jam/voices';
import { homeName, wholeIn } from '../../src/lib/progressions/keys';
import { barsOf } from '../../src/lib/progressions/related';
import { midiAt } from '../../src/lib/theory';

const byId = (id: string) => PROGRESSIONS.find((p) => p.id === id)!;
const SLOTS: Record<string, Slot> = { A: { degree: '1', type: 'maj' }, B: { degree: '4', type: 'maj' }, C: { degree: '5', type: '7' }, D: { degree: '6', type: 'm' } };
/** "AAB- CCDD" is two bars of 4/4: I for half a bar, IV for a beat, a beat of rest, V7 and vi. */
const bars = (text: string): Bar[] => text.split(' ').filter(Boolean).map((bar) => [...bar].map((c) => SLOTS[c] ?? null));
const text = (all: readonly Bar[]): string => all.map((bar) => bar.map((slot) => Object.keys(SLOTS).find((c) => slot && sameSlot(SLOTS[c], slot)) ?? '-').join('')).join(' ');
const jam = (chords: string, more: Partial<Jam> = {}): Jam => ({ mode: 'major', per: chords.split(' ')[0].length, bars: bars(chords), ...more });
const named = (one: Jam, home: number): string => tilesOf(keyOf(one, home), one).map((t) => (t.chord ? symbolOf(t.chord) : '-')).join(' ');
/** Chords one after the other, without what is between them. */
const order = (all: readonly Bar[]): string => text(all).replace(/[ -]/g, '').replace(/(.)\1+/g, '$1');
/** Something else each time, and the same in every run. */
const dice = (seed: number) => {
  const random = seeded(seed);
  return { random, upTo: (n: number) => Math.floor(random() * n) };
};
const anyBars = (seed: number, per: number, most: number): Bar[] => {
  const { upTo } = dice(seed);
  let now: Slot | null = null;
  return Array.from({ length: 1 + upTo(most) }, () => Array.from({ length: per }, () => (upTo(2) ? now : (now = upTo(4) ? { ...SLOTS['ABCD'[upTo(4)]] } : null))));
};

describe('the chords of a jam', () => {
  it('have the names that Chord Progressions gives them, in every key', () => {
    for (const p of PROGRESSIONS) {
      for (let home = 0; home < 12; home++) {
        const one = jamOf(p);
        const there = homeName(p, home);
        const chords = barsOf(p).flat().map((numeral) => symbolOf(wholeIn(there, numeral)));
        expect(keyOf(one, home).tonic, `${p.id} ${home}`).toBe(there);
        const once = (all: string[]) => all.filter((name, i) => name !== all[i - 1]);
        expect(once(named(one, home).split(' ')), `${p.id} ${home}`).toEqual(once(chords));
      }
    }
  });
  it('share a bar in whole beats', () => {
    const count = (n: number, per: number) => piecesOf(shared(Object.values(SLOTS).slice(0, n), per)).map((p) => p.len);
    expect([1, 2, 3, 4].map((n) => count(n, 4))).toEqual([[4], [2, 2], [2, 1, 1], [1, 1, 1, 1]]);
    expect([1, 2, 3].map((n) => count(n, 3))).toEqual([[3], [2, 1], [1, 1, 1]]);
  });
  it('are home, in the key or from outside', () => {
    const tones = (id: string, home: number) => {
      const one = jamOf(byId(id));
      const key = keyOf(one, home);
      return tilesOf(key, one).map((t) => toneOf(key, one, t.slot!));
    };
    expect(tones('I-V-vi-IV', 7)).toEqual(['home', 'in', 'in', 'in']);
    const c = { tonic: 'C', mode: 'major' } as const;
    expect(toneOf(c, {}, { degree: '♭7', type: 'maj' })).toBe('out');
    expect(toneOf(c, {}, { degree: '2', type: '7' })).toBe('out');
    expect(toneOf({ tonic: 'A', mode: 'minor' }, {}, { degree: '5', type: '7' })).toBe('in');
    expect(toneOf(c, { blues: true }, { degree: '4', type: '7' })).toBe('in');
  });
  it('are called by their first ones without a name', () => {
    expect(titleOf(jam('AAAA CCDD'), { tonic: 'G', mode: 'major' })).toBe('I V7 vi');
    expect(titleOf(jam('ABCD ABCD'), { tonic: 'G', mode: 'major' })).toBe('I IV V7 vi I …');
    expect(titleOf({ mode: 'major', per: 4, bars: [] }, { tonic: 'G', mode: 'major' })).toBe('New jam');
  });
  it('leave the neck the other notes of the key, without a second one on the same letter', () => {
    const a = { tonic: 'A', mode: 'minor' } as const;
    const e7 = chordOf(a, { degree: '5', type: '7' });
    expect(aroundOf(a, {}, e7, 'scale').sort()).toEqual(['A', 'C', 'F']);
    expect(aroundOf(a, {}, e7, 'pentatonic').sort()).toEqual(['A', 'C', 'G']);
    expect(aroundOf(a, {}, null, 'scale').sort()).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G']);
    expect(aroundOf(a, {}, e7, 'none')).toEqual([]);
    expect(aroundOf({ tonic: 'A', mode: 'major' }, { blues: true }, null, 'pentatonic')).toEqual(['A', 'C', 'D', 'E', 'G']);
  });
  it('get shapes with the right notes, and the root or the bass note at the bottom', () => {
    for (const p of PROGRESSIONS) {
      for (let home = 0; home < 12; home += 1) {
        const one = jamOf(p);
        const loop = tilesOf(keyOf(one, home), one).map((t) => t.chord!);
        const place = (['low', 'middle', 'high'] as const)[home % 3];
        const shapes = shapesForLoop(loop, place);
        for (const c of loop) {
          const { frets } = shapes.get(nameFor(c))!;
          const midi = frets.flatMap((fret, string) => (fret == null ? [] : [midiAt(string, fret)]));
          const may = new Set([...c.notes, ...(c.bass ? [c.bass.note] : [])].map(pitchOf));
          expect(midi.every((m) => may.has(m % 12)), `${p.id} ${symbolOf(c)} ${frets}`).toBe(true);
          expect(Math.min(...midi) % 12, `${p.id} ${symbolOf(c)} ${frets}`).toBe(pitchOf(c.bass?.note ?? c.root));
          expect(Math.max(...frets.map(Number))).toBeLessThanOrEqual(15);
        }
      }
    }
  });

  it('get their shapes at once, even if there are 128 of them and no two are the same', () => {
    const loop = Array.from({ length: 128 }, (_, i) => chordOn(i % 12, CHORD_TYPES[Math.floor(i / 12)].id));
    const began = performance.now();
    expect(shapesForLoop(loop, 'low').size).toBe(128);
    expect(performance.now() - began, 'in milliseconds').toBeLessThan(2000);
  });
});

describe('what could go there', () => {
  it('has the name that it gets in the chart, so that its reason is about the same notes', () => {
    const wrong: string[] = [];
    for (let home = 0; home < 12; home++)
      for (const mode of ['major', 'minor'] as const) {
        const key = keyOf({ mode, bars: [] }, home);
        for (let pitch = 0; pitch < 12; pitch++)
          for (const type of ['maj', 'm', '7', 'maj7', 'm7', 'dim', 'm7b5', 'sus4']) {
            const inChart = (o: Chord) => chordOf(key, slotOf(key, o));
            const c = inChart(chordOn(pitch, type));
            for (const { chord } of [...ideasFor(key, c, [c]), ...ideasFor(key, null, [c])]) if (symbolOf(inChart(chord)) !== symbolOf(chord)) wrong.push(`${keyName(key)}: ${symbolOf(chord)} for ${symbolOf(c)}`);
          }
      }
    expect(wrong).toEqual([]);
  });
  it('is there for the chords that people use, and nothing without any', () => {
    const G = { tonic: 'G', mode: 'major' } as const;
    const names = (chosen: string | null, all: readonly string[]) => ideasFor(G, chosen === null ? null : chordOn(pitchOf(chosen), 'maj'), all.map((root) => chordOn(pitchOf(root), 'maj'))).map(({ chord }) => symbolOf(chord));
    expect(names('G', ['G']).slice(0, 2)).toEqual(['Bm', 'Em']);
    expect(names(null, ['G']).slice(0, 2).sort()).toEqual(['C', 'D']);
    expect(names(null, [])).toEqual([]);
  });
});

describe('how long chords last', () => {
  it('is said in bars, or in beats where nobody would say it in bars', () => {
    expect([1, 2, 3, 4, 5, 6, 8, 16].map((b) => lasting(b, 4))).toEqual(['¼ bar', '½ bar', '¾ bar', '1 bar', '1¼ bars', '1½ bars', '2 bars', '4 bars']);
    expect([1, 2, 3, 4, 6].map((b) => lasting(b, 3))).toEqual(['1 beat', '2 beats', '1 bar', '4 beats', '2 bars']);
    expect([1, 2, 3, 4].map((b) => lasting(b, 2))).toEqual(['½ bar', '1 bar', '1½ bars', '2 bars']);
  });
  it('is the same for all, where that comes out even', () => {
    for (const p of PROGRESSIONS) {
      for (const { beats } of TIMES) {
        const one = fitted(jamOf(p), beats);
        expect(order(one.bars.map((bar) => bar.map((slot) => slot)))).toBe(order(jamOf(p).bars));
        if (evenLength(one) === null) continue;
        for (const each of [0.25, 0.5, 1, 2, 4]) {
          if (!canLast(one, each)) continue;
          const other = evenedOut(one, each);
          expect(evenLength(other), `${p.id} ${each}`).toBe(each);
          expect(other.bars.every((bar) => bar.length === beats)).toBe(true);
          const names = (x: Jam) => tilesOf(keyOf(x, 0), x).filter((t, i, all) => !i || !sameSlot(t.slot!, all[i - 1].slot!)).map((t) => symbolOf(t.chord!)).join(' ');
          expect(names(other)).toBe(names(one));
        }
      }
    }
  });
  it('can’t be so that the last bar stays empty, or that there are too many bars', () => {
    expect([0.25, 0.5, 1, 2, 4].map((each) => canLast(jam('AAAA BBBB CCCC'), each))).toEqual([false, false, true, true, true]);
    expect([0.25, 0.5].map((each) => canLast(jam('AAA BBB CCC'), each))).toEqual([false, false]);
    expect(canLast(jam('AAAA BBBB '.repeat(16).trim()), 4)).toBe(false);
    expect(evenLength(jam('AAAA BB--'))).toBe(null);
    expect(evenLength(jam('AAAA BBCC'))).toBe(null);
  });
  it('goes back to the boxes of before when nobody has changed anything', () => {
    for (const times of [1, 2, 4]) {
      const one = jam('AAB- CCCC', { times });
      expect(text(unfolded(one).bars).replace(/ /g, '')).toBe([...'AAB-CCCC'].map((c) => c.repeat(times)).join(''));
      expect(folded(unfolded(one), times)).toEqual(one);
    }
    expect(folded(jam('AAAB BBBB'), 2)).toBe(null);
  });
  it('keeps every chord in another time signature', () => {
    expect(text(fitted(jam('AABB CCCC'), 3).bars)).toBe('AAB CCC');
    expect(text(fitted(jam('ABCD'), 2).bars)).toBe('AB CD');
    expect(text(fitted(jam('AAAA BB--'), 2).bars)).toBe('AA B-');
    expect(text(fitted(jam('AAB CCC'), 4).bars)).toBe('AAAB CCCC');
    for (let seed = 1; seed < 400; seed++) {
      const from = [2, 3, 4][seed % 3];
      const one: Jam = { mode: 'major', per: from, bars: anyBars(seed, from, 6) };
      for (const per of [2, 3, 4]) {
        const other = fitted(one, per);
        expect(other.bars.every((bar) => bar.length === per)).toBe(true);
        expect(other.bars.flatMap(piecesOf).map((p) => p.slot?.degree).filter((x, i, all) => x !== all[i - 1]), `${text(one.bars)} in ${per}`).toEqual(one.bars.flatMap(piecesOf).map((p) => p.slot?.degree).filter((x, i, all) => x !== all[i - 1]));
      }
    }
  });
});

describe('the end of a chord', () => {
  const end = (chords: string, from: number, until: number, to: number) => text(stretch(bars(chords), from, until, to).bars);
  const start = (chords: string, from: number, until: number, to: number) => text(pull(bars(chords), from, until, to).bars);
  it('leaves a rest when it comes sooner', () => {
    expect(end('AAAA BBBB', 0, 4, 2)).toBe('AA-- BBBB');
    expect(end('AAAA AABB', 0, 6, 3)).toBe('AAA- --BB');
    expect(end('AAAA AA-- BBBB', 0, 6, 4)).toBe('AAAA BBBB');
    expect(end('AAAA BBBB', 0, 4, -3)).toBe('A--- BBBB');
  });
  it('takes what is empty first, and then pushes the others together', () => {
    expect(end('AA-- BBBB', 0, 2, 4)).toBe('AAAA BBBB');
    expect(end('AABB CCCC', 0, 2, 3)).toBe('AAAB CCCC');
    expect(end('AAB- CCCC', 0, 2, 3)).toBe('AAAB CCCC');
    expect(end('AAAA BBBB', 0, 4, 6)).toBe('AAAA AA-- BBBB');
    expect(end('AABB CCCC', 0, 2, 4)).toBe('AAAA BB-- CCCC');
  });
  it('can begin later or sooner, too', () => {
    expect(start('AAAA BBBB', 4, 8, 6)).toBe('AAAA --BB');
    expect(start('AA-- BBBB', 4, 8, 2)).toBe('AABB BBBB');
    expect(start('AAAA BBBB', 4, 8, 2)).toBe('AABB BBBB');
    expect(start('AAAA BBBB', 4, 8, 0)).toBe('ABBB BBBB');
  });
  it('never loses a chord, and ends where it should', () => {
    for (let seed = 1; seed < 3000; seed++) {
      const per = [2, 3, 4][seed % 3];
      const before = toldApart(anyBars(seed, per, 5));
      const { upTo } = dice(seed * 7);
      const pieces = before.flatMap((bar, b) => piecesOf(bar).map((p) => ({ ...p, at: b * per + p.from })));
      const runs = pieces.filter((p) => p.slot).reduce<{ slot: Slot; from: number; to: number }[]>((all, p) => {
        const last = all.at(-1);
        if (last && last.to === p.at && sameSlot(last.slot, p.slot!)) last.to = p.at + p.len;
        else all.push({ slot: p.slot!, from: p.at, to: p.at + p.len });
        return all;
      }, []);
      if (!runs.length) continue;
      const { from, to } = runs[upTo(runs.length)];
      const wish = upTo(before.length * per + 6) - 2;
      const name = `${text(before)}, ${from} to ${to}`;
      const later = stretch(before, from, to, wish);
      expect(later.bars.every((bar) => bar.length === per), name).toBe(true);
      // the same chord again behind it becomes one with it
      expect(order(later.bars), `${name}, end at ${wish}: ${text(later.bars)}`).toBe(order(before));
      expect(later.end, `${name}, end at ${wish}: ${text(later.bars)}`).toBeGreaterThanOrEqual(Math.max(from + 1, wish));
      const sooner = pull(before, from, to, wish);
      expect(sooner.bars.length, name).toBe(before.length);
      expect(order(sooner.bars), `${name}, start at ${wish}: ${text(sooner.bars)}`).toBe(order(before));
      // what comes after it stays where it is
      expect(text(sooner.bars).replace(/ /g, '').slice(to)).toBe(text(before).replace(/ /g, '').slice(to));
    }
  });
  it('stops at the most bars that there can be', () => {
    const all = bars('AAAA BBBB '.repeat(MOST_BARS / 2).trim());
    const r = stretch(all, 0, 4, 8);
    expect([r.bars.length, r.end, r.full]).toEqual([MOST_BARS, 4, true]);
  });
  it('tells the band where each bar has gone', () => {
    const before = bars('AAAA BBBB CCCC');
    expect([0, 1, 2].map(movedTo(before, bars('AAAA AA-- BBBB CCCC')))).toEqual([0, 2, 3]);
    expect([0, 1, 2].map(movedTo(before, bars('AAAA CCCC')))).toEqual([0, 0, 1]); // in the one that is gone, so that the next one comes after it
    expect([0, 1, 2].map(movedTo(before, before))).toEqual([0, 1, 2]);
  });
});

describe('a chord that someone carries', () => {
  const load = (all: readonly Bar[], start: number, end: number): Load => ({ slot: all.flat()[start], start, end });
  const done = (chords: string, start: number, end: number, goal: Goal) => {
    const all = bars(chords);
    const made = carry(all, all[0].length, load(all, start, end), goal);
    return `${text(made.bars)} at ${made.start}`;
  };
  it('gets in between two bars, and its old one goes', () => {
    expect(done('AAAA BBBB CCCC', 0, 4, { how: 'between', bar: 2, after: true })).toBe('BBBB AAAA CCCC at 4');
    expect(done('AAAA BBBB CCCC', 8, 12, { how: 'between', bar: 0, after: false })).toBe('CCCC AAAA BBBB at 0');
    expect(done('AABB CCCC', 2, 4, { how: 'between', bar: 2, after: true })).toBe('AA-- CCCC BB-- at 8');
  });
  it('trades places, and each lasts as long as the other did', () => {
    expect(done('AAAA BBCC', 0, 4, { how: 'trade', start: 4, end: 6 })).toBe('BBBB AACC at 4');
  });
  it('fills what is empty', () => {
    expect(done('AA-- BBBB', 0, 2, { how: 'fill', start: 2, end: 4 })).toBe('--AA BBBB at 2');
    expect(done('AA-- BBBB', 4, 8, { how: 'fill', start: 2, end: 4 })).toBe('AABB at 2');
  });
  it('lands where the pointer is', () => {
    const all = bars('AAAA BBBB CC--');
    const a = load(all, 0, 4);
    expect(goalAt(all, 4, a, 1, 0.5)).toEqual({ how: 'trade', start: 4, end: 8 });
    expect(goalAt(all, 4, a, 1, 0.95)).toEqual({ how: 'between', bar: 2, after: true });
    expect(goalAt(all, 4, a, 2, 0.75)).toEqual({ how: 'fill', start: 10, end: 12 });
    expect(goalAt(all, 4, a, 1, 0.05)).toBe(null); // right behind itself nothing would change
    expect(goalAt(all, 4, a, 3, 0)).toEqual({ how: 'between', bar: 3, after: true });
  });
  it('is the only thing that changes, wherever it goes', () => {
    const count = (all: readonly Bar[]) => [...order(all)].sort().join('');
    for (let seed = 1; seed < 2500; seed++) {
      const per = [2, 3, 4][seed % 3];
      const all = toldApart(anyBars(seed, per, 5));
      const { random, upTo } = dice(seed * 11);
      const at = upTo(all.length * per);
      const slot = all.flat()[at];
      if (!slot) continue;
      let [start, end] = [at, at + 1];
      const beat = (b: number) => all.flat()[b];
      while (beat(start - 1) && sameSlot(beat(start - 1)!, slot)) start--;
      while (beat(end) && sameSlot(beat(end)!, slot)) end++;
      const one: Load = { slot, start, end };
      for (const goal of [goalAt(all, per, one, upTo(all.length + 1), random()), nextGoal(all, per, one, 1), nextGoal(all, per, one, -1)]) {
        if (!goal || goal === 'full') continue;
        const made = carry(all, per, one, goal);
        const name = `${text(all)}, ${start} to ${end}, ${JSON.stringify(goal)}: ${text(made.bars)}`;
        expect(made.bars.every((bar) => bar.length === per), name).toBe(true);
        // no chord is lost. Two of the same kind may have met, or come apart
        expect(new Set(count(made.bars)), name).toEqual(new Set(count(all)));
        expect(sameBars(made.bars, all), name).toBe(false);
        expect(sameSlot(made.bars.flat()[made.start]!, slot), name).toBe(true);
        expect(made.end, name).toBeLessThanOrEqual(made.bars.length * per);
        for (let bar = 0; bar < all.length; bar++) expect(made.to(bar) >= 0 && made.to(bar) < made.bars.length, name).toBe(true);
        for (let bar = 0; bar < made.bars.length; bar++) expect(made.back(bar) >= 0 && made.back(bar) < all.length, name).toBe(true);
        expect(preview(all, per, one, goal).bars.length, name).toBe(all.length); // nothing jumps before they let go
      }
    }
  });
  it('can come from the list', () => {
    const all = bars('AAAA BBBB');
    const c: Load = { slot: SLOTS.C, start: 0, end: 0 };
    expect(text(carry(all, 4, c, goalAt(all, 4, c, 0, 0.5) as Goal).bars)).toBe('CCCC BBBB');
    expect(text(carry(all, 4, c, goalAt(all, 4, c, 1, 0.05) as Goal).bars)).toBe('AAAA CCCC BBBB');
    const full = bars('AAAA BBBB '.repeat(MOST_BARS / 2).trim());
    expect(goalAt(full, 4, c, MOST_BARS, 0)).toBe('full');
  });
});

describe('a jam as text', () => {
  const tune = (one: Jam, more: Partial<Tune> = {}): Tune => ({ jam: one, home: 'G', time: '4/4', bpm: 80, style: 'rock', ...more });
  it('looks like this', () => {
    const { from: _, name: __, ...one } = jamOf(byId('I-V-vi-IV'));
    expect(tuneText(tune({ ...one, name: 'Slow evening' }))).toBe('G 4/4 80 rock 1 1.5.6m.4 Slow evening');
    expect(tuneText(tune(jam('AAAA AAB- ----', { mode: 'minor' })))).toBe('Gm 4/4 80 rock 1 1:6.4:1.0:5');
    expect(tuneText(tune({ mode: 'minor', blues: true, per: 4, bars: [] }, { home: 'E♭' }))).toBe('Ebm+ 4/4 80 rock 1 -');
  });
  it('comes back as it was, every progression in every time signature', () => {
    for (const [i, p] of PROGRESSIONS.entries()) {
      for (const { id: time, beats } of TIMES) {
        const { from: _, name, ...one } = jamOf(p);
        const style = STYLES.find((x) => x.time === time)!.id;
        const names = keysOn(i % 12, p.mode);
        const before = tune({ ...fitted(one, beats), name, ...(i % 3 ? {} : { times: 2 }) }, { home: names[i % names.length].tonic, time, style, bpm: 40 + i });
        const after = tuneFrom(tuneText(before))!;
        expect({ ...after, jam: { ...after.jam, blues: after.jam.blues } }, p.id).toEqual({ ...before, jam: { ...before.jam, blues: before.jam.blues } });
      }
    }
    for (let seed = 1; seed < 500; seed++) {
      const before = tune({ mode: 'major', per: 4, bars: anyBars(seed, 4, 9) });
      expect(text(tuneFrom(tuneText(before))!.jam.bars)).toBe(text(before.jam.bars));
    }
  });
  it('knows every kind of chord, on every step, over every bass', () => {
    for (const { id } of CHORD_TYPES) {
      for (const degree of ['1', '♭2', '♯4', '♭♭7', '6']) {
        for (const bass of [undefined, '♭3', '5']) {
          const slot: Slot = { degree, type: id, ...(bass ? { bass } : {}) };
          expect(tuneFrom(tuneText(tune({ mode: 'major', per: 4, bars: [Array(4).fill(slot)] })))?.jam.bars[0][0]).toEqual(slot);
        }
      }
    }
  });
  it('is nothing at all when something has happened to it', () => {
    const good = 'G 4/4 80 rock 1 1.5.6m.4 Slow evening';
    expect(tuneFrom(good)).not.toBe(null);
    for (const bad of ['', 'x', 'H 4/4 80 rock 1 1.5', '7 4/4 80 rock 1 1.5', 'Fb 4/4 80 rock 1 1.5', 'Dbm 4/4 80 rock 1 1.5', 'G 5/4 80 rock 1 1.5', 'G 4/4 80 polka 1 1.5', 'G 4/4 80 rock 3 1.5', 'G 4/4 80 rock 1 1.8', 'G 4/4 80 rock 1 1xyz', 'G 4/4 80 rock 1 1:3', 'G 4/4 80 rock 1 1:0.5:4', 'G 4/4 80 rock 1 1:1e9', 'G 4/4 80 rock 1 1:4:4', 'G 4/4 80 rock 1 1..5', `G 4/4 80 rock 1 1:${4 * 4 * MOST_BARS + 4}`]) expect(tuneFrom(bad), bad).toBe(null);
    const { upTo } = dice(5);
    for (let n = 0; n < 4000; n++) {
      const at = upTo(good.length);
      const broken = tuneFrom(good.slice(0, at) + '70.:/mb- '[upTo(9)] + good.slice(at + upTo(3)));
      if (broken) expect(broken.jam.bars.every((bar) => bar.length === broken.jam.per)).toBe(true);
    }
  });
  it('keeps to the tempos and bands that there are', () => {
    expect(tuneFrom('G 4/4 999 rock 1 1')?.bpm).toBe(TEMPO.most);
    expect(tuneFrom('G 4/4 10 rock 1 1')?.bpm).toBe(TEMPO.least);
    expect(tuneFrom('G 3/4 80 rock 1 1')?.style).toBe('rock3');
  });
});

describe('chords that someone types', () => {
  const typed = (line: string) => {
    const r = readLine(line);
    return r && `${keyName(keyIn(r))}: ${tilesOf(keyIn(r), r.jam).map(({ chord }) => symbolOf(chord!)).join(' ')}`;
  };
  /** The same as steps of the key. */
  const counted = (line: string) => {
    const { jam: one, home } = readLine(line)!;
    return slotsOf(one.bars).map((slot) => romanFor({ tonic: home, mode: one.mode }, slot)).join(' ');
  };
  it('are a bar each, in the key that they sound like', () => {
    expect(typed('Am F C G')).toBe('A minor: Am F C G');
    expect(typed('dm7 g7 cmaj7')).toBe('C major: Dm7 G7 Cmaj7');
    expect(typed('E A B')).toBe('E major: E A B');
    expect(typed('G | D | Em | C')).toBe('G major: G D Em C');
    expect(typed('Bb, F, Gm, Eb')).toBe('B♭ major: B♭ F Gm E♭');
    expect(typed('Em C G D/F#')).toBe('E minor: Em C G D/F♯');
  });
  it('share a bar with a dash between them', () => {
    expect(readLine('C-G Am F')!.jam.bars.map((bar) => piecesOf(bar).map((p) => p.len))).toEqual([[2, 2], [4], [4]]);
    expect(readLine('C-G-Am-F F')!.jam.bars.map((bar) => piecesOf(bar).map((p) => p.len))).toEqual([[1, 1, 1, 1], [4]]);
    expect(typed('C-D-E-F-G A')).toBe(null); // five in a bar of four
  });
  it('have a bar each where a dash or an arrow is only between them', () => {
    for (const line of ['Am-F-C-G', 'Am – F – C – G', 'Am—F—C—G', 'Am → F → C → G', 'Am→F→C→G', 'Am > F > C > G', 'Am -> F -> C -> G', '| Am | F | C | G |', 'Am,F,C,G', 'am\nf\nc\ng'])
      expect([typed(line), readLine(line)!.jam.bars.length], line).toEqual(['A minor: Am F C G', 4]);
    expect(typed('C-D-E-F-G')).toBe('C major: C D E F G');
  });
  it('keep the names that someone gives them, in a key of the same spelling', () => {
    for (const [line, key, numerals] of [
      ['Ebm Cb Gb Db', 'E♭ minor', 'i ♭VI ♭III ♭VII'],
      ['D#m B F# C#', 'D♯ minor', 'i ♭VI ♭III ♭VII'],
      ['Abm Fb Cb Gb', 'A♭ minor', 'i ♭VI ♭III ♭VII'],
      ['C# F# G#', 'C♯ major', 'I IV V'],
      ['Db Gb Ab', 'D♭ major', 'I IV V'],
      ['F# B C#', 'F♯ major', 'I IV V'],
      ['Gb Cb Db', 'G♭ major', 'I IV V'],
      ['Db Ab Bbm Gb E', 'D♭ major', 'I V vi IV ♭III'],
      ['C C#dim7 Dm7 D#dim7 Em', 'C major', 'I ♯i°7 ii7 ♯ii°7 iii'],
      ['C Em7 Ebdim7 Dm7', 'C major', 'I iii7 ♭iii°7 ii7'],
      ['C C#m Dm', 'C major', 'I ♯i ii'],
      ['Am F#7 Bm7b5 E7', 'A minor', 'i VI7 iiø7 V7'],
      ['Am Db7 C', 'A minor', 'i ♭IV7 ♭III'],
      ['Am Am/G# Am/G Am/F#', 'A minor', 'i i/7 i/♭7 i/6'],
    ]) {
      const all = line.replace(/#/g, '♯').replace(/([A-G7])b/g, '$1♭');
      expect([typed(line), counted(line)], line).toEqual([`${key}: ${all}`, numerals]);
    }
  });
  it('have the usual names if their key has no such notes', () => {
    for (const [line, here, numerals] of [
      ['A# D# F', 'B♭ major: B♭ E♭ F', 'I IV V'],
      ['D# A# Cm G#', 'E♭ major: E♭ B♭ Cm A♭', 'I V vi IV'],
      ['G# C# D#', 'A♭ major: A♭ D♭ E♭', 'I IV V'],
      ['A#m F# C# G#', 'B♭ minor: B♭m G♭ D♭ A♭', 'i ♭VI ♭III ♭VII'],
      ['C G# A#', 'C major: C A♭ B♭', 'I ♭VI ♭VII'],
    ]) expect([typed(line), counted(line)], line).toEqual([here, numerals]);
  });
  it('sound as they were typed, however they are spelled', () => {
    const { upTo } = dice(21);
    const names = ['C', 'C♯', 'D♭', 'D', 'D♯', 'E♭', 'E', 'F♭', 'E♯', 'F', 'F♯', 'G♭', 'G', 'G♯', 'A♭', 'A', 'A♯', 'B♭', 'B', 'C♭', 'B♯'];
    const kinds = ['', 'm', '7', 'm7', 'maj7', 'dim', 'dim7', 'm7♭5', 'aug', 'sus4', '5', '6', 'm6', '9'];
    for (let n = 0; n < 1500; n++) {
      const words = Array.from({ length: 2 + upTo(5) }, () => names[upTo(names.length)] + kinds[upTo(2) && upTo(kinds.length)] + (upTo(6) ? '' : `/${names[upTo(names.length)]}`));
      const sound = (c: Chord) => [pitchOf(c.root), c.type.id, c.bass && pitchOf(c.bass.note)];
      const asked = words.map((word) => readChord(word));
      if (asked.includes(null)) continue;
      const { jam: one, home } = readLine(words.join(' '))!;
      const key = { tonic: home, mode: one.mode };
      const here = one.bars.map(([slot]) => chordOf(key, slot!));
      expect(here.map(sound), words.join(' ')).toEqual(asked.map((c) => sound(c!)));
      for (const numeral of one.bars.map(([slot]) => romanFor(key, slot!))) expect(numeral, words.join(' ')).toMatch(/^(♯(i|ii|iv|IV|v|vi)|♭(II|ii|III|iii|IV|V|v|VI|vi|VII|vii)|[IViv]+)(?![IViv])/u);
      // nobody has to read a double sign, except in front of a diminished chord that the key has on its raised 7
      for (const c of here) if (!/^dim|m7b5/.test(c.type.id)) expect(c.root, words.join(' ')).not.toMatch(/𝄪|♭♭/u);
    }
  });
  it('can be written like the list of progressions understands them', () => {
    for (const line of ['c/e am f g', 'am7/g f', 'C69 G7', 'C69/D G7', 'CMaj7 F', 'CΔ7 F', 'CΔ F', 'C△7 F', 'C7+ F', 'Cmi7 F', 'CMIN7 F', 'C-7b5 F7', 'Cm7-5 F7', 'Cmaj7+5 F', 'C7(#5) F', 'C(add9) F', 'Cmadd9 F', 'C(sus4) C', 'C7(sus4) C', 'Cm(maj7) F', 'CmΔ7 F', 'Cminmaj7 F', 'Cm69 F', 'C6(add9) F', 'Co7 Dm', 'Cº7 Dm', 'Cma7 F', 'A- F C G', 'A-7 D7'])
      expect(readLine(line), line).not.toBe(null);
    const kind = (word: string) => readChord(word)?.type.id;
    expect(['CMaj7', 'CMA7', 'CΔ', 'C△7', 'CM7'].map(kind)).toEqual(Array(5).fill('maj7'));
    expect(['Cmin7', 'CMI7', 'C-7', 'C−7'].map(kind)).toEqual(Array(4).fill('m7'));
    expect(['C7+', 'C+7', 'C7#5', 'C7(#5)', 'Caug7', 'C7+5'].map(kind)).toEqual(Array(6).fill('7s5'));
    expect(['CM', 'Cm', 'C-', 'Co', 'C°', 'Cø', 'C+', 'C69', 'Cm69', 'CmΔ', 'CΔ9', 'C7+9', 'C7-9'].map(kind)).toEqual(['maj', 'm', 'm', 'dim', 'dim', 'm7b5', 'aug', '69', 'm69', 'mmaj7', 'maj9', '7s9', '7b9']);
  });
  it('can be of every kind that the site knows, in every way to write them', () => {
    for (const type of CHORD_TYPES) {
      for (const written of [type.symbol, ...type.also]) {
        for (const root of ['C', 'F#', 'Bb']) {
          const c = readChord(root + written.replace(/♯/g, '#').replace(/♭/g, 'b'))!;
          expect(c, root + written).not.toBe(null);
          // some ways to write a chord are those of another one, too
          const same = CHORD_TYPES.filter((t) => t.symbol === written || t.also.includes(written)).map((t) => t.id);
          expect(same, root + written).toContain(c.type.id);
          expect(c.root).toBe(root.replace('#', '♯').replace('b', '♭'));
        }
      }
    }
  });
  it('are nothing else', () => {
    for (const line of ['', 'Am', 'Am F C X', 'hello world', 'A major', 'Creep', 'C/ G', 'c/h g', '- -', '|||']) expect(readLine(line), line).toBe(null);
  });
  it('fit into the most bars that there can be', () => {
    expect(readLine('C G '.repeat(32))!.jam.bars).toHaveLength(MOST_BARS);
    expect(readLine('C G '.repeat(33))).toBe(null);
    expect([isTooLong('C G '.repeat(33)), isTooLong('C G '.repeat(32)), isTooLong('x '.repeat(99))]).toEqual([true, false, false]);
  });
});

describe('what an address asks for', () => {
  it('is a progression of the site, in its key and at its tempo', () => {
    for (const p of PROGRESSIONS) {
      for (let home = 0; home < 12; home++) {
        const tonic = homeName(p, home);
        const asked = askedFor(jamHash(p.id, tonic, 96))!;
        expect([asked.home, asked.bpm], p.id).toEqual([tonic, 96]);
        expect(asked.jam).toEqual(jamOf(p));
      }
    }
    expect(askedFor('#progression=I-V-vi-IV&key=G&bpm=300')?.bpm).toBe(TEMPO.most);
    expect(askedFor('#progression=I-V-vi-IV&key=G&bpm=20')?.bpm).toBe(TEMPO.least);
  });
  it('is what someone has put together on the Harmonizer page, with the same chords over the same bass in the same key', () => {
    expect(MOST_CHORDS).toBe(MOST_BARS);
    const { upTo } = dice(3);
    for (let n = 0; n < 4000; n++) {
      const keys = keysOn(upTo(12), upTo(2) ? 'major' : 'minor');
      const key = keys[upTo(keys.length)];
      const chords = Array.from({ length: n ? 1 + upTo(8) : MOST_CHORDS }, () => over(spelledIn(key, chordOn(upTo(12), CHORD_TYPES[upTo(CHORD_TYPES.length)])), upTo(12)));
      const { jam: one, home, bpm } = askedFor(chordsHash({ chords, key }))!;
      const here = tilesOf({ tonic: home, mode: one.mode }, one);
      expect([home, one.mode, bpm]).toEqual([key.tonic, key.mode, undefined]);
      const sound = (c: Chord) => `${pitchOf(c.root)} ${c.type.id} ${pitchOf(c.bass?.note ?? c.root)}`;
      expect(here.map((t) => `${sound(t.chord!)} ${t.beats}`), chordsHash({ chords, key })).toEqual(chords.map((c) => `${sound(c)} 4`));
    }
    const [first] = guessKeys([chordOn(9, 'm'), chordOn(5, 'maj')]);
    expect(askedFor('#chords=A-m.F-maj')?.home).toBe(first.tonic);
    expect(askedFor('#chords=Eb-m.Cb-maj')?.home).toBe('E♭');
  });
  it('is nothing if it is about something else', () => {
    for (const hash of ['', '#', '#main', '#progression=nope&key=G&bpm=100', '#progression=I-V-vi-IV', '#progression=I-V-vi-IV&key=H&bpm=100', '#chords=', '#chords=X-m', '#key=C-major']) expect(askedFor(hash), hash).toBe(null);
  });
});

describe('chords that move to another home', () => {
  it('stay the same chords', () => {
    const { upTo } = dice(9);
    for (let n = 0; n < 4000; n++) {
      const key = keysOn(upTo(12), upTo(2) ? 'major' : 'minor')[0];
      const c = chordOn(upTo(12), CHORD_TYPES[upTo(CHORD_TYPES.length)]);
      const back = chordOf(key, slotOf(key, c));
      expect(`${pitchOf(back.root)} ${back.type.id}`).toBe(`${pitchOf(c.root)} ${c.type.id}`);
      expect(new Set(back.notes.map(pitchOf))).toEqual(new Set(c.notes.map(pitchOf)));
    }
  });
});
