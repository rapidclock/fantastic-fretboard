/** Changing the chords in Jam Mode: how long they last, where they stand, and which they are. */
import { expect, test } from '@playwright/test';
import { Jam } from './jam';

test.use({ contextOptions: { reducedMotion: 'reduce' } });
let problems: string[];
test.beforeEach(({ page }) => {
  problems = [];
  page.on('pageerror', (e) => problems.push(String(e)));
});
test.afterEach(() => expect(problems).toEqual([]));

const FIRST = 'G:4 D:4 Em:4 C:4';
/** So long a finger rests on a chord of the list before it has it, in milliseconds. */
const REST = 300;

test('with a mouse, both edges of any chord move by beats', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a finger has the two handles of the chosen chord');
  const jam = await Jam.open(page, isMobile);
  await jam.takeEdge('1.0', 'end');
  await jam.beats(-2);
  await jam.drop();
  await jam.shows(FIRST, 'nothing moves before Edit');

  await jam.id('edit').click();
  await jam.takeEdge('1.0', 'end');
  await jam.beats(-2);
  await jam.shows('G:4 D:2* -:2 Em:4 C:4', 'while it is held');
  await expect(jam.id('how-long')).toHaveText('D ½ bar');
  await jam.beats(-4);
  await expect(jam.id('how-long')).toHaveText('D ¼ bar');
  await jam.beats(4);
  await jam.drop();
  await expect(jam.id('how-long')).toBeHidden();
  await jam.shows('G:4 D:2 -:2* Em:4 C:4', 'what is empty now is chosen, ready for another chord');
  await jam.tile('vii°').click();
  await jam.shows('G:4 D:2 F♯dim:2* Em:4 C:4');

  await jam.takeEdge('1.0', 'start');
  await jam.beats(-1);
  await expect(jam.id('how-long')).toHaveText('D ¾ bar');
  await jam.drop();
  await jam.shows('G:3 D:1* D:2* F♯dim:2 Em:4 C:4', 'it begins a beat sooner, and G makes room');
  await jam.takeEdge('3.0', 'end');
  await jam.beats(-1);
  await page.keyboard.press('Escape');
  await jam.drop();
  await jam.shows('G:3 D:1* D:2* F♯dim:2 Em:4 C:4', 'Escape leaves it as it was');

  for (let i = 0; i < 3; i++) await jam.id('undo').click();
  await jam.shows(FIRST);
  await expect(jam.id('undo')).toBeDisabled();
  await jam.takeEdge('1.0', 'end');
  await jam.beats(6);
  await jam.drop();
  await jam.says('How long D major lasts', '2½ bars');
  await jam.shows('G:4 D:4 D:4 D:2 -:2* Em:4 C:4', 'longer, it pushes the others on');
  await jam.id('edit').click();
  await jam.comeBack();
  await jam.shows('G:4 D:4 D:4 D:2 -:2 Em:4 C:4');
});

test('a mouse sees which edge it would take', async ({ page, isMobile }) => {
  test.skip(isMobile);
  const jam = await Jam.open(page, isMobile);
  const box = jam.box('1.0');
  /** The cursor, and how strongly the lines at the start and at the end of the box can be seen. */
  const looks = () =>
    box.evaluate((e) => {
      const line = (which: string) => {
        const { content, opacity } = getComputedStyle(e, which);
        return content === 'none' ? 0 : Number(opacity);
      };
      return [getComputedStyle(e).cursor, line('::before'), line('::after')];
    });
  /** The mouse goes to this place in the box, from 0 to 1. */
  const over = async (part: number) => {
    const { x, y, width, height } = (await box.boundingBox())!;
    await page.mouse.move(x + 5 + (width - 10) * part, y + height / 2);
  };
  await over(1);
  await expect.poll(looks, 'nothing can be dragged before Edit').toEqual(['pointer', 0, 0]);
  await jam.id('edit').click();
  await over(0.3);
  await expect.poll(looks).toEqual(['grab', 0.35, 0.35]);
  await over(0);
  await expect.poll(looks).toEqual(['ew-resize', 0.85, 0.35]);
  await over(1);
  await expect.poll(looks).toEqual(['ew-resize', 0.35, 0.85]);
  await jam.takeEdge('1.0', 'end');
  await jam.beats(-1);
  await jam.drop();
  await jam.shows('G:4 D:3 -:1* Em:4 C:4');
  // the button came up where the page couldn't hear it
  await jam.takeEdge('3.0', 'end');
  await jam.beats(-1);
  await jam.shows('G:4 D:3 -:1 Em:4 C:3* -:1');
  await page.evaluate(() => dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, pointerType: 'mouse', buttons: 0, clientX: 40, clientY: 300 })));
  await over(0.1);
  await jam.shows('G:4 D:3 -:1 Em:4 C:3 -:1*', 'it has let go of the edge');
  await jam.drop();
});

