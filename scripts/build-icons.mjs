// Draws public/favicon.ico and public/apple-touch-icon.png from public/icon.svg, for browsers that don't take an SVG icon.
// Run: node scripts/build-icons.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const icon = readFileSync('public/icon.svg', 'utf8');
// at 16 pixels the lines are redrawn to land on whole pixels
const tiny = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" rx="3.5" fill="#0b2623"/><path d="M0 4.5h16M0 8.5h16M0 12.5h16" stroke="#dcb277"/><path d="M4.5 2v13" stroke="#e8f3ec"/><circle cx="10.5" cy="8.5" r="3.5" fill="#ffb84a"/></svg>';

const browser = await chromium.launch();
const page = await browser.newPage();
const png = async (svg, size) => {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
  return page.screenshot({ omitBackground: true });
};

// an .ico file is a short table of sizes, followed by the pictures
const sizes = [16, 32, 48];
const pictures = [];
for (const size of sizes) pictures.push(await png(size === 16 ? tiny : icon, size));
const table = Buffer.alloc(6 + 16 * sizes.length);
table.writeUInt16LE(1, 2);
table.writeUInt16LE(sizes.length, 4);
let at = table.length;
sizes.forEach((size, i) => {
  const row = 6 + 16 * i;
  table.writeUInt8(size, row);
  table.writeUInt8(size, row + 1);
  table.writeUInt16LE(1, row + 4);
  table.writeUInt16LE(32, row + 6);
  table.writeUInt32LE(pictures[i].length, row + 8);
  table.writeUInt32LE(at, row + 12);
  at += pictures[i].length;
});
writeFileSync('public/favicon.ico', Buffer.concat([table, ...pictures]));
// Apple rounds the corners itself, so this one fills the square
writeFileSync('public/apple-touch-icon.png', await png(icon.replace(' rx="7"', ''), 180));
await browser.close();
