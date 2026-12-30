import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../../src/styles/global.css', import.meta.url), 'utf8');
/** The color with this name, by day and by night. */
function color(name: string): { day: string; night: string } {
  const value = new RegExp(`--${name}: ([^;]+);`).exec(css)![1];
  const [, day, night] = /^light-dark\((\S+), (\S+)\)$/.exec(value) ?? [, value, value];
  return { day: day!, night: night! };
}
const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
/** WCAG 2.2, relative luminance and contrast ratio */
const luminance = (hex: string) => {
  const [r, g, b] = channels(hex).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
};
const hue = (hex: string) => {
  const [r, g, b] = channels(hex);
  return (Math.atan2(Math.sqrt(3) * (g - b), 2 * r - g - b) * 180) / Math.PI;
};

describe('the color of Play and of what is chosen', () => {
  for (const theme of ['day', 'night'] as const) {
    const the = (name: string) => color(name)[theme];
    it(`can be read by ${theme}`, () => {
      expect(contrast(the('on-accent'), the('accent'))).toBeGreaterThanOrEqual(4.5);
      for (const under of ['page', 'page-2', 'raised']) expect(contrast(the('accent-line'), the(under)), under).toBeGreaterThanOrEqual(4.5);
      for (const under of ['wood-1', 'wood-2', 'wood-3']) expect(contrast(the('accent-line'), the(under)), under).toBeGreaterThanOrEqual(3);
    });
    it(`is not the red of the root by ${theme}`, () => {
      expect(Math.abs(hue(the('root')))).toBeLessThan(10);
      for (const name of ['accent', 'accent-line']) expect(hue(the(name)), name).toBeGreaterThan(30);
    });
  }
  it('has an edge that stands out by day', () => {
    for (const under of ['page', 'page-2', 'raised', 'wood-1', 'wood-2', 'wood-3', 'head', 'accent']) expect(contrast(color('accent-edge').day, color(under).day), under).toBeGreaterThanOrEqual(3);
  });
});