test('with a finger, the chosen chord has a handle on each side', async ({ page, isMobile }) => {
  test.skip(!isMobile);
  const jam = await Jam.open(page, isMobile);
  await jam.id('edit').tap();
  await jam.shows('G:4* D:4 Em:4 C:4');
  await jam.box('1.0').tap();
  await jam.takeHandle('start');
  await jam.beats(2);
  await jam.shows('G:4 -:2 D:2* Em:4 C:4', 'D begins later');
  await expect(jam.id('how-long')).toHaveText('D ½ bar');
  await jam.drop();
  await jam.shows('G:4 -:2* D:2 Em:4 C:4', 'the empty half is chosen');
  await jam.tile('ii').tap();
  await jam.shows('G:4 Am:2* D:2 Em:4 C:4');

  await jam.box('0.0').tap();
  await jam.takeHandle('end');
  await jam.beats(-3);
  await jam.drop();
  await jam.shows('G:1 -:3* Am:2 D:2 Em:4 C:4');
  // a row further down, where the finger is
  await jam.box('0.0').tap();
  await jam.takeHandle('end');
  await jam.by(0, (await jam.box('2.0').boundingBox())!.y - (await jam.box('0.0').boundingBox())!.y);
  await jam.drop();
  await jam.says('How long G major lasts', '2¼ bars');

  await jam.id('undo').tap();
  await jam.id('undo').tap();
  await jam.takeEdge('2.0', 'end');
  await jam.beats(-2);
  await jam.drop();
  await jam.shows('G:4 Am:2 D:2 Em:4 C:4', 'a finger beside the handles changes nothing');
});

test('a press on a handle shows the lengths, and where a chord can begin', async ({ page, isMobile }) => {
  const jam = await Jam.open(page, isMobile);
  await jam.id('edit').click();
  await jam.box('1.0').click();
  const card = page.getByRole('dialog', { name: /./ }).and(jam.id('lengths'));
  await page.getByRole('slider', { name: 'How long D major lasts' }).locator('i').click();
  await expect(card.getByRole('button')).toHaveText(['¼ bar', '½ bar', '¾ bar', '1 bar', '2 bars', '4 bars']);
  await expect(card.getByRole('button', { name: '1 bar' })).toHaveAttribute('aria-pressed', 'true');
  await card.getByRole('button', { name: '2 bars' }).click();
  await expect(card).toBeHidden();
  await jam.shows('G:4 D:4* D:4* Em:4 C:4');

  await jam.box('3.0').click();
  await page.getByRole('slider', { name: 'Where E minor begins' }).locator('i').click();
  await expect(card.getByRole('button')).toHaveText(['1', '2', '3', '4']);
  await card.getByRole('button', { name: '3' }).click();
  await jam.shows('G:4 D:4 D:4 -:2* Em:2 C:4');
  await page.getByRole('slider', { name: /^Where/ }).locator('i').click();
  await expect(card).toBeVisible();
  await page.getByRole('banner').click({ position: { x: 4, y: 4 } });
  await expect(card, 'a press anywhere else closes it').toBeHidden();
});

