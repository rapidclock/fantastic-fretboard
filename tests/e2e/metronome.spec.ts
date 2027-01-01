import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { inside, onlineChoices, openLocked, signInAs } from './pretend';

const PATH = 'tools/metronome/';
const open = (page: Page) => openLocked(page, PATH);
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const bpm = (page: Page) => page.locator('#bpm'); // on a phone it can be on another tab
const dial = (page: Page) => page.getByRole('slider', { name: 'Tempo' });
const start = (page: Page) => page.locator('#start');
const passed = (page: Page) => page.locator('#passed .sr-only'); // what is seen has an element for every digit
/** The settings share one place, except on a big screen. On a phone the tempo is one of them. */
const tab = async (page: Page, name: 'tempo' | 'sign' | 'pattern' | 'speed' | 'options' | 'saved') => {
  if (await page.locator(`#tab-${name}`).isVisible()) await page.locator(`#tab-${name}`).click();
  await expect(page.locator(`#panel-${name}`)).toBeVisible();
};
/** Presses the words beside a radio button or a switch, as a person does. Playwright then waits until they stand still, which it doesn't with "force". */
const choose = async (page: Page, id: string, on = true) => {
  await page.locator(`label:has(#${id})`).click();
  await expect(page.locator(`#${id}`)).toBeChecked({ checked: on });
};
const sign = async (page: Page, name: string) => {
  await tab(page, 'sign');
  await page.locator(`[data-sign="${name}"]`).click();
};
const kind = async (page: Page, name: 'click' | 'drums' | 'clave' | 'poly') => {
  await tab(page, 'pattern');
  await choose(page, `kind-${name}`);
};
const count = async (page: Page, name: string) => {
  await tab(page, 'tempo');
  await page.locator('#counted label', { has: page.getByRole('radio', { name: `Count ${name}` }) }).click();
  await expect(page.getByRole('radio', { name: `Count ${name}` })).toBeChecked();
};
/** What Speed up does: from this tempo to that one, by so much, every so many bars. */
const climb = async (page: Page, ...values: [from: number, to: number, add: number, every: number]) => {
  await tab(page, 'speed');
  for (const [i, name] of ['First tempo', 'Last tempo', 'Beats a minute to add', 'Bars at each tempo'].entries()) await page.getByRole('spinbutton', { name }).fill(String(values[i]));
  await page.keyboard.press('Tab');
};
/** On a phone the big button starts Speed up while that is in sight. */
const speedUp = async (page: Page) => {
  const own = page.locator('#climb-start');
  await ((await own.isVisible()) ? own : start(page)).click();
  await expect(start(page)).toHaveText(/Stop/);
};
const barNow = async (page: Page) => Number((await passed(page).innerText()).match(/Bar (\d+)/)?.[1] ?? 0);
/** Waits until this bar or a later one plays. A slow computer may never show a certain bar. */
const reach = (page: Page, bar: number, timeout = 5000) => expect.poll(() => barNow(page), { timeout }).toBeGreaterThanOrEqual(bar);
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
  // the page's policy would stop this listener too, as it isn't one of the site's own scripts
  await (await page.context().newCDPSession(page)).send('Page.setBypassCSP', { enabled: true });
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
  await bpm(page).fill('500');
  await tab(page, 'options');
  await page.getByLabel('Sound').selectOption('Click');
  await page.waitForFunction(() => 'heard' in window);
  await tab(page, 'pattern');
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
  const { found: all, rate } = await clicks(page, 0.022);
  const sixteenth = (rate * 60) / 500 / 4;
  // Choosing the sound plays it once, for 0.04 seconds. The browser can skip a few blocks while the ear is being connected, and that click then counts as two.
  const found = all.filter((at) => at > all[0] + 0.1 * rate);
  const off = found.map((at) => {
    const place = (at - found[0]) / sixteenth;
    return Math.abs(place - Math.round(place)) * sixteenth;
  });
  expect(Math.max(...off)).toBeLessThanOrEqual(1);
  const gaps = found.slice(1).map((at, i) => Math.round((at - found[i]) / sixteenth));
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
  await expect(page.locator('#passed')).toBeEmpty();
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
  await expect(page.getByRole('textbox', { name: 'Beats a minute' })).toHaveValue('120');
  await expect(name).toHaveText('Allegro');
  // on the keyboard, because a slow computer could hold the mouse down for long enough to repeat
  await button(page, '−1 beat a minute').press('Enter');
  await expect(bpm(page)).toHaveValue('119');
  await expect(name).toHaveText('Moderato');
  await button(page, '+5 beats a minute').press('Enter');
  await expect(bpm(page)).toHaveValue('124');
  await button(page, '−5 beats a minute').press('Enter');
  await button(page, '+1 beat a minute').press('Enter');
  await expect(bpm(page)).toHaveValue('120');
  await bpm(page).fill('497');
  await expect(dial(page)).toHaveAttribute('aria-valuetext', '497 beats a minute');
  await expect(button(page, '+5 beats a minute')).toBeEnabled();
  await button(page, '+5 beats a minute').press('Enter');
  await expect(bpm(page)).toHaveValue('500');
  await expect(button(page, '+5 beats a minute')).toBeDisabled();
  await button(page, '+1 beat a minute').press('Enter');
  await expect(bpm(page)).toHaveValue('500');
  // what can't be played becomes the nearest that can
  for (const [typed, now] of [['900', '500'], ['7', '10'], ['', '10'], ['5000', '500'], ['', '500']]) {
    await bpm(page).fill(typed);
    await bpm(page).press('Enter');
    await expect(bpm(page), typed).toHaveValue(now);
  }
  await bpm(page).fill('10');
  await expect(name).toBeEmpty(); // slower than the scale the names are from
  await expect(button(page, '−1 beat a minute')).toBeDisabled();
  for (const [key, now] of [['ArrowRight', 11], ['PageUp', 21], ['ArrowDown', 20], ['End', 500], ['PageDown', 490], ['Home', 10]] as const) {
    await dial(page).press(key);
    await expect(bpm(page)).toHaveValue(String(now));
  }
  if (isMobile) return;
  await page.getByRole('heading', { level: 1 }).click();
  await page.keyboard.press('ArrowUp');
  await expect(bpm(page)).toHaveValue('11');
  await start(page).click();
  await page.keyboard.press('ArrowDown');
  await expect(bpm(page)).toHaveValue('10');
  await start(page).click();
});

test('leaves the keys alone once its shortcuts are turned off', async ({ page, isMobile }) => {
  test.skip(isMobile, 'phones have no keyboard');
  await open(page);
  const keys = page.getByRole('switch', { name: 'Shortcuts' });
  const press = async () => {
    await page.getByRole('heading', { level: 1 }).click();
    for (const key of ['ArrowUp', 't', 't', 't', ' ']) await page.keyboard.press(key);
  };
  await tab(page, 'options');
  await expect(keys).toBeChecked();
  await page.keyboard.press('Tab');
  await keys.press(' '); // a key is enough, and it isn't taken for Start
  await expect(keys).not.toBeChecked();
  await expect(start(page).locator('#start-word')).toHaveText('Start');
  await press();
  await expect(bpm(page)).toHaveValue('120');
  await expect(start(page).locator('#start-word')).toHaveText('Start');
  await dial(page).press('ArrowUp'); // the dial's own keys still work
  await expect(bpm(page)).toHaveValue('121');
  await bpm(page).press(' ');
  await expect(start(page).locator('#start-word')).toHaveText('Start');
  // the choice is still there on the next visit
  await page.reload();
  await inside(page).waitFor();
  await press();
  await expect(bpm(page)).toHaveValue('121');
  await tab(page, 'options');
  await page.keyboard.press('Tab');
  await keys.press(' ');
  await page.getByRole('heading', { level: 1 }).click();
  await page.keyboard.press('ArrowDown');
  await expect(bpm(page)).toHaveValue('120');
  await page.keyboard.press(' ');
  await expect(start(page).locator('#start-word')).toHaveText('Stop');
});

