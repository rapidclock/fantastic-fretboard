import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Engine, freshState, GAPS, LOCKED, ORDER, STEPS, type World } from '../../src/lib/trainer/engine';
import { mergeBackup, readState } from '../../src/lib/trainer/storage';
import { isNatural, pitchClassAt } from '../../src/lib/theory';

/** A clock and dice the tests control. */
function testWorld(seed = 1) {
  let date = Date.UTC(2027, 0, 4);
  let clock = 1;
  let dice = seed;
  const world: World = {
    now: () => ++clock,
    day: (plus = 0) => new Date(date + plus * 864e5).toISOString().slice(0, 10),
    random: () => (dice = (dice * 48271) % 2147483647) / 2147483647,
  };
  return { world, wait: (days: number) => (date += days * 864e5) };
}

let t: ReturnType<typeof testWorld>;
let e: Engine;
beforeEach(() => {
  vi.useFakeTimers({ now: Date.UTC(2027, 0, 5) }); // saved dates are checked against the real clock
  t = testWorld();
  e = new Engine(freshState(), t.world);
});

afterEach(() => vi.useRealTimers());

/** Practices until nothing is left today. Returns every question asked. */
function finishDay(answer: (id: string) => [boolean, number] = () => [true, 1500]): string[] {
  const asked: string[] = [];
  for (let i = 0; i < 2000; i++) {
    const n = e.next();
    if (n.view === 'done') return asked;
    if (n.view === 'intro') e.meet(n.id, false);
    else {
      asked.push(n.id);
      e.grade(n.id, ...answer(n.id), 'name');
    }
  }
  throw new Error('the day never ended');
}
const only = (id: string) => {
  e.meet(id, false);
  for (let i = 0; i < 3; i++) e.grade(id, true, 1000, 'name');
  return e.state.it[id];
};
const review = (id: string, ok: boolean, ms: number) => {
  t.wait(Math.round((Date.parse(e.state.it[id].due) - Date.parse(t.world.day())) / 864e5));
  e.refreshDay();
  e.grade(id, ok, ms, 'name');
  if (!ok) while (e.pending(id)) e.grade(id, true, ms, 'name');
  return e.state.it[id];
};

describe('the course', () => {
  it('covers each of the 72 spots once: 42 naturals string by string, then 30 sharps and flats', () => {
    expect(ORDER).toHaveLength(72);
    expect(new Set(ORDER).size).toBe(72);
    expect(STEPS.map((s) => s.length).slice(0, 6)).toEqual([7, 7, 7, 7, 7, 7]);
    expect(STEPS.map((s) => s.length).slice(6)).toEqual([5, 5, 5, 5, 5, 5]);
    STEPS.forEach((ids, i) => ids.forEach((id) => {
      const [s, f] = id.split('-').map(Number);
      expect(s).toBe(i % 6);
      expect(isNatural(pitchClassAt(s, f))).toBe(i < 6);
    }));
  });
});

describe('a first day', () => {
  it('counts spots that are left, and each is done once it was right three times', () => {
    const left: number[] = [];
    for (let i = 0; i < 100 && e.spotsLeft(); i++) {
      const n = e.next();
      if (n.view === 'intro') e.meet(n.id, false);
      else if (n.view === 'question') e.grade(n.id, true, 1500, 'name');
      left.push(e.spotsLeft());
    }
    expect([...new Set(left)]).toEqual([4, 3, 2, 1, 0]);
  });

  it('introduces four spots and asks for three right answers on each', () => {
    const asked = finishDay();
    expect(e.met()).toEqual(expect.arrayContaining(ORDER.slice(0, 4)));
    expect(e.met()).toHaveLength(4);
    for (const id of e.met()) expect(asked.filter((a) => a === id).length).toBeGreaterThanOrEqual(3); // known ones may fill gaps
    for (const id of e.met()) expect(e.state.it[id]).toMatchObject({ lv: 1, need: 0, due: t.world.day(1) });
    expect(e.spotsLeft()).toBe(0);
    expect(e.dueTomorrow()).toBe(4);
  });

  it('never asks the same spot twice in a row while others are waiting', () => {
    e.state.set.per = 10;
    const asked = finishDay();
    const repeats = asked.filter((id, i) => id === asked[i - 1]);
    expect(repeats.length).toBeLessThanOrEqual(2); // only at the very end, when one spot is left
  });

  it('holds new spots back while fewer than three in four answers are right', () => {
    e.state.set.per = 10;
    for (let i = 0; i < 200 && (e as unknown as { recent: boolean[] }).recent.length < 12; i++) {
      const n = e.next();
      if (n.view === 'intro') e.meet(n.id, false);
      else if (n.view === 'question') e.grade(n.id, false, 1000, 'name');
    }
    const before = e.met().length;
    for (let i = 0; i < 10; i++) {
      const n = e.next();
      expect(n.view).toBe('question');
      if (n.view === 'question') e.grade(n.id, false, 1000, 'name');
    }
    expect(e.met()).toHaveLength(before);
  });
});