test('with a mouse, a chord can be carried to another place', async ({ page, isMobile }) => {
  test.skip(isMobile);
  const jam = await Jam.open(page, isMobile);
  const line = jam.id('line');
  const carried = jam.id('carried');
  await jam.id('edit').click();

  await jam.pick(jam.box('3.0'));
  await jam.over(1.08);
  await expect(line, 'a line between G and D').toBeVisible();
  await expect(carried).toHaveText('C');
  await jam.shows(FIRST);
  await jam.drop();
  await expect(line).toBeHidden();
  await expect(carried).toBeHidden();
  await jam.shows('G:4 C:4* D:4 Em:4');
  await jam.id('undo').click();

  await jam.pick(jam.box('3.0'));
  await jam.over(1.5);
  await expect(line).toBeHidden();
  await jam.shows('G:4 C:4* Em:4 D:4', 'over the middle of a chord they trade places');
  await page.keyboard.press('Escape');
  await expect(carried).toBeHidden();
  await jam.drop();
  await jam.shows(FIRST);
  await jam.pick(jam.box('3.0'));
  await jam.over(1.5);
  await jam.by(0, 320);
  await jam.shows('G:4 D:4 Em:4 C:4*', 'away from the chart it goes back');
  await jam.drop();
  await expect(jam.id('undo')).toBeDisabled();

  await jam.takeEdge('1.0', 'start');
  await jam.beats(2);
  await jam.drop();
  await jam.pick(jam.box('3.0'));
  await jam.over(1.2);
  await jam.drop();
  await jam.shows('G:4 C:2* D:2 Em:4', 'it fits into the empty half, and its own bar goes');
  await jam.pick(jam.box('0.0'));
  await jam.over(2.95);
  await jam.by(40, 0);
  await expect(line, 'a line behind the last bar').toBeVisible();
  await jam.drop();
  await jam.shows('C:2 D:2 Em:4 G:4*');
});

test('with a finger, a chord can be carried, and a long chart still scrolls', async ({ page, isMobile }) => {
  test.skip(!isMobile);
  const jam = await Jam.open(page, isMobile);
  await jam.id('edit').tap();
  await jam.pick(jam.box('3.0'));
  await jam.over(1.06);
  await expect(jam.id('line')).toBeVisible();
  const block = (await jam.id('carried').boundingBox())!;
  expect(block.y + block.height, 'the finger does not hide it').toBeLessThan(jam.hand.y - 15);
  await jam.drop();
  await jam.shows('G:4 C:4* D:4 Em:4');

  const row = ['C', 'Dm', 'Em', 'F', 'G', 'Am', 'C7', 'D7', 'E7', 'F7', 'G7', 'A7', 'Cmaj7', 'Dm7', 'Em7', 'Fmaj7', 'Gsus4', 'Am7', 'C', 'F', 'Am', 'G'];
  await jam.list();
  await jam.id('words').fill(row.join(' '));
  await page.keyboard.press('Enter');
  await page.locator('#saving [data-leave]').tap();
  const names = page.locator('#chart .one b');
  const sheet = page.locator('.sheet');
  const top = () => sheet.evaluate((e) => e.scrollTop);
  await expect(names).toHaveText(row);
  await jam.pick(jam.box('4.0'));
  await jam.by(0, -60);
  await jam.drop();
  await expect.poll(top, 'the finger has moved the chart').toBeGreaterThan(30);
  await expect(names, 'and no chord').toHaveText(row);
  await expect.poll(async () => { // it goes on by itself for a moment
    const was = await top();
    await page.waitForTimeout(100);
    return (await top()) - was;
  }).toBe(0);
  await sheet.evaluate((e) => (e.scrollTop = 0));
  await jam.pick(jam.box('4.0'), REST);
  await expect(jam.id('carried')).toHaveText('G');
  const room = (await sheet.boundingBox())!;
  await jam.by(0, room.y + room.height - 8 - jam.hand.y);
  const most = await sheet.evaluate((e) => e.scrollHeight - e.clientHeight);
  expect(most).toBeGreaterThan(200);
  await expect.poll(top, 'at its lower edge the chart moves on, to the last chord').toBeGreaterThan(most - 2);
  await jam.over(19.5);
  await jam.drop();
  await expect(jam.box('19.0')).toHaveClass(/is-chosen/);
  await expect(names, 'G and F have traded places').toHaveText(row.map((name, i) => (i === 4 ? row[19] : i === 19 ? row[4] : name)));
});