test('offers to turn them off on a tablet too, once its keyboard was used', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'with a mouse it is always there');
  await open(page);
  await tab(page, 'options');
  const keys = page.getByRole('switch', { name: 'Shortcuts' });
  await expect(keys).toBeHidden();
  await page.keyboard.press('t');
  await expect(keys).toBeVisible();
});

test('counts the eighths of 3/8, and the dotted quarter when that is chosen', async ({ page }) => {
  await open(page);
  await sign(page, '3/8');
  await expect(bpm(page)).toHaveValue('120');
  await expect.poll(() => steps(page)).toBe('0 1 1');
  await expect(page.locator('.mt-count.is-main')).toHaveText(['1', '2', '3']);
  await tab(page, 'pattern');
  await button(page, 'Dotted quarters').click();
  await expect.poll(() => steps(page)).toBe('0 - -');
  await count(page, 'dotted quarter notes');
  await expect(bpm(page)).toHaveValue('40');
});

/** Where the hand of the dial points, as a tempo from 0 to 60. */
const pointsAt = (page: Page) =>
  page.evaluate(() => {
    const [dot, ring] = [document.querySelector('.dl-dot')!, document.getElementById('ring')!].map((e) => e.getBoundingClientRect());
    const [x, y] = [dot.left + dot.width / 2 - ring.left - ring.width / 2, dot.top + dot.height / 2 - ring.top - ring.height / 2];
    return ((Math.atan2(x, -y) / (2 * Math.PI)) * 60 + 60) % 60;
  });

test('offers only what a bar can be felt as at this tempo, and during Speed up in the note that it counts', async ({ page }) => {
  await open(page);
  await sign(page, '9/8');
  const ways = page.locator('#groups option:enabled');
  const felt = page.locator('#groups');
  const all = await ways.count();
  await tab(page, 'tempo');
  await bpm(page).fill('400'); // as quarters that would be 600
  await bpm(page).blur();
  await expect(ways).toHaveText(['3 + 3 + 3']);
  await climb(page, 80, 120, 5, 4);
  await speedUp(page);
  await expect(bpm(page)).toHaveValue('80');
  await expect(ways).toHaveText(['3 + 3 + 3']);
  await start(page).click();
  await expect(ways).toHaveCount(all);
  await tab(page, 'sign');
  await felt.selectOption('2+2+2+3');
  await expect(bpm(page)).toHaveValue('120');
  await climb(page, 80, 120, 5, 4);
  await speedUp(page);
  await tab(page, 'sign');
  await felt.selectOption('3+2+2+2');
  await expect(passed(page)).toHaveText(/Bar \d+ of/);
});

test('turns the dial: one beat a minute for each fret, and sixty for each turn', async ({ page }) => {
  await open(page);
  const { x, y, width } = (await page.locator('#dial').boundingBox())!;
  const go = (degrees: number) => page.mouse.move(x + width / 2 + width * 0.42 * Math.sin((degrees * Math.PI) / 180), y + width / 2 - width * 0.42 * Math.cos((degrees * Math.PI) / 180));
  const turn = async (from: number, to: number) => {
    await go(from);
    await page.mouse.down();
    for (let d = from; d !== to; ) await go((d += Math.sign(to - d) * Math.min(20, Math.abs(to - d))));
    await page.mouse.up();
  };
  await turn(0, 90); // by its dot
  await expect(bpm(page)).toHaveValue('135');
  expect(await pointsAt(page)).toBeCloseTo(15, 1);
  await turn(200, 194); // by any other place, without a jump
  await expect(bpm(page)).toHaveValue('134');
  await turn(300, 1110); // more than two turns
  await expect(bpm(page)).toHaveValue('269');
  expect(await pointsAt(page)).toBeCloseTo(29, 1);
  await turn(0, -1800); // it stops at the slowest
  await expect(bpm(page)).toHaveValue('10');
  await turn(0, 6);
  await expect(bpm(page)).toHaveValue('11');
  await go(6);
  await page.mouse.down();
  await go(-60); // past the end, and back from there at once
  await go(-30);
  await page.mouse.up();
  await expect(bpm(page)).toHaveValue('15');
});

test('turns the dial with the mouse wheel, and the page stays where it is', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a phone has no wheel');
  await open(page);
  await page.locator('#dial').hover();
  for (const [by, now] of [[-120, 121], [-120, 122], [120, 121], [-1, 121]] as const) {
    await page.mouse.wheel(0, by);
    if (by !== -1) await expect(bpm(page)).toHaveValue(String(now));
  }
  expect(await page.evaluate(() => scrollY)).toBe(0);
  // anywhere else it scrolls the page
  await page.locator('#tabs').hover();
  const before = await bpm(page).inputValue();
  await page.mouse.wheel(0, 150);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100);
  await expect(bpm(page)).toHaveValue(before);
});

test('leaves the wheel to the page when it began elsewhere, sideways, or as a pinch', async ({ page }) => {
  await open(page);
  /** Turns the wheel over something, at a time of our own, so that a slow computer changes nothing. Tells whether the page was kept from scrolling. */
  const wheel = (over: string, at: number, how: { deltaX?: number; deltaY?: number; ctrlKey?: boolean; cancelable?: boolean }) =>
    page.evaluate(
      ([id, time, init]) => {
        const e = new WheelEvent('wheel', { bubbles: true, cancelable: true, ...init });
        Object.defineProperty(e, 'timeStamp', { value: time });
        document.getElementById(id)!.dispatchEvent(e);
        return e.defaultPrevented;
      },
      [over, at, how] as const,
    );
  expect(await wheel('ring', 1000, { deltaY: -120 })).toBe(true);
  await expect(bpm(page)).toHaveValue('121');
  // the page moves, and the dial comes by
  expect(await wheel('bar', 2000, { deltaY: -120 })).toBe(false);
  for (const at of [2100, 2300, 2500]) expect(await wheel('ring', at, { deltaY: -120 })).toBe(false);
  await expect(bpm(page)).toHaveValue('121');
  expect(await wheel('ring', 2800, { deltaY: -120 })).toBe(true); // after a rest
  await expect(bpm(page)).toHaveValue('122');
  expect(await wheel('ring', 4000, { deltaX: 30, deltaY: 10 })).toBe(false);
  expect(await wheel('ring', 4016, { deltaX: 10, deltaY: 90 })).toBe(false);
  expect(await wheel('ring', 5000, { deltaY: 90, ctrlKey: true })).toBe(false);
  expect(await wheel('ring', 6000, { deltaY: -90, cancelable: false })).toBe(false);
  await expect(bpm(page)).toHaveValue('122');
});