describe('coming back', () => {
  it('waits 1, 3, 7, 14 and 30 days as a spot keeps being right and quick', () => {
    const id = ORDER[0];
    let r = only(id);
    const gaps = [];
    for (let i = 0; i < 6; i++) {
      gaps.push(Math.round((Date.parse(r.due) - Date.parse(t.world.day())) / 864e5));
      r = review(id, true, 1500);
    }
    expect(gaps).toEqual([1, 3, 7, 14, 30, 30]);
    expect(GAPS.slice(1)).toEqual([1, 3, 7, 14, 30]);
  });

  it('counts a spot as locked in at level 4, and only when quick', () => {
    const id = ORDER[0];
    only(id);
    review(id, true, 1500);
    review(id, true, 1500);
    expect(e.stateOf(id)).toBe('met');
    review(id, true, 3001);
    expect(e.state.it[id].lv).toBe(LOCKED - 1);
    review(id, true, 2999);
    expect(e.stateOf(id)).toBe('locked');
  });

  it('brings a missed spot back sooner, after two right answers the same day', () => {
    const id = ORDER[0];
    only(id);
    review(id, true, 1500);
    review(id, true, 1500);
    t.wait(7);
    e.refreshDay();
    e.grade(id, false, 1000, 'name');
    expect(e.pending(id)).toBe(2);
    e.grade(id, true, 1000, 'name');
    e.grade(id, true, 1000, 'name');
    expect(e.state.it[id]).toMatchObject({ lv: 2, due: t.world.day(3) });
  });

  /** What one visit makes of a spot at this level: its new level, and the days until it is back. */
  const after = (lv: number, visit: (id: string) => void) => {
    const id = ORDER[0];
    Object.assign(only(id), { lv, due: t.world.day() });
    t.wait(1);
    e.refreshDay();
    visit(id);
    const r = e.state.it[id];
    return [r.lv, Math.round((Date.parse(r.due) - Date.parse(t.world.day())) / 864e5)];
  };
  it('never treats a miss better than a slow right answer', () => {
    const missed = (id: string) => {
      e.grade(id, false, 1000, 'name');
      while (e.pending(id)) e.grade(id, true, 1000, 'name');
    };
    for (const lv of [1, 2, 3, 4, 5]) {
      const [miss, slow] = [after(lv, missed), after(lv, (id) => e.grade(id, true, 3500, 'name'))];
      expect(miss[0], `level ${lv}`).toBeLessThanOrEqual(slow[0]);
      expect(miss[1], `level ${lv}`).toBeLessThanOrEqual(slow[1]);
      expect(miss[0], `level ${lv}`).toBeLessThan(LOCKED);
    }
    expect(after(5, missed)).toEqual([3, 3]);
  });

  it('brings a missed spot back the next day when it was not made good, and then lowers it', () => {
    const miss = (id: string) => void e.grade(id, false, 1000, 'name');
    const nextDay = (id: string) => {
      t.wait(1);
      e.refreshDay();
      expect(e.pending(id)).toBe(1);
      e.grade(id, true, 1000, 'name');
    };
    expect(after(3, (id) => (miss(id), nextDay(id)))).toEqual([2, 3]);
    // the same in extra practice, long before it was due
    expect(after(5, (id) => ((e.state.it[id].due = t.world.day(20)), miss(id), nextDay(id)))).toEqual([3, 3]);
  });

  it('locks nothing in when it does not know how long the answer took', () => {
    const unknown = (id: string) => void e.grade(id, true, null, 'name');
    expect(after(2, unknown)).toEqual([3, 7]);
    expect(after(3, unknown)).toEqual([3, 7]);
    expect(after(4, unknown)).toEqual([4, 14]); // and takes nothing away
  });

  it('counts an answer given just after midnight for the new day', () => {
    const id = ORDER[0];
    Object.assign(only(id), { lv: 5, due: t.world.day(1) });
    t.wait(1);
    e.refreshDay();
    t.wait(1); // the question is still on the screen
    e.grade(id, true, 1000, 'name');
    expect(e.state.it[id]).toMatchObject({ d: t.world.day(), due: t.world.day(30) });
  });

  it('allows five seconds on a real guitar and three on screen', () => {
    e.meet('0-0', false);
    expect(e.grade('0-0', true, 4000, 'name')).toBe(true);
    expect(e.grade('0-0', true, 4000, 'play')).toBe(false);
    expect(e.grade('0-0', true, 5001, 'play')).toBe(true);
    expect(e.grade('0-0', true, 2000, 'play', 1)).toBe(true); // wrong notes first
  });

  it('asks only for spots that are due', () => {
    finishDay();
    e.state.set.per = 2;
    t.wait(1);
    const asked = finishDay();
    expect(ORDER.slice(0, 4).every((id) => asked.includes(id))).toBe(true);
    expect(e.met()).toHaveLength(6);
  });

  it('gets a steady learner through all 72 spots', () => {
    for (let day = 0; day < 18; day++) {
      finishDay();
      t.wait(1);
    }
    expect(e.unmetCount()).toBe(0);
    for (let day = 0; day < 60; day++) {
      finishDay();
      t.wait(1);
    }
    expect(ORDER.every((id) => e.stateOf(id) === 'locked')).toBe(true);
  });
});

