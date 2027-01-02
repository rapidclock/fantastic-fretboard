import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Engine, freshState, LOCKED, NOTES, realWorld, type Saved, type Spot, type World } from '../../src/lib/trainer/engine';
import { INTERVALS, SHAPE_ORDER } from '../../src/lib/trainer/shapes';
import { countMet, forget, inWords, isPracticed, isSame, isUntouched, load, mergeBackup, mergeDevices, parseState, placeFor, placesOf, save, toText } from '../../src/lib/trainer/storage';

const spot = (u: number, more: Partial<Spot> = {}): Spot => ({ lv: 1, n: 1, k: 1, rt: 900, born: '2026-01-04', d: '2026-01-04', need: 0, miss: 0, due: '2026-01-05', u, ...more });
/** Notes and intervals with these records. */
const state = (it: Saved['it'], shapes: Saved['it'], more: Partial<Saved> = {}, ivMore: Partial<Saved['iv']> = {}): Saved => {
  const fresh = freshState();
  return { ...fresh, it, ...more, iv: { ...fresh.iv, it: shapes, ...ivMore } };
};

describe('learning the intervals', () => {
  /** A clock and dice the tests control. */
  function testWorld() {
    let [date, clock, dice] = [Date.UTC(2027, 0, 4), 1, 1];
    const world: World = {
      now: () => ++clock,
      day: (plus = 0) => new Date(date + plus * 864e5).toISOString().slice(0, 10),
      random: () => (dice = (dice * 48271) % 2147483647) / 2147483647,
    };
    return { world, wait: () => (date += 864e5) };
  }
  let t: ReturnType<typeof testWorld>;
  let all: Saved;
  let e: Engine;
  beforeEach(() => {
    t = testWorld();
    all = freshState();
    e = new Engine(all.iv, t.world, INTERVALS);
  });
  function finishDay(): { met: string[]; asked: string[] } {
    const day: { met: string[]; asked: string[] } = { met: [], asked: [] };
    for (let i = 0; i < 2000; i++) {
      const n = e.next();
      if (n.view === 'done') return day;
      if (n.view === 'intro') {
        day.met.push(n.id);
        e.meet(n.id, false);
      } else {
        day.asked.push(n.id);
        e.grade(n.id, true, 1500, 'name');
      }
    }
    throw new Error('the day never ended');
  }

  it('takes two new shapes a day, in their order, until all 66 are met and then locked in', () => {
    const met: string[] = [];
    for (let day = 0; day < 33; day++) {
      const today = finishDay();
      expect(today.met).toHaveLength(2);
      met.push(...today.met);
      t.wait();
    }
    expect(met).toEqual(SHAPE_ORDER);
    expect(e.unmetCount()).toBe(0);
    for (let day = 0; day < 60; day++) {
      finishDay();
      t.wait();
    }
    expect(SHAPE_ORDER.every((id) => e.stateOf(id) === 'locked')).toBe(true);
    expect(Object.values(all.iv.it).every((r) => r.lv >= LOCKED)).toBe(true);
    expect(all.it).toEqual({}); // none of it counts for the notes
  });

  it('asks for another interval than the last one where it can', () => {
    let [asked, twice] = [0, 0];
    for (let day = 0; day < 33; day++, t.wait()) {
      const semis = finishDay().asked.map(INTERVALS.group);
      asked += semis.length;
      twice += semis.filter((s, i) => s === semis[i - 1]).length;
    }
    expect(asked).toBeGreaterThan(300);
    expect(twice / asked).toBeLessThan(0.1);
    expect([INTERVALS.group('7/1'), INTERVALS.group('7/-1b'), INTERVALS.group('12/2')]).toEqual(['7', '7', '12']);
    expect([NOTES.group('1-10'), NOTES.group('5-0')]).toEqual(['1', '5']);
  });
});