test('turns the dial on from the tempo that Speed up has reached meanwhile, and stays there', async ({ page, isMobile }) => {
  test.skip(isMobile, 'they are on two tabs');
  await open(page);
  await sign(page, '2/4');
  await climb(page, 100, 160, 30, 2);
  await speedUp(page);
  await expect(bpm(page)).toHaveValue('100');
  const { x, y, width } = (await page.locator('#dial').boundingBox())!;
  const go = (degrees: number) => page.mouse.move(x + width / 2 + width * 0.42 * Math.sin((degrees * Math.PI) / 180), y + width / 2 - width * 0.42 * Math.cos((degrees * Math.PI) / 180));
  await go(90);
  await page.mouse.down();
  await expect(bpm(page)).toHaveValue('130');
  await go(96);
  await expect(bpm(page)).toHaveValue('131');
  await page.mouse.up();
  await expect(page.locator('#climb-start')).toHaveText('Speed up');
  await expect(passed(page)).toHaveText(/^0:\d\d · Bar \d+$/);
  await reach(page, 8, 15_000); // it would have been at 160 after four
  await expect(bpm(page)).toHaveValue('131');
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
  const plus = button(page, '+1 beat a minute');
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
  await tab(page, 'tempo');
  await expect(page.getByRole('radio', { name: 'Count dotted quarter notes' })).toBeChecked();
  await count(page, 'eighth notes');
  await expect(bpm(page)).toHaveValue('360'); // the same speed
  await expect(page.locator('#tempo-name')).toHaveText('Allegro'); // and the same name
  await bpm(page).fill('100');
  await count(page, 'dotted quarter notes');
  await expect(bpm(page)).toHaveValue('33');
  await count(page, 'eighth notes');
  await expect(bpm(page)).toHaveValue('100');
  await count(page, 'dotted quarter notes');
  await bpm(page).fill('200');
  await expect(page.getByRole('radio', { name: 'Count eighth notes' })).toBeDisabled(); // it would be 600

  await sign(page, '7/8');
  expect(await steps(page)).toBe('0 2 1 2 1 2 2');
  await page.getByLabel('Felt as').selectOption('3 + 2 + 2');
  expect(await steps(page)).toBe('0 2 2 1 2 1 2');

  await button(page, 'Other').click();
  await page.getByLabel('Upper number').selectOption('11');
  await page.getByLabel('Lower number').selectOption('4');
  await expect(page.locator('#other')).toHaveText(/11\s*4/);
  expect(await steps(page)).toBe('0 1 1 1 1 1 1 1 1 1 1');
  await page.getByLabel('Felt as').selectOption('3 + 3 + 3 + 2');
  expect(await steps(page)).toBe('0 2 2 1 2 2 1 2 2 1 2'); // only the first is loud
  await sign(page, '4/4');
  await expect(page.getByLabel('Upper number')).toBeHidden();
});

test('plays figures, grooves, claves and polyrhythms, one after the other without stopping', async ({ page }) => {
  await open(page);
  await bpm(page).fill('300');
  await start(page).click();
  await tab(page, 'pattern');
  await button(page, 'Gallop').click();
  expect(await steps(page)).toBe('0 - 2 2 1 - 2 2 1 - 2 2 1 - 2 2');

  await kind(page, 'drums');
  await expect(page.locator('.mt-lane')).toHaveText(['Kick', 'Snare', 'Hi-hat']);
  expect(await steps(page)).toBe('02 2 12 2 02 2 12 2');
  await button(page, 'Blues in 12/8').click();
  await expect(page.locator('[data-sign="12/8"]')).toHaveAttribute('aria-pressed', 'true');

  await kind(page, 'clave');
  expect(await steps(page)).toBe('01 - 0 1 0 - 01 - 0 - 01 - 01 - 0 -');

  await kind(page, 'poly');
  await button(page, '4:3').click();
  await expect(page.locator('.mt-dot')).toHaveCount(7);
  await page.getByLabel('Clicks across the bar').selectOption('7');
  await expect(page.locator('.mt-dot')).toHaveCount(10);
  await expect(passed(page)).toContainText(/Bar \d+/);
  await expect(start(page)).toHaveText(/Stop/);

  await kind(page, 'click');
  await expect(button(page, 'Gallop')).toHaveAttribute('aria-pressed', 'true'); // as it was left
  await start(page).click();
});

test('changes single steps, also from the keyboard', async ({ page, isMobile }) => {
  await open(page);
  await tab(page, 'pattern');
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
  await tab(page, 'pattern');
  const swing = page.getByRole('slider', { name: 'Swing' });
  await expect(swing).toBeHidden();
  await button(page, 'Eighths').click();
  await expect(page.locator('#swing-is')).toHaveText('straight');
  const second = () => page.locator('.mt-dot[data-b="0"]').nth(1).getAttribute('data-at').then(Number);
  expect(await second()).toBe(0.5);
  await swing.fill('67');
  await expect(page.locator('#swing-is')).toHaveText('triplet feel');
  expect(await second()).toBeCloseTo(2 / 3, 9);
  await button(page, 'Triplets').click();
  await expect(swing).toBeHidden();
});

test('takes everything that moves away once it stops', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await open(page);
  await start(page).click();
  await expect(page.locator('.mt-head')).toHaveCSS('visibility', 'visible');
  await start(page).click();
  await expect(page.locator('.mt-head')).toHaveCSS('visibility', 'hidden');
  await expect(page.locator('#bar .is-now')).toHaveCount(0);
});

test('says how long Speed up takes, for these numbers and this time signature', async ({ page }) => {
  await open(page);
  await tab(page, 'speed');
  const length = page.locator('#climb-is');
  const steps = page.locator('.cl-step');
  await expect(length).toHaveText('32 bars · 1 min 20 s, then stays at 120'); // 16 beats at each of 80, 85 and so on up to 115
  await expect(steps).toHaveCount(9);
  await expect(page.getByRole('img', { name: 'From 80 to 120 in 8 steps of 4 bars, then stays at 120' })).toBeVisible();
  // it follows while someone types
  await page.getByRole('spinbutton', { name: 'Last tempo' }).fill('100');
  await expect(length).toHaveText('16 bars · 45 s, then stays at 100');
  await expect(steps).toHaveCount(5);
  await expect(page.locator('#speed-is')).toHaveText('80–100');
  // the last tempo is never below the first
  await page.getByRole('spinbutton', { name: 'First tempo' }).fill('120');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('spinbutton', { name: 'Last tempo' })).toHaveValue('120');
  await expect(length).toHaveText('Stays at 120');
  await expect(page.getByRole('img', { name: 'Stays at 120' })).toBeVisible();
  await climb(page, 60, 100, 15, 2);
  await expect(page.locator('.cl-bpm')).toHaveText(['60', '75', '90', '100']);
  await expect(page.locator('.cl-bar')).toHaveText(['Bar 1', '3', '5', '7']);
  await expect(length).toHaveText('6 bars · 20 s, then stays at 100');
  await sign(page, '6/8'); // half as many beats in a bar
  await tab(page, 'speed');
  await expect(length).toHaveText('6 bars · 10 s, then stays at 100');
  await expect(page.locator('#climb-note')).toHaveText('dotted quarter notes');
  await climb(page, 60, 100, 15, 1);
  await expect(page.locator('#panel-speed .how')).toHaveText(/every\s+bar$/);
  await climb(page, 60, 100, 15, 2);
  // and says more about the step that is pointed at
  const { width } = (await page.locator('#climb').boundingBox())!;
  await page.locator('#climb').hover({ position: { x: width * 0.6, y: 70 } });
  await expect(page.locator('.cl-tip')).toHaveText('90 · bars 5 to 6 · at 0:08');
  await page.locator('#climb').hover({ position: { x: width - 2, y: 70 } });
  await expect(page.locator('.cl-tip')).toHaveText('100 · from bar 7 · at 0:10');
  await page.mouse.move(0, 0);
  await expect(page.locator('.cl-tip')).toHaveCount(0);
});