describe('a round of Practice', () => {
  /** Answers one round, and gives what was asked. */
  const round = (n: number, only: readonly string[], answer: (id: string, i: number) => boolean = () => true, most = n) => {
    e.startRun(n, only);
    const asked: string[] = [];
    for (let i = 0; i < most; i++) {
      const next = e.next();
      if (next.view !== 'question') throw new Error(`expected a question, not ${next.view}`);
      asked.push(next.id);
      e.grade(next.id, answer(next.id, i), 1000, 'name');
    }
    const { done, ok, miss } = e.run!;
    e.run = null;
    return { asked, done, ok, miss };
  };
  /** All naturals on the two lowest strings, met and done for today. */
  const learned = () => {
    e.state.set.per = 10;
    finishDay();
    e.startLesson();
    finishDay();
    return e.met().slice(0, 14);
  };

  it('asks only what was picked, and nothing new', () => {
    const all = learned();
    const picked = all.slice(3, 9);
    const { asked, done, ok } = round(10, picked, (_, i) => i !== 3);
    expect({ done, ok }).toEqual({ done: 10, ok: 9 });
    expect(new Set(asked)).toEqual(new Set(picked));
    expect(e.met()).toHaveLength(20);
  });

  it('brings up every one that was picked, where they fit into the round, however much is missed', () => {
    const all = learned();
    for (const size of [1, 2, 4, 5, 9, 10]) {
      const picked = all.slice(0, size);
      for (let again = 0; again < 20; again++) expect(new Set(round(10, picked, (_, i) => i % 2 === 0).asked), `${size} picked`).toEqual(new Set(picked));
    }
  });

  it('asks all alike when there is no limit', () => {
    const picked = learned().slice(0, 8);
    const { asked } = round(0, picked, undefined, 160);
    for (const id of picked) expect(asked.filter((one) => one === id).length).toBeGreaterThan(15);
    for (let i = 1; i < asked.length; i++) expect(asked.slice(Math.max(0, i - 3), i)).not.toContain(asked[i]);
  });

  it('asks a missed one again after two to four others', () => {
    const picked = learned().slice(0, 9);
    const gaps = new Set<number>();
    for (let again = 0; again < 60; again++) {
      const { asked } = round(0, picked, (_, i) => i !== 5, 16);
      gaps.add(asked.indexOf(asked[5], 6) - 6);
    }
    expect([...gaps].sort()).toEqual([2, 3, 4]);
  });

  it('asks two or more in no order that gives the next one away', () => {
    const all = learned();
    for (const size of [2, 3, 4]) {
      const { asked } = round(0, all.slice(0, size), undefined, 300);
      const repeats = asked.filter((id, i) => id === asked[i - 1]).length;
      expect(repeats, `${size} picked`).toBeGreaterThan(5);
      const longest = size > 2 ? 2 : 3;
      for (let i = longest; i < asked.length; i++) expect(new Set(asked.slice(i - longest, i + 1)).size, `${size} picked`).toBeGreaterThan(1);
    }
  });

  it('asks at least two others before a missed one also when only three or four were picked', () => {
    const all = learned();
    for (const size of [3, 4]) {
      // one that is always missed, among others that are right
      const { asked } = round(0, all.slice(0, size), (id) => id !== all[0], 300);
      const at = asked.flatMap((id, i) => (id === all[0] ? [i] : []));
      expect(at.length, `${size} picked`).toBeGreaterThan(40);
      for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1], `${size} picked`).toBeGreaterThan(2);
      // and with everything missed it still goes on
      expect(new Set(round(0, all.slice(0, size), () => false, 60).asked).size).toBe(size);
    }
  });

  it('counts a right answer for what is due today, and lets nothing go faster beyond that', () => {
    const [id] = learned();
    t.wait(1);
    e.refreshDay();
    expect(e.pending(id)).toBe(1);
    round(1, [id]);
    expect(e.pending(id)).toBe(0);
    expect(e.state.it[id]).toMatchObject({ lv: 2, due: t.world.day(3) });
    round(5, [id]);
    expect(e.state.it[id]).toMatchObject({ lv: 2, due: t.world.day(3), need: 0, miss: 0 });
  });

  it('never opens a day again that was done: a missed one comes back in Learn on the next', () => {
    const [id, other] = learned();
    expect(e.next().view).toBe('done');
    const { miss } = round(5, [id, other], (one) => one !== id);
    expect(miss).toEqual([id]);
    expect(e.next().view).toBe('done');
    expect(e.owed()).toBe(0);
    expect(e.back(id)).toBe(t.world.day(1));
    // right again in the same round or in another one: it still comes back
    round(3, [id]);
    expect(e.back(id)).toBe(t.world.day(1));
    expect(e.state.it[id].late).toBe(1);
    t.wait(1);
    e.refreshDay();
    expect(e.pending(id)).toBe(1);
    e.grade(id, true, 1000, 'name');
    expect(e.state.it[id]).toMatchObject({ lv: 1, due: t.world.day(1), need: 0 });
    expect(e.state.it[id].late).toBeUndefined();
  });

  it('takes back what was locked in, as a miss in Learn does, but only from the next day on', () => {
    const [id] = learned();
    Object.assign(e.state.it[id], { lv: 5, due: t.world.day(20) });
    expect(e.stateOf(id)).toBe('locked');
    round(1, [id], () => false);
    expect(e.stateOf(id)).toBe('met');
    expect(e.back(id)).toBe(t.world.day(1));
    expect(e.nextDue()).toBe(t.world.day(1));
    t.wait(1);
    e.refreshDay();
    e.grade(id, true, 1000, 'name');
    expect(e.state.it[id]).toMatchObject({ lv: 3, due: t.world.day(3) });
  });

  it('asks again on the same day for what was due and missed', () => {
    const [id] = learned();
    t.wait(1);
    e.refreshDay();
    round(1, [id], () => false);
    expect(e.pending(id)).toBe(2);
    expect(e.back(id)).toBe(e.today);
    expect(e.state.it[id].late).toBeUndefined();
  });

  it('leaves a missed one for the next day also when Learn goes on today', () => {
    const [id] = learned();
    round(1, [id], () => false);
    e.startLesson();
    expect(finishDay()).not.toHaveLength(0);
    expect(e.back(id)).toBe(t.world.day(1));
    // asked in between and missed there, it is for today, as ever
    e.grade(id, false, 1000, 'name');
    expect(e.pending(id)).toBe(1);
    expect(e.state.it[id].late).toBeUndefined();
  });
});

