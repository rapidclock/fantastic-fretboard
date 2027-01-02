import { describe, expect, it } from 'vitest';
import { fitting, hasRoom, mergeChoices, readChoices, writeChoices, type Choice } from '../../src/lib/account/preferences';
import { toText, usual } from '../../src/lib/metronome/pattern';
import { SavedRhythms } from '../../src/lib/metronome/saved';

describe('preferences', () => {
  it('come back as they were saved', () => {
    const choices = { a: ['x', 5], b: [2, 6], c: [true, 7] } as Parameters<typeof writeChoices>[0];
    expect(readChoices(writeChoices(choices))).toEqual(choices);
  });
  it('drop what cannot be read', () => {
    for (const text of [null, '', 'nonsense', '[]', '{"v":2,"p":{"a":["x",1]}}', '{"v":1}']) expect(readChoices(text)).toEqual({});
    expect(readChoices('{"v":1,"p":{"a":["x",1],"b":"y","c":[{},1],"d":["z","soon"]}}')).toEqual({ a: ['x', 1] });
  });
  it('leave out the oldest favorite shapes when there are too many', () => {
    const many = { 'chords.labels': ['notes', 1], ...Object.fromEntries(Array.from({ length: 300 }, (_, i) => [`shape.maj.0/${i}`, ['maj/7:3.3.2.0.1.0', 1_800_000_000_000 + i]])) } as Parameters<typeof writeChoices>[0];
    const kept = fitting(many);
    expect(writeChoices(kept).length).toBeLessThanOrEqual(9000);
    expect(Object.keys(kept).length).toBeGreaterThan(150);
    expect(kept['chords.labels']).toEqual(['notes', 1]);
    expect(kept['shape.maj.0/299']).toBeDefined();
    expect(kept['shape.maj.0/0']).toBeUndefined();
    expect(fitting(kept)).toEqual(kept);
  });
  it('give up small choices before anything that someone saved, and favorite shapes before those', () => {
    const at = 1_800_000_000_000;
    const all = {
      'jam.saved.a': ['G 4/4 80 rock 1 1.5 Evening', at], 'metronome.saved.Solo': ['x'.repeat(60), at + 1],
      'map.dots': ['both', at + 2], 'shape.maj.0': ['maj:E1', at + 3], 'jam.written': ['x'.repeat(200), at + 4], 'jam.saved.b': ['', at + 5],
    } as Parameters<typeof writeChoices>[0];
    const without = (...keys: string[]) => Object.fromEntries(Object.entries(all).filter(([key]) => !keys.includes(key)));
    const order = ['jam.written', 'jam.saved.b', 'shape.maj.0', 'map.dots', 'jam.saved.a'];
    order.forEach((_, n) => {
      const gone = order.slice(0, n + 1);
      expect(Object.keys(fitting(all, writeChoices(without(...gone)).length)).sort(), gone.join()).toEqual(Object.keys(without(...gone)).sort());
    });
  });
  it('have room for what someone saves as long as nothing else has to go', () => {
    const at = 1_800_000_000_000;
    const big = (length: number) => ({ 'jam.now': ['x'.repeat(length), at] }) as Parameters<typeof writeChoices>[0];
    expect(hasRoom(big(7000), 'jam.saved.a', 'G 4/4 80 rock 1 1.5 Evening')).toBe(true);
    expect(hasRoom(big(7950), 'jam.saved.a', 'G 4/4 80 rock 1 1.5 Evening')).toBe(false);
    // in the place of a longer one
    expect(hasRoom({ ...big(7000), 'jam.saved.a': ['x'.repeat(900), at] }, 'jam.saved.a', 'x'.repeat(800))).toBe(true);
    // what nobody would miss makes room, but never a favorite shape
    expect(hasRoom({ ...big(7000), 'jam.written': ['x'.repeat(900), at], 'jam.saved.b': ['', at], 'shape.m.3': ['', at] }, 'jam.saved.a', 'x'.repeat(900))).toBe(true);
    expect(hasRoom({ ...big(7000), 'shape.maj': ['x'.repeat(900), at] }, 'jam.saved.a', 'x')).toBe(false);
  });
  it('keep the newer choice of two devices', () => {
    expect(mergeChoices({ a: ['old', 1], b: ['here', 9] }, { a: ['new', 2], b: ['there', 8], c: [true, 3] })).toEqual({ a: ['new', 2], b: ['here', 9], c: [true, 3] });
  });
});

