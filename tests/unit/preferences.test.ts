import { describe, expect, it } from 'vitest';
import { mergeChoices, readChoices, writeChoices } from '../../src/lib/account/preferences';

describe('preferences', () => {
  it('come back as they were saved', () => {
    const choices = { a: ['x', 5], b: [2, 6], c: [true, 7] } as Parameters<typeof writeChoices>[0];
    expect(readChoices(writeChoices(choices))).toEqual(choices);
  });
  it('drop what cannot be read', () => {
    for (const text of [null, '', 'nonsense', '[]', '{"v":2,"p":{"a":["x",1]}}', '{"v":1}']) expect(readChoices(text)).toEqual({});
    expect(readChoices('{"v":1,"p":{"a":["x",1],"b":"y","c":[{},1],"d":["z","soon"]}}')).toEqual({ a: ['x', 1] });
  });
  it('keep the newer choice of two devices', () => {
    expect(mergeChoices({ a: ['old', 1], b: ['here', 9] }, { a: ['new', 2], b: ['there', 8], c: [true, 3] })).toEqual({ a: ['new', 2], b: ['here', 9], c: [true, 3] });
  });
});