describe('the saved text', () => {
  beforeEach(() => void vi.useFakeTimers({ now: Date.UTC(2026, 0, 5) }));
  afterEach(() => void vi.useRealTimers());

  it('survives a round trip, with the intervals as plain lists', () => {
    const s = state({ '0-0': spot(5), '1-3': spot(6, { kn: 1 }) }, { '7/1': spot(7), '7/-1b': spot(8, { kn: 1, lv: 4 }), '12/2': spot(10, { late: 1, need: 1, miss: 1 }), '5/1': spot(11, { kn: 1, late: 1 }) }, { rs: 2, x: { d: '2026-01-04', n: 4 } }, { rs: 3, set: { per: 6, mode: 'find', u: 9 }, x: { d: '2026-01-04', n: 2 } });
    const text = toText(s);
    expect(parseState(text)).toEqual(s);
    expect(JSON.parse(text).iv.it).toEqual({ '7/1': [1, 1, 1, 900, '2026-01-04', '2026-01-04', 0, 0, '2026-01-05', 7], '7/-1b': [4, 1, 1, 900, '2026-01-04', '2026-01-04', 0, 0, '2026-01-05', 8, 1], '12/2': [1, 1, 1, 900, '2026-01-04', '2026-01-04', 1, 1, '2026-01-05', 10, 0, 1], '5/1': [1, 1, 1, 900, '2026-01-04', '2026-01-04', 0, 0, '2026-01-05', 11, 1, 1] });
    // the notes keep their old form
    expect(JSON.parse(text).it).toEqual(s.it);
  });

  it('may come from before there were intervals', () => {
    const { iv, ...before } = state({ '0-0': spot(5) }, {});
    const read = parseState(JSON.stringify(before))!;
    expect(read.it).toEqual({ '0-0': spot(5) });
    expect(read.iv).toEqual(iv);
    expect(read.iv.set.per).toBe(2);
  });

  it('may be damaged: what is unreadable is dropped, and the rest stays', () => {
    const good = [1, 1, 1, 900, '2026-01-04', '2026-01-04', 0, 0, '2026-01-05', 7];
    const change = (at: number, value: unknown) => good.map((v, i) => (i === at ? value : v));
    const it = { '7/1': good, '7/2b': change(3, 'x'), '13/1': good, '7/3': good, '0-0': good, '5/1': change(0, 9), '4/1': change(8, '<img>'), '3/1': change(8, '2099-01-01'), '2/0': [], '1/0': null, '12/2': 'x', __proto__: good };
    const read = parseState(JSON.stringify({ v: 1, it: {}, iv: { rs: 'x', it, set: { per: 5000, mode: 'y', u: -1 }, x: { d: 'soon', n: 67 } } }))!;
    expect(Object.keys(read.iv.it)).toEqual(['7/1', '7/2b']);
    expect(read.iv.it['7/2b'].rt).toBe(0);
    expect(read.iv).toMatchObject({ rs: 0, set: { per: 2, mode: 'mix', u: 0 }, x: null });
    for (const iv of [null, 1, 'x', []]) expect(parseState(JSON.stringify({ v: 1, it: {}, iv }))!.iv).toEqual(freshState().iv);
  });

  it('never holds more extra lessons than there are things to learn', () => {
    const x = (n: number) => ({ d: '2026-01-04', n });
    const read = (spots: number, shapes: number) => parseState(JSON.stringify({ v: 1, it: {}, x: x(spots), iv: { it: {}, x: x(shapes) } }))!;
    expect([read(72, 66).x, read(72, 66).iv.x]).toEqual([x(72), x(66)]);
    expect([read(73, 67).x, read(73, 67).iv.x]).toEqual([null, null]);
  });

  it("repairs impossible dates in the learner's own copy, for intervals too", () => {
    const day = (plus: number) => realWorld.day(plus);
    const text = toText(state({}, { '7/1': spot(9, { lv: 3, n: 8, k: 7, born: day(-9), d: day(40), due: day(47) }) }));
    expect(parseState(text)!.iv.it).toEqual({});
    expect(parseState(text, true)!.iv.it['7/1']).toMatchObject({ lv: 3, n: 8, k: 7, u: 9, born: day(-9), d: day(0), due: day(7) });
  });

  it('fits the size limit in firestore.rules with everything met, and leaves room for more', () => {
    const most = spot(1e15, { n: 1e7, k: 1e7, rt: 20000, kn: 1, late: 1 });
    const set = { per: 10, mode: 'name', u: 1e15 } as const;
    const s = state(Object.fromEntries(NOTES.order.map((id) => [id, most])), Object.fromEntries(SHAPE_ORDER.map((id) => [id, most])), { rs: 1e15, set: { ...set, snd: 'acoustic', hand: 'r' }, x: { d: '2026-01-04', n: 72 } }, { rs: 1e15, set, x: { d: '2026-01-04', n: 66 } });
    expect(toText(s).length).toBeLessThan(19_000); // of 30,000
  });
});