test('a chord from below goes where it is dropped, or where a press puts it', async ({ page, isMobile }) => {
  const jam = await Jam.open(page, isMobile);
  await jam.id('edit').click();
  await jam.pick(jam.tile('ii'), REST);
  await jam.over(1.97);
  await expect(jam.id('carried')).toHaveText('Am');
  await jam.drop();
  await jam.shows('G:4 D:4 Am:4* Em:4 C:4', 'between two chords');
  await jam.pick(jam.tile('iii'), REST);
  await jam.over(0.5);
  await jam.drop();
  await jam.shows('Bm:4* D:4 Am:4 Em:4 C:4', 'in place of one');
  await jam.pick(page.locator('#builder [data-rest]'), REST);
  await jam.over(1.5);
  await jam.drop();
  await jam.shows('Bm:4 -:4* Am:4 Em:4 C:4', 'a bar in which only the drums play');
  await jam.tile('I').click();
  await jam.shows('Bm:4 G:4* Am:4 Em:4 C:4', 'a press puts it in place of what is chosen');
  await page.locator('#chart .plus').click();
  await expect(page.locator('#chart .plus')).toHaveClass(/is-chosen/);
  await jam.tile('V').click();
  await jam.tile('IV').click();
  await jam.shows('Bm:4 G:4 Am:4 Em:4 C:4 D:4 C:4', 'at the plus one comes after the other');

  await jam.box('1.0').click();
  await page.locator('#builder .kinds button', { hasText: 'G7' }).first().click();
  await jam.shows('Bm:4 G7:4* Am:4 Em:4 C:4 D:4 C:4');
  await jam.id('remove').click();
  await jam.shows('Bm:4 Am:4* Em:4 C:4 D:4 C:4');
  await jam.id('edit').click();
  await expect(jam.id('builder')).toBeHidden();
  await jam.shows('Bm:4 Am:4 Em:4 C:4 D:4 C:4');
});

test('a press puts one chord in, even if it is slow or slips a little', async ({ page, isMobile }) => {
  const jam = await Jam.open(page, isMobile);
  await jam.id('edit').click();
  await page.locator('#chart .plus').click();
  await expect(page.locator('#chart .plus')).toHaveAttribute('aria-pressed', 'true');
  await jam.pick(jam.tile('ii'), REST);
  await jam.by(8, 3);
  await expect(jam.id('carried')).toBeVisible();
  await jam.drop();
  await jam.shows('G:4 D:4 Em:4 C:4 Am:4');
  await jam.pick(jam.tile('iii'), REST);
  await jam.drop();
  await page.waitForTimeout(400); // a click could still come
  await jam.shows('G:4 D:4 Em:4 C:4 Am:4 Bm:4', 'and only once');
  await expect(jam.id('said')).toHaveText('B minor, bar 6');
  await jam.pick(jam.tile('I'), REST);
  await jam.by(0, -jam.hand.y + 20);
  await jam.drop();
  await jam.shows('G:4 D:4 Em:4 C:4 Am:4 Bm:4', 'let go anywhere else, nothing happens');
  await jam.pick(jam.tile('IV'), REST);
  await jam.over(1.5);
  await jam.shows('G:4 C:4* Em:4 C:4 Am:4 Bm:4', 'it would go there');
  await jam.home();
  await jam.drop();
  await page.waitForTimeout(400);
  await jam.shows('G:4 D:4 Em:4 C:4 Am:4 Bm:4', 'brought back to where it was');

  await jam.pick(jam.box('1.0'), REST);
  await jam.by(6, 2);
  await jam.drop();
  await jam.shows('G:4 D:4* Em:4 C:4 Am:4 Bm:4', 'in the chart such a press chooses');
  await jam.id('remove').click();
  await expect(jam.id('said')).toHaveText('D major removed');
  await jam.id('undo').click();
  await expect(jam.id('said')).toHaveText('Undone');
});

