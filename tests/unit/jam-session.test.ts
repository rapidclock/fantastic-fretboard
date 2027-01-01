import { describe, expect, it } from 'vitest';
import { PROGRESSIONS } from '../../src/data/progressions';
import { fitting, mergeChoices, writeChoices, type Choice } from '../../src/lib/account/preferences';
import { symbolOf } from '../../src/lib/harmony/chords';
import { jamOf, keyOf, sameBars, tilesOf, type Jam } from '../../src/lib/jam/jam';
import { seeded } from '../../src/lib/jam/parts';
import { SavedJams } from '../../src/lib/jam/saved';
import { Session } from '../../src/lib/jam/session';
import { keepSettings, readSettings, type Settings } from '../../src/lib/jam/settings';
import { STYLES, styleOf } from '../../src/lib/jam/styles';
import { tuneFrom, type Tune } from '../../src/lib/jam/text';
import { TIMES, timeOf, type Time } from '../../src/lib/jam/times';

type Kept = Parameters<typeof writeChoices>[0];
let clock = 0;
/** What one device holds, as `Preferences` keeps it. */
function device(from: Kept = {}) {
  let choices: Kept = { ...from };
  const kept = {
    get: <T extends Choice>(key: string, otherwise: T, allowed?: readonly T[]) => {
      const value = choices[key]?.[0] as T | undefined;
      return value !== undefined && typeof value === typeof otherwise && (!allowed || allowed.includes(value)) ? value : otherwise;
    },
    set: (key: string, value: Choice) => void (choices = { ...choices, [key]: [value, ++clock] }),
    under: (prefix: string): [string, Choice][] => Object.entries(choices).filter(([key]) => key.startsWith(prefix)).sort(([, [, a]], [, [, b]]) => b - a).map(([key, [value]]) => [key.slice(prefix.length), value]),
  };
  const saved = new SavedJams(kept);
  return {
    kept, saved,
    choices: () => choices,
    take: (all: Kept) => void (choices = { ...all }),
    names: () => saved.all().map((one) => one.name),
    /** What the page does when it opens. */
    open(moves: ((bar: number) => number)[] = []) {
      const s = readSettings(kept, saved);
      return { s, jam: new Session(s, (to) => moves.push(to)) };
    },
    /** And when someone leaves it. */
    keep: (s: Settings, jam: Session) => keepSettings(kept, s, jam.written),
  };
}
const byId = (id: string) => PROGRESSIONS.find((p) => p.id === id)!;
const take = (jam: Session, one: Jam, home = 7, how: Partial<Tune> = {}) => {
  const { tune, written } = jam.tuneFor(one, home, how);
  jam.open(tune, written);
};
/** "G D Em C", with "-" for a rest and the beats of each where they aren't a bar. */
const chart = ({ tiles, s }: Session) => tiles.map((t) => `${t.chord ? symbolOf(t.chord) : '-'}${t.beats === s.jam.per ? '' : t.beats}`).join(' ');
const G = { degree: '1', type: 'maj' };
const D = { degree: '5', type: 'maj' };

describe('a jam on the page', () => {
  it('begins with I V vi IV in G, slowly', () => {
    const { s, jam } = device().open();
    expect([chart(jam), s.bpm, s.time, s.style, s.role]).toEqual(['G D Em C', 80, '4/4', 'rock', 'lead']);
  });
  it('is back as it was after another time signature, or another length', () => {
    for (const p of PROGRESSIONS) {
      const { s, jam } = device().open();
      take(jam, jamOf(p));
      const before = chart(jam);
      for (const time of ['6/8', '3/4', '12/8', '4/4'] as Time[]) {
        jam.setTime(time);
        expect(jam.tiles.reduce((sum, t) => sum + t.beats, 0) % timeOf(time).beats, p.id).toBe(0);
      }
      expect(chart(jam), p.id).toBe(before);
      expect([s.style, s.bpm], p.id).toEqual([p.blues ? 'blues' : 'rock', 80]);
      jam.setLength(2);
      jam.setLength(1);
      if (jam.tiles.every((t) => t.beats === 4)) expect(chart(jam), p.id).toBe(before);
    }
  });
  it('keeps the tempo that someone set, and the band that they picked', () => {
    const { s, jam } = device().open();
    jam.setTime('6/8');
    expect([s.bpm, s.style]).toEqual([60, 'rock6']);
    s.bpm = 72;
    s.paced = true;
    s.style = 'ballad6';
    jam.setTime('4/4');
    jam.setTime('6/8');
    expect([s.bpm, s.style]).toEqual([72, 'ballad6']);
  });
  it('gives the next progression the length that was picked, unless it comes from another page', () => {
    const { jam } = device().open();
    jam.setLength(2);
    expect(chart(jam)).toBe('G8 D8 Em8 C8');
    take(jam, jamOf(byId('I-vi-IV-V')));
    expect(chart(jam)).toBe('G8 Em8 C8 D8');
    take(jam, jamOf(byId('I-vi-IV-V')), 7, { time: '4/4', bpm: 90 });
    expect(chart(jam)).toBe('G Em C D');
  });
  it('brings a blues its band, unless someone picked one', () => {
    const { s, jam } = device().open();
    const blues = PROGRESSIONS.find((p) => p.blues)!;
    take(jam, jamOf(blues));
    expect(s.style).toBe('blues');
    jam.setTime('12/8');
    take(jam, jamOf(blues));
    expect(s.style).toBe('slow');
    jam.setTime('4/4');
    s.styled = true;
    s.style = 'jazz';
    take(jam, jamOf(blues));
    expect(s.style).toBe('jazz');
  });
});