describe('a further helping', () => {
  it('adds a further helping of new spots when today is finished', () => {
    finishDay();
    e.startLesson();
    expect(e.newLeft()).toBe(4);
    finishDay();
    expect(e.met()).toHaveLength(8);
  });

  it('adds as many as are set now, also after a day with more of them', () => {
    e.state.set.per = 10;
    finishDay();
    e.state.set.per = 2;
    expect(e.lessonSize()).toBe(2);
    e.startLesson();
    expect(e.newLeft()).toBe(2);
    finishDay();
    expect(e.met()).toHaveLength(12);
  });

  it('asks a spot the learner already knew only once, and does not count it as new', () => {
    const n = e.next();
    if (n.view !== 'intro') throw new Error('expected an introduction');
    e.meet(n.id, true);
    expect(e.newLeft()).toBe(4);
    e.grade(n.id, true, 1000, 'name');
    expect(e.state.it[n.id]).toMatchObject({ lv: 2, need: 0 });
  });

  it('gives no head start to one that the learner thought they knew, whenever it is finished', () => {
    for (const [id, days] of [['0-0', 0], ['0-5', 1]] as const) {
      e.meet(id, true);
      e.grade(id, false, 1000, 'name');
      t.wait(days);
      e.refreshDay();
      while (e.pending(id)) e.grade(id, true, 1000, 'name');
      expect(e.state.it[id], `after ${days} days`).toMatchObject({ lv: 1, due: t.world.day(1) });
    }
  });
});

