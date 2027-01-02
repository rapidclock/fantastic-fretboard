import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { facts } from '../../src/lib/ear/facts';
import { SKILLS, skillOf } from '../../src/lib/ear/items';
import { Memory, type Course } from '../../src/lib/ear/memory';
import { eachSkill, freshEar, SKILL_IDS, SOUNDS, type EarProgress, type SkillId, type Sound } from '../../src/lib/ear/saved';
import { freshState, GAPS, NOTES, type Saved, type World } from '../../src/lib/trainer/engine';
import { SHAPE_ORDER } from '../../src/lib/trainer/shapes';
import { countMet, forget, inWords, isPracticed, isSame, isUntouched, load, mergeBackup, mergeDevices, parseState, placeFor, placesOf, save, toText } from '../../src/lib/trainer/storage';

/* Theory written down once more, apart from the site's own. */
const HALF_STEPS: Record<string, number> = { '1': 0, '♭2': 1, '2': 2, '♭3': 3, '3': 4, '4': 5, '♯4': 6, '♭5': 6, '5': 7, '♯5': 8, '♭6': 8, '6': 9, '♭♭7': 9, '♭7': 10, '7': 11 };
const WIDTHS: Record<string, [half: number, label: string, name: string]> = {
  m2: [1, '♭2', 'a minor 2nd'], M2: [2, '2', 'a major 2nd'], m3: [3, '♭3', 'a minor 3rd'], M3: [4, '3', 'a major 3rd'], P4: [5, '4', 'a perfect 4th'], TT: [6, '♯4/♭5', 'a tritone'],
  P5: [7, '5', 'a perfect 5th'], m6: [8, '♭6', 'a minor 6th'], M6: [9, '6', 'a major 6th'], m7: [10, '♭7', 'a minor 7th'], M7: [11, '7', 'a major 7th'], P8: [12, '8', 'an octave'],
};
const CHORDS: Record<string, [formula: string, name: string]> = {
  maj: ['1 3 5', 'Major'], m: ['1 ♭3 5', 'Minor'], 5: ['1 5', 'Power chord'], 7: ['1 3 5 ♭7', 'Dominant 7'], m7: ['1 ♭3 5 ♭7', 'Minor 7'], maj7: ['1 3 5 7', 'Major 7'],
  sus4: ['1 4 5', 'Suspended 4'], sus2: ['1 2 5', 'Suspended 2'], dim: ['1 ♭3 ♭5', 'Diminished'], aug: ['1 3 ♯5', 'Augmented'], m7b5: ['1 ♭3 ♭5 ♭7', 'Minor 7 flat 5'], dim7: ['1 ♭3 ♭5 ♭♭7', 'Diminished 7'],
};
const SCALES: Record<string, string> = {
  major: '1 2 3 4 5 6 7', minor: '1 2 ♭3 4 5 ♭6 ♭7', 'minor-pentatonic': '1 ♭3 4 5 ♭7', 'major-pentatonic': '1 2 3 5 6', 'minor-blues': '1 ♭3 4 ♭5 5 ♭7', mixolydian: '1 2 3 4 5 6 ♭7',
  dorian: '1 2 ♭3 4 5 6 ♭7', 'harmonic-minor': '1 2 ♭3 4 5 ♭6 7', lydian: '1 2 3 ♯4 5 6 7', phrygian: '1 ♭2 ♭3 4 5 ♭6 ♭7', 'melodic-minor': '1 2 ♭3 4 5 6 7', locrian: '1 ♭2 ♭3 4 ♭5 ♭6 ♭7',
};

