/** Two, three or four chords of a real song. The first one is home and can be seen, the others are the answers. */
import { PARTS, PROGRESSIONS, SONGS, type Use } from '../../data/progressions';
import { drawBox } from '../chord-box';
import { symbolOf } from '../harmony/chords';
import { voicesOf } from '../harmony/shapes';
import { voicingsFor, type Voicing } from '../progressions/voicings';
import { other, type Drill, type Page, type Part, type Words } from './drill';
import { degreeOfNumeral, itemOf, MINOR, skillOf } from './items';
import { perform, spotsOfFrets, type Beat } from './sound';

type Mode = 'major' | 'minor';
const KEYS: Record<Mode, string[]> = { major: ['C', 'G', 'D', 'A', 'E'], minor: ['A', 'E', 'D', 'B'] };
const HOME: Record<Mode, string> = { major: 'I', minor: 'i' };
const modeOf = (id: string): Mode => (MINOR.includes(id) ? 'minor' : 'major');
/** A minor chord, whatever the key. */
const isMinor = (id: string): boolean => id === id.toLowerCase();
const skill = skillOf('progressions');
const NTH = ['1st', '2nd', '3rd', '4th'];
const COUNT = ['No', 'One', 'Two', 'Three', 'Four'];

/** Chords in a row, from home on, and the songs that play them. */
interface Line {
  mode: Mode;
  bars: readonly string[];
  uses: Use[];
}
const LINES = ((): Line[] => {
  const all = new Map<string, Line>();
  const add = (mode: Mode, bars: readonly string[], uses: readonly Use[]) => {
    const line = all.get(bars.join(' ')) ?? { mode, bars, uses: [] };
    line.uses.push(...uses);
    all.set(bars.join(' '), line);
  };
  for (const { id } of skill.items) add(modeOf(id), [HOME[modeOf(id)], id], []);
  for (const { mode, bars, uses } of PROGRESSIONS) {
    const songs = uses.filter(({ note }) => !note);
    const own = (bar: string) => bar === HOME[mode] || skill.items.some(({ id }) => id === bar && modeOf(id) === mode);
    if (!songs.length || bars[0] !== HOME[mode] || !bars.every(own)) continue;
    // a chord that lasts two bars is still one chord
    const chords = bars.filter((bar, i) => bar !== bars[i - 1]);
    if (bars.length === 2 || bars.length === 4) add(mode, chords, songs);
    if (chords.length === 4) add(mode, chords.slice(0, 3), songs);
  }
  return [...all.values()].filter(({ bars }) => bars.length > 1);
})();
const linesWith = (id: string, met: readonly string[], size: number) => LINES.filter(({ mode, bars }) => bars.length === size && bars.includes(id) && bars.every((bar) => bar === HOME[mode] || met.includes(bar)));
/** All the orders that these chords can have, whether there is a song or not. */
function ordersWith(id: string, met: readonly string[], size: number): Line[] {
  const mode = modeOf(id);
  const own = [HOME[mode], ...met.filter((one) => modeOf(one) === mode)];
  let all = [[HOME[mode]]];
  while (all[0].length < size) all = all.flatMap((bars) => own.filter((one) => one !== bars.at(-1)).map((one) => [...bars, one]));
  return all.filter((bars) => bars.includes(id)).map((bars) => ({ mode, bars, uses: [] }));
}
/** In Practice at least so many different ones, or they are soon known by heart. */
const ENOUGH = 5;
/** So many right answers in Learn, and there is one more chord. */
const LONGER = [6, 18];
const sizeFor = (right: number): number => 2 + LONGER.filter((n) => right >= n).length;

/* times in the music, in milliseconds */
const BAR = 1150;
const REPLY = 1050;
interface Cell {
  /** The chord, once it has been named. */
  id?: string;
  /** What they said, or null for "I don't know". */
  said?: string | null;
}

/** A chord's shape in a key, for the list of all chords. */
export function exampleOf(id: string): { name: string; box: string } {
  const [{ chord, shape }] = voicingsFor({ id: '', mode: modeOf(id), bars: [id], uses: [] }, KEYS[modeOf(id)][0]);
  return { name: symbolOf(chord), box: drawBox({ frets: shape.frets, fingers: shape.fingers, voices: voicesOf(chord, shape.frets), labels: 'fingers' }) };
}

