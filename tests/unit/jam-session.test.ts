import { describe, expect, it } from 'vitest';
import { PROGRESSIONS } from '../../src/data/progressions';
import { fitting, hasRoom, mergeChoices, writeChoices, type Choice } from '../../src/lib/account/preferences';
import { symbolOf } from '../../src/lib/harmony/chords';
import { keyName } from '../../src/lib/harmony/keys';
import { pitchOf } from '../../src/lib/harmony/notes';
import { jamOf, keyOf, sameBars, tilesOf, type Jam } from '../../src/lib/jam/jam';
import { seeded } from '../../src/lib/jam/parts';
import { SavedJams } from '../../src/lib/jam/saved';
import { Session } from '../../src/lib/jam/session';
import { keepSettings, readSettings, type Settings } from '../../src/lib/jam/settings';
import { STYLES, styleOf } from '../../src/lib/jam/styles';
import { keyIn, tuneFrom, type Tune } from '../../src/lib/jam/text';
import { TIMES, timeOf, type Time } from '../../src/lib/jam/times';

type Kept = Parameters<typeof writeChoices>[0];
// a time like the real ones, because they take room, too
let clock = 1_800_000_000_000;
/** What one device holds, as `Preferences` keeps it. */
function device(from: Kept = {}) {
  let choices: Kept = { ...from };
  const kept = {
    get: <T extends Choice>(key: string, otherwise: T, allowed?: readonly T[]) => {
      const value = choices[key]?.[0] as T | undefined;
      return value !== undefined && typeof value === typeof otherwise && (!allowed || allowed.includes(value)) ? value : otherwise;
    },
    set: (key: string, value: Choice) => void (choices = { ...choices, [key]: [value, ++clock] }),
    hasRoom: (key: string, value: Choice) => hasRoom(choices, key, value),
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
const take = (jam: Session, one: Jam, home = 'G', how: Partial<Tune> = {}) => {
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
    take(jam, jamOf(byId('I-vi-IV-V')), 'G', { time: '4/4', bpm: 90 });
    expect(chart(jam)).toBe('G Em C D');
  });
  it('has the usual tempo of a time signature that comes with the chords, unless someone set one', () => {
    const { s, jam } = device().open();
    jam.setTime('6/8');
    take(jam, jamOf(byId('I-vi-IV-V')));
    expect([s.time, s.bpm]).toEqual(['6/8', 60]);
    take(jam, jamOf(byId('I-vi-IV-V')), 'G', { time: '4/4' });
    expect([s.time, s.bpm]).toEqual(['4/4', 80]);
    jam.setTime('6/8');
    Object.assign(s, { bpm: 66, paced: true });
    take(jam, jamOf(byId('I-vi-IV-V')), 'G', { time: '4/4' });
    expect(s.bpm).toBe(66);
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
      const now = () => JSON.stringify([s.jam.bars, s.jam.mode, s.home, s.jam.name, s.time, s.style, s.bpm, s.each, s.written?.bars]);
      for (let step = 0; step < 12; step++) {
        seen.push(now());
        const spot = jam.tiles[upTo(jam.tiles.length + 1)];
        jam.chosen = spot ? { bar: spot.bar, from: spot.from } : { bar: s.jam.bars.length, from: 0 };
        const what = upTo(9);
        const edge = jam.edgeAt(jam.handled('end'), 'end');
        if (what < 2) jam.replace([G, D, null][upTo(3)]);
        else if (what === 2 && edge) {
          const made = edge.move(edge.end + upTo(7) - 3);
          jam.settle(made.bars, made.start, undefined, jam.spotOf(made.start));
        } else if (what === 3 && s.jam.bars.length > 1 && spot) jam.remove();
        else if (what === 4) jam.setKey(upTo(12));
        else if (what === 5 && jam.chords.length) jam.setHome(jam.homes()[upTo(2)] ?? jam.key);
        else if (what === 6) jam.setTime(TIMES[(TIMES.findIndex(({ id }) => id === s.time) + 1 + upTo(3)) % 4].id);
        else if (what === 7) jam.setLength([1, 2][upTo(2)]);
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
  it('doesn’t bring back what was undone when the time signature changes', () => {
    const { jam, undo } = editing();
    const put = (bar: number, slot: typeof G | null) => {
      jam.chosen = { bar, from: 0 };
      if (slot) jam.replace(slot);
      else jam.remove();
      jam.work();
    };
    // without the D, in 6/8, back to where it was there, and back in 4/4
    put(1, null);
    jam.setTime('6/8');
    undo();
    undo();
    expect([jam.s.time, chart(jam)]).toEqual(['4/4', 'G D Em C']);
    jam.setTime('3/4');
    put(0, D);
    undo();
    jam.setTime('4/4');
    expect(chart(jam)).toBe('G D Em C');
  });
  it('has the chords of before in every time signature again', () => {
    const { s, jam, undo } = editing();
    jam.setTime('6/8');
    jam.setTime('4/4');
    for (const bar of [1, 3]) {
      jam.chosen = { bar, from: 0 };
      jam.replace({ degree: '2', type: 'm' });
    }
    jam.work();
    expect(chart(jam)).toBe('G Am Em Am');
    for (let i = 0; i < 3; i++) undo();
    expect([s.time, chart(jam)]).toEqual(['6/8', 'G D Em C']);
    jam.setTime('4/4');
    expect(chart(jam)).toBe('G D Em C');
  });
  it('keeps the name that someone gave it meanwhile', () => {
    const { s, jam, undo } = editing();
    jam.label({ own: 'k1', name: 'Evening', from: undefined });
    jam.setTime('3/4');
    jam.replace(D);
    jam.label({ own: 'k1', name: 'Morning' });
    undo();
    expect([s.jam.name, s.written?.name]).toEqual(['Morning', 'Morning']);
    jam.replace(D);
    jam.label({ own: undefined, name: undefined });
    undo();
    undo();
    expect([s.jam.own, s.jam.name, chart(jam)]).toEqual([undefined, undefined, 'G D Em C']);
  });
  it('takes the time signature, the length and the key back with their own steps', () => {
    const { s, jam, undo } = editing();
    jam.setTime('12/8');
    expect([s.time, s.style, s.bpm]).toEqual(['12/8', 'ballad12', 60]);
    jam.setLength(2);
    jam.setKey(9);
    jam.work();
    expect([chart(jam), s.each]).toEqual(['A A E E F♯m F♯m D D', 2]);
    undo();
    expect(chart(jam)).toBe('G G D D Em Em C C');
    undo();
    expect([chart(jam), s.each]).toEqual(['G D Em C', 0]);
    undo();
    expect([s.time, s.style, s.bpm, chart(jam), jam.canUndo]).toEqual(['4/4', 'rock', 80, 'G D Em C', false]);
  });
  it('goes on with another jam that is opened meanwhile, whatever its boxes stand for', () => {
    const { s, jam } = device().open();
    jam.setLength(2);
    jam.edit(true);
    // from the list, each chord for two bars again, and a bar of its own for each box
    take(jam, jamOf(byId('I-vi-IV-V')));
    expect([chart(jam), s.jam.times]).toEqual(['G G Em Em C C D D', 1]);
    jam.chosen = { bar: 2, from: 0 };
    const edge = jam.edgeAt(jam.handled('end'), 'end')!;
    expect([symbolOf(edge.chord), edge.start, edge.end]).toEqual(['Em', 8, 16]);
    const made = edge.move(17);
    jam.settle(made.bars, made.start, undefined, { bar: 2, from: 0 });
    jam.work();
    expect(jam.tiles.reduce((sum, t) => sum + (t.chord && symbolOf(t.chord) === 'Em' ? t.beats : 0), 0)).toBe(9);
    expect(['G', 'Em', 'C', 'D'].every((name) => jam.chords.some((c) => symbolOf(c) === name))).toBe(true);
    jam.edit(false);
    expect(jam.tiles.length).toBeGreaterThan(4);
  });
  it('calls the key as it was called before, whatever comes in', () => {
    const { s, jam } = device().open();
    take(jam, jamOf(byId('I-V-vi-IV')), 'D♭');
    jam.edit(true);
    jam.chosen = { bar: 4, from: 0 };
    jam.replace({ degree: '♭3', type: 'maj' });
    jam.work();
    expect([s.home, chart(jam)]).toEqual(['D♭', 'D♭ A♭ B♭m G♭ E']);
    // in another key it has the name that is easiest to read
    jam.setKey(2);
    jam.setKey(1);
    jam.work();
    expect(chart(jam)).toBe('C♯ G♯ A♯m F♯ E');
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
  it('keeps the names of the chords with another home, and counts them as people do', () => {
    const { jam } = device().open();
    const problems: string[] = [];
    for (const [i, p] of PROGRESSIONS.entries())
      for (const home of [i % 12, (i + 5) % 12]) {
        const one = jamOf(p);
        take(jam, one, keyOf(one, home).tonic);
        const sound = () => jam.tiles.map(({ chord }) => chord && `${chord.notes.map(pitchOf)} ${chord.type.id}`).join(' ');
        const [names, before] = [chart(jam), sound()];
        for (const key of jam.homes()) {
          jam.setHome(key);
          jam.work();
          if (sound() !== before) problems.push(`${p.id} ${home} ${keyName(key)}: ${names} sounds like ${chart(jam)}`);
          for (const { slot } of jam.tiles) if (!/^(1|♯1|♭2|2|♯2|♭3|3|4|♯4|♭5|5|♯5|♭6|6|♭7|7)$/.test(slot!.degree)) problems.push(`${p.id} ${home} ${keyName(key)}: ${slot!.degree}`);
        }
        jam.setHome(jam.homes()[0]);
        jam.work();
        if (/𝄪|♭♭/u.test(chart(jam).replace(/\S*dim\S*/g, ''))) problems.push(chart(jam));
      }
    expect(problems).toEqual([]);
    // F♯ C♯ D♯m B with C♯ as home isn't D♭ major
    take(jam, jamOf(byId('I-V-vi-IV')), 'F♯');
    const [cSharp] = jam.homes().filter(({ tonic, mode }) => pitchOf(tonic) === 1 && mode === 'major');
    jam.setHome(cSharp);
    jam.work();
    expect([keyName(jam.key), chart(jam), jam.tiles.map((t) => t.slot!.degree).join(' ')]).toEqual(['C♯ major', 'F♯ C♯ D♯m B', '4 1 2 ♭7']);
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
    expect(one.choices()).toEqual({ 'jam.now': ['p:I-V-vi-IV G 4/4 80 rock 1 1.5.6m.4', expect.any(Number)] });
  });
  it('comes back, whatever they have set', () => {
    for (const [i, p] of PROGRESSIONS.entries()) {
      const one = device();
      const { s, jam } = one.open();
      take(jam, jamOf(p), keyOf(jamOf(p), i % 12).tonic);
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
  it('has nothing of a jam from another open page', () => {
    const one = device();
    const first = one.open();
    first.jam.setTime('3/4');
    one.keep(first.s, first.jam);
    const { 'jam.written': written } = one.choices();
    const second = one.open();
    take(second.jam, jamOf(byId('vi-IV-I-V')));
    one.keep(second.s, second.jam);
    expect(one.open().s.written, 'its own').toBeDefined();
    // the first page is a little late
    one.take({ ...one.choices(), 'jam.written': written });
    const { s, jam } = one.open();
    expect([s.written, chart(jam)]).toEqual([undefined, chart(second.jam)]);
    jam.setTime('4/4');
    expect(chart(jam)).toBe('Em C G D');
  });
  it('is the usual again where it can’t be read', () => {
    for (const now of ['', 'nonsense', 'p:gone G 4/4 80 rock 1 1.5', 's:gone G 4/4 80 rock 1 1.5', '- G 4/4 80 rock 1 1:3']) {
      const { s } = device({ 'jam.now': [now, 1], 'jam.role': ['drummer', 1], 'jam.each': [3, 1], 'jam.around': [5, 1] }).open();
      expect([s.role, s.each, s.around]).toEqual(['lead', 0, 'scale']);
      expect(s.jam.bars.length).toBeGreaterThan(0);
      expect(s.jam.from === undefined || byId(s.jam.from)).toBeTruthy();
    }
    // one of their own that is gone goes on as chords that aren't saved
    expect(device({ 'jam.now': ['s:gone G 4/4 80 rock 1 1.5', 1] }).open().s.jam).toMatchObject({ edited: true });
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
  const tune = (chords: string, more: Partial<Tune> = {}): Tune => ({ ...tuneFrom(`G 4/4 80 rock 1 ${chords}`)!, ...more });
  it('come back as they were saved, the last one first', () => {
    const { saved } = device();
    saved.save(tune('1.5'), 'First');
    saved.save(tune('1:6.4:2', { style: 'jazz', bpm: 140, home: 'E♭' }), 'Second: one & “two”');
    const [second, first] = saved.all();
    expect([first.name, second.name]).toEqual(['First', 'Second: one & “two”']);
    expect([second.style, second.bpm, second.home, second.jam.bars.length]).toEqual(['jazz', 140, 'E♭', 2]);
    expect(tilesOf(keyIn(second), second.jam).map((t) => `${symbolOf(t.chord!)}${t.beats}`)).toEqual(['E♭4', 'E♭2', 'A♭2']);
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
    const now = Date.now();
    const many = <T>(length: number, make: (i: number) => T) => Array.from({ length }, (_, i) => make(i));
    const one = device({
      'jam.written': ['p:I-V-vi-IV G 4/4 80 rock 1 1.5.6m.4', now], ...Object.fromEntries(many(30, (i) => [`shape.maj.0/${i}`, ['maj/7:3.3.2.0.1.0', now + i]])),
      // as much as the small choices of all pages can take, and a good many rhythms
      ...Object.fromEntries(many(30, (i) => [`some.choice-${i}`, ['the longest', now]])), ...Object.fromEntries(many(20, (i) => [`metronome.saved.Rhythm ${i}`, ['x'.repeat(45), now]])),
    } as Kept);
    let count = 0;
    while (one.saved.save(tune('1.5.6m.4'), `Jam ${count + 1}`)) count++;
    expect(count).toBeGreaterThanOrEqual(30);
    const kept = fitting(one.choices());
    expect(writeChoices(kept).length).toBeLessThanOrEqual(9000);
    expect(Object.keys(kept).filter((key) => /^(some|metronome|shape)/.test(key)), 'nothing else had to go').toHaveLength(80);
    const other = device(kept);
    expect(other.names()).toHaveLength(count);
    // the next one fits once another is gone
    const gone = () => other.saved.drop(other.saved.all()[3].id);
    gone();
    expect(other.saved.save(tune('1.5.6m.4'), 'One more')).not.toBe(null);
    // the marks of deleted ones make room, and no jam or shape does
    for (let n = 0; n < 200; n++) {
      gone();
      expect(other.saved.save(tune('1.5.6m.4'), `More ${n}`)).not.toBe(null);
    }
    const last = device(fitting(other.choices()));
    expect(last.names()).toHaveLength(count);
    expect(Object.keys(last.choices()).filter((key) => /^(some|metronome|shape)/.test(key))).toHaveLength(80);
  });
  it('are about fifty with four chords each', () => {
    const { saved } = device();
    let count = 0;
    while (saved.save(tune('1.5.6m.4'), `Slow evening ${count + 1}`)) count++;
    expect(Math.round(count / 5) * 5).toBe(50);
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
