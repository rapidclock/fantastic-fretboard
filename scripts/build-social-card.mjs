// Draws public/social-card.png, the picture shown when someone shares a link, from the home page itself.
// Run `npm run build && npx astro preview`, then: node scripts/build-social-card.mjs
import { chromium } from '@playwright/test';

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, colorScheme: 'dark' });
await page.goto(process.argv[2] ?? 'http://localhost:4321/fantastic-fretboard/');
await page.addStyleTag({ content: 'header nav, header fieldset, .hero .btn { display: none !important }' });
await page.waitForTimeout(400);
await page.screenshot({ path: 'public/social-card.png' });
await browser.close();
