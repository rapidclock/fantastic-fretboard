import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { inside, onlineChoices, openLocked, signInAs } from './pretend';

const PATH = 'tools/metronome/';
const open = (page: Page) => openLocked(page, PATH);
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const bpm = (page: Page) => page.getByRole('textbox', { name: 'Beats a minute' });
const start = (page: Page) => page.locator('#start');
const passed = (page: Page) => page.locator('#passed');
const sign = (page: Page, name: string) => page.locator(`[data-sign="${name}"]`).click();
const kind = (page: Page, name: string) => page.getByRole('radio', { name, exact: true }).check({ force: true });
/** Waits until this bar or a later one plays. A slow computer may never show a certain bar. */
const reach = (page: Page, bar: number) => expect.poll(async () => Number((await passed(page).innerText()).match(/Bar (\d+)/)?.[1] ?? 0)).toBeGreaterThanOrEqual(bar);
/** The clicks of the bar: which string, for every step, a dash for none. */
const steps = (page: Page) =>
  page.locator('.mt-press').evaluateAll((all) => {
    const by = new Map<string, string>();
    for (const e of all as SVGElement[]) {
      const key = `${e.dataset.b!.padStart(2, '0')} ${e.dataset.i}`;
      by.set(key, (by.get(key) ?? '') + (e.getAttribute('aria-pressed') === 'true' ? e.dataset.l : ''));
    }
    return [...by.keys()].sort().map((key) => by.get(key) || '-').join(' ');
  });

test.use({ contextOptions: { reducedMotion: 'reduce' } });
let problems: string[];
test.beforeEach(({ page }) => {
  problems = [];
  page.on('pageerror', (e) => problems.push(String(e)));
});
test.afterEach(() => expect(problems).toEqual([]));

/** Keeps every sample that reaches the speakers, with the number of the sample, so that a slow computer changes nothing. */
async function listen(page: Page) {
  await page.addInitScript(() => {
    const ear = `registerProcessor('ear', class extends AudioWorkletProcessor { process([input]) { if (input[0]) this.port.postMessage([currentFrame, input[0].slice()]); return true; } })`;
    const heard: [number, Float32Array][] = [];
    const connect = AudioNode.prototype.connect as (this: AudioNode, to: AudioNode) => AudioNode;
    AudioNode.prototype.connect = function (this: AudioNode, to: AudioNode) {
      if (to instanceof AudioDestinationNode) {
        const { context } = this;
        void context.audioWorklet.addModule(URL.createObjectURL(new Blob([ear], { type: 'text/javascript' }))).then(() => {
          const node = new AudioWorkletNode(context, 'ear', { numberOfOutputs: 0 });
          node.port.onmessage = ({ data }) => heard.push(data);
          connect.call(this, node);
          Object.assign(window, { heard, rate: context.sampleRate });
        });
      }
      return connect.call(this, to);
    } as typeof AudioNode.prototype.connect;
  });
}
type Ears = { heard?: [number, Float32Array][]; rate: number };
/** The sample on which each click starts. The "Click" sound jumps at its first sample. */
const clicks = (page: Page, apart: number) =>
  page.evaluate((least) => {
    const { heard = [], rate } = window as unknown as Ears;
    const found: number[] = [];
    let before = 0;
    let last = -Infinity;
    for (const [frame, block] of heard)
      for (let i = 0; i < block.length; i++) {
        if (Math.abs(block[i] - before) > 0.03 && frame + i - last > least * rate) found.push((last = frame + i));
        before = block[i];
      }
    return { found, rate };
  }, apart);