describe('saved progress', () => {
  it('survives a round trip', () => {
    finishDay();
    expect(readState(JSON.parse(JSON.stringify(e.state)))).toEqual(e.state);
  });

  it('refuses files that are something else', () => {
    for (const bad of [null, 1, 'x', [], {}, { v: 2, it: {} }, { v: 1 }, { v: 1, it: [] }]) expect(readState(bad)).toBeNull();
  });

  it('drops unreadable spots and settings, and keeps the rest', () => {
    const good = only('0-0');
    const s = readState({
      v: 1,
      it: { '0-0': good, '9-9': good, '0-12': good, '0-5': { ...good, lv: 99 }, '0-7': { ...good, due: '<img>' }, '1-0': null },
      set: { per: 5000, snd: 'loud', hand: 'x', mode: 'mix' },
      x: { d: 'soon', n: 4 },
    });
    expect(Object.keys(s!.it)).toEqual(['0-0']);
    expect(s!.set).toMatchObject({ per: 4, snd: 'acoustic', hand: 'r' });
    expect(s!.x).toBeNull();
  });

  it('drops a spot that could never come back', () => {
    const good = only('0-0');
    const dates = (due: string) => Object.keys(readState({ v: 1, it: { '0-0': { ...good, due } } })!.it);
    expect(dates('9999-99-99')).toEqual([]);
    expect(dates('2099-01-01')).toEqual([]);
    expect(dates(t.world.day(30))).toEqual(['0-0']);
    expect(Object.keys(readState({ v: 1, it: { '0-0': { ...good, d: '2199-01-01', due: '2199-01-02' } } })!.it)).toEqual([]);
  });

  it('keeps the newer record of each spot when a backup is restored', () => {
    const here = freshState();
    const backup = freshState();
    const r = only('0-0');
    here.it = { '0-0': { ...r, u: 20, lv: 3 }, '0-5': { ...r, u: 5, lv: 1 } };
    backup.it = { '0-0': { ...r, u: 10, lv: 1 }, '0-5': { ...r, u: 9, lv: 2 }, '0-7': { ...r, u: 1 } };
    const { state, spots, shapes } = mergeBackup(here, backup);
    expect([spots, shapes]).toEqual([2, 0]);
    expect([state.it['0-0'].lv, state.it['0-5'].lv, '0-7' in state.it]).toEqual([3, 2, true]);
  });

  it('leaves the settings alone when a backup is restored, unless nobody has practiced or chosen any here', () => {
    const here = freshState();
    const backup = freshState();
    backup.set = { per: 10, snd: 'off', hand: 'l', mode: 'play', u: 50 };
    expect(mergeBackup(here, backup).state.set).toEqual(backup.set);
    here.set = { ...here.set, per: 2, u: 20 };
    expect(mergeBackup(here, backup).state.set).toEqual(here.set);
    // somebody who practices with the settings as they came wants them that way
    const practiced = freshState();
    practiced.it['0-0'] = { lv: 1, n: 1, k: 1, rt: 900, born: '2027-01-04', d: '2027-01-04', need: 0, miss: 0, due: '2027-01-05', u: 5 };
    expect(mergeBackup(practiced, backup).state.set).toEqual(practiced.set);
  });

  it('starts clean after erasing', () => {
    finishDay();
    e.erase();
    expect(e.met()).toHaveLength(0);
    expect(e.next()).toEqual({ view: 'intro', id: ORDER[0] });
  });
});