export class Progressions implements Drill {
  keys = 'below' as const;
  private page!: Page;
  private host!: HTMLElement;
  private mode: Mode = 'major';
  private tonic = 'C';
  private line: Line = LINES[0];
  private use: Use | undefined;
  private voicings = new Map<string, Voicing>();
  /** Home and the others, from left to right. */
  private cells: Cell[] = [];
  /** The one to name next. */
  private at = 1;
  private doing: 'teach' | 'ask' | 'told' = 'ask';
  /** How many chords there are in a row now, and the most that there has been an example of. */
  private size = 2;
  private seen = 2;

  /** With one chord to name it goes on by itself. */
  get byHand(): boolean {
    return this.cells.length > 2;
  }
  open(stage: HTMLElement, page: Page): void {
    this.page = page;
    stage.innerHTML = '<div class="bars"></div>';
    this.host = stage.firstElementChild as HTMLElement;
    this.host.onclick = (e) => {
      const i = (e.target as Element).closest<HTMLElement>('.bar-cell')?.dataset.i;
      if (i !== undefined && this.canPress) void this.run([this.chord(Number(i), 0)], 1300);
    };
  }
  /** While the next question comes by itself, a press would only hold it up. */
  private get canPress(): boolean {
    return this.doing !== 'ask' && (this.doing === 'teach' || this.byHand || this.named().some(({ id, said }) => said !== id));
  }
  private get home(): string {
    return HOME[this.mode];
  }
  /** Finds a place on the neck for each of the chords. */
  private tune(bars: readonly string[], mode: Mode, key: string): void {
    this.mode = mode;
    this.tonic = key;
    this.voicings = new Map(voicingsFor({ id: '', mode, bars: [...bars], uses: [] }, key).map((v) => [v.numeral.text, v]));
  }
  /** One of the chords, or another one in the same key, near home. */
  private voicing = (id: string): Voicing => this.voicings.get(id) ?? voicingsFor({ id: '', mode: this.mode, bars: [this.home, id], uses: [] }, this.tonic).find(({ numeral }) => numeral.text === id)!;
  /** What a key says under its numeral: the chord in this key. */
  small = (id: string): string => symbolOf(this.voicing(id).chord);
  /** The chords to choose from. With one chord to name, home can't be it. */
  answers(): string[] {
    const met = this.page.known();
    const own = skill.order.filter((id) => modeOf(id) === this.mode && met.includes(id));
    return this.cells.length > 2 ? [this.home, ...own] : own;
  }
  /** A chord's numeral and name, and how it is played. */
  private face(id: string): string {
    const { chord, shape } = this.voicing(id);
    const { label, tint } = itemOf(skill, id);
    return `<span class="chord-name iv ${tint}"><b>${label}</b><i>${symbolOf(chord)}</i></span>${drawBox({ frets: shape.frets, fingers: shape.fingers, voices: voicesOf(chord, shape.frets), labels: 'fingers' })}`;
  }
  /** Every chord that has been named keeps what they said. */
  private draw(): void {
    const lesson = this.doing === 'teach';
    const cell = (i: number, top: string, inside: string, look = '', foot = '') => `<div class="bar-cell ${look}" data-i="${i}"><small>${top}</small>${inside}${foot && `<p>${foot}</p>`}</div>`;
    this.host.className = `bars${lesson ? ' is-lesson' : ''}${this.canPress ? ' is-told' : ''}`;
    this.host.style.setProperty('--n', String(this.cells.length));
    this.host.innerHTML = this.cells.map(({ id, said }, i) => {
      const nth = `${i ? NTH[i] : 'Home'}<i> chord</i>`;
      if (lesson) return cell(i, this.cells.length === 2 && i ? 'The new chord' : nth, this.face(id!), this.cells.length === 2 && i ? 'is-new' : '');
      if (!i) return cell(i, nth, this.face(id!), 'is-home', 'Given');
      if (!id) return cell(i, nth, '<b>?</b>', i === this.at ? 'is-next' : 'is-empty');
      const own = said ? `<span>You<i> said</i></span> <b>${itemOf(skill, said).label}</b>` : 'Not known';
      return cell(i, nth, this.face(id), said === id ? 'is-ok' : 'is-missed', own);
    }).join('');
  }
  /** What is being heard: a chord, or the wrong one that they pressed for it. */
  private light(i: number | null, own = false): void {
    for (const on of this.host.querySelectorAll('.is-on, .is-own')) on.classList.remove('is-on', 'is-own');
    if (i === null) return;
    const cell = this.host.querySelector<HTMLElement>(`[data-i="${i}"]`);
    cell?.getBoundingClientRect(); // starts its motion again
    cell?.classList.add(own ? 'is-own' : 'is-on');
  }
  private chord = (i: number, at: number): Beat => ({ at, spots: spotsOfFrets(this.voicing(this.line.bars[i]).shape.frets), each: () => this.light(i) });
  /** All of them, from home on. */
  private whole = (from: number): Beat[] => this.line.bars.map((_, i) => this.chord(i, from + i * BAR));
  /** What they pressed for a chord, and after a wrong one the right one. */
  private reply(i: number): Beat[] {
    const { id, said } = this.cells[i];
    const own: Beat[] = said && said !== id ? [{ at: 0, spots: spotsOfFrets(this.voicing(said).shape.frets), each: () => this.light(i, true) }] : [];
    return [...own, this.chord(i, own.length * REPLY)];
  }
  private async run(beats: readonly Beat[], tail?: number): Promise<boolean> {
    const whole = await perform(beats, tail);
    if (whole) this.light(null);
    return whole;
  }

