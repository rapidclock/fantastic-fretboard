// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import { sections } from './src/data/pages.ts';

// locked pages and the settings stay out of search engines
const closed = ['/settings/', ...sections.flatMap((s) => s.pages.filter((p) => p.locked).map((p) => `/${s.id}/${p.slug}/`))];

// For a custom domain: set `site` to it, remove `base`, and add public/CNAME. It has to answer before that is merged,
// because scripts/newer-online.mjs asks it what is online before anything is published.
export default defineConfig({
  site: 'https://rapidclock.github.io',
  base: '/fantastic-fretboard',
  trailingSlash: 'always',
  integrations: [sitemap({ filter: (page) => !closed.some((path) => page.endsWith(path)) })],
  // in the page itself: as a separate file they can be missing for a moment while a new version is published
  build: { inlineStylesheets: 'always' },
});
