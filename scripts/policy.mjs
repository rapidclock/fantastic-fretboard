// A second lock on every page (a Content-Security-Policy): the browser runs only the site's own scripts and Google's
// sign-in, and they can fetch only from the site and from Google. If a stranger's script ever got in, it wouldn't run.
// GitHub Pages can't send this with a page, so it stands at the top of each one. astro.config.mjs runs it after the build.
// Something new from another address, or another Firebase project, has to be let in here, or the browser stops it.
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const FIREBASE = {
  talk: ['https://identitytoolkit.googleapis.com', 'https://securetoken.googleapis.com', 'https://firestore.googleapis.com'],
  frame: ['https://fantastic-fretboard.firebaseapp.com'],
};
/** What the browser tests use instead. */
const PRETEND = { talk: ['http://127.0.0.1:9099', 'http://127.0.0.1:8080'], frame: ['http://127.0.0.1:9099'] };

const START = '<meta charset="utf-8">';

/**
 * The page with its policy. Scripts that stand in the page itself are let in by their checksum.
 * @param {string} html
 * @param {{ pretend?: boolean }} [options]
 */
export function withPolicy(html, { pretend = false } = {}) {
  const { talk, frame } = pretend ? PRETEND : FIREBASE;
  // the browser counts the end of a line as one sign, also where a computer writes two
  const own = [...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(([, text = '']) => `'sha256-${createHash('sha256').update(text.replace(/\r\n?/g, '\n')).digest('base64')}'`);
  const policy = [
    ["default-src 'self'"],
    ["script-src 'self' https://apis.google.com", ...new Set(own)],
    ["style-src 'self' 'unsafe-inline'"],
    ["img-src 'self' data: https://*.googleusercontent.com"], // people's pictures from Google
    ["font-src 'self' data:"],
    // Google's script counts once in a hundred times that it was used, which takes the first two
    ["connect-src 'self' https://apis.google.com https://www.google.com/images/cleardot.gif", ...talk],
    ['frame-src', ...frame],
    ["object-src 'none'"],
    ["base-uri 'none'"],
    ["form-action 'none'"],
  ];
  // before anything that the browser could load or run
  if (!html.includes(START)) throw new Error(`A page has no ${START}, so its policy has no place`);
  return html.replace(START, () => `${START}<meta http-equiv="content-security-policy" content="${policy.map((p) => p.join(' ')).join('; ')}">`);
}

/** @returns {import('astro').AstroIntegration} */
export default () => ({
  name: 'policy',
  hooks: {
    'astro:build:done': async ({ dir, logger }) => {
      const root = fileURLToPath(dir);
      const pages = (await readdir(root, { recursive: true })).filter((name) => name.endsWith('.html'));
      for (const page of pages) await writeFile(join(root, page), withPolicy(await readFile(join(root, page), 'utf8'), { pretend: !!process.env.PUBLIC_EMULATORS }));
      logger.info(`${pages.length} pages got their policy`);
    },
  },
});
