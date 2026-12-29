// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import { sections } from './src/data/pages.ts';

// locked pages stay out of search engines
const locked = sections.flatMap((s) => s.pages.filter((p) => p.locked).map((p) => `/${s.id}/${p.slug}/`));

// For a custom domain: set `site` to it, remove `base`, and add public/CNAME.
export default defineConfig({
  site: 'https://rapidclock.github.io',
  base: '/fantastic-fretboard',
  trailingSlash: 'always',
  integrations: [sitemap({ filter: (page) => !locked.some((path) => page.endsWith(path)) })],
  build: { inlineStylesheets: 'auto' },
});
