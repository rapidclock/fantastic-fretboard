/** The drop-down lists of the site, closed and open. The one of the voice leading, a grid of keys, is tested in voice-leading.spec.ts. */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { openLocked } from './pretend';

const press = async (page: Page, name: string) => {
  const tab = page.getByRole('tab', { name });
  if (await tab.isVisible()) await tab.click();
};
const pages: [path: string, lists: string[], before?: (page: Page) => Promise<void>][] = [
  ['theory/chord-progressions/', ['Genre', 'Part of the song']],
  ['tools/fretboard-trainer/', ['New spots a day', 'Neck drawn for', 'Sound']],
  ['tools/ear-training/', ['New intervals a day']],
  ['tools/strobe-tuner/', ['Tuning']],
  ['tools/metronome/', ['Upper number', 'Lower number', 'Felt as'], async (page) => {
    await press(page, 'Time');
    await page.getByRole('button', { name: 'Other' }).click();
    await page.getByLabel('Upper number').selectOption('16'); // the longest groups
  }],
  ['tools/metronome/', ['Clicks across the bar', 'Beats in the bar'], async (page) => {
    await press(page, 'Pattern');
    await page.locator('label:has(#kind-poly)').click();
  }],
  ['tools/metronome/', ['Sound'], (page) => press(page, 'Options')],
];

/** Where everything on the page is, apart from what is in a list. */
const places = (page: Page) =>
  page.locator('#inside').evaluate((inside) =>
    [...inside.querySelectorAll('*')].filter((e) => !e.closest('option') && e.checkVisibility()).map((e) => {
      const { x, y, width, height } = e.getBoundingClientRect();
      return `${e.tagName} ${e.id} ${[x, y, width, height].map(Math.round)}`;
    }));
const isOpen = (list: Locator) => list.evaluate((e) => e.matches(':open'));
/** The chosen entry and the edges of the open list. */
const look = (list: Locator) =>
  list.evaluate((e: HTMLSelectElement) => {
    const probe = document.body.appendChild(document.createElement('i'));
    probe.style.cssText = 'color: var(--page); background: var(--ink); border-color: var(--raised)';
    const [chosen, site, box] = [getComputedStyle(e.selectedOptions[0]), getComputedStyle(probe), getComputedStyle(e, '::picker(select)')];
    const sides = [...e.options].map((o) => o.getBoundingClientRect());
    const found = {
      isChosenFilled: chosen.color === site.color && chosen.backgroundColor === site.backgroundColor,
      isRaised: box.backgroundColor === site.borderTopColor,
      isInside: Math.min(...sides.map((r) => r.left)) >= 0 && Math.max(...sides.map((r) => r.right)) <= innerWidth && parseFloat(box.height) <= innerHeight,
    };
    probe.remove();
    return found;
  });

for (const theme of ['light', 'dark'] as const)
  for (const [path, lists, before] of pages)
    test(`${lists.join(', ')} of ${path} in ${theme}: opens in the look of the site, and nothing moves`, async ({ page, isMobile }) => {
      test.slow();
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      await openLocked(page, path);
      await page.evaluate(() => document.fonts.ready);
      await before?.(page);
      for (const name of lists) {
        const list = page.getByRole('combobox', { name });
        for (const width of isMobile ? [412, 375, 320] : [1280]) {
          await page.setViewportSize({ width, height: 720 });
          await list.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
          await expect.poll(async () => { const a = await places(page); await page.waitForTimeout(100); return (await places(page)).join() === a.join(); }).toBe(true);
          const still = await places(page);
          await (isMobile ? list.tap() : list.click());
          await expect.poll(() => isOpen(list)).toBe(true);
          expect(await look(list), `${name} at ${width}`).toEqual({ isChosenFilled: true, isRaised: true, isInside: true });
          expect(await places(page), `${name} at ${width}`).toEqual(still);
          await page.keyboard.press('Escape');
          await expect.poll(() => isOpen(list)).toBe(false);
          // the box is as wide for every entry, and each one fits
          const sizes = await list.evaluate((e: HTMLSelectElement) => {
            const { value } = e;
            const look = getComputedStyle(e);
            const copy = document.body.appendChild(document.createElement('span'));
            Object.assign(copy.style, { position: 'absolute', whiteSpace: 'nowrap', font: look.font, letterSpacing: look.letterSpacing });
            const widths = new Set<number>();
            const cut: string[] = [];
            for (const o of e.options) {
              e.value = o.value;
              widths.add(e.getBoundingClientRect().width);
              copy.textContent = o.textContent;
              if (copy.getBoundingClientRect().width > e.clientWidth - parseFloat(look.paddingLeft) - parseFloat(look.paddingRight)) cut.push(o.textContent);
            }
            copy.remove();
            e.value = value;
            return { widths: widths.size, cut };
          });
          expect(sizes, `${name} at ${width}`).toEqual({ widths: 1, cut: [] });
        }
      }
    });

test('an open list keeps its keys from the metronome, and an entry can be chosen with them or with a press', async ({ page, isMobile }) => {
  await openLocked(page, 'tools/metronome/');
  await press(page, 'Options');
  const list = page.getByRole('combobox', { name: 'Sound' });
  const entry = (name: string) => list.locator('option', { hasText: new RegExp(`^${name}$`) });
  const tempo = await page.locator('#bpm').inputValue();
  await list.focus();
  await page.keyboard.press('Space');
  await expect(entry('Woodblock')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(entry('Click')).toBeFocused();
  await expect(entry('Click')).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('t');
  await page.keyboard.press('Space');
  await expect(list).toHaveValue('click');
  await expect.poll(() => isOpen(list)).toBe(false);
  await (isMobile ? list.tap() : list.click());
  await (isMobile ? entry('Beep').tap() : entry('Beep').click());
  await expect(list).toHaveValue('beep');
  await expect.poll(() => isOpen(list)).toBe(false);
  await expect(page.locator('#bpm')).toHaveValue(tempo);
  await expect(page.locator('#start')).toHaveText(/^Start/); // and not Stop
});
