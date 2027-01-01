// Merges that follow each other closely are tested side by side, so an older version can be ready after a newer one.
// Someone can also start an old run again. Publishing it then would put the site back. So every version carries the
// id of the run that built it, and a version with a lower id than the one online stays unpublished. Ids only go up,
// and a run that is started again keeps its own. GitHub Pages clears its cache when it publishes, so the answer is new.
// Run by .github/workflows/site.yml after the build: node scripts/newer-online.mjs
import { appendFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { get } from './keep-old-files.mjs';

const RUN = 'run.txt';

/**
 * Puts the id of its run into the new version in `dir`, and tells whether what is `online` comes from a later run.
 * Fails when the site doesn't answer, because then nobody knows.
 * @param {string} dir
 * @param {string} online
 * @param {number} run
 * @param {{ wait?: number, fetcher?: (url: string, options?: RequestInit) => Promise<Response> }} [options]
 */
export async function newerOnline(dir, online, run, { fetcher = fetch, wait = 2000 } = {}) {
  await writeFile(`${dir}/${RUN}`, `${run}\n`);
  const there = await get(`${online}/${RUN}`, { fetcher, wait });
  return there !== null && Number(there.toString()) > run;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { default: config } = await import('../astro.config.mjs');
  const { GITHUB_RUN_ID, GITHUB_ENV } = process.env;
  if (await newerOnline('dist', new URL(config.base ?? '', config.site).href.replace(/\/$/, ''), Number(GITHUB_RUN_ID))) {
    console.log('::notice::Not published, because a newer version is online already. It contains the changes of this one.');
    await appendFile(GITHUB_ENV, 'NEWER_ONLINE=yes\n');
  }
}