describe('changing the chords', () => {
  const editing = (how?: Partial<Jam>) => {
    const moves: ((bar: number) => number)[] = [];
    const { s, jam } = device().open(moves);
    if (how) take(jam, { ...jamOf(byId('I-V-vi-IV')), ...how });
    jam.edit(true);
    return { s, jam, moves, undo: () => { jam.undo(); jam.work(); } };
  };
  it('makes it their own, and leaves the one in the list as it is', () => {
    const { s, jam } = editing();
    const before = structuredClone(jamOf(byId('I-V-vi-IV')));
    jam.chosen = { bar: 1, from: 0 };
    jam.replace({ degree: '3', type: 'm' });
    jam.work();
    expect(chart(jam)).toBe('G Bm Em C');
    expect([s.jam.from, s.jam.name, s.jam.edited]).toEqual([undefined, undefined, true]);
    expect(jamOf(byId('I-V-vi-IV'))).toEqual(before);
  });
  it('adds behind the last bar, and takes away with the bar', () => {
    const { jam } = editing();
    jam.chosen = { bar: 4, from: 0 };
    jam.replace(G);
    jam.replace(null);
    jam.work();
    expect(chart(jam)).toBe('G D Em C G -');
    expect(jam.chosen).toEqual({ bar: 6, from: 0 });
    jam.chosen = { bar: 1, from: 0 };
    jam.remove();
    jam.work();
    expect(chart(jam)).toBe('G Em C G -');
  });
  it('takes every step back, in the right order', () => {
    const random = seeded(12);
    const upTo = (n: number) => Math.floor(random() * n);
    for (let n = 0; n < 60; n++) {
      const { s, jam, undo } = editing();
      const seen: string[] = [];
      const now = () => JSON.stringify([s.jam.bars, s.jam.mode, s.home, s.jam.name]);
      for (let step = 0; step < 12; step++) {
        seen.push(now());
        const spot = jam.tiles[upTo(jam.tiles.length + 1)];
        jam.chosen = spot ? { bar: spot.bar, from: spot.from } : { bar: s.jam.bars.length, from: 0 };
        const what = upTo(5);
        const edge = jam.edgeAt(jam.handled('end'), 'end');
        if (what < 2) jam.replace([G, D, null][upTo(3)]);
        else if (what === 2 && edge) {
          const made = edge.move(edge.end + upTo(7) - 3);
          jam.settle(made.bars, made.start, undefined, jam.spotOf(made.start));
        } else if (what === 3 && s.jam.bars.length > 1 && spot) jam.remove();
        else jam.replace({ degree: '4', type: 'maj7' });
        jam.work();
        if (!s.jam.bars.length) break;
      }
      while (jam.canUndo) {
        undo();
        expect(now()).toBe(seen.pop());
      }
      expect(seen).toEqual([]);
    }
  });
  it('tells the band where its bar is now', () => {
    const { jam, moves } = editing();
    jam.chosen = { bar: 0, from: 0 };
    jam.remove();
    expect([1, 2, 3].map(moves.at(-1)!)).toEqual([0, 1, 2]);
    jam.undo();
    expect([0, 1, 2].map(moves.at(-1)!)).toEqual([1, 2, 3]);
  });
  it('folds boxes of several bars again when nothing in them has changed', () => {
    const { s, jam } = device().open();
    jam.setLength(2);
    jam.edit(true);
    expect(s.jam.bars).toHaveLength(8);
    jam.edit(false);
    expect([s.jam.bars.length, s.jam.times]).toEqual([4, 2]);
    jam.edit(true);
    jam.chosen = { bar: 0, from: 0 };
    const made = jam.edgeAt(jam.handled('end'), 'end')!.move(5);
    jam.settle(made.bars, 0, undefined, { bar: 0, from: 0 });
    jam.edit(false);
    expect([s.jam.bars.length, s.jam.times]).toEqual([8, 1]);
  });
  it('can be at home somewhere else, with the same chords', () => {
    const { s, jam } = editing();
    const before = chart(jam);
    for (const key of jam.homes()) {
      jam.setHome(key);
      jam.work();
      expect([chart(jam), jam.key]).toEqual([before, key]);
    }
    expect(s.jam.blues).toBe(undefined);
  });
  it('ends with the most bars that there can be', () => {
    const { s, jam } = editing();
    while (!jam.isFull) {
      jam.chosen = { bar: s.jam.bars.length, from: 0 };
      jam.replace(s.jam.bars.length % 2 ? G : D);
    }
    expect(s.jam.bars).toHaveLength(64);
  });
});

