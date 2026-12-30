import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { newerOnline } from '../../scripts/newer-online.mjs';

let dir: string;
beforeEach(async () => (dir = await mkdtemp(join(tmpdir(), 'site-'))));
afterEach(() => rm(dir, { recursive: true }));

const asked: string[] = [];
/** What run 75 is told when the site answers like this. */
const ask = (...answers: (Response | Error)[]) => {
  asked.length = 0;
  const fetcher = async (url: string) => {
    asked.push(url);
    const answer = answers[Math.min(asked.length, answers.length) - 1]!;
    if (answer instanceof Error) throw answer;
    return answer.clone();
  };
  return newerOnline(dir, 'https://example.com/site', 75, { wait: 0, fetcher });
};

describe('a version that is about to be published', () => {
  it('stays unpublished only when a later run is online', async () => {
    expect(await ask(new Response('76\n'))).toBe(true);
    expect(await ask(new Response('100\n'))).toBe(true); // by number, not by letter
    expect(await ask(new Response('74\n'))).toBe(false);
    expect(await ask(new Response('9\n'))).toBe(false);
    expect(await ask(new Response('75\n'))).toBe(false); // the same run, started again
    expect(asked).toEqual(['https://example.com/site/run.txt']);
  });

  it('is published when what is online has no number yet', async () => {
    expect(await ask(new Response('Page not found', { status: 404 }))).toBe(false);
  });

  it('carries the number of its own run', async () => {
    await ask(new Response('74\n'));
    const mine = await readFile(join(dir, 'run.txt'), 'utf8');
    expect(mine).toBe('75\n');
    // and that is what the next one reads
    expect(await newerOnline(dir, 'x', 74, { wait: 0, fetcher: async () => new Response(mine) })).toBe(true);
    expect(await newerOnline(dir, 'x', 76, { wait: 0, fetcher: async () => new Response(mine) })).toBe(false);
  });

  it('asks again when the site does not answer, and gives up rather than guess', async () => {
    const busy = new Response('', { status: 503 });
    expect(await ask(new Error('no connection'), busy, new Response('76\n'))).toBe(true);
    await expect(ask(busy)).rejects.toThrow('answered 503');
    await expect(ask(new Error('no connection'))).rejects.toThrow('no connection');
    expect(asked).toHaveLength(3);
  });
});
