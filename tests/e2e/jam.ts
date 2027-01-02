/** Works the page of Jam Mode: reads its chart, and takes hold of chords with the mouse or with a finger. */
import { expect, type CDPSession, type Locator, type Page } from '@playwright/test';
import { inside, openLocked } from './pretend';

export const PATH = 'tools/jam-mode/';
/** What stands in a card, and the button that opens it. */
const CARDS = { time: 'time', each: 'time', key: 'key', home: 'key', style: 'band', says: 'more', around: 'more' } as const;
type Side = 'start' | 'end';
type Point = { x: number; y: number };

export class Jam {
  /** Where the mouse or the finger is, and where it went down. */
  private at: Point = { x: 0, y: 0 };
  private began: Point = { x: 0, y: 0 };
  uid = '';
  email = '';

  private constructor(readonly page: Page, private readonly finger: CDPSession | null) {}

  /** Opens the page as someone new. */
  static async open(page: Page, isMobile: boolean, hash = ''): Promise<Jam> {
    const jam = new Jam(page, isMobile ? await page.context().newCDPSession(page) : null);
    ({ uid: jam.uid, email: jam.email } = await openLocked(page, PATH + hash));
    return jam;
  }
  /** Loads the page again, as someone does who comes back later. */
  async comeBack(): Promise<void> {
    await this.page.reload();
    await inside(this.page).waitFor();
  }

  id(name: string): Locator {
    return this.page.locator(`#${name}`);
  }
  /** A box of the chart, by its bar and the beat in it, both counted from 0: "1.2". */
  box(place: string): Locator {
    const [bar, from] = place.split('.');
    return this.page.locator(`#chart .one:not(.trial) [data-bar="${bar}"][data-from="${from}"]`);
  }
  /** One of the chords below the chart, by its numeral. */
  tile(numeral: string): Locator {
    return this.page.locator('#builder .tile', { has: this.page.locator(`em:text-is("${numeral}")`) });
  }

  /**
   * What the chart shows: the name in each box, or a dash for a rest, and its beats, such as "G:4 D:2 -:2".
   * With a star in `want`, the chosen boxes have one too.
   */
  async shows(want: string, why = ''): Promise<void> {
    const marks = want.includes('*');
    const now = () =>
      this.page.locator('#chart .one:not(.is-away) .cell').evaluateAll(
        (all, marks) => all.map((e) => `${e.querySelector('b')?.textContent ?? '-'}:${e.querySelectorAll('.beats i').length}${marks && e.classList.contains('is-chosen') ? '*' : ''}`).join(' '),
        marks,
      );
    await expect.poll(now, why).toBe(want);
  }
  /** What a handle of the chosen chord says: "How long D major lasts", "½ bar". */
  async says(name: string, value: string): Promise<void> {
    await expect(this.page.getByRole('slider', { name, exact: true })).toHaveAttribute('aria-valuetext', value);
  }

  async tempo(bpm: number): Promise<void> {
    await this.id('bpm').fill(String(bpm));
    await this.page.keyboard.press('Enter');
    await expect(this.id('bpm')).toHaveValue(String(bpm));
  }
  /** Opens a card, presses one of its choices as a person does, and closes it. */
  async choose(name: keyof typeof CARDS, value: string): Promise<void> {
    await this.id(CARDS[name]).click();
    await this.page.locator(`label:has(input[name="${name}"][value="${value}"])`).click();
    await expect(this.page.locator(`input[name="${name}"][value="${value}"]`)).toBeChecked();
    await this.page.keyboard.press('Escape');
  }
  /** The list with this tab open. */
  async list(tab?: '' | 'major' | 'minor' | 'blues' | 'custom'): Promise<void> {
    if (await this.id('list').isHidden()) await this.id('pick').click();
    if (tab !== undefined) await this.page.locator(`#list label:has(input[value="${tab}"])`).click();
  }
  /** The names of the saved jams in the list. */
  readonly own = (): Promise<string[]> => this.page.locator('#found .own .about b').allInnerTexts();
  async save(name: string): Promise<void> {
    await this.id('save').click();
    await this.id('name').fill(name);
    await this.page.keyboard.press('Enter');
    await expect(this.id('save')).toHaveText('Saved');
  }

  /** Waits until this bar sounds. It looks at every picture, because a bar can be over soon. */
  async reaches(bar: number): Promise<void> {
    await this.page.waitForFunction((n) => document.querySelector<HTMLElement>('#chart .is-on')?.dataset.bar === String(n), bar, { timeout: 15_000 });
  }

  /* The hand */

  private async touch(type: 'touchStart' | 'touchMove' | 'touchEnd'): Promise<void> {
    await this.finger!.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ ...this.at, id: 1 }] });
  }
  private async press(at: Point, rest = 0): Promise<void> {
    this.at = this.began = at;
    if (this.finger) {
      await this.touch('touchStart');
      await this.page.waitForTimeout(rest);
      return;
    }
    await this.page.mouse.move(at.x, at.y);
    await this.page.mouse.down();
  }
  private async go(x: number, y: number): Promise<void> {
    const from = { ...this.at };
    for (let i = 1; i <= 8; i++) {
      this.at = { x: from.x + ((x - from.x) * i) / 8, y: from.y + ((y - from.y) * i) / 8 };
      if (this.finger) await this.touch('touchMove');
      else await this.page.mouse.move(this.at.x, this.at.y);
      await this.page.waitForTimeout(12);
    }
  }
  /** Takes the edge of a box, which is for the mouse only. */
  async takeEdge(place: string, side: Side): Promise<void> {
    const box = (await this.box(place).boundingBox())!;
    await this.press({ x: side === 'start' ? box.x + 5 : box.x + box.width - 5, y: box.y + box.height / 2 });
  }
  /** Takes one of the two handles beside the chosen chord. */
  async takeHandle(side: Side): Promise<void> {
    const box = (await this.page.locator(`#handle-${side} i`).boundingBox())!;
    await this.press({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
  }
  /** Takes a chord in its middle. A finger rests on it for a moment if `rest` says so, in milliseconds. */
  async pick(what: Locator, rest = 0): Promise<void> {
    await what.scrollIntoViewIfNeeded();
    const box = (await what.boundingBox())!;
    await this.press({ x: box.x + box.width / 2, y: box.y + box.height / 2 }, rest);
  }
  /** Moves by so many beats, as wide as they are in the chart. */
  async beats(count: number): Promise<void> {
    const wide = await this.page.locator('#chart .one').first().evaluate((one) => one.getBoundingClientRect().width / Number(getComputedStyle(one).getPropertyValue('--per')));
    await this.go(this.at.x + count * wide, this.at.y);
  }
  async by(x: number, y: number): Promise<void> {
    await this.go(this.at.x + x, this.at.y + y);
  }
  /** Moves to this place in the chart: 2.5 is the middle of the third bar. */
  async over(place: number): Promise<void> {
    const box = (await this.page.locator('#chart .one:not(.trial)').nth(Math.floor(place)).boundingBox())!;
    await this.go(box.x + box.width * (place % 1), box.y + box.height / 2);
  }
  /** Back to where it began. */
  async home(): Promise<void> {
    await this.go(this.began.x, this.began.y);
  }
  async drop(): Promise<void> {
    if (this.finger) await this.touch('touchEnd');
    else await this.page.mouse.up();
  }
  get hand(): Point {
    return this.at;
  }
}