describe('what is kept for the next visit', () => {
  it('is nothing as long as someone hasn’t changed anything but the jam itself', () => {
    const one = device();
    const { s, jam } = one.open();
    one.keep(s, jam);
    expect(one.choices()).toEqual({ 'jam.now': ['p:I-V-vi-IV 7 4/4 80 rock 1 1.5.6m.4', expect.any(Number)] });
  });
  it('comes back, whatever they have set', () => {
    for (const [i, p] of PROGRESSIONS.entries()) {
      const one = device();
      const { s, jam } = one.open();
      take(jam, jamOf(p), i % 12);
      jam.setTime(TIMES[i % 4].id);
      const style = STYLES.filter((x) => x.time === s.time)[i % 2].id;
      Object.assign(s, { style, bpm: 50 + i, on: { drums: !(i % 2), bass: !(i % 3), guitar: !(i % 5) }, role: i % 2 ? 'rhythm' : 'lead', lead: { tall: 'high', wide: 'middle' }, rhythm: 'middle', leadSays: 'degrees', rhythmSays: 'notes', around: 'pentatonic', styled: true, paced: true });
      if (i % 3 === 0) jam.setLength(2);
      jam.work();
      one.keep(s, jam);
      const again = one.open();
      const plain = ({ written, jam: { blues, times = 1, edited, own, ...rest }, ...others }: Settings) => JSON.parse(JSON.stringify({ ...others, jam: { ...rest, times, blues: !!blues }, written: written && { bars: written.bars, per: written.per } }));
      expect(plain(again.s), p.id).toEqual(plain(s));
      expect(chart(again.jam), p.id).toBe(chart(jam));
      again.jam.setTime('4/4');
      jam.setTime('4/4');
      expect(chart(again.jam), p.id).toBe(chart(jam));
    }
  });
  it('is the usual again where it can’t be read', () => {
    for (const now of ['', 'nonsense', 'p:gone 7 4/4 80 rock 1 1.5', 's:gone 7 4/4 80 rock 1 1.5', '- 7 4/4 80 rock 1 1:3']) {
      const { s } = device({ 'jam.now': [now, 1], 'jam.role': ['drummer', 1], 'jam.each': [3, 1], 'jam.around': [5, 1] }).open();
      expect([s.role, s.each, s.around]).toEqual(['lead', 0, 'scale']);
      expect(s.jam.bars.length).toBeGreaterThan(0);
      expect(s.jam.from === undefined || byId(s.jam.from)).toBeTruthy();
    }
    // one of their own that is gone goes on as chords that aren't saved
    expect(device({ 'jam.now': ['s:gone 7 4/4 80 rock 1 1.5', 1] }).open().s.jam).toMatchObject({ edited: true });
  });
  it('knows a saved jam again, and if it has changed since', () => {
    const one = device();
    const { s, jam } = one.open();
    const id = one.saved.save(s, 'Evening')!;
    jam.label({ name: 'Evening', own: id, from: undefined, edited: undefined });
    one.keep(s, jam);
    expect(one.open().s.jam).toMatchObject({ own: id, name: 'Evening' });
    expect(one.open().s.jam.edited).toBe(undefined);
    jam.edit(true);
    jam.replace(D);
    one.keep(s, jam);
    expect(one.open().s.jam).toMatchObject({ own: id, name: 'Evening', edited: true });
  });
});