test('puts every click on its exact sample at 500 beats a minute, with a busy page and while the pattern changes', async ({ page }) => {
  await listen(page);
  await open(page);
  await page.getByLabel('Sound').selectOption('Click');
  await page.waitForFunction(() => 'heard' in window);
  await bpm(page).fill('500');
  await button(page, 'Sixteenths').click();
  await start(page).click();
  await expect.poll(async () => (await clicks(page, 0.022)).found.length).toBeGreaterThan(20);
  await page.evaluate(() => {
    for (const end = performance.now() + 700; performance.now() < end; );
  });
  const many = (await clicks(page, 0.022)).found.length;
  await expect.poll(async () => (await clicks(page, 0.022)).found.length).toBeGreaterThan(many + 60);
  await button(page, 'Eighths').click();
  const more = (await clicks(page, 0.022)).found.length;
  await expect.poll(async () => (await clicks(page, 0.022)).found.length).toBeGreaterThan(more + 40);
  await start(page).click();
  const { found, rate } = await clicks(page, 0.022);
  const sixteenth = (rate * 60) / 500 / 4;
  // the first may be the one that choosing the sound played
  const from = found[1];
  const off = found.slice(1).map((at) => {
    const place = (at - from) / sixteenth;
    return Math.abs(place - Math.round(place)) * sixteenth;
  });
  expect(Math.max(...off)).toBeLessThanOrEqual(1);
  const gaps = found.slice(2).map((at, i) => Math.round((at - found[i + 1]) / sixteenth));
  expect(gaps.join('')).toMatch(/^1{80,}2{20,}$/); // none missing, none twice
});

test('starts and stops with the button and the space bar, and shows the beat', async ({ page, isMobile }) => {
  await open(page);
  await expect(bpm(page)).toHaveValue('120');
  await bpm(page).fill('400');
  await start(page).click();
  await expect(start(page)).toHaveText(/Stop/);
  await expect(page.locator('.mt-count.is-now')).toHaveCount(1);
  await reach(page, 3);
  await start(page).click();
  await expect(start(page)).toHaveText(/Start/);
  await expect(passed(page)).toBeEmpty();
  await expect(page.locator('.is-now')).toHaveCount(0);
  if (isMobile) return;
  await page.keyboard.press(' ');
  await reach(page, 2);
  // after pressing something else with the mouse it still stops the clicks
  await button(page, 'Triplets').click();
  await page.keyboard.press(' ');
  await expect(start(page)).toHaveText(/Start/);
  await expect(button(page, 'Triplets')).toHaveAttribute('aria-pressed', 'true');
  // but for someone on the keyboard it presses what has the focus
  await page.keyboard.press('Tab');
  await page.keyboard.press(' ');
  await expect(button(page, 'Sixteenths')).toHaveAttribute('aria-pressed', 'true');
  await expect(start(page)).toHaveText(/Start/);
});

test('sets any tempo from 10 to 500, and names it', async ({ page, isMobile }) => {
  await open(page);
  const name = page.locator('#tempo-name');
  const slider = page.getByRole('slider', { name: 'Tempo' });
  await expect(name).toHaveText('Allegro');
  await button(page, '½× half the tempo').click();
  await expect(bpm(page)).toHaveValue('60');
  await expect(name).toHaveText('Larghetto');
  // on the keyboard, because a slow computer could hold the mouse down for long enough to repeat
  await button(page, 'One beat slower').press('Enter');
  await expect(bpm(page)).toHaveValue('59');
  await button(page, 'One beat faster').press('Enter');
  await button(page, '2× twice the tempo').click();
  await expect(bpm(page)).toHaveValue('120');
  await bpm(page).fill('500');
  await expect(slider).toHaveAttribute('aria-valuetext', '500 beats a minute');
  await expect(button(page, '2× twice the tempo')).toBeDisabled();
  await button(page, 'One beat faster').press('Enter');
  await expect(bpm(page)).toHaveValue('500');
  for (const typed of ['7', '900', '']) {
    await bpm(page).fill(typed);
    await bpm(page).press('Enter');
    await expect(bpm(page)).toHaveValue('500');
  }
  await bpm(page).fill('10');
  await expect(name).toBeEmpty(); // slower than the scale the names are from
  await expect(button(page, '½× half the tempo')).toBeDisabled();
  await slider.press('ArrowRight');
  await expect(bpm(page)).toHaveValue('11');
  await slider.press('PageUp');
  await expect(bpm(page)).toHaveValue('21');
  await slider.fill('500'); // the middle: as far from 10 as from 500
  await expect(bpm(page)).toHaveValue('71');
  if (isMobile) return;
  await page.getByRole('heading', { level: 1 }).click();
  await page.keyboard.press('ArrowUp');
  await expect(bpm(page)).toHaveValue('72');
  await start(page).click();
  await page.keyboard.press('ArrowDown');
  await expect(bpm(page)).toHaveValue('71');
  await start(page).click();
});