test('without a mouse, everything works from the keyboard', async ({ page, isMobile }) => {
  test.skip(isMobile);
  const jam = await Jam.open(page, isMobile);
  const { keyboard } = page;
  await jam.id('edit').focus();
  await keyboard.press('Enter');
  await jam.box('0.0').focus();
  await keyboard.press('ArrowRight');
  await expect(jam.box('1.0')).toBeFocused();
  await keyboard.press('Enter');
  await jam.shows('G:4 D:4* Em:4 C:4');

  const end = page.getByRole('slider', { name: 'How long D major lasts' });
  await end.focus();
  await keyboard.press('ArrowLeft');
  await jam.says('How long D major lasts', '¾ bar');
  await jam.shows('G:4 D:3* -:1 Em:4 C:4');
  await expect(end, 'the focus stays').toBeFocused();
  await keyboard.press('PageUp');
  await jam.says('How long D major lasts', '1¾ bars');
  await keyboard.press('Home');
  await jam.says('How long D major lasts', '¼ bar');
  await keyboard.press('Enter');
  const card = jam.id('lengths');
  await expect(card.getByRole('button', { name: '¼ bar' })).toBeFocused();
  await keyboard.press('Escape');
  await expect(card).toBeHidden();
  await expect(end).toBeFocused();
  await keyboard.press('Alt+ArrowRight'); // the browser's own
  await jam.says('How long D major lasts', '¼ bar');

  await keyboard.press('Shift+Tab');
  const begin = page.getByRole('slider', { name: 'Where D major begins' });
  await expect(begin).toBeFocused();
  await keyboard.press('PageDown');
  await expect(begin).toHaveAttribute('aria-valuetext', 'bar 1, beat 2');
  await jam.id('undo').click();
  await jam.id('undo').click();
  await jam.id('undo').click();
  await jam.id('undo').click();
  await jam.shows('G:4 D:4* Em:4 C:4');

  await jam.box('1.0').focus();
  await keyboard.press('Shift+ArrowRight');
  await jam.shows('G:4 Em:4 D:4* C:4');
  await expect(jam.box('2.0')).toBeFocused();
  await expect(jam.id('said')).toHaveText('D major, bar 3');
  await end.focus();
  await keyboard.press('Space');
  await expect(jam.id('jam'), 'the space bar is for the music').toHaveClass(/is-playing/);
  await keyboard.press('Space');
  await expect(jam.id('jam')).not.toHaveClass(/is-playing/);
  await jam.box('2.0').focus();
  await keyboard.press('End');
  await expect(page.locator('#chart .plus')).toBeFocused();
  await keyboard.press('Enter');
  await jam.tile('V').focus();
  await keyboard.press('Enter');
  await jam.shows('G:4 Em:4 D:4 C:4 D:4');
  await expect(jam.tile('V'), 'for the next one').toBeFocused();
});

test('the band plays on while the chords change', async ({ page, isMobile }) => {
  const jam = await Jam.open(page, isMobile);
  await jam.tempo(240);
  await jam.id('edit').click();
  await jam.id('start').click();
  await jam.reaches(1);
  await jam.pick(jam.box('3.0'), REST);
  await jam.over(1.06);
  await jam.drop();
  await jam.shows('G:4 C:4* D:4 Em:4');
  for (const bar of [3, 0]) await jam.reaches(bar);
  await expect(page.locator('#chart .is-on')).toHaveCount(1);
  await jam.id('remove').click();
  await jam.tile('ii').click();
  await jam.shows('G:4 Am:4* Em:4');
  for (const bar of [1, 2, 0]) await jam.reaches(bar);
  await jam.id('undo').click();
  await jam.shows('G:4 D:4* Em:4');
  await expect(jam.id('start')).toHaveText(/Stop/);
  await jam.box('0.0').click();
  for (let i = 0; i < 3; i++) await jam.id('remove').click();
  await expect(page.locator('#chart .one')).toHaveCount(0);
  await expect(jam.id('start'), 'nothing is left to play').toBeDisabled();
  await expect(jam.id('start')).toHaveText(/Start/);
  await expect(jam.id('save')).toBeHidden();
});

