import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Engine, freshState, realWorld, type Saved, type Spot, type World } from '../../src/lib/trainer/engine';
import { isSame, mergeBackup, mergeDevices, parseState } from '../../src/lib/trainer/storage';
import { GIVE_UP_AFTER, SAVE_EVERY, Sync, type SyncResult } from '../../src/lib/trainer/sync';

const spot = (u: number, more: Partial<Spot> = {}): Spot => ({ lv: 1, n: 1, k: 1, rt: 900, born: '2026-01-04', d: '2026-01-04', need: 0, miss: 0, due: '2026-01-05', u, ...more });
const state = (it: Saved['it'], more: Partial<Saved> = {}): Saved => ({ ...freshState(), it, ...more });

describe('merging two devices', () => {
  it('keeps the newest record of each spot, whichever side it is on', () => {
    const a = state({ '0-0': spot(20, { lv: 3 }), '0-5': spot(5) });
    const b = state({ '0-0': spot(10), '0-5': spot(9, { lv: 2 }), '2-2': spot(1) });
    for (const m of [mergeDevices(a, b), mergeDevices(b, a)]) {
      expect(m.it).toEqual({ '0-0': a.it['0-0'], '0-5': b.it['0-5'], '2-2': b.it['2-2'] });
    }
  });

  it('erases what the other device had until then, and keeps what came after', () => {
    const erased = state({ '1-0': spot(120) }, { rs: 100 });
    const other = state({ '0-0': spot(50), '0-5': spot(100), '0-7': spot(101) }, { x: { d: '2026-01-04', n: 4 } });
    for (const m of [mergeDevices(erased, other), mergeDevices(other, erased)]) {
      expect(Object.keys(m.it).sort()).toEqual(['0-7', '1-0']);
      expect(m.rs).toBe(100);
      expect(m.x).toBeNull();
    }
  });

  it('takes the settings that were changed last', () => {
    const a = state({}, { set: { ...freshState().set, hand: 'l', u: 5 } });
    expect(mergeDevices(state({}), a).set.hand).toBe('l');
    expect(mergeDevices(a, state({}, { set: { ...freshState().set, u: 9 } })).set.hand).toBe('r');
  });

  it('knows when there is nothing new', () => {
    const a = state({ '0-0': spot(20) });
    expect(isSame(a, parseState(JSON.stringify(a))!)).toBe(true);
    expect(isSame(a, state({ '0-0': spot(21) }))).toBe(false);
    expect(isSame(a, state({ '0-0': spot(20), '0-5': spot(1) }))).toBe(false);
    expect(isSame(a, { ...a, rs: 1 })).toBe(false);
  });

  it('a backup restored after starting over survives the next merge', () => {
    const backup = state({ '0-0': spot(50) });
    const online = state({}, { rs: 100 });
    const { state: here } = mergeBackup(online, backup);
    expect(Object.keys(mergeDevices(here, online).it)).toEqual(['0-0']);
  });

  it('a change made on a device with a slow clock still counts as the newest', () => {
    const slow: World = { now: () => 50, day: () => '2026-01-04', random: () => 0 };
    const online = state({ '0-0': spot(1000) }, { rs: 900 });
    const here = parseState(JSON.stringify(online))!;
    const engine = new Engine(here, slow);
    engine.grade('0-0', false, null, 'name');
    engine.meet('0-5', false);
    const merged = mergeDevices(online, here);
    expect(merged.it['0-0'].miss).toBe(1);
    expect(merged.it['0-5']).toBeDefined();
    engine.erase();
    expect(mergeDevices(merged, here).it).toEqual({});
  });
});

it('repairs the learner\'s own copy from a device whose clock was wrong, but not a stranger\'s file', () => {
  const day = (plus: number) => realWorld.day(plus);
  const ahead = JSON.stringify(state({ '0-0': spot(9, { lv: 3, n: 8, born: day(-9), d: day(40), due: day(47) }), '0-5': spot(9, { d: day(-1), due: day(0) }) }));
  expect(Object.keys(parseState(ahead)!.it)).toEqual(['0-5']);
  const own = parseState(ahead, true)!.it;
  expect(own['0-0']).toMatchObject({ lv: 3, n: 8, u: 9, born: day(-9), d: day(0), due: day(7) });
  expect(own['0-5']).toMatchObject({ d: day(-1), due: day(0) });
});

