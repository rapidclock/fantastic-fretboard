import { describe, expect, it } from 'vitest';
import { fitting, mergeChoices, readChoices, writeChoices } from '../../src/lib/account/preferences';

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
  it('keep the newer choice of two devices', () => {
    expect(mergeChoices({ a: ['old', 1], b: ['here', 9] }, { a: ['new', 2], b: ['there', 8], c: [true, 3] })).toEqual({ a: ['new', 2], b: ['here', 9], c: [true, 3] });
  });
});