test('a long chart stays where someone works on it, and otherwise goes along with the band', async ({ page, isMobile }) => {
  const jam = await Jam.open(page, isMobile);
  const sheet = page.locator('.sheet');
  const top = () => sheet.evaluate((e) => Math.round(e.scrollTop));
  const toTop = () => sheet.evaluate((e) => (e.scrollTop = 0));
  const others = async (bars: number) => {
    for (let i = 0; i < bars; i++) {
      const now = await page.locator('#chart .is-on').getAttribute('data-bar');
      await expect(page.locator('#chart .is-on')).not.toHaveAttribute('data-bar', now!);
    }
  };
  await jam.list();
  await jam.id('words').fill(Array.from({ length: 32 }, (_, i) => ['C', 'G', 'Am', 'F'][i % 4]).join(' '));
  await page.keyboard.press('Enter');
  await jam.tempo(240);
  await jam.box('15.0').click();
  await toTop();
  await jam.id('start').click();
  await expect.poll(top, 'it goes to the bar that sounds').toBeGreaterThan(40);
  // someone looks at the first bars
  await jam.pick(page.locator('#chart .is-on'));
  if (isMobile) await jam.by(0, 110);
  else await page.mouse.wheel(0, -400);
  await jam.drop();
  await others(1);
  const there = await top();
  await others(1);
  expect(await top(), 'it waits').toBe(there);
  await expect.poll(top, { message: 'and then it goes along again', timeout: 9000 }).toBeGreaterThan(there + 20);

  await jam.id('edit').click();
  await toTop();
  await jam.box('1.0').click();
  await others(2);
  expect(await top(), 'while the chords change it stays').toBe(0);
});

test('a loop has room for 64 bars, and says so where someone wants more', async ({ page, isMobile }) => {
  const jam = await Jam.open(page, isMobile);
  const line = (bars: number) => Array.from({ length: bars }, (_, i) => ['C', 'G', 'Am', 'F'][i % 4]).join(' ');
  const bars = page.locator('#chart .one');
  const says = jam.id('how-long');
  await jam.list();
  await jam.id('words').fill(line(65));
  await expect(jam.id('found')).toHaveText('64 bars is the limit.');
  await jam.id('words').fill(line(63));
  await expect(page.locator('#found .about').first()).toHaveText(/Jam on these.*C major, 63 bars/);
  await page.keyboard.press('Enter');
  await expect(bars).toHaveCount(63);

  await jam.id('edit').click();
  await page.locator('#chart .plus').click();
  await expect(says).toBeHidden();
  await jam.tile('ii').click();
  await expect(bars).toHaveCount(64);
  await jam.tile('iii').click();
  await expect(says).toHaveText('64 bars is the limit');
  await expect(says).toBeInViewport({ ratio: 1 });
  await expect(jam.id('said')).toHaveText('64 bars is the limit.');
  await expect(bars).toHaveCount(64);
  await jam.pick(jam.tile('iii'), REST);
  await jam.over(62.03);
  await expect(says, 'not between two bars').toHaveText('64 bars is the limit');
  await expect(jam.id('line')).toBeHidden();
  await jam.over(62.5);
  await expect(says, 'but in place of one').toBeHidden();
  await jam.drop();
  await expect(jam.box('62.0').locator('b')).toHaveText('Em');
  await expect(bars).toHaveCount(64);
  await jam.id('remove').click();
  await expect(bars).toHaveCount(63);
});
