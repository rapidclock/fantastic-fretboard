/** One scale, from low to high: which one is it? The answer is its staircase. */
import { scaleOf } from '../harmony/scales';
import { noteAt, rootNames, semitonesOf } from '../harmony/notes';
import type { Spot } from '../intervals/hear';
import { pitchClassAt } from '../theory';
import { Blocks, type Block } from './blocks';
import { other, type Drill, type Page, type Part } from './drill';
import { itemOf, skillOf, tintOfDegree } from './items';
import { perform, type Beat } from './sound';

const nameOf = ([string, fret]: Spot): string => rootNames(pitchClassAt(string, fret))[0];
/** Roots without a sign: their name is the same for every scale, so it gives nothing away. */
const ROOTS = [1, 2, 3].flatMap((string) => [0, 1, 2, 3, 4].map((fret): Spot => [string, fret])).filter((spot) => nameOf(spot).length === 1);
const LOW_C: Spot = [1, 3];
const degreesOf = (id: string): readonly string[] => scaleOf(id).formula;
/** Its notes, from the root to the next one. */
export const stepsOf = (id: string, root?: string): Block[] => [...degreesOf(id).map((degree) => ({ degree, at: semitonesOf(degree) })), { degree: '1', at: 12 }].map(({ degree, at }) => ({ at, label: degree, tint: tintOfDegree(degree), note: root && noteAt(root, degree) }));
interface Shown {
  id: string;
  said?: string;
  blocks: Blocks;
}

export class Scales implements Drill {
  keys = 'beside' as const;
  private page!: Page;
  private host!: HTMLElement;
  private shown: Shown[] = [];
  private root: Spot = LOW_C;
  private asked = 'major';
  private doing: 'teach' | 'ask' | 'told' = 'ask';
  /** What they pressed. */
  private own: string | null = null;

  open(stage: HTMLElement, page: Page): void {
    this.page = page;
    stage.innerHTML = '<div class="shown scales"></div>';
    this.host = stage.firstElementChild as HTMLElement;
    this.root = other(ROOTS, this.root);
    this.draw([]);
  }
  private draw(scales: { id: string; said?: string }[]): void {
    this.shown = scales.map(({ id, said }) => {
      const figure = document.createElement('figure');
      figure.innerHTML = `<div></div><figcaption>${said ? `<span>${said}</span> ` : ''}<b>${nameOf(this.root)} ${itemOf(skillOf('scales'), id).name}</b></figcaption>`;
      const blocks = new Blocks(figure.firstElementChild as HTMLElement);
      blocks.show(stepsOf(id, nameOf(this.root)));
      return { id, said, blocks };
    });
    this.host.replaceChildren(...this.shown.map(({ blocks }) => blocks.host.parentElement!));
    if (!scales.length) this.host.innerHTML = '<div class="unknown">?</div>';
  }
  /** Up from the root to the next one. */
  private up(id: string, from: number, step: number, blocks?: Blocks): Beat[] {
    return [...degreesOf(id).map(semitonesOf), 12].map((semis, i) => ({
      at: from + i * step,
      spots: [[this.root[0], this.root[1] + semis]],
      each: () => {
        for (const one of this.shown) one.blocks.light(one.blocks === blocks ? [semis] : []);
        const unknown = this.host.querySelector('.unknown');
        unknown?.classList.remove('is-on');
        unknown?.getBoundingClientRect(); // starts its motion again
        unknown?.classList.add('is-on');
      },
    }));
  }
  private async run(beats: readonly Beat[], tail?: number): Promise<boolean> {
    const whole = await perform(beats, tail);
    if (whole) {
      for (const { blocks } of this.shown) blocks.light([]);
      this.host.querySelector('.unknown')?.classList.remove('is-on');
    }
    return whole;
  }

  teach(id: string): Promise<boolean> {
    this.doing = 'teach';
    this.asked = id;
    this.draw([{ id }]);
    return this.run(this.up(id, 0, 300, this.shown[0].blocks), 900);
  }
  sample(id: string): Promise<boolean> {
    return perform([...degreesOf(id).map(semitonesOf), 12].map((semis, i) => ({ at: i * 230, spots: [[LOW_C[0], LOW_C[1] + semis]] })), 900);
  }
  askable = (_: string, met: readonly string[]): boolean => met.length > 1;
  ask(id: string): Promise<boolean> {
    this.root = other(ROOTS, this.root);
    this.doing = 'ask';
    this.asked = id;
    this.draw([]);
    return this.listen(150);
  }
  private listen(from: number): Promise<boolean> {
    const up = this.up(this.asked, from, 250);
    // some are clear after a few notes
    const third = up[2].each!;
    up[2] = { ...up[2], each: () => (third(), this.page.heard()) };
    return this.run(up);
  }
  question = (): Part[] => [{ text: 'Which scale is it?' }];
  how = (): string => 'One scale, from low to high. Its first note changes every time.';
  again(): Promise<boolean> {
    if (this.doing === 'teach') return this.teach(this.asked);
    return this.doing === 'ask' ? this.listen(0) : this.explain(0);
  }
  judge = (id: string | null) => ({ verdict: id === this.asked ? 'right' : 'wrong', wanted: this.asked }) as const;
  private tell(chosen: string | null): void {
    this.doing = 'told';
    const beside = chosen && chosen !== this.asked ? chosen : null;
    this.draw([{ id: this.asked, said: beside ? 'It was' : undefined }, ...(beside ? [{ id: beside, said: this.own === beside ? 'You pressed' : 'Compare' }] : [])]);
  }
  right(): Promise<boolean> {
    this.tell(null);
    return this.run(this.up(this.asked, 300, 190, this.shown[0].blocks), 900);
  }
  wrong(chosen: string | null): Promise<boolean> {
    this.own = chosen;
    this.tell(chosen);
    return this.explain(250);
  }
  /** Each picture, from left to right. */
  private explain(from: number): Promise<boolean> {
    const first = this.up(this.asked, from, 230, this.shown[0].blocks);
    return this.run([...first, ...(this.shown[1] ? this.up(this.shown[1].id, from + first.length * 230 + 600, 230, this.shown[1].blocks) : [])], 900);
  }
  compare(id: string): Promise<boolean> {
    this.tell(id);
    return this.run(this.up(id, 0, 230, this.shown.at(-1)!.blocks), 900);
  }
}
