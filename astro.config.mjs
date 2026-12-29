// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// For a custom domain: set `site` to it, remove `base`, and add public/CNAME.
export default defineConfig({
  site: 'https://rapidclock.github.io',
  base: '/fantastic-fretboard',
  trailingSlash: 'always',
  integrations: [sitemap()],
  build: { inlineStylesheets: 'auto' },
});