test('speeds up on its own, without the timer and the silent bars, and stays at the last tempo', async ({ page, isMobile }) => {
  await open(page);
  await sign(page, '2/4');
  await tab(page, 'options');
  for (const id of ['timer', 'gap', 'by-bars']) await choose(page, id);
  for (const [name, value] of [['Bars', '1'], ['Bars to play', '1'], ['Bars of silence', '64']]) await page.getByRole('spinbutton', { name, exact: true }).fill(value);
  await climb(page, 300, 330, 20, 4);
  await expect(page.locator('#climb-is')).toHaveText('8 bars · 4 s, then stays at 330');
  // something else may still play
  if (!isMobile) {
    await start(page).click();
    await expect(passed(page)).toContainText('left');
  }
  // every tempo and bar that is shown, one after the other
  await page.evaluate(() => {
    const seen: string[] = [];
    Object.assign(window, { seen });
    const look = () => {
      const words = document.querySelector('#passed .sr-only')?.textContent ?? '';
      const now = `${(document.getElementById('bpm') as HTMLInputElement).value} ${words}${document.querySelector('.cl-head')!.getAttribute('d') ? ' |' : ''}`;
      if (words.includes('330') && seen.at(-1) !== now) seen.push(now);
      requestAnimationFrame(look);
    };
    look();
  });
  await speedUp(page);
  await expect(page.locator('#speed-is')).toHaveClass(/is-on/);
  await expect(page.locator('#options-is')).not.toHaveClass(/is-on/);
  await reach(page, 14, 15_000); // four bars at each tempo, but no end for the last
  await expect(passed(page)).toHaveText(/^Bar \d+ · 0:\d\d at 330$/);
  await expect(page.locator('#speed-is')).toHaveClass(/is-on/);
  await expect(page.locator('#cl-past rect')).toHaveAttribute('width', String(await page.locator('#climb').evaluate((e) => e.clientWidth)));
  await expect(bpm(page)).toHaveValue('330');
  await start(page).click(); // nothing else stops it
  await expect(start(page)).toHaveText(isMobile ? /^Speed up/ : /^Start/);
  await expect(page.locator('#passed')).toBeEmpty();
  await expect(page.locator('#cl-past rect')).toHaveAttribute('width', '0');
  await expect(bpm(page)).toHaveValue('330');
  const seen = await page.evaluate(() => (window as unknown as { seen: string[] }).seen);
  for (const x of seen) {
    // with the line on the timeline until it is there
    const [, tempo, bar] = x.match(/^(\d+) Bar (\d+)(?: of 8 · 330 in 0:0\d \|| · 0:\d\d at 330)$/)!.map(Number);
    expect(tempo, x).toBe([300, 320, 330][Math.min(2, Math.floor((bar - 1) / 4))]);
    expect(x.includes(' of '), x).toBe(bar <= 8);
  }
  expect(seen.length).toBeGreaterThan(3);
  // the options are still there for everything else
  await tab(page, 'options');
  await expect(page.locator('#options-is')).toHaveText('2 on');
  await start(page).click();
  await expect(start(page)).toHaveText(/Start/, { timeout: 15_000 });
  await expect(bpm(page)).toHaveValue('330');
});

test('keeps the tempo when someone takes over from Speed up', async ({ page }) => {
  await open(page);
  await climb(page, 90, 200, 1, 64);
  await speedUp(page);
  await expect(bpm(page)).toHaveValue('90');
  await expect(passed(page)).toHaveText(/^Bar 1 of 7040 · 200 in 3:\d\d:\d\d$/);
  // another pattern doesn't end it
  await tab(page, 'pattern');
  await button(page, 'Eighths').click();
  await expect(passed(page)).toHaveText(/^Bar \d+ of 7040/);
  await tab(page, 'tempo');
  await button(page, '+5 beats a minute').click();
  await expect(passed(page)).toHaveText(/^0:\d\d · Bar \d+$/);
  await expect(bpm(page)).toHaveValue('95');
  await expect(start(page)).toHaveText(/Stop/);
  await expect(page.locator('#speed-is')).not.toHaveClass(/is-on/);
  await start(page).click();
  // nor does Start begin at the first tempo of something that isn't on
  await start(page).click();
  await expect(passed(page)).toHaveText(/^0:\d\d · Bar \d+$/);
  await expect(bpm(page)).toHaveValue('95');
  await start(page).click();
});

test('takes over from Speed up with any way to set a tempo, also with the one that plays', async ({ page, isMobile }) => {
  await open(page);
  await tab(page, 'saved');
  await button(page, 'Save this').click();
  await page.keyboard.press('Enter');
  const steady = async (tempo: string | RegExp) => {
    await expect(passed(page)).toHaveText(/^0:\d\d · Bar \d+$/);
    await expect(bpm(page)).toHaveValue(tempo);
    await expect(page.locator('#speed-is')).not.toHaveClass(/is-on/);
  };
  await climb(page, 100, 200, 1, 64);
  const up = async () => {
    if (await start(page).getByText('Stop').isVisible()) await start(page).click();
    await tab(page, 'speed');
    await speedUp(page);
    await expect(passed(page)).toHaveText(/^Bar 1 of 6400/);
  };
  await up();
  await tab(page, 'tempo');
  await bpm(page).fill('100'); // what it is already
  await page.keyboard.press('Enter');
  await steady('100');
  await up();
  await tab(page, 'saved');
  await page.locator('#saved .load').click();
  await steady('120');
  await up();
  await button(page, 'Tap').click();
  await expect(passed(page)).toHaveText(/ of 6400/); // one is not a tempo yet
  await button(page, 'Tap').click();
  await steady(/^\d+$/);
  await start(page).click();
  if (isMobile) return; // the number is on another tab
  // while someone types, the tempos that come by leave the number alone
  await sign(page, '2/4');
  await climb(page, 300, 500, 1, 1);
  await speedUp(page);
  await bpm(page).click();
  await page.keyboard.press('1');
  await reach(page, (await barNow(page)) + 2);
  await expect(bpm(page)).toHaveValue('1');
  await page.keyboard.type('50');
  await steady('150');
  await start(page).click();
});

test('goes on from the tempo that plays when the numbers of Speed up change', async ({ page }) => {
  await open(page);
  await sign(page, '2/4');
  await climb(page, 300, 500, 20, 2);
  await speedUp(page);
  await expect.poll(async () => Number(await bpm(page).inputValue())).toBeGreaterThanOrEqual(340);
  // half a number is none yet
  const [every, to] = ['Bars at each tempo', 'Last tempo'].map((name) => page.getByRole('spinbutton', { name }));
  await to.fill('');
  await expect(passed(page)).toHaveText(/^Bar \d+ of 20 · /);
  await expect(page.locator('.cl-step')).toHaveCount(11);
  await to.fill('500');
  const before = Number(await bpm(page).inputValue());
  await every.fill('64');
  await page.keyboard.press('Tab');
  await expect(passed(page)).toHaveText(/^Bar \d+ of 640 · /);
  const now = Number(await bpm(page).inputValue());
  expect(now).toBeGreaterThanOrEqual(before); // not back to where bar 5 of 640 would be
  expect(Math.floor(((await barNow(page)) - 1) / 64)).toBe((now - 300) / 20);
  await start(page).click();
  // a bar of 12 seconds, which is played to its end
  await climb(page, 10, 20, 5, 4);
  await speedUp(page);
  await expect(passed(page)).toHaveText(/^Bar 1 of 8 · 20 in 1:[12]\d$/);
  await page.getByRole('spinbutton', { name: 'First tempo' }).fill('30');
  await page.keyboard.press('Tab');
  await expect(passed(page)).toHaveText('30 from the next bar');
  await expect(bpm(page)).toHaveValue('10');
  await expect(page.locator('#cl-past rect')).toHaveAttribute('width', '0');
  await expect(passed(page)).toHaveText(/^Bar 1 · 0:0\d at 30$/, { timeout: 15_000 });
  await expect(bpm(page)).toHaveValue('30');
  // and another time signature doesn't change how long it has been there
  await expect(passed(page)).toHaveText(/^Bar 2 · 0:0[4-9] at 30$/, { timeout: 10_000 });
  const held = async () => Number((await passed(page).innerText()).match(/0:(\d\d) at 30$/)![1]);
  const already = await held();
  await sign(page, '12/8'); // twice as many beats in a bar
  await expect(page.locator('.mt-beat')).toHaveCount(4);
  await expect(passed(page)).toHaveText(/^Bar 2 · /);
  expect(await held()).toBeGreaterThanOrEqual(already);
  expect(await held()).toBeLessThan(2 * already);
  await start(page).click();
});