  /** Everything to be seen, in the easiest key. */
  private show(line: Line): Promise<boolean> {
    this.doing = 'teach';
    this.line = line;
    this.tune(line.bars, line.mode, KEYS[line.mode][0]);
    this.cells = line.bars.map((id) => ({ id }));
    this.draw();
    return this.run(this.whole(0), 1300);
  }
  teach = (id: string): Promise<boolean> => this.show(linesWith(id, [id], 2)[0]);
  lesson(id: string): Words {
    const isNewHome = this.mode === 'minor' && !this.page.known().some((one) => modeOf(one) === 'minor');
    const { label } = itemOf(skill, id);
    const why = isMinor(id) ? `${label}, in small letters because it’s minor` : label;
    return { more: `${isNewHome ? `Home is a minor chord now, ${this.small(this.home)}. ` : ''}Count ${this.tonic} as 1, and ${this.voicing(id).chord.root} is ${degreeOfNumeral(id)}. So its chord is ${why}.${this.pull(id)}` };
  }
  /** When there are more chords in a row than ever before: an example of that, once. */
  step(): Words | null {
    const size = (this.size = this.page.row() ?? sizeFor(this.page.right()));
    const example = size > this.seen && this.page.known().flatMap((id) => this.lines(id)).find(({ bars }) => bars.length === size);
    if (!example) return null;
    this.seen = size;
    void this.show(example);
    return { tag: 'Example', line: [{ text: 'Now' }, { text: `${COUNT[size].toLowerCase()} chords`, look: 'name' }], more: `The first is still the home chord. You name the other ${COUNT[size - 1].toLowerCase()}, one by one.`, go: 'Try it' };
  }
  resume(right: number): void {
    this.size = this.seen = sizeFor(right);
  }
  /**
   * The rows to ask about a chord. In Learn all of them come from songs, and
   * where none is long enough yet, it is a shorter one. Only two of the pairs
   * have no song. In Practice they have
   * the length that was picked, so some may be made up.
   */
  private lines(id: string): Line[] {
    const met = this.page.known();
    let found = linesWith(id, met, this.size);
    if (this.page.row()) {
      if (this.size === 2 || found.length >= ENOUGH) return found;
      const own = new Set(found.map(({ bars }) => bars.join(' ')));
      const rest = ordersWith(id, met, this.size).filter(({ bars }) => !own.has(bars.join(' ')));
      while (rest.length && found.length < ENOUGH) found = [...found, ...rest.splice(Math.floor(Math.random() * rest.length), 1)];
      return found;
    }
    for (let size = this.size - 1; !found.length; size--) found = linesWith(id, met, size);
    return found;
  }
  sample(id: string): Promise<boolean> {
    const mode = modeOf(id);
    return perform(voicingsFor({ id: '', mode, bars: [HOME[mode], id], uses: [] }, KEYS[mode][0]).map(({ shape }, i) => ({ at: i * 1000, spots: spotsOfFrets(shape.frets) })), 1300);
  }