it('a full set of progress fits the size limit in firestore.rules', () => {
  const all = Object.fromEntries(Array.from({ length: 72 }, (_, i) => [`${Math.floor(i / 12)}-${i % 12}`, spot(1e15, { n: 1e7, k: 1e7, rt: 20000, kn: 1 })]));
  expect(JSON.stringify(state(all)).length).toBeLessThan(30_000 * 0.6);
});

describe('saving in groups', () => {
  let answers: (() => Promise<Saved>)[];
  let results: SyncResult[];
  let calls: number;
  const make = () =>
    new Sync({
      exchange: () => {
        calls++;
        return (answers.shift() ?? (async () => freshState()))();
      },
      adopt: () => {},
      report: (r) => results.push(r),
      isRefusal: (e) => e === 'no',
    });
  beforeEach(() => {
    vi.useFakeTimers();
    [answers, results, calls] = [[], [], 0];
  });
  afterEach(() => vi.useRealTimers());

  it('saves once for many changes', async () => {
    const s = make();
    for (let i = 0; i < 4; i++) {
      s.changed();
      await vi.advanceTimersByTimeAsync(3000);
    }
    expect(calls).toBe(0);
    await vi.advanceTimersByTimeAsync(SAVE_EVERY);
    expect(calls).toBe(1);
    await vi.advanceTimersByTimeAsync(SAVE_EVERY * 5);
    expect(calls).toBe(1);
  });

  it('saves again for a change made while a save was on its way', async () => {
    const s = make();
    let finish = () => {};
    answers = [() => new Promise((done) => (finish = () => done(freshState())))];
    s.changed();
    const first = s.flush();
    s.changed();
    const second = s.flush();
    expect(calls).toBe(1);
    finish();
    expect(await first).toBe(true);
    expect(await second).toBe(true);
    expect(calls).toBe(2);
    expect(await s.flush()).toBe(true);
    expect(calls).toBe(2);
  });

  it('tries again less and less often when nothing answers, then recovers', async () => {
    const s = make();
    const fail = () => Promise.reject(new Error('offline'));
    answers = [fail, fail, fail];
    s.changed();
    expect(await s.flush()).toBe(false);
    expect(results).toEqual(['unreachable']);
    await vi.advanceTimersByTimeAsync(SAVE_EVERY);
    expect(calls).toBe(2);
    await vi.advanceTimersByTimeAsync(SAVE_EVERY);
    expect(calls).toBe(2);
    await vi.advanceTimersByTimeAsync(SAVE_EVERY);
    expect(calls).toBe(3);
    await vi.advanceTimersByTimeAsync(SAVE_EVERY * 4);
    expect(calls).toBe(4);
    expect(results.at(-1)).toBe('saved');
  });

  it('stops for good once the account is refused', async () => {
    const s = make();
    answers = [() => Promise.reject('no')];
    s.changed();
    expect(await s.flush()).toBe(false);
    s.changed();
    await vi.advanceTimersByTimeAsync(SAVE_EVERY * 20);
    expect(calls).toBe(1);
    expect(results).toEqual(['refused']);
  });

  it('gives up on a save that never answers, and tries again', async () => {
    const s = make();
    answers = [() => new Promise(() => {})];
    s.changed();
    const first = s.flush();
    await vi.advanceTimersByTimeAsync(GIVE_UP_AFTER);
    expect(await first).toBe(false);
    expect(results).toEqual(['unreachable']);
    await vi.advanceTimersByTimeAsync(SAVE_EVERY);
    expect(calls).toBe(2);
    expect(results.at(-1)).toBe('saved');
  });

  it('looks for progress from other devices only after a while', async () => {
    const s = make();
    s.refresh();
    expect(calls).toBe(0);
    await vi.advanceTimersByTimeAsync(61_000);
    s.refresh();
    expect(calls).toBe(1);
  });
});