test('takes a tempo from tapping', async ({ page }) => {
  await open(page);
  // the time that each tap carries counts, not when the test gets around to it
  await page.evaluate(() => {
    for (let i = 0; i < 5; i++) {
      const tap = new PointerEvent('pointerdown', { bubbles: true });
      Object.defineProperty(tap, 'timeStamp', { value: 1000 + i * 400 });
      document.getElementById('tap')!.dispatchEvent(tap);
    }
  });
  await expect(bpm(page)).toHaveValue('150');
});

test('goes on for as long as a button is held', async ({ page }) => {
  await open(page);
  const plus = button(page, 'One beat faster');
  await plus.dispatchEvent('pointerdown', { button: 0 });
  await expect.poll(async () => Number(await bpm(page).inputValue())).toBeGreaterThan(125);
  await plus.dispatchEvent('pointerup');
  const now = await bpm(page).inputValue();
  await plus.dispatchEvent('click', { detail: 1 }); // the end of the same press
  await expect(bpm(page)).toHaveValue(now);
});

test('has time signatures with their beats, and any other up to 16', async ({ page }) => {
  await open(page);
  expect(await steps(page)).toBe('0 1 1 1');
  await expect(page.locator('#counted')).toHaveText('One beat is a quarter note');
  await sign(page, '6/8');
  expect(await steps(page)).toBe('0 2 2 1 2 2');
  await expect(page.locator('.mt-count')).toHaveText(['1', '2', '3', '4', '5', '6']);
  await expect(page.getByRole('radio', { name: 'Count dotted quarter notes' })).toBeChecked();
  await page.getByRole('radio', { name: 'Count eighth notes' }).check({ force: true });
  await expect(bpm(page)).toHaveValue('360'); // the same speed
  await expect(page.locator('#tempo-name')).toHaveText('Allegro'); // and the same name
  await bpm(page).fill('100');
  await page.getByRole('radio', { name: 'Count dotted quarter notes' }).check({ force: true });
  await expect(bpm(page)).toHaveValue('33');
  await page.getByRole('radio', { name: 'Count eighth notes' }).check({ force: true });
  await expect(bpm(page)).toHaveValue('100');
  await page.getByRole('radio', { name: 'Count dotted quarter notes' }).check({ force: true });
  await bpm(page).fill('200');
  await expect(page.getByRole('radio', { name: 'Count eighth notes' })).toBeDisabled(); // it would be 600

  await sign(page, '7/8');
  expect(await steps(page)).toBe('0 2 1 2 1 2 2');
  await page.getByLabel('Felt as').selectOption('3 + 2 + 2');
  expect(await steps(page)).toBe('0 2 2 1 2 1 2');

  await button(page, 'Other').click();
  await page.getByLabel('Beats in a bar').selectOption('11');
  await page.getByLabel('Note that is counted').selectOption('4');
  await expect(page.locator('#other')).toHaveText(/11\s*4/);
  expect(await steps(page)).toBe('0 1 1 1 1 1 1 1 1 1 1');
  await page.getByLabel('Felt as').selectOption('3 + 3 + 3 + 2');
  expect(await steps(page)).toBe('0 2 2 1 2 2 1 2 2 1 2'); // only the first is loud
  await sign(page, '4/4');
  await expect(page.getByLabel('Beats in a bar')).toBeHidden();
});

test('plays figures, grooves, claves and polyrhythms, one after the other without stopping', async ({ page }) => {
  await open(page);
  await bpm(page).fill('300');
  await start(page).click();
  await button(page, 'Gallop').click();
  expect(await steps(page)).toBe('0 - 2 2 1 - 2 2 1 - 2 2 1 - 2 2');
  await expect(page.getByLabel('Sound')).toBeVisible();

  await kind(page, 'Drums');
  await expect(page.locator('.mt-lane')).toHaveText(['Kick', 'Snare', 'Hi-hat']);
  expect(await steps(page)).toBe('02 2 12 2 02 2 12 2');
  await expect(page.getByLabel('Sound')).toBeHidden();
  await button(page, 'Blues in 12/8').click();
  await expect(page.locator('[data-sign="12/8"]')).toHaveAttribute('aria-pressed', 'true');

  await kind(page, 'Clave');
  expect(await steps(page)).toBe('01 - 0 1 0 - 01 - 0 - 01 - 01 - 0 -');

  await kind(page, 'Polyrhythm');
  await button(page, '4:3').click();
  await expect(page.locator('.mt-dot')).toHaveCount(7);
  await page.getByLabel('Clicks across the bar').selectOption('7');
  await expect(page.locator('.mt-dot')).toHaveCount(10);
  await expect(passed(page)).toContainText(/Bar \d+/);
  await expect(start(page)).toHaveText(/Stop/);

  await kind(page, 'Clicks');
  await expect(button(page, 'Gallop')).toHaveAttribute('aria-pressed', 'true'); // as it was left
  await start(page).click();
});

