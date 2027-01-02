/** One chord: what kind is it? The same shape family every time, so that only the kind changes. */
import { drawBox } from '../chord-box';
import { chord, symbolOf, type Chord } from '../harmony/chords';
import { rootNames } from '../harmony/notes';
import { shapesFor, voicesOf, type Shape } from '../harmony/shapes';
import { pitchClassAt } from '../theory';
import { other, pick, type Drill, type Page, type Part, type Words } from './drill';
import { CHANGE, itemOf, PARENT, skillOf } from './items';
import { perform, spotsOfFrets, type Beat } from './sound';

/** Ids of the shapes of each kind with its root on the A string, each only a note or so away from the next. */
const A_SHAPES: Record<string, string> = { aug: 'aug:A2' };
const E_SHAPES: Record<string, string> = { maj7: 'maj7:E2' };
/** Strings and frets of the roots: low enough that every shape stays below fret 12. Not C♯, which is called D♭ for some types and C♯ for others. */
const PLACES: [string: 0 | 1, fret: number][] = [[1, 2], [1, 3], [1, 5], [1, 7], [0, 3], [0, 5], [0, 6], [0, 7], [0, 8]];
type Place = (typeof PLACES)[number];
const ON_C: Place = [1, 3];
const nameOf = (id: string): string => itemOf(skillOf('chords'), id).label;
const inText = (id: string): string => itemOf(skillOf('chords'), id).name;
export interface Card {
  id: string;
  chord: Chord;
  shape: Shape;
  said?: string;
}
/** A kind of chord in the same place of the neck. */
export function cardAt([string, fret]: Place, id: string): Card {
  const family = string ? A_SHAPES[id] ?? `${id}:A1` : E_SHAPES[id] ?? `${id}:E1`;
  const pitch = pitchClassAt(string, fret);
  const root = rootNames(pitch)[0];
  const c = chord(root, id);
  const shape = shapesFor(c).find((s) => s.id === family && s.frets[string] === fret);
  if (!shape) throw new Error(`no ${family} on fret ${fret}`);
  return { id, chord: c, shape };
}
const boxOf = ({ chord, shape: { frets, fingers } }: Card, room: readonly number[] = []): string => drawBox({ frets, fingers, voices: voicesOf(chord, frets), labels: 'degrees', room });
/** A small drawing for the list of all kinds. */
export const exampleOf = (id: string): string => boxOf(cardAt(ON_C, id));

export class Chords implements Drill {
  keys = 'beside' as const;
  private page!: Page;
  private host!: HTMLElement;
  private place: Place = ON_C;
  private asked = 'maj';
  private doing: 'teach' | 'ask' | 'told' = 'ask';
  /** The next question comes by itself: nothing may stop what plays. */
  private busy = false;
  private cards: Card[] = [];
  /** What they pressed. */
  private own: string | null = null;

