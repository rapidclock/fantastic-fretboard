// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import policy from './scripts/policy.mjs';
import { sections } from './src/data/pages.ts';

// locked pages and the settings stay out of search engines
const closed = ['/settings/', ...sections.flatMap((s) => s.pages.filter((p) => p.locked).map((p) => `/${s.id}/${p.slug}/`))];

/** @param {any} node @returns {boolean} */
const isForMouse = (node) => !!node && ((node.type === 'atrule' && /hover/.test(node.params)) || isForMouse(node.parent));
/**
 * A phone keeps the looks of a mouse over what was pressed last, as if that were switched off or chosen. So every rule
 * with :hover only counts where there is a mouse. A rule that also holds without one, as in `:is(:hover, .lit)`, is split.
 */
const hoverNeedsMouse = {
  postcssPlugin: 'hover-needs-mouse',
  /** @param {import('postcss').Rule} rule @param {import('postcss').Helpers} helpers */
  Rule(rule, { AtRule }) {
    if (!rule.selector.includes(':hover') || isForMouse(rule.parent)) return;
    const rest = rule.selectors.map((s) => s.replace(/:hover, |, :hover/, '')).filter((s) => !s.includes(':hover'));
    const mouse = new AtRule({ name: 'media', params: '(hover: hover)', source: rule.source });
    mouse.append(rule.clone({ selectors: rule.selectors.filter((s) => s.includes(':hover')) }));
    rule.after(mouse);
    if (rest.length) rule.selectors = rest;
    else rule.remove();
  },
};

// For a custom domain: set `site` to it, remove `base`, and add public/CNAME. It has to answer before that is merged,
// because scripts/newer-online.mjs asks it what is online before anything is published.
export default defineConfig({
  site: 'https://rapidclock.github.io',
  base: '/fantastic-fretboard',
  trailingSlash: 'always',
  // the policy comes last, because it holds checksums of what is in the pages
  integrations: [sitemap({ filter: (page) => !closed.some((path) => page.endsWith(path)) }), policy()],
  // in the page itself: as a separate file they can be missing for a moment while a new version is published
  build: { inlineStylesheets: 'always' },
  // Safari before 17.5 doesn't know light-dark(), and drew every neck as a black box: this writes each such color in a way that it knows, too
  vite: { css: { postcss: { plugins: [hoverNeedsMouse] } }, build: { cssTarget: ['chrome111', 'edge111', 'firefox114', 'safari15.4', 'ios15.4'] } },
});