describe('what there is to learn', () => {
  it('is saved under the names that the page uses, in the same order', () => {
    expect(SKILLS.map(({ id }) => id)).toEqual(SKILL_IDS);
    for (const { id, items, order } of SKILLS) {
      expect(items.map((item) => item.id), id).toEqual(SOUNDS[id]);
      expect([...order].sort(), id).toEqual([...SOUNDS[id]].sort());
    }
  });

  it('names and counts every interval right', () => {
    for (const { id, label, name, small, hint } of skillOf('intervals').items) {
      const [half, number, full] = WIDTHS[id];
      expect([label, name, small], id).toEqual([number, full, full.replace(/^an? /, '')]);
      expect(hint, id).toMatch(new RegExp(`^${half} half step${half > 1 ? 's' : ''}, as in `));
    }
  });

  it('gives every chord type its formula, and says in words what makes it', () => {
    for (const item of skillOf('chords').items) {
      const [formula, name] = CHORDS[item.id];
      expect([item.small, item.label], item.id).toEqual([formula, name]);
      expect(facts(item).match(/(?<=">)[♭♯]*\d(?=<)/g)?.join(' '), item.id).toBe(formula);
    }
  });

  it('describes a scale by how it differs from another one', () => {
    for (const { id, small, hint } of skillOf('scales').items) {
      expect(small, id).toBe(SCALES[id]);
      const [, from, which, by] = /^(\w+)(?: pentatonic)? with the (.+) a half step (lower|higher)\.$/.exec(hint) ?? [];
      if (!from) continue;
      const steps = SCALES[from.toLowerCase()].split(' ').map((d) => HALF_STEPS[d]);
      for (const n of which.match(/\d/g)!) steps[Number(n) - 1] += by === 'lower' ? -1 : 1;
      expect(steps, `${id}: ${hint}`).toEqual(SCALES[id].split(' ').map((d) => HALF_STEPS[d]));
    }
  });

  it('puts the root of every numeral where its words say', () => {
    const roots: Record<string, [number, minor: boolean]> = { ii: [2, true], iii: [4, true], IV: [5, false], V: [7, false], vi: [9, true], bIII: [3, false], iv: [5, true], v: [7, true], bVI: [8, false], bVII: [10, false] };
    for (const { id, label, hint } of skillOf('progressions').items) {
      const [half, minor] = roots[id];
      expect(label.replace('♭', ''), id).toBe(minor ? label.replace('♭', '').toLowerCase() : label.replace('♭', '').toUpperCase());
      const said = /the (♭?\d) of the key/.exec(hint)?.[1];
      const where = said ? HALF_STEPS[said] : hint.includes('two half steps below home') ? 10 : hint.includes('a half step above the 5') ? 8 : NaN;
      expect(where, hint).toBe(half);
      if (hint.startsWith('M')) expect(hint.startsWith('Minor'), hint).toBe(minor);
      const shared = /shares two notes with (\w+)/.exec(hint)?.[1];
      const notes = (root: number, third: number) => [root, root + third, root + 7].map((n) => n % 12);
      if (shared) expect(notes(half, 3).filter((n) => notes(shared === 'I' ? 0 : roots[shared][0], 4).includes(n)), hint).toHaveLength(2);
    }
  });
});

/** A clock and dice that the tests control. */
function testWorld(from = Date.UTC(2027, 0, 4)) {
  let [date, clock, dice] = [from, 1, 1];
  const world: World = { now: () => ++clock, day: (plus = 0) => new Date(date + plus * 864e5).toISOString().slice(0, 10), random: () => (dice = (dice * 48271) % 2147483647) / 2147483647 };
  return { world, wait: (days = 1) => void (date += days * 864e5) };
}
const courseOf = (id: SkillId): Course => ({ order: SOUNDS[id], first: skillOf(id).first, askable: () => true });

describe('Learn', () => {
  let t: ReturnType<typeof testWorld>;
  beforeEach(() => void (t = testWorld()));
  /** Goes on until the day is over. `right` decides about each answer. */
  function day(m: Memory, right: (id: string) => boolean = () => true): { met: string[]; asked: string[] } {
    const met: string[] = [];
    const asked: string[] = [];
    for (let i = 0; i < 3000; i++) {
      const next = m.next();
      if (next.view === 'done') return { met, asked };
      if (next.view === 'intro') (met.push(next.id), m.meet(next.id, false));
      else (asked.push(next.id), m.grade(next.id, right(next.id)));
    }
    throw new Error('the day never ended');
  }

  it.each(SKILL_IDS)('brings new ones day by day, in their order, until all are locked in: %s', (id) => {
    const m = new Memory(freshEar()[id], courseOf(id), t.world);
    const first = day(m);
    expect(first.met).toEqual(SOUNDS[id].slice(0, skillOf(id).first));
    for (const one of first.met) expect(first.asked.filter((x) => x === one).length, one).toBeGreaterThanOrEqual(3);
    const met = [...first.met];
    for (t.wait(); met.length < SOUNDS[id].length; t.wait()) {
      const { met: more } = day(m);
      expect(more).toHaveLength(1);
      met.push(...more);
    }
    expect(met).toEqual(SOUNDS[id]);
    for (let i = 0; i < 60; i++, t.wait()) day(m);
    expect(met.every((one) => m.stateOf(one) === 'locked')).toBe(true);
  });

  it('brings one back after 1, 3, 7, 14 and 30 days, and sooner after a miss', () => {
    expect(GAPS.slice(1)).toEqual([1, 3, 7, 14, 30]);
    const m = new Memory(freshEar().scales, { ...courseOf('scales'), order: ['major', 'minor'] }, t.world);
    day(m);
    const gaps: number[] = [];
    for (let days = 0; gaps.length < 5; ) {
      (t.wait(), days++);
      const { asked } = day(m);
      if (asked.includes('major')) (gaps.push(days), (days = 0));
    }
    expect(gaps).toEqual([1, 3, 7, 14, 30]);
    expect(m.it.major.lv).toBe(5);
    t.wait(30);
    m.refreshDay();
    m.grade('major', false);
    expect(m.stateOf('major')).toBe('met');
    expect(m.pending('major')).toBe(2);
  });

  it('never asks for the same one three times in a row once there are three, nor four times with two', () => {
    const m = new Memory(freshEar().intervals, courseOf('intervals'), t.world);
    for (let i = 0; i < 40; i++, t.wait()) {
      let row: string[] = [];
      day(m, (id) => {
        row = row[0] === id ? [...row, id] : [id];
        expect(row.length, `${m.met().length} known`).toBeLessThanOrEqual({ 1: Infinity, 2: 3 }[m.met().length] ?? 2);
        return t.world.random() > 0.2;
      });
    }
  });

  it('gives more when they ask for more, and as many as they set', () => {
    const m = new Memory(freshEar().chords, courseOf('chords'), t.world);
    day(m);
    expect(m.lessonSize()).toBe(1);
    m.startLesson();
    expect(day(m).met).toEqual(['5']);
    m.per = 3;
    t.wait();
    m.lesson = null;
    expect(day(m).met).toEqual(['7', 'm7', 'maj7']);
    expect(m.state.set.u).toBeGreaterThan(0);
  });
});

describe('Practice', () => {
  const { world, wait } = testWorld();
  const known = () => {
    const m = new Memory(freshEar().chords, courseOf('chords'), world);
    for (const id of m.course.order) (m.meet(id, true), m.grade(id, true));
    return m;
  };
  function round(m: Memory, n: number, only: string[], right: (id: string) => boolean = () => true): string[] {
    m.start(n, only);
    return Array.from({ length: n }, () => {
      const next = m.next();
      if (next.view !== 'question') throw new Error(next.view);
      m.grade(next.id, right(next.id));
      m.count(right(next.id), right(next.id) ? [] : [next.id]);
      return next.id;
    });
  }

  it('asks only what was picked, and all of it', () => {
    const m = known();
    for (const only of [['maj', 'm'], ['7', 'm7', 'maj7'], ['dim', 'aug', 'sus2', 'sus4', '5', 'm7b5', 'dim7'], [...SOUNDS.chords]])
      for (const n of [10, 20]) {
        const asked = new Set(round(m, n, only));
        for (const id of asked) expect(only).toContain(id);
        if (only.length <= n) expect(asked.size).toBe(only.length);
      }
  });

  it('gets nothing done faster, and a miss comes back in Learn tomorrow', () => {
    const m = known();
    const before = { ...m.it.maj };
    round(m, 10, ['maj', 'm'], (id) => id === 'maj');
    expect(m.it.maj).toMatchObject({ lv: before.lv, due: before.due });
    expect(m.it.maj.k).toBeGreaterThan(before.k);
    expect([m.pending('m'), m.it.m.late, m.back('m')]).toEqual([0, world.day(), world.day(1)]);
    expect(m.run).toMatchObject({ done: 10, miss: ['m'] });
    m.run = null;
    wait();
    m.refreshDay();
    expect(m.pending('m')).toBe(1);
    m.grade('m', true);
    expect([m.pending('m'), m.it.m.lv, m.it.m.late]).toEqual([0, 1, undefined]); // one level down, as after any miss
  });

  it('counts for what was due today', () => {
    const m = known();
    wait(3);
    m.refreshDay();
    expect(m.owed()).toHaveLength(12);
    round(m, 10, ['maj', 'm']);
    expect(m.owed()).toHaveLength(10);
    expect(m.it.maj.lv).toBe(3);
  });
});

describe('what is saved of it', () => {
  beforeEach(() => void vi.useFakeTimers({ now: Date.UTC(2026, 0, 5) }));
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  const sound = (u: number, more: Partial<Sound> = {}): Sound => ({ lv: 1, n: 1, k: 1, born: '2026-01-04', d: '2026-01-04', need: 0, miss: 0, due: '2026-01-05', u, ...more });
  const state = (ear: Partial<EarProgress>, more: Partial<Saved> = {}): Saved => ({ ...freshState(), ...more, ear: { ...freshEar(), ...ear } });
  const skill = (it: Record<string, Sound>, more: Partial<EarProgress['scales']> = {}) => ({ ...freshEar().scales, it, ...more });
  const spot = { lv: 1, n: 1, k: 1, rt: 900, born: '2026-01-04', d: '2026-01-04', need: 0, miss: 0, due: '2026-01-05', u: 5 };
  /** A browser's storage. */
  function storage(): Map<string, string> {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
    return store;
  }

  it('survives a round trip, as plain lists', () => {
    const s = state({ chords: skill({ maj: sound(7), m: sound(8, { kn: 1 }), 7: sound(9, { need: 1, miss: 1, late: '2026-01-04' }) }, { rs: 3, set: { per: 3, u: 4 }, x: { d: '2026-01-04', n: 2 } }) });
    const text = toText(s);
    expect(parseState(text)).toEqual(s);
    expect(JSON.parse(text).ear.chords.it).toEqual({
      maj: [1, 1, 1, '2026-01-04', '2026-01-04', 0, 0, '2026-01-05', 7], m: [1, 1, 1, '2026-01-04', '2026-01-04', 0, 0, '2026-01-05', 8, 1],
      7: [1, 1, 1, '2026-01-04', '2026-01-04', 1, 1, '2026-01-05', 9, 0, '2026-01-04'],
    });
  });

  it('may be missing or damaged: what is unreadable is dropped, and the rest stays', () => {
    const { ear, ...before } = state({}, { it: { '0-0': spot } });
    expect(parseState(JSON.stringify(before))).toEqual({ ...before, ear: freshEar() });
    for (const bad of [null, 1, 'x', [], { chords: null }, { chords: [] }, { chords: { it: 'x', set: 1, x: 2 } }]) expect(parseState(JSON.stringify({ v: 1, it: {}, ear: bad }))!.ear).toEqual(ear);
    const good = [1, 1, 1, '2026-01-04', '2026-01-04', 0, 0, '2026-01-05', 7];
    const change = (at: number, value: unknown) => good.map((v, i) => (i === at ? value : v));
    const it = { maj: good, m: change(0, 9), 5: change(7, '<img>'), 7: change(7, '2099-01-01'), m7: [], maj7: null, sus4: 'x', nothing: good, dim: [...good, 0, '2020-01-01'] };
    const read = parseState(JSON.stringify({ v: 1, it: {}, ear: { chords: { rs: 'x', it, set: { per: 50, u: -1 }, x: { d: 'soon', n: 3 } } } }))!.ear.chords;
    expect(read).toEqual({ rs: 0, it: { maj: sound(7), dim: sound(7) }, set: { per: 1, u: 0 }, x: null });
  });

  it('fits with everything else into the size that firestore.rules allows', () => {
    const most = { lv: 5, n: 1e7, k: 1e7, rt: 20000, born: '2026-01-04', d: '2026-01-04', need: 3, miss: 1, due: '2026-01-05', u: 1e15, kn: 1 };
    const { rt, ...rest } = most;
    const all = (ids: readonly string[], one: object) => Object.fromEntries(ids.map((id) => [id, one]));
    const set = { per: 10, mode: 'name', u: 1e15 } as const;
    const x = { d: '2026-01-04', n: 10 };
    const s = { v: 1, rs: 1e15, it: all(NOTES.order, most), set: { ...set, snd: 'acoustic', hand: 'r' }, x, iv: { rs: 1e15, it: all(SHAPE_ORDER, most), set, x }, ear: eachSkill((id) => ({ rs: 1e15, it: all(SOUNDS[id], { ...rest, late: '2026-01-04' }), set: { per: 3, u: 1e15 }, x })) } as Saved;
    const text = toText(s);
    expect(parseState(text)).toEqual(s);
    expect(text.length).toBeLessThan(25_000); // of 30,000
  });

  it('stays in the browser when a tab saves that doesn’t know of it', () => {
    const store = storage();
    const place = placeFor('someone');
    const mine = state({ scales: skill({ major: sound(5) }) }, { it: { '0-0': spot } });
    expect(save(place, mine)).toBe(true);
    expect([...store.keys()].sort()).toEqual([...placesOf(place)].sort());
    const [notes, , ear] = placesOf(place);
    expect(JSON.parse(store.get(notes)!)).not.toHaveProperty('ear');
    const old = JSON.parse(store.get(notes)!);
    store.set(notes, JSON.stringify({ ...old, it: { ...old.it, '0-5': spot } }));
    expect(load(place)).toEqual({ ...mine, it: { '0-0': spot, '0-5': spot } });
    store.delete(notes);
    expect(load(place).ear).toEqual(mine.ear);
    expect(ear).toBe('fantastic-fretboard.ear.someone');
    forget(place);
    expect(store.size).toBe(0);
  });

  it('adds to what another page has saved since', () => {
    storage();
    const place = placeFor('someone');
    save(place, state({ scales: skill({ major: sound(5) }) }));
    save(place, state({ scales: skill({ major: sound(3), minor: sound(4) }), chords: skill({ maj: sound(1) }) })); // a page that the Back button brought back
    const { ear } = load(place);
    expect([ear.scales.it.major.u, ear.scales.it.minor.u, ear.chords.it.maj.u]).toEqual([5, 4, 1]);
  });

  it('merges each exercise by itself, and leaves the notes alone', () => {
    const a = state({ scales: skill({ major: sound(20, { lv: 3 }) }), chords: skill({ maj: sound(5) }) }, { it: { '0-0': spot } });
    const b = state({ scales: skill({ major: sound(10), minor: sound(1) }), chords: skill({}, { rs: 9, set: { per: 2, u: 3 } }) });
    for (const m of [mergeDevices(a, b), mergeDevices(b, a)]) {
      expect(m.ear.scales.it).toEqual({ major: a.ear.scales.it.major, minor: b.ear.scales.it.minor });
      expect(m.ear.chords).toEqual({ ...b.ear.chords, it: {} }); // started over on the other device
      expect(m.it).toEqual(a.it);
    }
  });

  it('is noticed when it is new, counted, and told in words', () => {
    const a = state({ play: skill({ 'near-1': sound(5) }) });
    expect(isSame(a, parseState(toText(a), true)!)).toBe(true);
    for (const other of [{ it: { 'near-1': sound(6) } }, { rs: 1 }, { set: { per: 2, u: 1 } }, { x: { d: '2026-01-04', n: 1 } }]) expect(isSame(a, state({ play: { ...a.ear.play, ...other } }))).toBe(false);
    expect([isPracticed(a), isUntouched(a), isPracticed(state({})), isUntouched(state({}))]).toEqual([true, false, false, true]);
    expect(isUntouched(state({ play: skill({}, { set: { per: 2, u: 1 } }) }))).toBe(false);
    expect(countMet(state({ play: skill({ 'near-1': sound(5) }), scales: skill({ major: sound(5), minor: sound(5) }) }))).toEqual({ spots: 0, shapes: 0, sounds: 3 });
    expect([inWords({ sounds: 1 }), inWords({ spots: 12, sounds: 9 }), inWords({ spots: 12, shapes: 1, sounds: 9 }), inWords({})]).toEqual([
      '1 sound in Ear Training', '12 spots and 9 sounds in Ear Training', '12 spots, 1 interval shape and 9 sounds in Ear Training', '',
    ]);
  });

  it('comes back from a backup', () => {
    const here = state({ scales: skill({ major: sound(20, { lv: 3 }) }), chords: skill({}, { rs: 100 }) });
    const backup = state({ scales: skill({ major: sound(10), minor: sound(8) }), chords: skill({ maj: sound(9) }) });
    const { state: both, ...count } = mergeBackup(here, backup);
    expect(count).toEqual({ spots: 0, shapes: 0, sounds: 2 });
    expect([both.ear.scales.it.major.lv, both.ear.scales.it.minor.lv]).toEqual([3, 1]);
    expect(Object.keys(mergeDevices(both, here).ear.chords.it)).toEqual(['maj']); // for good
    // the sound and the hand are set in the Trainer: somebody who was only here hasn't chosen them
    const set = { ...freshState().set, snd: 'clean', hand: 'l', u: 9 } as const;
    expect(mergeBackup(here, state({}, { set })).state.set).toEqual(set);
  });
});

describe('the microphone’s rules', () => {
  const made: { heard(note: { midi: number; sure: boolean; alone: boolean }): boolean; root: number; over: number[]; stopped: boolean; end(): void }[] = [];
  let fail: Error | null;
  beforeEach(() => {
    vi.resetModules();
    made.length = 0;
    fail = null;
    vi.stubGlobal('document', { hidden: false });
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: () => {} } });
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
    vi.doMock('../../src/lib/audio', () => ({ silence: () => {}, wakeAudio: () => ({}) }));
    vi.doMock('../../src/lib/trainer/pitch', () => ({
      listen: async (_: unknown, heard: (typeof made)[0]['heard'], end: () => void, root: number) => {
        if (fail) throw fail;
        const one = { heard, end, root, over: [] as number[], stopped: false };
        made.push(one);
        return { stop: () => (one.stopped = true), over: (next: number) => one.over.push(next) };
      },
    }));
  });
  afterEach(() => {
    vi.doUnmock('../../src/lib/audio');
    vi.doUnmock('../../src/lib/trainer/pitch');
    vi.unstubAllGlobals();
  });
  const settle = () => new Promise((done) => setTimeout(done));
  async function microphone(rings: () => number | null, heard: () => boolean = () => true, plays: () => boolean = () => false) {
    const { Microphone } = await import('../../src/lib/ear/microphone');
    const said: string[] = [];
    const ear = { rings, heard, plays, say: (what: string) => void said.push(what), changed: () => {} };
    return { mic: new Microphone('here', ear), said };
  }

  it('comes on only while a question waits, and back by itself once it was wanted', async () => {
    let rings: number | null = null;
    const { mic } = await microphone(() => rings);
    mic.back();
    await settle();
    expect(made).toHaveLength(0);
    rings = 48;
    mic.back(); // nobody has asked for it
    await settle();
    expect(made).toHaveLength(0);
    mic.start();
    await settle();
    expect([made.length, made[0].root, mic.isOn]).toEqual([1, 48, true]);
    mic.rest();
    expect([made[0].stopped, mic.isOn, mic.wanted]).toEqual([true, false, true]);
    mic.back();
    await settle();
    expect([made.length, mic.isOn]).toEqual([2, true]);
    mic.stop();
    mic.back();
    await settle();
    expect([made.length, made[1].stopped, mic.isOn]).toEqual([2, true, false]);
  });

  it('expects whatever was played last to ring on, and stops with the last answer', async () => {
    let rings: number | null = 48;
    const { mic } = await microphone(() => rings, () => (made[0].over.length === 2 && (rings = null), true));
    mic.start();
    await settle();
    const note = (midi: number) => made[0].heard({ midi, sure: true, alone: true });
    expect([note(55), note(50), made[0].over, made[0].stopped]).toEqual([true, true, [55, 50], false]);
    expect([note(52), made[0].over, made[0].stopped, mic.isOn]).toEqual([true, [55, 50], true, false]);
    expect(note(52)).toBe(false); // nothing waits for it
  });

  it('waits until the page has played, and then says so as if it had just been pressed', async () => {
    let plays = true;
    const { mic, said } = await microphone(() => 48, () => true, () => plays);
    mic.start();
    await settle();
    expect([made.length, mic.wanted, said]).toEqual([0, true, ['later']]);
    plays = false;
    mic.back();
    await settle();
    expect([made.length, mic.isOn, said]).toEqual([1, true, ['later', 'turning-on', 'on']]);
  });

  it('is turned off at once when it was allowed too late', async () => {
    const { mic } = await microphone(() => 48);
    mic.start();
    mic.rest();
    await settle();
    expect([made.length, made[0].stopped, mic.isOn]).toEqual([1, true, false]);
  });

  it('is not asked for again after a no, but once more when it was only busy', async () => {
    const { mic, said } = await microphone(() => 48);
    fail = new DOMException('no', 'NotAllowedError');
    mic.start();
    await settle();
    expect([said.at(-1), mic.wanted]).toEqual(['refused', false]);
    fail = new DOMException('in use', 'NotReadableError');
    mic.start();
    await settle();
    expect([said.at(-1), mic.wanted]).toEqual(['busy', true]);
    mic.back();
    await settle();
    expect([said.at(-1), mic.wanted]).toEqual(['busy', false]);
  });
});