describe('saved jams', () => {
  const tune = (chords: string, more: Partial<Tune> = {}): Tune => ({ ...tuneFrom(`7 4/4 80 rock 1 ${chords}`)!, ...more });
  it('come back as they were saved, the last one first', () => {
    const { saved } = device();
    saved.save(tune('1.5'), 'First');
    saved.save(tune('1:6.4:2', { style: 'jazz', bpm: 140, home: 3 }), 'Second: one & “two”');
    const [second, first] = saved.all();
    expect([first.name, second.name]).toEqual(['First', 'Second: one & “two”']);
    expect([second.style, second.bpm, second.home, second.jam.bars.length]).toEqual(['jazz', 140, 3, 2]);
    expect(tilesOf(keyOf(second.jam, 3), second.jam).map((t) => `${symbolOf(t.chord!)}${t.beats}`)).toEqual(['E♭4', 'E♭2', 'A♭2']);
  });
  it('can be saved again in their place, renamed and deleted', () => {
    const one = device();
    const id = one.saved.save(tune('1.5'), 'First')!;
    one.saved.save(tune('1.4'), 'Second');
    one.saved.save(tune('1.6m'), 'Third', id);
    expect(one.names()).toEqual(['Second', 'Third']);
    one.saved.drop(id);
    expect([one.names(), one.saved.find(id)]).toEqual([['Second'], undefined]);
  });
  it('never have the same name', () => {
    const { saved } = device();
    expect([saved.freeName(), saved.freeName('Pop')]).toEqual(['Jam 1', 'Pop']);
    const id = saved.save(tune('1.5'), 'Jam 1')!;
    saved.save(tune('1.5'), 'pop');
    expect([saved.freeName(), saved.freeName('Pop')]).toEqual(['Jam 2', 'Pop 2']);
    expect([saved.isTaken('JAM 1'), saved.isTaken('Jam 1', id)]).toEqual([true, false]);
  });
  it('from two devices are all there, and what is deleted stays away', () => {
    const [mac, phone] = [device(), device()];
    const meet = () => {
      const all = fitting(mergeChoices(mac.choices(), phone.choices()));
      for (const one of [mac, phone]) one.take(all);
    };
    const id = mac.saved.save(tune('1.5'), 'On the Mac')!;
    phone.saved.save(tune('1.4'), 'On the phone', 'zzz');
    meet();
    expect(phone.names().sort()).toEqual(['On the Mac', 'On the phone']);
    phone.saved.drop(id);
    meet();
    expect(mac.names()).toEqual(['On the phone']);
  });
  it('leave room for everything else in an account', () => {
    const one = device({ 'jam.written': ['p:I-V-vi-IV 7 4/4 80 rock 1 1.5.6m.4', 1], ...Object.fromEntries(Array.from({ length: 300 }, (_, i) => [`shape.maj.0/${i}`, ['maj/7:3.3.2.0.1.0', i + 2]])) } as Kept);
    let count = 0;
    while (one.saved.save(tune('1.5.6m.4'), `Jam number ${count + 1}`)) count++;
    expect(count).toBeGreaterThanOrEqual(35);
    const kept = fitting(one.choices());
    expect(writeChoices(kept).length).toBeLessThanOrEqual(9000);
    const other = device(kept);
    expect(other.names()).toHaveLength(count);
    // the next one fits once another is gone
    other.saved.drop(other.saved.all()[3].id);
    expect(other.saved.save(tune('1.5.6m.4'), 'One more')).not.toBe(null);
    // favorite shapes and the marks of deleted ones make room, and no jam does
    for (let n = 0; n < 200; n++) other.saved.drop(other.saved.save(tune('1.5'), 'Gone')!);
    expect(device(fitting(other.choices())).names()).toHaveLength(count);
  });
  it('are as long as they need to be', () => {
    const { saved } = device();
    const long = Array.from({ length: 64 }, (_, i) => `${1 + (i % 7)}${i % 2 ? 'm7b5' : 'maj7'}:2.${1 + ((i + 3) % 7)}7:2`).join('.');
    expect(saved.save(tune(long), 'Long')).not.toBe(null);
    expect(sameBars(saved.all()[0].jam.bars, tune(long).jam.bars)).toBe(true);
    let more = 0;
    while (saved.save(tune(long), `Long ${more}`)) more++;
    expect(more).toBeGreaterThanOrEqual(2); // 128 chords each
  });
  it('bring their time signature, tempo and band with them', () => {
    const one = device();
    const { s, jam } = one.open();
    take(jam, jamOf(byId('I-vi-IV-V')));
    jam.setTime('3/4');
    Object.assign(s, { style: 'waltz', bpm: 96 });
    const id = one.saved.save({ ...s, jam: jam.written }, 'Waltz')!;
    jam.setTime('12/8');
    const saved = one.saved.find(id)!;
    take(jam, saved.jam, saved.home, saved);
    expect([s.time, s.style, s.bpm, chart(jam), styleOf(s.style).time]).toEqual(['3/4', 'waltz', 96, 'G Em C D', '3/4']);
  });
});
