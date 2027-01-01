/** Jam Mode: the band, the neck, the list of progressions, and the jams that someone saves. Changing the chords is in jam-edit.spec.ts. */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { Jam, PATH } from './jam';
import { inside, onlineChoices, signInAs } from './pretend';

test.use({ contextOptions: { reducedMotion: 'reduce' } });
let problems: string[];
test.beforeEach(({ page }) => {
  problems = [];
  page.on('pageerror', (e) => problems.push(String(e)));
});
test.afterEach(() => expect(problems).toEqual([]));

const FIRST = 'G:4 D:4 Em:4 C:4';
/** The letters on the neck, from the low E string on, and fret by fret. Those of the next chord aren't among them. */
const onNeck = (page: Page) =>
  page.locator('.jam-now > g').evaluateAll((all) => all.map((e) => [...(e as SVGElement).dataset.at!.split('-').map(Number), e.textContent!] as [number, number, string]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(([, , text]) => text).join(' '));
/** What the big button says from now on, one after another. A star means that a box of the chart is lit. */
async function watchButton(page: Page): Promise<() => Promise<string>> {
  await page.evaluate(() => {
    const word = document.getElementById('start-word')!;
    const said: string[] = [];
    Object.assign(window, { said });
    new MutationObserver(() => {
      const now = `${word.textContent}${document.querySelector('#chart .is-on') ? '*' : ''}`;
      if (now !== 'Loading' && said.at(-1) !== now) said.push(now);
    }).observe(word, { childList: true, characterData: true, subtree: true });
  });
  return () =>
    page.evaluate(() => {
      const { said } = window as unknown as { said: string[] };
      return said.splice(0).join(' ');
    });
}

/** What the drums, the bass, the guitar and the count play, in blocks of 128 samples: how loud each is, and the first sample of a hit. */
type Block = [frame: number, loud: number[], first: number[]];
type Ears = { heard?: Block[]; rate: number };
async function listen(page: Page): Promise<void> {
  // the page's policy would stop this listener too, as it isn't one of the site's own scripts
  await (await page.context().newCDPSession(page)).send('Page.setBypassCSP', { enabled: true });
  await page.addInitScript(() => {
    const ear = `registerProcessor('ear', class extends AudioWorkletProcessor {
      process(inputs) {
        const loud = inputs.map(([one]) => (one ? one.reduce((most, x) => Math.max(most, Math.abs(x)), 0) : 0));
        this.port.postMessage([currentFrame, loud, inputs.map(([one]) => (one ? one.findIndex((x) => Math.abs(x) > 0.1) : -1))]);
        return true;
      }
    })`;
    const url = URL.createObjectURL(new Blob([ear], { type: 'text/javascript' }));
    const { addModule } = AudioWorklet.prototype;
    AudioWorklet.prototype.addModule = async function (...module) {
      await addModule.call(this, url);
      return addModule.apply(this, module);
    };
    const Real = window.AudioWorkletNode;
    window.AudioWorkletNode = class extends Real {
      constructor(context: BaseAudioContext, name: string, options?: AudioWorkletNodeOptions) {
        super(context, name, options);
        if (name !== 'jam') return;
        const outputs = options!.numberOfOutputs!;
        const node = new Real(context, 'ear', { numberOfInputs: outputs, numberOfOutputs: 0 });
        for (let i = 0; i < outputs; i++) this.connect(node, i, i);
        const heard: unknown[] = [];
        node.port.onmessage = ({ data }) => heard.push(data);
        Object.assign(window, { heard, rate: context.sampleRate });
      }
    };
  });
}

test('opens with four chords, counts in, and plays them around and around', async ({ page, isMobile }) => {
  const jam = await Jam.open(page, isMobile);
  await jam.shows(FIRST);
  await expect(jam.id('pick')).toHaveText('Progression I V vi IV');
  await expect(jam.id('neck')).toHaveAttribute('aria-label', 'G major on the neck');
  await expect(jam.id('bpm')).toHaveValue('80');
  await jam.tempo(240);
  const said = await watchButton(page);
  const neck = await jam.id('neck').boundingBox();
  await jam.id('start').click();
  await jam.reaches(0);
  expect(await said()).toBe('1 2 3 4 Stop*');
  for (const [bar, name] of [[1, 'D major'], [2, 'E minor'], [3, 'C major'], [0, 'G major']] as const) {
    await jam.reaches(bar);
    await expect(page.locator('#chart .is-on')).toHaveCount(1);
    await expect(jam.id('neck')).toHaveAttribute('aria-label', `${name} on the neck`);
  }
  expect(await jam.id('neck').boundingBox(), 'the neck stays where it is').toEqual(neck);
  await jam.box('3.0').click();
  await jam.reaches(3);
  await jam.id('start').click();
  await expect(jam.id('start')).toHaveText(/Start/);
  await expect(page.locator('#chart .is-on')).toHaveCount(0);
  await expect(jam.id('neck')).toHaveAttribute('aria-label', 'G major on the neck');
  await jam.box('2.0').click();
  await expect(jam.id('neck'), 'a press while it is silent shows that chord').toHaveAttribute('aria-label', 'E minor on the neck');
});

test('keeps exact time, and only the drums play through a rest', async ({ page, isMobile }) => {
  test.skip(isMobile, 'it is the same sound');
  await listen(page);
  const jam = await Jam.open(page, isMobile);
  await jam.tempo(240);
  await jam.id('edit').click();
  await jam.box('1.0').click();
  await page.locator('#builder [data-rest]').click();
  await jam.shows('G:4 -:4* Em:4 C:4');
  await jam.id('edit').click();
  await jam.id('start').click();
  // a whole bar after the second time around has been heard, too
  for (const bar of [0, 1, 2, 3, 0, 1, 2]) await jam.reaches(bar);
  await jam.id('start').click();
  const { found, loud, beat } = await page.evaluate(() => {
    const { heard, rate } = window as unknown as Required<Ears>;
    const beat = (rate * 60) / 240;
    /** Every hit, as long as they are half a beat apart. */
    const hits = (who: number) => {
      const found: number[] = [];
      for (const [frame, , first] of heard) if (first[who] >= 0 && !(frame + first[who] - found.at(-1)! < beat / 2)) found.push(frame + first[who]);
      return found;
    };
    const counts = hits(3);
    const [drums] = hits(0);
    const music = counts[0] + 4 * beat;
    /** How loud each one is in each bar, without the moment in which the last notes end. */
    const loud = Array.from({ length: 6 }, (_, bar) =>
      [0, 1, 2].map((who) => Math.max(...heard.filter(([frame]) => frame > music + (bar * 4 + 0.6) * beat && frame + 128 < music + (bar * 4 + 3.9) * beat).map(([, loud]) => loud[who]))),
    );
    return { found: [...counts, drums].map((at) => (at - counts[0]) / beat), loud, beat };
  });
  expect(found, 'four to count in, and then the drums').toHaveLength(5);
  for (const [i, at] of found.entries()) expect(Math.abs(at - i) * beat, `beat ${i + 1}, in samples`).toBeLessThan(i < 4 ? 48 : 240);
  for (const [bar, [drums, bass, guitar]] of loud.entries()) {
    expect(drums, `the drums in bar ${bar + 1}`).toBeGreaterThan(0.05);
    if (bar % 4 === 1) expect(Math.max(bass, guitar), `bar ${bar + 1} is a rest`).toBeLessThan(0.002);
    else expect(Math.min(bass, guitar), `bar ${bar + 1}`).toBeGreaterThan(0.03);
  }
});

test('the space bar starts and stops, except where someone types', async ({ page, isMobile }) => {
  test.skip(isMobile);
  const jam = await Jam.open(page, isMobile);
  const playing = (on = true) => (on ? expect(jam.id('jam')).toHaveClass(/is-playing/) : expect(jam.id('jam')).not.toHaveClass(/is-playing/));
  await page.keyboard.press('Space');
  await playing();
  await page.keyboard.press('Space');
  await playing(false);
  await jam.id('pick').click();
  await page.keyboard.type('let it be');
  await expect(jam.id('words')).toHaveValue('let it be');
  await playing(false);
  await page.keyboard.press('Escape');
  await expect(jam.id('list')).toBeHidden();
  await jam.id('bpm').click();
  await page.keyboard.type('97');
  await page.keyboard.press('Space');
  await expect(jam.id('bpm')).toHaveValue('97');
  await playing();
  await page.keyboard.press('Space');
  await playing(false);
  // after the Tab key a button has its own keys
  await jam.id('band').focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Space');
  await expect(page.getByRole('dialog', { name: 'Band' })).toBeVisible();
  await playing(false);
});

test('each time signature is counted in its own way, and has bands that play it', async ({ page, isMobile }) => {
  const jam = await Jam.open(page, isMobile);
  // the tempo of 6/8 and 12/8 counts dotted quarter notes, so they open slower, as long as nobody has set it
  await jam.choose('time', '6/8');
  await expect(page.getByLabel('Dotted quarter notes a minute')).toHaveValue('60');
  await jam.choose('time', '4/4');
  await expect(page.getByLabel('Beats a minute', { exact: true })).toHaveValue('80');
  await jam.id('faster').click();
  await jam.choose('time', '12/8');
  await expect(jam.id('bpm')).toHaveValue('85');

  await jam.tempo(120);
  const said = await watchButton(page);
  const bands = page.locator('#pop .styles label');
  for (const [time, count, all, dashes] of [
    ['3/4', '1 2 3', ['Rock', 'Waltz', 'Jazz waltz'], 3],
    ['6/8', '1 2 3 4 5 6 1 2 3 4 5 6', ['Rock', 'Ballad'], 6],
    ['12/8', '1 2 3 4', ['Slow blues', 'Ballad'], 12],
    ['4/4', '1 2 3 4', ['Rock', 'Soul', 'Country', 'Blues shuffle', 'Jazz swing', 'Bossa nova'], 4],
  ] as const) {
    await jam.choose('time', time);
    await expect(jam.id('time')).toHaveText(`Time ${time} 1 bar each`);
    await jam.shows(['G', 'D', 'Em', 'C'].map((name) => `${name}:${dashes}`).join(' '));
    await jam.id('band').click();
    await expect(bands).toHaveText([...all]);
    await page.keyboard.press('Escape');
    await said();
    await jam.id('start').click();
    await jam.reaches(0);
    expect(await said(), time).toBe(`${count} Stop*`);
    await jam.id('start').click();
  }
});

test('goes on through a change of the key, the band, the time and the length', async ({ page, isMobile }) => {
  const jam = await Jam.open(page, isMobile);
  await jam.tempo(240);
  await jam.id('start').click();
  await jam.reaches(1);
  await jam.choose('key', '9');
  await jam.shows('A:4 E:4 F♯m:4 D:4');
  await jam.choose('style', 'jazz');
  await expect(jam.id('band')).toHaveText(/Jazz/);
  await jam.reaches(3);
  await jam.choose('each', '2');
  await jam.shows('A:4 E:4 F♯m:4 D:4'.replaceAll('4', '8'));
  await jam.reaches(0);
  await jam.choose('time', '3/4');
  await jam.shows('A:6 E:6 F♯m:6 D:6');
  await expect(jam.id('time')).toHaveText('Time 3/4 2 bars each');
  await expect(jam.id('band'), 'its closest relative in this time').toHaveText(/Jazz/);
  await jam.choose('each', '1');
  await jam.reaches(2);
  await expect(page.locator('#chart .is-on')).toHaveCount(1);
  await expect(jam.id('start')).toHaveText(/Stop/);
  await expect(jam.id('pick'), 'its numerals are the same in every key').toHaveText('Progression I V vi IV');
});

test('finds a progression, or takes the chords that someone types', async ({ page, isMobile }) => {
  const jam = await Jam.open(page, isMobile);
  const found = page.locator('#found .take');
  await jam.list();
  await jam.id('words').fill('purple rain');
  await expect(found).toHaveCount(1);
  await found.click();
  await expect(jam.id('list')).toBeHidden();
  await jam.shows('G:4 Em:4 D:4 C:4');
  await jam.list('blues');
  await jam.id('words').fill('12-bar');
  await found.first().click();
  await expect(jam.id('title')).toHaveText('12-bar blues');
  await expect(page.locator('#chart .cell')).toHaveCount(12);
  await expect(jam.id('band'), 'a blues brings its own band').toHaveText(/Blues/);

  await jam.list('');
  await jam.id('words').fill('Dm7 G7 Cmaj7 A7');
  await expect(found.first()).toContainText('Jam on these');
  await page.keyboard.press('Enter');
  await jam.shows('Dm7:4 G7:4 Cmaj7:4 A7:4');
  await expect(jam.id('key')).toHaveText(/^Key D( minor|m)/);
  await expect(jam.id('title')).toHaveText('i7 IV7 ♭VIImaj7 V7');
  await jam.id('key').click();
  await page.locator('#pop label', { hasText: 'C major' }).click();
  await jam.shows('Dm7:4 G7:4 Cmaj7:4 A7:4', 'another home, and the same chords');
  await expect(jam.id('title')).toHaveText('ii7 V7 Imaj7 VI7');
  await page.keyboard.press('Escape');

  // a line divides its bars with hyphens
  await jam.list();
  await jam.id('words').fill('C-G-Am-F Dm-G');
  await page.keyboard.press('Enter');
  await jam.shows('C:1 G:1 Am:1 F:1 Dm:2 G:2');
  await jam.list();
  await jam.id('words').fill('no such song');
  await expect(jam.id('found')).toHaveText('Nothing found.');
  await jam.id('new').click();
  await expect(page.locator('#chart .one')).toHaveCount(0);
  await expect(jam.id('start')).toBeDisabled();
  await jam.tile('vi').click();
  await jam.tile('IV').click();
  await jam.shows('Am:4 F:4');
});

test('chords last from a quarter of a bar to four bars, and a blues keeps its form', async ({ page, isMobile }) => {
  const jam = await Jam.open(page, isMobile);
  const lengths = page.locator('#timing .modes label');
  await jam.id('time').click();
  await expect(lengths).toHaveText(['¼ bar', '½ bar', '1 bar', '2 bars', '4 bars']);
  await page.keyboard.press('Escape');
  await jam.choose('each', '0.25');
  await jam.shows('G:1 D:1 Em:1 C:1');
  await jam.choose('each', '4');
  await jam.shows('G:16 D:16 Em:16 C:16');
  await expect(jam.id('time')).toHaveText('Time 4/4 4 bars each');
  await jam.list();
  await jam.id('words').fill('12-bar');
  await page.keyboard.press('Enter');
  await expect(jam.id('time')).toHaveText('Time 4/4');
  await jam.id('time').click();
  await expect(lengths).toHaveText(['As written', '2× as long', '4× as long']);
  await page.keyboard.press('Escape');
  await jam.list();
  await jam.id('words').fill('Am F C G');
  await page.keyboard.press('Enter');
  await expect(jam.id('time'), 'the next loop gets the length that was picked').toHaveText('Time 4/4 4 bars each');
});

test('the neck shows what to play: lead or rhythm, here or there, with the letters of your choice', async ({ page, isMobile }) => {
  const jam = await Jam.open(page, isMobile);
  const view = async (name: string, value: string) => page.locator(`#view label:has(input[name="${name}"][value="${value}"])`).click();
  const says = async (value: string) => jam.choose('says', value);
  const LOW = 'G B D G B B D G';
  await expect.poll(() => onNeck(page), 'a computer shows all twelve frets, and a phone the first four').toBe(isMobile ? LOW : 'G B D B D G D G B D G B D G B D G B G B D');
  await view('place', 'low');
  await expect.poll(() => onNeck(page)).toBe(LOW);
  await says('degrees');
  await expect.poll(() => onNeck(page)).toBe('1 3 5 1 3 3 5 1');
  const dots = page.locator('.jam-around circle');
  const many = await dots.count();
  expect(many).toBeGreaterThan(8);
  await jam.choose('around', 'pentatonic');
  await expect.poll(() => dots.count()).toBeLessThan(many);
  await jam.choose('around', 'none');
  await expect(dots).toHaveCount(0);

  await view('role', 'rhythm');
  await expect.poll(() => onNeck(page), 'the fingers of an open G').toBe('2 1 0 0 0 3');
  await says('notes');
  await expect.poll(() => onNeck(page)).toBe('G B D G B G');
  await jam.box('3.0').click();
  await expect.poll(() => onNeck(page)).toBe('C E G C E');
  await expect(page.locator('.nk-mute')).toHaveCount(1);
  await expect(page.locator('#view label.whole'), 'one shape is never everywhere').toBeHidden();
  await jam.comeBack();
  await expect(page.locator('#view input[value="rhythm"]')).toBeChecked();
  await expect.poll(() => onNeck(page)).toBe('G B D G B G');
});

test('a saved jam has a name, stands under Custom, and is there on another device', async ({ page, isMobile, browser }) => {
  const jam = await Jam.open(page, isMobile);
  const save = jam.id('save');
  await jam.list('custom');
  await expect(jam.id('found')).toHaveText('The jams you save are kept here.');
  await page.keyboard.press('Escape');
  await jam.id('edit').click();
  await expect(save, 'Save is only on the main screen').toBeHidden();
  await jam.id('edit').click();

  await save.click();
  await expect(page.getByLabel('Name your jam')).toHaveValue('Jam 1');
  await expect(page.getByLabel('Name your jam')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(jam.id('saving')).toBeHidden();
  await expect(save).toHaveText('Save');
  await jam.choose('time', '3/4');
  await jam.choose('style', 'waltz');
  await jam.tempo(96);
  await jam.save('My waltz');
  await expect(jam.id('kept')).toHaveText('Saved under Custom');
  await expect(jam.id('kept')).toBeVisible();
  await expect(jam.id('pick')).toHaveText('Custom My waltz');
  await expect(save).toBeDisabled();

  // the site's own stay as they are
  await jam.list('');
  await expect(page.locator('#found .own')).toHaveCount(0);
  await expect(page.locator('#found :is([data-rename], [data-delete])')).toHaveCount(0);
  await page.locator('#found [data-from="I-V-vi-IV"]').click();
  await expect(jam.id('pick')).toHaveText('Progression I V vi IV');
  await save.click();
  await page.getByLabel('Name your jam').fill(' my WALTZ ');
  await page.keyboard.press('Enter');
  await expect(page.locator('#saving').getByRole('alert')).toHaveText('You already have “my WALTZ”.');
  await page.getByLabel('Name your jam').fill('<b>Second</b>');
  await page.keyboard.press('Enter');
  await jam.list('custom');
  await expect.poll(jam.own).toEqual(['<b>Second</b>', 'My waltz']);
  await jam.list('minor');
  await expect(page.locator('#found .own')).toHaveCount(0);
  await jam.id('words').fill('waltz'); // a search finds them in every list that they fit
  await jam.list('major');
  await expect.poll(jam.own).toEqual(['My waltz']);
  await expect.poll(async () => Object.keys(await onlineChoices(jam.uid)).filter((key) => key.startsWith('jam.saved.')).length).toBe(2);

  const other = await browser.newPage();
  await other.goto(PATH);
  await signInAs(other, jam.email);
  await inside(other).waitFor();
  await other.locator('#pick').click();
  await other.locator('#list label', { hasText: 'Custom' }).click();
  await other.locator('#found .take', { hasText: 'My waltz' }).click();
  await expect(other.locator('#time')).toHaveText('Time 3/4 1 bar each');
  await expect(other.locator('#band')).toHaveText(/Waltz/);
  await expect(other.locator('#bpm')).toHaveValue('96');
  await expect(other.locator('#save')).toHaveText('Saved');
  await other.close();
});

test('a saved jam can be changed, kept beside the old one, renamed and deleted', async ({ page, isMobile }) => {
  const jam = await Jam.open(page, isMobile);
  const save = jam.id('save');
  const card = jam.id('saving');
  await jam.save('Porch');
  await jam.id('faster').click();
  await expect(save).toHaveText('Save');
  await jam.id('slower').click();
  await expect(save, 'as it was').toHaveText('Saved');
  await jam.id('faster').click();
  await save.click();
  await expect(card.getByRole('button')).toHaveText(['Save changes', 'Save as new']);
  await card.getByRole('button', { name: 'Save changes' }).click();
  await jam.choose('key', '9');
  await save.click();
  await card.getByRole('button', { name: 'Save as new' }).click();
  await expect(card.getByRole('alert')).toHaveText('You already have “Porch”.');
  await card.getByLabel('Name').fill('Porch in A');
  await card.getByRole('button', { name: 'Save as new' }).click();
  await jam.list('custom');
  await expect(page.locator('#found .own .about small')).toHaveText(['A major, 4/4, 85 bpm, Rock', 'G major, 4/4, 85 bpm, Rock']);

  await page.getByRole('button', { name: 'Rename Porch in A' }).click();
  const field = page.locator('.naming input');
  await expect(field).toBeFocused();
  await field.fill('porch');
  await page.keyboard.press('Enter');
  await expect(page.locator('.naming').getByRole('alert')).toHaveText('You already have “porch”.');
  await page.keyboard.press('Escape');
  await expect.poll(jam.own, 'Escape leaves the name, and the list stays').toEqual(['Porch in A', 'Porch']);
  await page.getByRole('button', { name: 'Rename Porch in A' }).click();
  await field.fill('Garden');
  await page.keyboard.press('Enter');
  await expect.poll(jam.own).toEqual(['Garden', 'Porch']);
  await expect(jam.id('title')).toHaveText('Garden');

  await page.getByRole('button', { name: 'Delete Garden' }).click();
  await expect(page.locator('.naming')).toContainText('Delete “Garden”?');
  await page.locator('.naming').getByRole('button', { name: 'Cancel' }).click();
  await expect.poll(jam.own).toEqual(['Garden', 'Porch']);
  await page.getByRole('button', { name: 'Delete Garden' }).click();
  await page.locator('.naming').getByRole('button', { name: 'Delete' }).click();
  await expect.poll(jam.own).toEqual(['Porch']);
  await expect(jam.id('title'), 'its chords stay on the page').toHaveText('I V vi IV');
  await expect(save).toHaveText('Save');
  await jam.comeBack();
  await jam.shows('A:4 E:4 F♯m:4 D:4');
  await jam.list('custom');
  await expect.poll(jam.own).toEqual(['Porch']);
});

test('asks before chords that someone changed are lost', async ({ page, isMobile }) => {
  const jam = await Jam.open(page, isMobile);
  const card = jam.id('saving');
  const blues = async () => {
    await jam.list('blues');
    await page.locator('#found [data-from]').first().click();
  };
  await jam.id('edit').click();
  await jam.id('remove').click();
  await jam.id('edit').click();
  await jam.comeBack();
  await jam.shows('D:4 Em:4 C:4');
  await blues();
  await expect(card).toContainText('Save your jam first?');
  await page.keyboard.press('Escape');
  await jam.shows('D:4 Em:4 C:4', 'nothing has happened');
  await blues();
  await page.getByLabel('Save your jam first?').fill('Three');
  await page.keyboard.press('Enter');
  await expect(jam.id('kind')).toHaveText('Progression');
  await expect(page.locator('#chart .cell').first().locator('b')).toHaveText('G7');

  await jam.list('custom');
  await page.locator('#found .take').click();
  await jam.shows('D:4 Em:4 C:4');
  await jam.id('edit').click();
  await jam.id('remove').click();
  await blues();
  await expect(card).toContainText('Save the changes to “Three” first?');
  await card.getByRole('button', { name: 'Don’t save' }).click();
  await jam.list('custom');
  await page.locator('#found .take').click();
  await jam.shows('D:4 Em:4 C:4', 'the saved one is as it was');
  await blues();
  await expect(card, 'there is nothing to lose').toBeHidden();
});

test('an address opens a progression in its key and tempo, and then lets go of it', async ({ page, isMobile }) => {
  const jam = await Jam.open(page, isMobile, '#progression=I-vi-IV-V&key=Bb&bpm=132');
  await jam.shows('B♭:4 Gm:4 E♭:4 F:4');
  await expect(jam.id('bpm')).toHaveValue('132');
  await expect(page).toHaveURL(/jam-mode\/$/);
  // another one while the page is open, as from a bookmark
  await page.evaluate(() => (location.hash = '#progression=12-bar&key=A&bpm=90'));
  await expect(page.locator('#chart .cell')).toHaveCount(12);
  await expect(jam.id('bpm')).toHaveValue('90');
  for (const hash of ['#progression=no-such&key=A&bpm=90', '#progression=I-vi-IV-V&key=H&bpm=90', '#chords=', '#main']) {
    await page.evaluate((to) => (location.hash = to), hash);
    await expect(page.locator('#chart .cell')).toHaveCount(12);
  }
  await jam.comeBack();
  await expect(page.locator('#chart .cell'), 'it is kept like everything else').toHaveCount(12);
});

test('says so when the sounds don’t load, and tries again', async ({ page, isMobile }) => {
  let offline = true;
  await page.route(/\/audio\/band\/.*\.bin$/, (route) => (offline ? route.abort() : route.continue()));
  const jam = await Jam.open(page, isMobile);
  await jam.id('start').click();
  await expect(page.getByRole('alert')).toHaveText('The sounds didn’t load. Check your connection and press Start again.');
  await expect(jam.id('start')).toHaveText(/Start/);
  offline = false;
  await jam.tempo(240);
  await jam.id('start').click();
  await expect(jam.id('trouble')).toBeHidden();
  await jam.reaches(1);
});

test('the site’s menus open over the chart, its handles and the buttons', async ({ page, isMobile }) => {
  const jam = await Jam.open(page, isMobile);
  await jam.id('edit').click();
  await jam.box(isMobile ? '0.0' : '3.0').click();
  for (const id of ['theory-menu', 'tools-menu', 'account-menu']) {
    const menu = page.locator(`#${id}`);
    if (!(await menu.isVisible())) continue;
    await menu.locator('summary').click();
    const covered = await menu.locator(':is(a, button)').evaluateAll((all) =>
      all.filter((e) => {
        const box = e.getBoundingClientRect();
        const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
        return box.width && y < innerHeight && !e.contains(document.elementFromPoint(x, y)) && e !== document.elementFromPoint(x, y);
      }).map((e) => e.textContent),
    );
    expect(covered, id).toEqual([]);
    await page.keyboard.press('Escape');
    if (await menu.evaluate((e) => (e as HTMLDetailsElement).open)) await menu.locator('summary').click();
  }
});

test('a phone on its side shows chords, neck and buttons together, and can be turned while it plays', async ({ page, isMobile }) => {
  test.skip(!isMobile);
  const jam = await Jam.open(page, isMobile);
  await jam.tempo(240);
  const [tall, wide] = [page.viewportSize()!, { width: 839, height: 412 }];
  await page.setViewportSize(wide);
  await jam.id('start').tap();
  await jam.reaches(1);
  for (const id of ['chart', 'neck', 'start', 'view']) await expect(jam.id(id), id).toBeInViewport({ ratio: 0.99 });
  await page.setViewportSize(tall);
  await jam.reaches(2);
  await jam.shows(FIRST);
  await expect.poll(() => onNeck(page)).toMatch(/^\S/);
  await expect(jam.id('start')).toHaveText(/Stop/);
  for (const id of ['chart', 'neck', 'start', 'view']) await expect(jam.id(id), id).toBeInViewport({ ratio: 0.99 });
});

for (const colorScheme of ['light', 'dark'] as const)
  test(`is accessible and fits in ${colorScheme}`, async ({ page, isMobile }) => {
    test.slow();
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    const jam = await Jam.open(page, isMobile);
    const check = async (what: string) => {
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.html.slice(0, 160)).join(' | ')}`), what).toEqual([]);
    };
    /** Nothing is wider than the screen at any size. A phone would make the page smaller then, so it is measured against the screen itself. */
    const fits = async (what: string) => {
      if (colorScheme === 'dark') return; // the same sizes
      const was = page.viewportSize()!;
      for (const [width, height] of [[320, 568], [360, 640], [390, 664], [568, 320], [701, 900], [820, 1180], [1024, 768], [1280, 720], [1600, 1088], [2560, 1300]]) {
        await page.setViewportSize({ width, height });
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
        expect(await page.evaluate(() => document.documentElement.scrollWidth), `${what} at ${width}`).toBeLessThanOrEqual(width);
        const cut = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#jam :is(.btn, .modes span, .cell b, .tile b, .drop > span:not(#title))')].filter((e) => e.getClientRects().length && getComputedStyle(e).display !== 'inline' && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
        expect(cut, `cut off: ${what} at ${width}`).toEqual([]); // only a long title ends in three dots
      }
      await page.setViewportSize(was);
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    };
    await check('first');
    await fits('first');
    for (const id of ['time', 'key', 'band', 'more', 'save', 'pick']) {
      await jam.id(id).click();
      await check(id);
      await page.keyboard.press('Escape');
    }
    await page.locator('#view label', { hasText: 'Rhythm' }).click();
    await check('rhythm');
    await jam.save('The longest name that fits in the field.');
    await check('saved');
    await jam.list('custom');
    await check('custom');
    await page.locator('#found [data-rename]').click();
    await check('another name');
    await page.keyboard.press('Escape');
    await page.locator('#found [data-delete]').click();
    await check('delete');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');

    await jam.list();
    await jam.id('words').fill('Bbmaj7-Gm7b5/Db F#m7b5-B7 Ebsus4-Abadd9 Dbmaj7');
    await page.keyboard.press('Enter');
    await expect(page.locator('#chart .cell')).toHaveCount(7);
    await fits('long names');
    await jam.id('edit').click();
    await check('edit');
    await fits('edit');
    await jam.id('handle-end').focus();
    await page.keyboard.press('Enter');
    await check('lengths');
    await page.keyboard.press('Escape');
    await jam.id('edit').click();
    await jam.choose('time', '12/8');
    await jam.choose('each', '4');
    await jam.id('start').click();
    await jam.reaches(0);
    await check('playing');
    await fits('playing');
    await jam.id('start').click();
  });