describe('the copy in the browser', () => {
  const place = placeFor('someone');
  let store: Map<string, string>;
  beforeEach(() => {
    store = new Map();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
    vi.useFakeTimers({ now: Date.UTC(2026, 0, 5) });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
  const both = state({ '0-0': spot(5) }, { '7/1': spot(7) }, { set: { ...freshState().set, hand: 'l', u: 3 } }, { set: { per: 6, mode: 'find', u: 4 } });

  it('comes back whole, and goes without a trace', () => {
    expect(load(place)).toEqual(freshState());
    expect(save(place, both)).toBe(true);
    expect(load(place)).toEqual(both);
    expect([...store.keys()].sort()).toEqual([...placesOf(place)].sort());
    expect(load(placeFor('someone else'))).toEqual(freshState());
    forget(place);
    expect(store.size).toBe(0);
  });

  it('keeps the intervals when a tab from before they came saves, or erases what it knows', () => {
    save(place, both);
    const [notes] = placesOf(place);
    // that tab reads only the notes, in the form that it knows, and saves only those
    const { iv, ...known } = JSON.parse(store.get(notes)!);
    expect(iv).toBeUndefined();
    store.set(notes, JSON.stringify({ ...known, it: { ...known.it, '0-5': spot(9) } }));
    expect(load(place)).toEqual({ ...both, it: { '0-0': spot(5), '0-5': spot(9) } });
    store.delete(notes);
    expect(load(place).iv).toEqual(both.iv);
  });

  it('says when the browser keeps nothing', () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw new Error('full'); }, removeItem: () => {} });
    expect(save(place, both)).toBe(false);
    expect(load(place)).toEqual(freshState());
  });
});