  /** Two to choose from, or it is no question. */
  askable = (id: string, met: readonly string[]): boolean => met.filter((one) => modeOf(one) === modeOf(id)).length > 1;
  ask(id: string): Promise<boolean> {
    this.doing = 'ask';
    const last = this.line.bars.join(' ');
    const found = this.lines(id);
    this.line = other(found, found.find(({ bars }) => bars.join(' ') === last));
    this.use = other(this.line.uses, this.use);
    this.tune(this.line.bars, this.line.mode, other(KEYS[this.line.mode], this.tonic));
    this.cells = this.line.bars.map((bar, i) => (i ? {} : { id: bar }));
    this.at = 1;
    this.draw();
    return this.listen(150);
  }
  question = (): Part[] => [{ text: 'Which is the' }, { text: `${NTH[Math.min(this.at, this.cells.length - 1)]} chord`, look: 'key' }, { text: '?', tight: true }];
  /** At first what is heard, then how the last one went. */
  how(): string {
    if (this.at < 2) return `${COUNT[this.cells.length]} chords. The first is ${this.small(this.home)}, the home chord.`;
    const { id, said } = this.cells[this.at - 1];
    const [is, was] = [id!, said].map((one) => one && itemOf(skill, one).label);
    return `The ${NTH[this.at - 1]} is ${is}${said === id ? ', right' : said ? `, not ${was}` : ''}.`;
  }
  private listen(from: number): Promise<boolean> {
    return this.run(this.whole(from).map((beat, i) => (i === 1 ? { ...beat, each: () => (beat.each!(), this.page.heard()) } : beat)), 1300);
  }
  again = (): Promise<boolean> => (this.doing === 'ask' ? this.listen(0) : this.run(this.whole(0), 1300));
  /** What they press can be heard at once. */
  judge(id: string | null) {
    const i = this.at;
    const wanted = this.line.bars[i];
    this.cells[i] = { id: wanted, said: id };
    this.at++;
    const isOver = this.at === this.cells.length;
    if (isOver) this.doing = 'told';
    this.draw();
    if (!isOver) void this.run(this.reply(i), 1300);
    return { verdict: isOver ? (this.named().every(({ id, said }) => said === id) ? 'right' : 'wrong') : id === wanted ? 'part-right' : 'part-wrong', wanted } as const;
  }
  private named = (): Cell[] => this.cells.slice(1);
  slips() {
    const wrong = this.named().flatMap(({ id, said }) => (said === id ? [] : [{ asked: id!, chosen: said ?? null }]));
    return { right: [...new Set(this.line.bars.slice(1))].filter((id) => !wrong.some(({ asked }) => asked === id)), wrong };
  }
  /** Their last answer, and then the whole line once more. */
  private explain(): Promise<boolean> {
    const reply = this.reply(this.cells.length - 1);
    return this.run([...reply, ...this.whole(reply.length * REPLY + 450)], 1300);
  }
  right = (): Promise<boolean> => (this.byHand ? this.explain() : this.run(this.reply(1), 2200));
  wrong = (): Promise<boolean> => this.explain();
  compare = (id: string): Promise<boolean> => this.run([{ at: 0, spots: spotsOfFrets(this.voicing(id).shape.frets), each: () => this.light(null) }], 1300);
  /** How its number comes about, in this key. */
  hint(id: string): string {
    return `Count ${this.tonic} as 1: ${this.voicing(id).chord.root} is ${degreeOfNumeral(id)}.${isMinor(id) ? ' Small letters mean minor.' : ''}${this.pull(id)}`;
  }
  private pull = (id: string): string => (id === 'V' ? ` It pulls back to ${this.small(this.home)}.` : '');
  /** How many were right, and a song that goes like this. */
  told(): Words {
    const all = this.named();
    const count = all.filter(({ id, said }) => said === id).length;
    const song = this.use && SONGS[this.use.song];
    const from = song && `From <b>${song.title}</b> by ${song.artist}, ${PARTS[this.use!.parts[0]].toLowerCase()}.`;
    if (all.length === 1) return { more: count ? from ?? '' : undefined };
    const missed = count === all.length ? 'right' : all.some(({ said }) => said) ? 'wrong' : 'shown';
    return { stand: missed, tag: missed === 'shown' ? 'Here they are' : undefined, line: [{ text: count < all.length ? `${count} of ${all.length} right` : all.length === 2 ? 'Both right' : 'All three right', look: 'name' }], more: from ?? '' };
  }
}
export const lines = LINES;
