import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { keepOldFiles } from '../../scripts/keep-old-files.mjs';

const DAY = 24 * 60 * 60 * 1000;
const SITE = 'https://example.com/_astro';

let dirs: string[];
beforeEach(() => (dirs = []));
afterEach(() => Promise.all(dirs.map((dir) => rm(dir, { recursive: true }))));

/** A freshly built version with these files, each holding its own name. */
async function build(...names: string[]): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'site-'));
  dirs.push(dir);
  for (const name of names) await writeFile(join(dir, name), name);
  return dir;
}
/** What is online after `dir` was published. */
const online = (dir: string) => async (url: string) => {
  const file = await readFile(join(dir, url.slice(SITE.length + 1))).catch(() => null);
  return file ? new Response(file) : new Response('Page not found', { status: 404 });
};
const publish = async (dir: string, before: string | null, now = 0) =>
  (await keepOldFiles(dir, SITE, { now, wait: 0, fetcher: before ? online(before) : async () => new Response('', { status: 404 }) })).kept.sort();
const listOf = async (dir: string) => JSON.parse(await readFile(join(dir, 'files.json'), 'utf8'));

describe('files from earlier versions', () => {
  it('starts a list when there is none yet', async () => {
    const first = await build('page.1.js', 'font.woff2');
    expect(await publish(first, null)).toEqual([]);
    expect(await listOf(first)).toEqual({ 'page.1.js': null, 'font.woff2': null });
  });

  it('stay for a week after they were replaced, however old they are', async () => {
    const first = await build('page.1.js', 'font.woff2');
    await publish(first, null);
    const second = await build('page.2.js', 'font.woff2');
    expect(await publish(second, first, 100 * DAY)).toEqual(['page.1.js']);
    expect(await readFile(join(second, 'page.1.js'), 'utf8')).toBe('page.1.js');
    expect(await listOf(second)).toEqual({ 'page.2.js': null, 'font.woff2': null, 'page.1.js': 100 * DAY });

    const third = await build('page.3.js');
    expect(await publish(third, second, 106 * DAY)).toEqual(['font.woff2', 'page.1.js', 'page.2.js']);
    const fourth = await build('page.4.js');
    expect(await publish(fourth, third, 108 * DAY)).toEqual(['font.woff2', 'page.2.js', 'page.3.js']);
    expect((await readdir(fourth)).sort()).toEqual(['files.json', 'font.woff2', 'page.2.js', 'page.3.js', 'page.4.js']);
  });

  it('are in use again when a version brings them back', async () => {
    const first = await build('page.1.js');
    await publish(first, null);
    const second = await build('page.2.js');
    await publish(second, first, DAY);
    const third = await build('page.1.js');
    expect(await publish(third, second, 2 * DAY)).toEqual(['page.2.js']);
    expect(await listOf(third)).toEqual({ 'page.1.js': null, 'page.2.js': 2 * DAY });
  });

  it('are left out when they are gone, and never asked for when their name points elsewhere', async () => {
    const first = await build('page.1.js');
    await writeFile(join(first, 'files.json'), JSON.stringify({ 'gone.js': null, '../index.html': null, '..': null, 'page.1.js': null }));
    const second = await build('page.2.js');
    const asked: string[] = [];
    const fetcher = (url: string) => (asked.push(url.slice(SITE.length + 1)), online(first)(url));
    expect(await keepOldFiles(second, SITE, { now: 0, wait: 0, fetcher })).toEqual({ kept: ['page.1.js'], lost: ['gone.js'] });
    expect(asked).toEqual(['files.json', 'gone.js', 'page.1.js']);
    expect(await listOf(second)).toEqual({ 'page.2.js': null, 'page.1.js': 0 });
  });

  it('are asked for three times each, and one that fails does not cost the others', async () => {
    const first = await build('page.1.js', 'bad.js', 'font.woff2');
    await publish(first, null);
    const second = await build('page.2.js');
    let bad = 0;
    const fetcher = async (url: string) => (url.endsWith('bad.js') ? (bad++, new Response('', { status: 503 })) : online(first)(url));
    const { kept, lost } = await keepOldFiles(second, SITE, { now: 0, wait: 0, fetcher });
    expect([kept.sort(), lost, bad]).toEqual([['font.woff2', 'page.1.js'], ['bad.js'], 3]);
  });

  it('leave a version with its own list when the site does not answer', async () => {
    const dir = await build('page.1.js');
    await expect(keepOldFiles(dir, SITE, { wait: 0, fetcher: async () => new Response('', { status: 503 }) })).rejects.toThrow('answered 503');
    expect(await listOf(dir)).toEqual({ 'page.1.js': null });
  });
});