describe('two devices and backups', () => {
  it('merge the notes and the intervals each by themselves', () => {
    const a = state({ '0-0': spot(20, { lv: 3 }) }, { '7/1': spot(5), '12/2': spot(30, { lv: 2 }) });
    const b = state({ '0-0': spot(10), '0-5': spot(1) }, { '7/1': spot(9, { lv: 2 }), '12/2': spot(8) }, { set: { ...freshState().set, per: 10, u: 4 } }, { set: { per: 4, mode: 'play', u: 3 } });
    for (const m of [mergeDevices(a, b), mergeDevices(b, a)]) {
      expect(m.it).toEqual({ '0-0': a.it['0-0'], '0-5': b.it['0-5'] });
      expect(m.iv.it).toEqual({ '7/1': b.iv.it['7/1'], '12/2': a.iv.it['12/2'] });
      expect([m.set.per, m.set.mode, m.iv.set.per, m.iv.set.mode]).toEqual([10, 'mix', 4, 'play']);
      expect(m.v).toBe(1);
    }
  });

  it('starting over with one leaves the other as it is', () => {
    const before = state({ '0-0': spot(50) }, { '7/1': spot(50) }, { x: { d: '2026-01-04', n: 4 } }, { x: { d: '2026-01-04', n: 2 } });
    const notes = parseState(toText(before), true)!;
    new Engine(notes, realWorld, NOTES).erase();
    const intervals = parseState(toText(before), true)!;
    new Engine(intervals.iv, realWorld, INTERVALS).erase();
    for (const order of [0, 1]) {
      const merged = (s: Saved) => (order ? mergeDevices(s, before) : mergeDevices(before, s));
      expect([merged(notes).it, merged(notes).x, merged(notes).iv]).toEqual([{}, null, before.iv]);
      expect([merged(intervals).iv.it, merged(intervals).iv.x, merged(intervals).it, merged(intervals).x]).toEqual([{}, null, before.it, before.x]);
    }
  });

  it('notice what is new in the intervals', () => {
    const a = state({ '0-0': spot(20) }, { '7/1': spot(20) });
    const read = (s: Saved) => parseState(toText(s), true)!;
    expect(isSame(a, read(a))).toBe(true);
    expect(isSame(a, state(a.it, { '7/1': spot(21) }))).toBe(false);
    expect(isSame(a, state(a.it, { ...a.iv.it, '12/2': spot(1) }))).toBe(false);
    expect(isSame(a, state(a.it, a.iv.it, {}, { rs: 1 }))).toBe(false);
    expect(isSame(a, state(a.it, a.iv.it, {}, { set: { per: 2, mode: 'mix', u: 1 } }))).toBe(false);
    expect(isSame(a, state(a.it, a.iv.it, {}, { x: { d: '2026-01-04', n: 2 } }))).toBe(false);
    // a copy from before there were intervals has nothing new, and nothing that was erased
    expect(isSame(mergeDevices(a, state(a.it, {})), a)).toBe(true);
  });

  it('know whether there is anything to keep', () => {
    const set = { per: 2, mode: 'mix', u: 1 } as const;
    const cases: [Saved, practiced: boolean, untouched: boolean][] = [
      [freshState(), false, true], [state({ '0-0': spot(1) }, {}), true, false], [state({}, { '7/1': spot(1) }), true, false],
      [state({}, {}, { set: { ...freshState().set, u: 1 } }), false, false], [state({}, {}, {}, { set }), false, false],
    ];
    for (const [s, practiced, untouched] of cases) expect([isPracticed(s), isUntouched(s)]).toEqual([practiced, untouched]);
    expect(countMet(state({ '0-0': spot(1), '0-5': spot(1) }, { '7/1': spot(1) }))).toEqual({ spots: 2, shapes: 1, sounds: 0 });
    expect([inWords({ spots: 1, shapes: 0 }), inWords({ spots: 0, shapes: 1 }), inWords({ spots: 12, shapes: 5 })]).toEqual(['1 spot', '1 interval shape', '12 spots and 5 interval shapes']);
  });

  it('a backup leaves the sound and the hand of somebody who practices only the intervals', () => {
    const backup = state({ '0-0': spot(1) }, {}, { set: { per: 10, mode: 'find', snd: 'off', hand: 'l', u: 50 } });
    const { snd, hand } = freshState().set;
    expect(mergeBackup(state({}, { '7/1': spot(1) }), backup).state.set).toEqual({ ...backup.set, snd, hand });
    expect(mergeBackup(freshState(), backup).state.set).toEqual(backup.set);
  });

  it('a backup brings back both, and one from before there were intervals leaves them alone', () => {
    const here = state({ '0-0': spot(20, { lv: 3 }) }, { '7/1': spot(5) }, {}, { rs: 100 });
    const backup = state({ '0-0': spot(10), '0-5': spot(1) }, { '7/1': spot(9, { lv: 2 }), '12/2': spot(8) });
    const both = mergeBackup(here, backup);
    expect([both.spots, both.shapes]).toEqual([1, 2]);
    expect([both.state.it['0-0'].lv, both.state.iv.it['7/1'].lv]).toEqual([3, 2]);
    // what was erased comes back for good: the next merge doesn't erase it again
    expect(Object.keys(mergeDevices(both.state, here).iv.it).sort()).toEqual(['12/2', '7/1']);
    const old = mergeBackup(here, parseState(JSON.stringify({ v: 1, it: { '0-5': spot(1) } }))!);
    expect([old.spots, old.shapes, old.state.iv]).toEqual([1, 0, here.iv]);
  });
});