test('changes single steps, also from the keyboard', async ({ page, isMobile }) => {
  await open(page);
  await button(page, '2, Loud').click();
  expect(await steps(page)).toBe('0 0 1 1');
  await expect(button(page, 'Quarters')).toHaveAttribute('aria-pressed', 'false');
  await button(page, '3, Medium').click();
  expect(await steps(page)).toBe('0 0 - 1');
  await button(page, 'Quarters').click();
  expect(await steps(page)).toBe('0 1 1 1');
  if (isMobile) return;
  await button(page, '1, Loud').focus();
  for (const key of ['ArrowRight', 'ArrowUp', 'ArrowUp', 'Enter']) await page.keyboard.press(key);
  expect(await steps(page)).toBe('0 2 1 1');
  await expect(button(page, '2, Soft')).toBeFocused(); // still there after the bar was drawn again
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press(' ');
  expect(await steps(page)).toBe('0 2 2 1');
  await expect(start(page)).toHaveText(/Start/);
});

test('swings where notes come in pairs', async ({ page }) => {
  await open(page);
  const swing = page.getByRole('slider', { name: 'Swing' });
  await expect(swing).toBeHidden();
  await button(page, 'Eighths').click();
  await expect(page.locator('#swing-is')).toHaveText('Straight');
  const second = () => page.locator('.mt-dot[data-b="0"]').nth(1).getAttribute('data-at').then(Number);
  expect(await second()).toBe(0.5);
  await swing.fill('67');
  await expect(page.locator('#swing-is')).toHaveText('Triplet feel');
  expect(await second()).toBeCloseTo(2 / 3, 9);
  await button(page, 'Triplets').click();
  await expect(swing).toBeHidden();
});

test('speeds up, goes silent, and starts over from the first tempo', async ({ page }) => {
  await open(page);
  await sign(page, '2/4');
  for (const name of ['Speed up', 'Silent bars']) await page.getByRole('switch', { name }).check({ force: true });
  for (const [name, value] of [['Last tempo', '340'], ['First tempo', '300'], ['Beats a minute to add', '20'], ['Bars between steps', '2'], ['Bars to play', '1'], ['Bars of silence', '1']]) await page.getByRole('spinbutton', { name }).fill(value);
  await page.keyboard.press('Tab');
  await start(page).click();
  await page.waitForFunction(() => document.getElementById('passed')!.textContent!.includes('Silent')); // looks at every frame
  await expect(bpm(page)).toHaveValue('340');
  await reach(page, 9);
  await expect(bpm(page)).toHaveValue('340');
  await start(page).click();
  await page.getByRole('spinbutton', { name: 'Bars between steps' }).fill('64');
  await page.keyboard.press('Tab');
  await start(page).click();
  await expect(bpm(page)).toHaveValue('300');
  await start(page).click();
  // the last tempo is never below the first
  await page.getByRole('spinbutton', { name: 'First tempo' }).fill('360');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('spinbutton', { name: 'Last tempo' })).toHaveValue('360');
});

test('takes a tempo typed while it plays as a whole, and the space bar after it', async ({ page, isMobile }) => {
  test.skip(isMobile);
  await listen(page);
  await open(page);
  await bpm(page).click();
  await page.keyboard.type('2');
  await page.keyboard.type('00', { delay: 100 });
  await expect(page.locator('#tempo-name')).toHaveText('Prestissimo');
  await page.keyboard.press(' ');
  await expect(start(page)).toHaveText(/Stop/);
  await expect(bpm(page)).toHaveValue('200');
  await expect(bpm(page)).not.toBeFocused();
  await bpm(page).click();
  await page.keyboard.type('50'); // could become 500, so it waits a moment
  await expect(page.locator('#tempo-name')).toHaveText('Largo');
  await page.keyboard.type(' ');
  await expect(start(page)).toHaveText(/Start/);
});