test('starts again what was paused, from the buttons of a headphone', async ({ page }) => {
  await page.addInitScript(() => {
    const media: Record<string, () => void> = {};
    Object.assign(window, { media });
    navigator.mediaSession.setActionHandler = (name, act) => void (media[name] = act as () => void);
  });
  await open(page);
  const press = (name: string) => page.evaluate((which) => (window as unknown as { media: Record<string, () => void> }).media[which](), name);
  await tab(page, 'speed');
  await speedUp(page);
  await expect(passed(page)).toHaveText(/^Bar 1 of 32/);
  await press('pause');
  await expect(page.locator('#passed')).toBeEmpty();
  await press('play');
  await expect(passed(page)).toHaveText(/^Bar 1 of 32/);
  await press('pause');
  await tab(page, 'pattern');
  await start(page).click();
  await press('pause');
  await press('play');
  await expect(passed(page)).toHaveText(/^0:/);
  await press('stop');
});

test('has one button to start with on a phone, for what is in sight', async ({ page, isMobile }) => {
  test.skip(!isMobile);
  await open(page);
  for (const [width, height] of [[393, 660], [750, 340]]) {
    await page.setViewportSize({ width, height });
    await tab(page, 'pattern');
    await expect(start(page)).toHaveText(/^Start/);
    await tab(page, 'speed');
    await expect(start(page)).toHaveText(/^Speed up/);
    await expect(page.locator('#climb-start')).toBeHidden();
    await start(page).click();
    await expect(passed(page)).toHaveText(/^Bar 1 of 32/);
    await tab(page, 'pattern');
    await expect(start(page)).toHaveText(/^Stop/);
    await start(page).click();
    await expect(start(page)).toHaveText(/^Start/);
    await start(page).click();
    await expect(passed(page)).toHaveText(/^0:/);
    await tab(page, 'speed');
    await expect(start(page)).toHaveText(/^Stop/); // what plays can be stopped everywhere
    await start(page).click();
    await expect(start(page)).toHaveText(/^Speed up/);
  }
});

test('goes silent for some bars', async ({ page }) => {
  await open(page);
  await bpm(page).fill('300');
  await sign(page, '2/4');
  await tab(page, 'options');
  await choose(page, 'gap');
  for (const [name, value] of [['Bars to play', '1'], ['Bars of silence', '2']]) await page.getByRole('spinbutton', { name }).fill(value);
  await page.keyboard.press('Tab');
  await expect(page.locator('#options-is')).toHaveText('Silent');
  await start(page).click();
  await page.waitForFunction(() => document.querySelector('#passed .sr-only')?.textContent.includes('Silent')); // looks at every frame
  await page.waitForFunction(() => /Bar \d+$/.test(document.querySelector('#passed .sr-only')?.textContent ?? ''));
  await start(page).click();
});

test('has the sound among the options, unless the pattern brings its own', async ({ page }) => {
  await open(page);
  const [sound, own, now] = [page.getByLabel('Sound'), page.locator('#sound-is'), page.locator('#options-is')];
  await tab(page, 'options');
  await expect(sound.locator('option')).toHaveText(['Woodblock', 'Click', 'Beep', 'Claves', 'Cowbell']);
  await sound.selectOption('Beep');
  await expect(now).toHaveText('Beep');
  await expect(own).toBeHidden();
  await kind(page, 'drums');
  await tab(page, 'options');
  await expect(sound).toBeHidden();
  await expect(own).toHaveText('Drum kit');
  await expect(now).toHaveText('Drum kit');
  await kind(page, 'clave');
  await expect(own).toHaveText('Claves');
  await button(page, 'Bell in 12/8').click();
  await expect(own).toHaveText('Bell');
  await kind(page, 'poly');
  await tab(page, 'options');
  await expect(sound).toHaveValue('beep');
  await choose(page, 'timer');
  await expect(now).toHaveText('10 min'); // what is switched on goes first
});

test('ends after some bars or some minutes, never both', async ({ page }) => {
  await open(page);
  await bpm(page).fill('300');
  await sign(page, '2/4');
  await tab(page, 'options');
  await expect(page.locator('#options-is')).toHaveText('Woodblock');
  await choose(page, 'timer');
  const [minutes, bars] = ['Minutes', 'Bars'].map((name) => page.getByRole('spinbutton', { name, exact: true }));
  await expect(minutes).toBeVisible();
  await expect(bars).toBeHidden();
  await expect(page.locator('#options-is')).toHaveText('10 min');
  await choose(page, 'by-bars');
  await expect(minutes).toBeHidden();
  await bars.fill('6');
  await page.keyboard.press('Tab');
  await expect(page.locator('#options-is')).toHaveText('6 bars');
  await start(page).click();
  await expect(passed(page)).toHaveText(/^0:0\d · Bar \d · \d bars? left$/);
  await expect(start(page)).toHaveText(/Start/, { timeout: 15_000 }); // all by itself
  await expect(page.locator('#passed')).toBeEmpty();
  await choose(page, 'by-minutes');
  await start(page).click();
  await expect(passed(page)).toHaveText(/^(10:00|9:5\d) left · Bar \d+$/);
  await reach(page, 7);
  await expect(start(page)).toHaveText(/Stop/);
  await choose(page, 'timer', false);
  await expect(passed(page)).toHaveText(/^0:\d\d · Bar \d+$/);
  await start(page).click();
  await expect(page.locator('#passed')).toBeEmpty();
});

test('still knows the settings from when Speed up was a switch, and the timer could not count bars', async ({ page }) => {
  const { uid } = await open(page);
  await page.evaluate((id) => {
    localStorage.setItem(`fantastic-fretboard.preferences.${id}`, JSON.stringify({ v: 1, p: { 'metronome.practice': ['1 0 1 70 140 4 8 2 2 15', Date.now()] } }));
  }, uid);
  await page.reload();
  await inside(page).waitFor();
  await expect(page.locator('#speed-is')).toHaveText('70–140');
  await expect(page.locator('#options-is')).toHaveText('15 min');
  await tab(page, 'speed');
  await expect(page.getByRole('spinbutton', { name: 'Beats a minute to add' })).toHaveValue('4');
  await expect(page.getByRole('spinbutton', { name: 'Bars at each tempo' })).toHaveValue('8');
  await tab(page, 'options');
  await expect(page.getByRole('switch', { name: 'Silent bars' })).not.toBeChecked();
  await expect(page.locator('#by-minutes')).toBeChecked();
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
  await expect(page.locator('#pattern-is')).toHaveText('Custom');
  const mine = await steps(page);
  await kind(page, 'drums');
  await expect(page.locator('.mt-lane')).toHaveText(['Kick', 'Snare', 'Hi-hat']);
  await tab(page, 'tempo');
  await bpm(page).fill('90');
  await kind(page, 'click');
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
  await expect(page.getByText("The sound didn’t start.")).toBeVisible();
  await expect(start(page)).toHaveText(/Start/);
});

