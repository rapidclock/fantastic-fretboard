/** Two notes, one after the other: how far apart are they? The answer shows how much higher the second one is, and plays both together. */
import { halfSteps, interval, noteAbove } from '../harmony/intervals';
import { rootNames } from '../harmony/notes';
import { pairOn, type Spot } from '../intervals/hear';
import { midiAt, pitchClassAt } from '../theory';
import { Blocks, type Block } from './blocks';
import { other, type Drill, type Page, type Part } from './drill';
import { itemOf, SEMIS, skillOf } from './items';
import { perform, type Beat } from './sound';

const nameOf = ([string, fret]: Spot): string => rootNames(pitchClassAt(string, fret))[0];
/** Roots without a sign. */
const ROOTS: Spot[] = [1, 2, 3].flatMap((string) => [0, 1, 2, 3, 4].map((fret): Spot => [string, fret])).filter((spot) => nameOf(spot).length === 1);
const LOW_C: Spot = [1, 3];

export class Intervals implements Drill {
  keys = 'beside' as const;
  private page!: Page;
  private blocks!: Blocks;
  private gap!: HTMLElement;
  private root: Spot = LOW_C;
  private asked = 'P5';
  private chosen: string | null = null;
  private doing: 'teach' | 'ask' | 'told' = 'ask';

  open(stage: HTMLElement, page: Page): void {
    this.page = page;
    stage.innerHTML = '<div class="shown pair"><div class="pair-in"><div></div><p class="gap" hidden><span></span></p></div></div>';
    this.blocks = new Blocks(stage.querySelector('.pair-in > div')!);
    this.gap = stage.querySelector('.gap')!;
    this.root = other(ROOTS, this.root);
    this.picture([]);
  }
  /** The letter of a note above the root. A tritone has two. */
  private letter(id: string, root = this.root): string {
    const low = nameOf(root);
    if (id === 'TT') return [interval(4, 6)!, interval(5, 6)!].map((n) => noteAbove(low, n)).join(' / ');
    return noteAbove(low, interval(Number(id.slice(1)), SEMIS[id])!)!;
  }
  private block(id: string, mark?: Block['mark']): Block {
    const { label, tint } = itemOf(skillOf('intervals'), id);
    return { at: SEMIS[id], label, tint, note: this.letter(id), mark };
  }
  /** The first note, and the others beside it. Without any, one that is still unknown. */
  private picture(others: readonly Block[], unknown = false): void {
    this.blocks.show([{ at: 0, label: '1', tint: 'i1', note: nameOf(this.root) }, ...others, ...(unknown || !others.length ? [{ at: 12, label: '?', look: 'unknown' } as Block] : [])]);
    this.gap.hidden = !others.length;
    if (!others.length) return;
    this.gap.style.setProperty('--at', String(others[0].at));
    this.gap.firstElementChild!.innerHTML = halfSteps(others[0].at).replace(/^\d+/, '<b>$&</b>');
  }

  private low = (at: number): Beat => ({ at, spots: [this.root], each: () => this.blocks.light([0]) });
  private high = (id: string, at: number): Beat => ({ at, spots: [[this.root[0], this.root[1] + SEMIS[id]]], each: () => this.blocks.light([SEMIS[id]]) });
  private both = (id: string, at: number): Beat => ({ at, spots: pairOn(midiAt(...this.root), SEMIS[id]), gap: 0, each: () => this.blocks.light([0, SEMIS[id]]) });
  private async run(beats: readonly Beat[], tail?: number): Promise<boolean> {
    const whole = await perform(beats, tail);
    if (whole) this.blocks.light([]);
    return whole;
  }

  teach(id: string): Promise<boolean> {
    this.doing = 'teach';
    this.asked = id;
    this.picture([this.block(id)]);
    return this.run([this.low(0), this.high(id, 620), this.both(id, 1700)], 1300);
  }
  sample = (id: string): Promise<boolean> => perform([{ at: 0, spots: [LOW_C] }, { at: 620, spots: [[LOW_C[0], LOW_C[1] + SEMIS[id]]] }], 1300);

  askable = (_: string, met: readonly string[]): boolean => met.length > 1;
  ask(id: string): Promise<boolean> {
    this.root = other(ROOTS, this.root);
    this.doing = 'ask';
    this.asked = id;
    this.chosen = null;
    this.picture([], true);
    return this.listen(120);
  }
  private listen = (from: number): Promise<boolean> =>
    this.run([this.low(from), { ...this.high(this.asked, from + 700), each: () => (this.blocks.light(['?']), this.page.heard()) }], 1100);
  question = (): Part[] => [{ text: 'How far apart are they?' }];
  how = (): string => 'Two notes, the second one is higher. Press the distance.';
  again(): Promise<boolean> {
    if (this.doing === 'teach') return this.teach(this.asked);
    if (this.doing === 'ask') return this.listen(0);
    return this.run([this.low(0), this.high(this.asked, 620), this.both(this.asked, 1700)], 1300);
  }
  judge = (id: string | null) => ({ verdict: id === this.asked ? 'right' : 'wrong', wanted: this.asked }) as const;
  private tell(): void {
    this.doing = 'told';
    this.picture([this.block(this.asked, 'right'), ...(this.chosen && this.chosen !== this.asked ? [this.block(this.chosen, 'wrong')] : [])]);
  }
  right(): Promise<boolean> {
    this.tell();
    return this.run([this.both(this.asked, 320)], 1500);
  }
  wrong(chosen: string | null): Promise<boolean> {
    this.chosen = chosen;
    this.tell();
    const mine = chosen ? [this.low(1900), this.high(chosen, 2520)] : [];
    return this.run([this.low(250), this.high(this.asked, 870), ...mine], 1100);
  }
  compare(id: string): Promise<boolean> {
    this.chosen = id;
    this.tell();
    return this.run([this.low(0), this.high(id, 620)], 1300);
  }
}