test('brings back what was there when another kind of pattern is only looked at', async ({ page }) => {
  await open(page);
  await sign(page, '7/8');
  await button(page, '2, Loud').click();
  const mine = await steps(page);
  await kind(page, 'Drums');
  await expect(page.getByLabel('Sound')).toBeHidden();
  await bpm(page).fill('90');
  await kind(page, 'Clicks');
  expect(await steps(page)).toBe(mine);
  await expect(bpm(page)).toHaveValue('90');
});

test('keeps a change even if the page is left right after it', async ({ page }) => {
  await open(page);
  await bpm(page).fill('99');
  await page.reload();
  await inside(page).waitFor();
  await expect(bpm(page)).toHaveValue('99');
});

test('stops, and says so, when the browser never lets the sound start', async ({ page }) => {
  await page.addInitScript(() => {
    window.AudioContext = class extends AudioContext {
      constructor() {
        super();
        void super.suspend();
      }
      override resume() {
        return new Promise<void>(() => {});
      }
    };
  });
  await open(page);
  await start(page).click();
  await expect(page.getByText("The sound didn't start.")).toBeVisible();
  await expect(start(page)).toHaveText(/Start/);
});

test('lets the screen go dark again after a quick start, stop, start and stop', async ({ page }) => {
  await page.addInitScript(() => {
    let held = 0;
    const request = () => new Promise((done) => setTimeout(() => (held++, done({ release: async () => void held-- })), 120));
    Object.defineProperty(navigator, 'wakeLock', { value: { request } });
    Object.assign(window, { held: () => held });
  });
  await open(page);
  const held = () => page.evaluate(() => (window as unknown as { held(): number }).held());
  await start(page).click();
  await expect.poll(held).toBe(1);
  await page.evaluate(() => {
    for (let i = 0; i < 3; i++) document.getElementById('start')!.click();
  });
  await expect.poll(held).toBe(0);
  await page.waitForTimeout(500);
  expect(await held()).toBe(0);
});

test('keeps the settings and saved ones in the account', async ({ page, browser }) => {
  const { uid, email } = await open(page);
  await bpm(page).fill('96');
  await kind(page, 'Clave');
  await button(page, 'Rumba 2-3').click();
  await button(page, 'Save this').click();
  await page.getByLabel('Name', { exact: true }).fill('<b>Slow rumba</b>');
  await page.keyboard.press('Enter');
  const mine = page.locator('#saved .load');
  await expect(mine).toHaveText(['<b>Slow rumba</b>4/4 · 96 · Rumba 2-3']);
  await kind(page, 'Clicks');
  await sign(page, '7/8');
  await button(page, 'Save this').click();
  await page.keyboard.press('Enter'); // named after what it is
  await expect(button(page, 'Save this')).toBeFocused();
  await button(page, '1, Loud').click();
  for (let i = 0; i < 2; i++) {
    await button(page, 'Save this').click();
    await page.keyboard.press('Enter'); // none of them takes the place of another
  }
  await expect(mine).toHaveText(['7/8 · 96 · Eighths, changed (2)', '7/8 · 96 · Eighths, changed', '7/8 · 96 · Eighths', '<b>Slow rumba</b>4/4 · 96 · Rumba 2-3']);
  await mine.nth(3).click();
  await expect(button(page, 'Rumba 2-3')).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('switch', { name: 'Timer' }).check({ force: true });
  await page.getByRole('spinbutton', { name: 'Minutes' }).fill('25');
  await page.keyboard.press('Tab');
  await expect.poll(async () => (await onlineChoices(uid))['metronome.now'], { timeout: 20_000 }).toMatch(/^96 clave 4\/4 4 1 rumba23 /);
  await expect.poll(async () => (await onlineChoices(uid))['metronome.practice'], { timeout: 20_000 }).toMatch(/^0 0 1 .* 25$/);

  const phone = await (await browser.newContext()).newPage();
  await phone.goto(PATH);
  await signInAs(phone, email);
  await inside(phone).waitFor();
  await expect(bpm(phone)).toHaveValue('96');
  await expect(button(phone, 'Rumba 2-3')).toHaveAttribute('aria-pressed', 'true');
  await expect(phone.getByRole('spinbutton', { name: 'Minutes' })).toHaveValue('25');
  await button(phone, 'Delete 7/8 · 96 · Eighths').click();
  await expect(phone.locator('#saved .load')).toHaveCount(3);
  await expect.poll(async () => String((await onlineChoices(uid))['metronome.saved']), { timeout: 20_000 }).not.toContain('Eighths"');
  await phone.context().close();
});