test('stops when the browser takes the sound away, as when headphones are pulled out, and starts again', async ({ page }) => {
  await page.addInitScript(() => {
    const plugged = new Set<AudioNode>();
    window.AudioContext = class extends AudioContext {
      constructor() {
        super();
        Object.assign(window, { context: this });
      }
    };
    const { connect, disconnect } = AudioNode.prototype;
    AudioNode.prototype.connect = function (this: AudioNode, ...to: unknown[]) {
      if (this instanceof AudioWorkletNode) plugged.add(this);
      return Reflect.apply(connect, this, to);
    } as typeof connect;
    AudioNode.prototype.disconnect = function (this: AudioNode, ...from: unknown[]) {
      plugged.delete(this);
      return Reflect.apply(disconnect, this, from);
    } as typeof disconnect;
    Object.assign(window, { plugged: () => plugged.size });
  });
  await open(page);
  const plugged = () => page.evaluate(() => (window as unknown as { plugged(): number }).plugged());
  await start(page).click();
  await expect(passed(page)).toHaveText(/Bar/); // now it is heard
  await page.evaluate(() => (window as unknown as { context: AudioContext }).context.suspend());
  await expect(start(page)).toHaveText(/Start/);
  await expect.poll(plugged).toBe(0); // or Safari would mark the tab as playing sound
  await start(page).click();
  await expect(start(page)).toHaveText(/Stop/);
  await expect.poll(plugged).toBe(1); // "Stop" shows a moment before the clicks are ready
  await page.waitForTimeout(500);
  await expect(start(page)).toHaveText(/Stop/);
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
  await kind(page, 'clave');
  await button(page, 'Rumba 2-3').click();
  await tab(page, 'saved');
  await button(page, 'Save this').click();
  await page.getByLabel('Name', { exact: true }).fill('<b>Slow rumba</b>');
  await page.keyboard.press('Enter');
  const mine = page.locator('#saved .load');
  await expect(mine).toHaveText(['<b>Slow rumba</b>4/4 · 96 · Rumba 2-3']);
  await kind(page, 'click');
  await sign(page, '7/8');
  await tab(page, 'saved');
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
  await expect(page.locator('#pattern-is')).toHaveText('Rumba 2-3');
  await climb(page, 66, 99, 3, 2);
  await tab(page, 'options');
  await choose(page, 'timer');
  await page.getByRole('spinbutton', { name: 'Minutes' }).fill('25');
  await page.keyboard.press('Tab');
  await choose(page, 'by-bars');
  await page.getByRole('spinbutton', { name: 'Bars', exact: true }).fill('24');
  await page.keyboard.press('Tab');
  await expect.poll(async () => (await onlineChoices(uid))['metronome.now'], { timeout: 20_000 }).toMatch(/^96 clave 4\/4 4 1 rumba23 /);
  await expect.poll(async () => (await onlineChoices(uid))['metronome.practice'], { timeout: 20_000 }).toBe('0 0 1 66 99 3 2 2 2 25 1 24');

  const phone = await (await browser.newContext()).newPage();
  await phone.goto(PATH);
  await signInAs(phone, email);
  await inside(phone).waitFor();
  await expect(bpm(phone)).toHaveValue('96');
  await tab(phone, 'pattern');
  await expect(button(phone, 'Rumba 2-3')).toHaveAttribute('aria-pressed', 'true');
  await expect(phone.locator('#speed-is')).toHaveText('66–99');
  await tab(phone, 'options');
  await expect(phone.getByRole('spinbutton', { name: 'Bars', exact: true })).toHaveValue('24');
  await choose(phone, 'by-minutes');
  await expect(phone.getByRole('spinbutton', { name: 'Minutes' })).toHaveValue('25');
  await tab(phone, 'saved');
  await button(phone, 'Delete 7/8 · 96 · Eighths').click();
  await expect(phone.locator('#saved .load')).toHaveCount(3);
  await phone.goto('theory/scales/'); // it could be brought back until now
  await expect.poll(async () => (await onlineChoices(uid))['metronome.saved.7/8 · 96 · Eighths'], { timeout: 20_000 }).toBe('');
  await phone.context().close();
});

test('brings back a deleted one, says when one is replaced, and can leave it all as it was', async ({ page }) => {
  const { uid } = await open(page);
  await tab(page, 'saved');
  const names = page.locator('#saved .load b');
  const name = page.getByLabel('Name', { exact: true });
  for (const one of ['Warm up', 'Solo', 'Slow blues']) {
    await button(page, 'Save this').click();
    await name.fill(one);
    await page.keyboard.press('Enter');
  }
  await expect(names).toHaveText(['Slow blues', 'Solo', 'Warm up']);

  // the one that goes leaves its place to Undo, so that a second press deletes nothing else
  const undo = button(page, 'Undo: keep Solo');
  await button(page, 'Delete Solo').click();
  await expect(names).toHaveText(['Slow blues', 'Warm up']);
  await expect(page.locator('#saved li').nth(1)).toHaveText('Deleted SoloUndo');
  await expect(page.locator('#saved-is')).toHaveText('2');
  await expect(undo).toBeFocused();
  await page.waitForTimeout(600); // sooner, it would be the second half of a double click
  await undo.press('Enter');
  await expect(names).toHaveText(['Slow blues', 'Solo', 'Warm up']);
  await expect(page.locator('#saved li').nth(1).locator('.load')).toBeFocused();
  await page.waitForTimeout(600);
  await button(page, 'Delete Solo').dblclick();
  await expect(undo).toBeVisible();
  await page.waitForTimeout(600);
  await button(page, 'Delete Warm up').click();
  await expect(names).toHaveText(['Slow blues']);
  await expect(undo).toHaveCount(0);

  // a name that is there already
  await button(page, 'Save this').click();
  await expect(page.locator('#naming').getByRole('button', { name: 'Save' })).toBeVisible();
  await name.fill('Slow blues');
  await expect(page.locator('#naming').getByRole('button', { name: 'Replace' })).toBeVisible();
  await button(page, 'Cancel').click();
  await expect(page.locator('#naming')).toBeHidden();
  await expect(button(page, 'Save this')).toBeFocused();
  await expect(names).toHaveText(['Slow blues']);
  await expect.poll(async () => Object.entries(await onlineChoices(uid)).filter(([key, value]) => key.startsWith('metronome.saved') && value).map(([key]) => key), { timeout: 20_000 }).toEqual(['metronome.saved.Slow blues']);
});

test('a double click deletes one and no other, and nothing offers to bring back what is stored as deleted', async ({ page }) => {
  await open(page);
  await tab(page, 'saved');
  const names = page.locator('#saved .load b');
  const name = page.getByLabel('Name', { exact: true });
  for (const one of ['One', 'Two', 'Three', 'Four', 'Five']) {
    await button(page, 'Save this').click();
    await name.fill(one);
    await page.keyboard.press('Enter');
  }
  await button(page, 'Delete Five').click();
  await page.waitForTimeout(600);
  await button(page, 'Delete Four').dblclick(); // the first click takes away the place of Five, and Three moves up
  await expect(names).toHaveText(['Three', 'Two', 'One']);
  // the form knows that it is gone
  await page.waitForTimeout(600);
  await button(page, 'Save this').click();
  await name.fill('Two');
  const save = page.locator('#save-name');
  await expect(save).toHaveText('Replace');
  await button(page, 'Delete Two').click();
  await expect(save).toHaveText('Save');
  await button(page, 'Cancel').click();
  // another tab in front
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
  });
  await expect(names).toHaveText(['Three', 'One']);
  await expect(button(page, 'Undo: keep Two')).toHaveCount(0);
});

test('two open pages keep what each of them saves', async ({ page, context }) => {
  const { uid } = await open(page);
  const other = await context.newPage();
  await other.goto(PATH);
  await inside(other).waitFor();
  for (const [one, name] of [[page, 'Here'], [other, 'There']] as const) {
    await tab(one, 'saved');
    await button(one, 'Save this').click();
    await one.getByLabel('Name', { exact: true }).fill(name);
    await one.keyboard.press('Enter');
    await expect.poll(async () => Object.keys(await onlineChoices(uid)), { timeout: 20_000 }).toContain(`metronome.saved.${name}`);
  }
  await page.reload();
  await inside(page).waitFor();
  await tab(page, 'saved');
  await expect(page.locator('#saved .load b')).toHaveText(['There', 'Here']);
});

