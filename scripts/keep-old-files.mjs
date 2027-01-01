// Someone can have a page open while a new version is published, and that page still asks for the scripts and
// fonts it was built with. So a file that is no longer in use stays online for another week.
// Run by .github/workflows/site.yml after the build: node scripts/keep-old-files.mjs
import { readdir, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

/** Every file that is online: null while it is in use, or when it was replaced. */
const LIST = 'files.json';
const WEEK = 7 * 24 * 60 * 60 * 1000;

/** The file, or null if it isn't there. */
export async function get(url, { fetcher, wait }) {
  for (let tries = 1; ; tries++) {
    try {
      const answer = await fetcher(url, { signal: AbortSignal.timeout(20_000) });
      if (answer.status === 404) return null;
      if (!answer.ok) throw new Error(`${url} answered ${answer.status}`);
      return Buffer.from(await answer.arrayBuffer());
    } catch (e) {
      if (tries === 3) throw e;
      await new Promise((done) => setTimeout(done, wait * tries));
    }
  }
}

/**
 * Adds what `online` still has from earlier versions to the new version in `dir`.
 * Returns the names it added, and the ones it couldn't get.
 * @param {string} dir
 * @param {string} online
 * @param {{ now?: number, wait?: number, fetcher?: (url: string, options?: RequestInit) => Promise<Response> }} [options]
 */
export async function keepOldFiles(dir, online, { now = Date.now(), fetcher = fetch, wait = 2000 } = {}) {
  const files = new Map((await readdir(dir)).filter((name) => name !== LIST).map((name) => [name, null]));
  const kept = [];
  const lost = [];
  try {
    const list = await get(`${online}/${LIST}`, { fetcher, wait });
    for (const [name, since] of Object.entries(list ? JSON.parse(list.toString()) : {})) {
      const replaced = since ?? now;
      if (files.has(name) || now - replaced > WEEK || !/^\w[\w.-]*$/.test(name)) continue;
      const file = await get(`${online}/${name}`, { fetcher, wait }).catch(() => null);
      if (!file) {
        lost.push(name);
        continue;
      }
      await writeFile(`${dir}/${name}`, file);
      files.set(name, replaced);
      kept.push(name);
    }
  } finally {
    await writeFile(`${dir}/${LIST}`, JSON.stringify(Object.fromEntries(files), null, 1));
  }
  return { kept, lost };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { default: config } = await import('../astro.config.mjs');
  const online = new URL(`${config.base ?? ''}/_astro`, config.site).href;
  // the new version is complete without them, so it is published whatever happens here
  try {
    const { kept, lost } = await keepOldFiles('dist/_astro', online);
    console.log(`Files kept from earlier versions: ${kept.length}`);
    if (lost.length) console.log(`::warning::These files from earlier versions couldn't be kept: ${lost.join(', ')}`);
  } catch (e) {
    console.log(`::warning::No files from earlier versions were kept: ${e.message}`);
  }
}