test('says so when there is no room for another saved one', async ({ page }) => {
  await open(page);
  await sign(page, '12/8');
  await button(page, 'Sixteenths').click();
  const full = page.getByText("There's no more room.");
  for (let i = 0; i < 60 && !(await full.isVisible()); i++) {
    await page.locator('#save').click();
    await page.getByLabel('Name', { exact: true }).fill(`${i} `.padEnd(40, 'x'));
    await page.keyboard.press('Enter');
  }
  await expect(full).toBeVisible();
  const count = await page.locator('#saved .load').count();
  expect(count).toBeGreaterThan(20);
  await button(page, `Delete ${'0 '.padEnd(40, 'x')}`).click();
  await page.getByLabel('Name', { exact: true }).press('Enter');
  await expect(full).toBeHidden();
  await expect(page.locator('#saved .load')).toHaveCount(count);
});

test('the start button stays in reach on a phone', async ({ page, isMobile }) => {
  test.skip(!isMobile);
  await open(page);
  await expect(start(page)).toBeInViewport({ ratio: 1 });
  await page.locator('#save').scrollIntoViewIfNeeded();
  await expect(start(page)).toBeInViewport({ ratio: 1 });
  // and so does the bar, to see what a choice does
  await button(page, 'Eighths').click();
  await expect(page.locator('#bar')).toBeInViewport({ ratio: 0.95 });
  await expect(button(page, 'Eighths')).toBeInViewport({ ratio: 1 });
});

test('is never silent on a phone because of what was set on a computer', async ({ page, isMobile }) => {
  test.skip(isMobile);
  await listen(page);
  await open(page);
  const loudest = () => page.evaluate(() => ((window as unknown as Ears).heard ?? []).reduce((most, [, block]) => block.reduce((m, x) => Math.max(m, Math.abs(x)), most), 0));
  await page.locator('#volume').fill('0');
  await start(page).click();
  await page.waitForFunction(() => 'heard' in window);
  await page.waitForTimeout(700);
  expect(await loudest()).toBeLessThan(0.01);
  await page.setViewportSize({ width: 390, height: 664 });
  await expect(page.locator('#volume')).toBeHidden();
  await expect.poll(loudest).toBeGreaterThan(0.1);
});

for (const colorScheme of ['light', 'dark'] as const)
  test(`is accessible and fits in ${colorScheme}`, async ({ page }) => {
    test.slow();
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await open(page);
    const check = async (what: string) => {
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.html.slice(0, 160)).join(' | ')}`), what).toEqual([]);
    };
    const fits = async (what: string) => {
      const was = page.viewportSize()!;
      for (const [width, height] of [[320, 256], [320, 640], [390, 664], [701, 900], [820, 1180], [1024, 768], [1130, 800], [2560, 1300]]) {
        await page.setViewportSize({ width, height });
        const wide = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#metronome *')].filter((e) => e.getClientRects().length && !e.closest('svg, .sr-only') && e.getBoundingClientRect().right > document.querySelector('#bar')!.getBoundingClientRect().right + 0.5 && !e.closest('.go-bar')).map((e) => e.id || e.className || e.tagName));
        await expect.poll(wide, `${what} at ${width}`).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${what} at ${width}`).toBeLessThanOrEqual(0);
      }
      await page.setViewportSize(was);
    };
    for (const name of ['Speed up', 'Silent bars', 'Timer']) await page.getByRole('switch', { name }).check({ force: true });
    await button(page, 'Save this').click();
    await page.keyboard.press('Enter');
    await button(page, 'Save this').click();
    await sign(page, '7/8');
    await button(page, 'Other').click();
    await check('clicks');
    await page.getByLabel('Beats in a bar').selectOption('16');
    await button(page, 'Sixteenths').click();
    await fits('16/8');
    for (const [name, one] of [['Drums', 'Bossa nova'], ['Clave', 'Bell in 12/8'], ['Polyrhythm', '7:4']]) {
      await kind(page, name);
      await page.locator('[data-panel]:not([hidden])').getByRole('button', { name: one }).click();
      await check(name);
      await fits(name);
    }
    await start(page).click();
    await expect(start(page)).toHaveText(/Stop/);
    await check('playing');
    await start(page).click();
  });