test('a number that is taken away changes nothing else', async ({ page }) => {
  await open(page);
  await climb(page, 80, 120, 5, 4);
  const field = (name: string) => page.getByRole('spinbutton', { name });
  await field('Last tempo').fill('');
  await expect(page.locator('#speed-is')).toHaveText('80–120');
  await page.keyboard.press('Tab');
  await expect(field('First tempo')).toHaveValue('80');
  await expect(field('Last tempo')).toHaveValue('120');
  await field('Bars at each tempo').fill('999');
  await page.keyboard.press('Tab');
  await expect(field('Bars at each tempo')).toHaveValue('64');
});

test('the time signature that is chosen already keeps its pattern', async ({ page }) => {
  await open(page);
  await kind(page, 'drums');
  await button(page, 'Half time').click();
  await sign(page, '4/4');
  await expect(page.locator('#pattern-is')).toHaveText('Half time');
  await sign(page, '3/4');
  await expect(page.locator('#pattern-is')).not.toHaveText('Half time');
});

test('on a phone, what was pressed stays under the finger when the bar grows', async ({ page, isMobile }) => {
  test.skip(!isMobile);
  await open(page);
  await page.setViewportSize({ width: 375, height: 553 });
  await tab(page, 'pattern');
  for (const name of ['32nds', 'Quarters', 'Sixteenths', 'Septuplets', 'Eighths']) {
    const figure = button(page, name);
    await figure.scrollIntoViewIfNeeded();
    const before = (await figure.boundingBox())!.y;
    await figure.click();
    const top = await page.evaluate(() => scrollY);
    // the page can't scroll further up than to its top
    if (top > 0) expect(Math.abs((await figure.boundingBox())!.y - before), name).toBeLessThan(2);
    await expect(figure).toBeInViewport({ ratio: 0.9 });
  }
});

test('has room for the words of every tab', async ({ page }) => {
  await open(page);
  for (const [width, height] of [[320, 568], [360, 700], [375, 667], [568, 320], [667, 375], [701, 900], [744, 1000], [768, 1024], [902, 800], [1024, 768], [1290, 760]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    const cut = await page.evaluate(() => {
      const wide = (e: Element) => {
        const all = document.createRange();
        all.selectNodeContents(e);
        return all.getBoundingClientRect();
      };
      const values: Record<string, string[]> = { options: ['Woodblock', 'Drum kit', '999 bars'], speed: ['100–500'], sign: ['16/16'], saved: ['None'] };
      return [...document.querySelectorAll<HTMLElement>('#tabs button')].filter((b) => b.getClientRects().length).flatMap((b) => {
        const [label, value] = [b.querySelector('span')!, b.querySelector('b')!];
        const before = [value.textContent, value.className] as const;
        const bad = (values[b.id.slice(4)] ?? []).filter((text) => {
          if (text === 'Woodblock' && innerWidth <= 900) return false; // it is called Wood there
          value.textContent = text;
          value.classList.toggle('is-on', /\d/.test(text) && b.id !== 'tab-sign');
          return value.scrollWidth > value.clientWidth;
        });
        [value.textContent, value.className] = before;
        const line = wide(label);
        if (line.width > b.clientWidth || line.height > 20) bad.push(label.textContent!);
        return bad;
      });
    });
    expect(cut, `${width} by ${height}`).toEqual([]);
  }
});

test('says the tempo after a button or a tap, once', async ({ page }) => {
  await open(page);
  const said = page.locator('#tempo-said');
  await expect(said).toBeEmpty();
  for (let i = 0; i < 3; i++) await button(page, '+5 beats a minute').press('Enter');
  await expect(said).toHaveText('135 beats a minute');
  await bpm(page).fill('90'); // a field says itself
  await bpm(page).press('Enter');
  await expect(said).not.toHaveText('90 beats a minute');
});

test('says so when there is no room for another saved one', async ({ page }) => {
  await open(page);
  await sign(page, '12/8');
  await tab(page, 'pattern');
  await button(page, 'Sixteenths').click();
  await tab(page, 'saved');
  const full = page.getByText("There’s no more room.");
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

test('one screen has it all on a phone: the bar, one of the settings, and the buttons', async ({ page, isMobile }) => {
  test.skip(!isMobile);
  await page.setViewportSize({ width: 393, height: 660 }); // an iPhone with the browser's bars
  await open(page);
  for (const name of ['tempo', 'sign', 'pattern', 'speed', 'options', 'saved'] as const) {
    await tab(page, name);
    // the page may have to scroll a little, but never the bar away
    for (const what of [page.locator('#bar'), page.locator('#tabs'), start(page), button(page, 'Tap')]) await expect(what, name).toBeInViewport({ ratio: 0.99 });
    await expect.poll(() => page.evaluate((id) => document.getElementById(id)!.getBoundingClientRect().bottom <= document.querySelector('.go-bar')!.getBoundingClientRect().top + 1, `panel-${name}`), name).toBe(true);
  }
  // also with a pattern that needs two rows, and on a small one
  for (const [width, height] of [[393, 660], [430, 740], [375, 553], [320, 568]]) {
    await page.setViewportSize({ width, height });
    await tab(page, 'pattern');
    await button(page, 'Quarters').click();
    await tab(page, 'speed');
    for (const what of [page.locator('#climb-is'), page.locator('#tabs'), start(page)]) await expect(what, `${width} by ${height}`).toBeInViewport({ ratio: 0.99 });
    await tab(page, 'pattern');
    await button(page, 'Sixteenths').click();
    await tab(page, 'tempo');
    for (const what of [page.locator('#dial'), page.locator('#tabs'), button(page, '−5 beats a minute'), start(page)]) await expect(what, `${width} by ${height}`).toBeInViewport({ ratio: 0.99 });
    await expect.poll(() => page.evaluate(() => document.getElementById('panel-tempo')!.getBoundingClientRect().bottom <= document.querySelector('.go-bar')!.getBoundingClientRect().top + 1), `${width} by ${height}`).toBe(true);
  }
  await page.setViewportSize({ width: 393, height: 660 });
  // the bar stays in view while a long list goes by
  await kind(page, 'drums');
  await button(page, 'Waltz').click();
  await expect(page.locator('#bar')).toBeInViewport({ ratio: 0.95 });
  await expect(start(page)).toBeInViewport({ ratio: 1 });
});

test('scrolls the page with a finger that starts inside the dial, and turns it from the ring', async ({ page, isMobile }) => {
  test.skip(!isMobile);
  await page.setViewportSize({ width: 393, height: 660 });
  await open(page);
  const finger = await page.context().newCDPSession(page);
  const { x, y, width } = (await page.locator('#dial').boundingBox())!;
  const swipe = async (from: [number, number], to: [number, number]) => {
    const at = (i: number) => [{ x: from[0] + ((to[0] - from[0]) * i) / 8, y: from[1] + ((to[1] - from[1]) * i) / 8 }];
    await finger.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
    for (let i = 1; i <= 8; i++) await finger.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(i) });
    await finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  await swipe([x + width * 0.92, y + width / 2], [x + width / 2, y + width * 0.92]); // a quarter of a turn
  await expect(bpm(page)).toHaveValue('135');
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await swipe([x + width * 0.4, y + width * 0.7], [x + width * 0.4, y + width * 0.1]);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(40);
  await expect(bpm(page)).toHaveValue('135');
  // the system may take a finger away. The page first has to stand still again
  const back = async () => {
    scrollTo(0, 0);
    await new Promise((done) => setTimeout(done, 200));
    return scrollY;
  };
  await expect.poll(() => page.evaluate(back)).toBe(0);
  await finger.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x + width * 0.92, y: y + width / 2 }] });
  await finger.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
  await expect(page.locator('#ring')).not.toHaveClass(/is-turning/);
  await swipe([x + width / 2, y + width * 0.92], [x + width * 0.92, y + width / 2]);
  await expect(bpm(page)).toHaveValue('120');
});