  open(stage: HTMLElement, page: Page): void {
    this.page = page;
    stage.innerHTML = '<div class="shown boxes"></div>';
    this.host = stage.firstElementChild as HTMLElement;
    this.host.onclick = (e) => {
      const at = (e.target as Element).closest<HTMLElement>('.card')?.dataset.i;
      if (at !== undefined && this.cards[Number(at)] && !this.busy) void perform([this.strum(Number(at), 0)], 1300);
    };
    this.place = other(PLACES, this.place);
    this.draw([]);
  }
  /** Boxes side by side. Without any, one that is still empty. */
  private draw(cards: Card[]): void {
    this.cards = cards;
    const room = cards.flatMap(({ shape }) => shape.frets.filter((f): f is number => f != null));
    const box = (card: Card, i: number) => `<figure class="card" data-i="${i}">${boxOf(card, room)}<figcaption><b>${symbolOf(card.chord)}</b>${card.said ? `<span>${card.said}</span>` : ''}</figcaption></figure>`;
    const empty = `<figure class="card is-empty" data-i="0">${drawBox({ frets: [1, 1, 1, 1, 1, 1], fingers: [1, 1, 1, 1, 1, 1], voices: [null, null, null, null, null, null], labels: 'fingers' })}<figcaption><b>?</b></figcaption></figure>`;
    this.host.innerHTML = cards.length ? cards.map(box).join('') : empty;
    if (cards.length !== 2) return;
    // what makes the difference
    const [a, b] = cards.map(({ shape }) => shape.frets);
    b.forEach((fret, s) => {
      if (fret === a[s]) return;
      for (const [i, f] of [[0, a[s]], [1, fret]] as const) this.card(i)?.querySelector(`[data-at="${s}-${f}"]`)?.classList.add('is-changed');
    });
  }
  private card = (i: number) => this.host.querySelector(`.card[data-i="${i}"]`);
  private light(i: number | null, spot?: string): void {
    for (const on of this.host.querySelectorAll('.is-on, .rings')) on.classList.remove('is-on', 'rings');
    if (i === null) return;
    const card = this.card(i) as HTMLElement | null;
    card?.getBoundingClientRect(); // starts its motion again
    if (spot) card?.querySelector(`[data-at="${spot}"]`)?.classList.add('is-on');
    else card?.classList.add('rings');
  }
  private strum = (i: number, at: number, card = this.cards[i]): Beat => ({ at, spots: spotsOfFrets(card.shape.frets), each: () => this.light(i) });

  teach(id: string): Promise<boolean> {
    this.doing = 'teach';
    this.asked = id;
    this.busy = false;
    // next to the one that it comes from
    this.draw([...(PARENT[id] ? [PARENT[id]] : []), id].map((one) => ({ ...cardAt(this.place, one), said: nameOf(one) })));
    return this.all(0);
  }
  /** Every drawing, from left to right. */
  private all = (from: number): Promise<boolean> => perform(this.cards.map((_, i) => this.strum(i, from + i * 1500)), 1400);
  lesson(id: string): Words {
    return { more: PARENT[id] ? `First ${inText(PARENT[id])}, then ${inText(id)}: ${CHANGE[id]}.` : 'Listen to how it sounds, not to which letter it is.' };
  }
  sample = (id: string): Promise<boolean> => perform([{ at: 0, spots: spotsOfFrets(cardAt(ON_C, id).shape.frets) }], 1400);

  askable = (_: string, met: readonly string[]): boolean => met.length > 1;
  ask(id: string): Promise<boolean> {
    // another letter each time: two of them have two places
    this.place = pick(PLACES.filter((place) => pitchClassAt(...place) !== pitchClassAt(...this.place)));
    this.doing = 'ask';
    this.asked = id;
    this.busy = false;
    this.draw([]);
    return this.again();
  }
  question = (): Part[] => [{ text: 'Which type of chord is it?' }];
  how = (): string => 'One chord. Its letter changes every time, and only the type counts.';
  again(): Promise<boolean> {
    if (this.doing !== 'ask') return this.all(0);
    const beat = this.strum(0, 120, cardAt(this.place, this.asked));
    return perform([{ ...beat, each: () => (beat.each!(), this.page.heard()) }], 1200);
  }
  judge = (id: string | null) => ({ verdict: id === this.asked ? 'right' : 'wrong', wanted: this.asked }) as const;
  private tell(beside: string | null): void {
    this.doing = 'told';
    const more = beside && beside !== this.asked ? beside : null;
    this.draw([{ ...cardAt(this.place, this.asked), said: more ? 'It was' : '' }, ...(more ? [{ ...cardAt(this.place, more), said: more === this.own ? 'You pressed' : 'Compare' }] : [])]);
  }
  right(): Promise<boolean> {
    this.busy = true;
    this.own = null;
    this.tell(null);
    return perform([this.strum(0, 300)], 1250);
  }
  wrong(chosen: string | null): Promise<boolean> {
    this.own = chosen;
    this.tell(chosen);
    return this.all(300);
  }
  compare(id: string): Promise<boolean> {
    this.tell(id);
    return perform([this.strum(id === this.asked ? 0 : 1, 0)], 1300);
  }
}