describe('saved rhythms', () => {
  // a time like the real ones, because they take room, too
  let now = 1_800_000_000_000;
  /** What one device holds, as `Preferences` keeps it. */
  function device(from: Parameters<typeof writeChoices>[0] = {}) {
    let choices = { ...from };
    const saved = new SavedRhythms({
      get: <T extends Choice>(key: string, otherwise: T) => (choices[key]?.[0] as T | undefined) ?? otherwise,
      set: (key, value) => void (choices = { ...choices, [key]: [value, ++now] }),
      under: (prefix) => Object.entries(choices).filter(([key]) => key.startsWith(prefix)).sort(([, [, a]], [, [, b]]) => b - a).map(([key, [value]]) => [key.slice(prefix.length), value]),
      hasRoom: (key, value) => hasRoom(choices, key, value),
    });
    return {
      saved,
      names: () => saved.all().map(([name]) => name),
      choices: () => choices,
      /** Both go through the account. */
      meet(other: { choices(): typeof choices; take(all: typeof choices): void }) {
        choices = fitting(mergeChoices(other.choices(), choices));
        other.take(choices);
      },
      take: (all: typeof choices) => void (choices = { ...all }),
    };
  }
  const text = (bpm: number) => toText({ ...usual(), bpm });

  it('keep what two devices save and delete at the same time', () => {
    const [a, b] = [device(), device()];
    a.saved.add('Warm up', text(60));
    a.saved.add('Solo', text(140));
    a.meet(b);
    a.saved.add('Here', text(80));
    b.saved.add('There', text(90));
    b.saved.drop('Solo');
    b.meet(a);
    expect(a.names().sort()).toEqual(['Here', 'There', 'Warm up']);
    expect(b.names()).toEqual(a.names());
    // a name that was used before, and one that is replaced
    a.saved.add('Solo', text(150));
    b.saved.add('Here', text(85));
    a.meet(b);
    expect(Object.fromEntries(a.saved.all())).toMatchObject({ Solo: text(150), Here: text(85) });
    expect(a.names()).toHaveLength(4);
    expect(a.names()[0]).toBe('Here'); // the newest first
  });
  it('take over the list of before, from which one can be deleted or replaced', () => {
    const list = [['Old', text(70)], ['Older', text(72)], ['Oldest', text(74)]];
    const [a, b] = [device({ 'metronome.saved': [JSON.stringify(list), 1] }), device({ 'metronome.saved': [JSON.stringify(list), 1] })];
    expect(a.saved.all()).toEqual(list);
    a.saved.drop('Older');
    b.saved.add('Old', text(99));
    b.meet(a);
    expect(Object.fromEntries(a.saved.all())).toEqual({ Old: text(99), Oldest: text(74) });
  });
  it('lose nothing that a page from before saves in the list meanwhile', () => {
    const list = (...names: string[]) => JSON.stringify(names.map((name, i) => [name, text(70 + i)]));
    const [mac, phone] = [device({ 'metronome.saved': [list('A', 'B'), ++now] }), device()];
    phone.take({ 'metronome.saved': [list('X', 'A', 'B'), ++now] });
    mac.saved.drop('A');
    mac.saved.add('B', text(99));
    mac.meet(phone);
    expect(mac.names()).toEqual(['B', 'X']);
    // and what is deleted stays so, however many others are deleted after it
    for (let i = 0; i < 300; i++) mac.saved.drop(`Gone ${i}`);
    expect(device(fitting(mac.choices())).names()).toEqual(['B', 'X']);
  });
  it('say so when there is no room, and lose no saved one to the marks of deleted ones', () => {
    const a = device();
    let count = 0;
    while (a.saved.add(`${count}`.padEnd(40, 'x'), text(100 + (count % 300)))) count++;
    expect(count).toBeGreaterThan(20);
    expect(a.names()).toHaveLength(count);
    for (const name of a.names().slice(0, 5)) a.saved.drop(name);
    expect(a.saved.add('One more', text(60))).toBe(true);
    for (let i = 0; i < 300; i++) {
      a.saved.add(`Gone ${i}`, text(60));
      a.saved.drop(`Gone ${i}`);
    }
    const kept = fitting(a.choices());
    expect(writeChoices(kept).length).toBeLessThanOrEqual(9000);
    expect(device(kept).names()).toEqual(a.names());
  });
});