test('keeps the dial and the buttons beside the settings on a phone that lies on its side', async ({ page, isMobile }) => {
  test.skip(!isMobile);
  await page.setViewportSize({ width: 750, height: 340 });
  await open(page);
  for (const what of [page.locator('#bar'), page.locator('#dial'), start(page), page.locator('#tabs')]) await expect(what).toBeInViewport({ ratio: 0.99 });
  await tab(page, 'options');
  for (const what of [page.locator('#dial'), start(page), page.locator('label:has(#timer)')]) await expect(what).toBeInViewport({ ratio: 0.99 });
  await start(page).click();
  await expect(page.locator('#bar')).toBeInViewport({ ratio: 0.99 });
  await expect(start(page)).toBeInViewport({ ratio: 0.99 });
  await start(page).click();
  // and they never end up on top of each other, nor the four buttons on the ring
  for (const [width, height] of [[750, 340], [667, 331], [932, 376], [844, 480]]) {
    await page.setViewportSize({ width, height });
    for (const name of ['sign', 'pattern', 'speed', 'options', 'saved'] as const) {
      await tab(page, name);
      const least = await page.evaluate(() => {
        const box = (e: Element) => e.getBoundingClientRect();
        let [between, off] = [Infinity, Infinity];
        for (let y = 0; y < document.documentElement.scrollHeight - innerHeight; y += 15) {
          scrollTo({ top: y, behavior: 'instant' });
          between = Math.min(between, box(document.getElementById('start')!).top - box(document.getElementById('dial')!).bottom);
        }
        const ring = box(document.getElementById('ring')!);
        for (const b of document.querySelectorAll('.step')) {
          const { left, right, top, bottom } = box(b);
          const [x, y] = [ring.left + ring.width / 2, ring.top + ring.height / 2];
          off = Math.min(off, Math.hypot(Math.max(left - x, x - right, 0), Math.max(top - y, y - bottom, 0)) - (ring.width / 2) * (157 / 160));
        }
        return { between, off };
      });
      expect(least.between, `${name} at ${width} by ${height}`).toBeGreaterThan(5);
      expect(least.off, `${width} by ${height}`).toBeGreaterThan(-0.5);
    }
  }
});

test('closes nothing that is being typed in when the window changes', async ({ page, isMobile }) => {
  test.skip(isMobile);
  await page.setViewportSize({ width: 1728, height: 1090 });
  await open(page);
  await button(page, 'Save this').click();
  await page.keyboard.type('Slow');
  await page.setViewportSize({ width: 1500, height: 900 });
  await expect(page.getByRole('tab', { name: 'Saved' })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.type(' blues');
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Slow blues');
  await expect(start(page)).toHaveText(/Start/);
  await page.setViewportSize({ width: 650, height: 900 });
  await expect(page.getByRole('tab', { name: /^Tempo/ })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.locator('#saved .load b')).toHaveText('Slow blues');
  // back in the middle, the tempo is always there, and being in it closes nothing else
  await page.setViewportSize({ width: 1100, height: 900 });
  await expect(bpm(page)).toBeVisible(); // what is still hidden can't be focused
  await bpm(page).focus();
  await page.setViewportSize({ width: 1728, height: 1090 });
  await page.setViewportSize({ width: 1100, height: 900 });
  await expect(page.locator('#panel-saved')).toBeVisible();
  await expect(bpm(page)).toBeFocused();
  await page.setViewportSize({ width: 650, height: 900 });
  await expect(bpm(page)).toBeFocused();
  await expect(page.getByRole('tab', { name: /^Tempo/ })).toHaveAttribute('aria-selected', 'true');
  // with little height there is still a volume
  await page.setViewportSize({ width: 720, height: 400 });
  await expect(page.getByRole('slider', { name: 'Volume' })).toBeVisible();
});

test('has no tabs on a big screen, where everything is in sight at once', async ({ page, isMobile }) => {
  test.skip(isMobile);
  await page.setViewportSize({ width: 1728, height: 1090 });
  await open(page);
  await expect(page.locator('#tabs')).toBeHidden();
  for (const what of ['#bar', '#dial', '#panel-sign', '#panel-pattern', '#panel-speed', '#panel-options', '#panel-saved', '#start']) await expect(page.locator(what)).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 1440, height: 790 });
  const tabs = page.getByRole('tab');
  await expect(tabs).toHaveText([/^Time/, /^Pattern/, /^Speed up/, /^Options/, /^Saved/]);
  await expect(page.getByRole('tab', { name: 'Pattern Quarters' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#panel-sign')).toBeHidden();
  await page.getByRole('tab', { name: 'Pattern' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Speed up 80–120' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('spinbutton', { name: 'First tempo' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  for (const what of ['#bar', '#dial', '#panel-speed', '#start']) await expect(page.locator(what)).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 1366, height: 650 }); // a small laptop
  for (const what of ['#bar', '#dial', '#panel-speed', '#start']) await expect(page.locator(what)).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 1440, height: 790 });
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tabpanel', { name: 'Time 4/4' })).toBeVisible();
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
    /** Nothing sticks out at any size, on any of these tabs. */
    const fits = async (what: string, ...names: Parameters<typeof tab>[1][]) => {
      const was = page.viewportSize()!;
      for (const [width, height] of [[320, 256], [320, 640], [390, 664], [568, 320], [701, 900], [820, 1180], [1024, 768], [1130, 800], [1600, 1088], [1920, 940], [2560, 1300]]) {
        await page.setViewportSize({ width, height });
        for (const name of names) {
          await tab(page, name);
          const wide = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#metronome *')].filter((e) => e.getClientRects().length && !e.closest('svg, .sr-only, h1, h2') && e.getBoundingClientRect().right > document.querySelector('#bar')!.getBoundingClientRect().right + 0.5 && !e.closest('.go-bar')).map((e) => e.id || e.className || e.tagName));
          await expect.poll(wide, `${what}, ${name} at ${width}`).toEqual([]);
          await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${what}, ${name} at ${width}`).toBeLessThanOrEqual(0);
        }
      }
      await page.setViewportSize(was);
    };
    await tab(page, 'options');
    for (const id of ['gap', 'timer', 'by-bars']) await choose(page, id);
    await check('options');
    await climb(page, 100, 500, 1, 64);
    await check('speed up');
    await tab(page, 'saved');
    await button(page, 'Save this').click();
    await page.keyboard.press('Enter');
    await button(page, 'Save this').click();
    await check('saved');
    await sign(page, '7/8');
    await button(page, 'Other').click();
    await check('time signature');
    await page.getByLabel('Upper number').selectOption('16');
    await tab(page, 'pattern');
    await button(page, 'Sixteenths').click();
    await check('clicks');
    await fits('16/8', 'tempo', 'sign', 'pattern', 'speed', 'options', 'saved');
    for (const [name, one] of [['drums', 'Bossa nova'], ['clave', 'Bell in 12/8'], ['poly', '7:4']] as const) {
      await kind(page, name);
      await page.locator('[data-panel]:not([hidden])').getByRole('button', { name: one }).click();
      await check(name);
      await fits(name, 'pattern');
    }
    await tab(page, 'tempo');
    await start(page).click();
    await expect(start(page)).toHaveText(/Stop/);
    await check('playing');
    await start(page).click();
    await climb(page, 100, 140, 5, 4);
    await speedUp(page);
    await check('speeding up');
    await start(page).click();
  });
