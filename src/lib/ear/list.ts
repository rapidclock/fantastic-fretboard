/**
 * All the sounds of a skill. In Learn they show how well each is known, and a
 * press plays it. In Practice the same list is there to pick from.
 */
import { spoken } from '../harmony/notes';
import { Blocks } from './blocks';
import { exampleOf as chordOf } from './chords';
import { MINOR, SEMIS, type Item, type Skill } from './items';
import { exampleOf as numeralOf } from './progressions';
import { stepsOf } from './scales';

/** Learn: how well it is known. Practice: picked, left out, still to come in Learn, or known but with no other to be told from. */
export type State = 'unmet' | 'met' | 'locked' | 'picked' | 'free' | 'later' | 'alone';
const SAYS: Record<State, string> = { unmet: ', not met yet', met: '', locked: ', locked in', picked: '', free: '', later: ', not learned yet', alone: ', needs another one in its key' };
/** What to draw on a tile. */
function picture(skill: Skill, { id }: Item): { box?: string; note?: string; dots?: number; scale?: boolean } {
  if (skill.id === 'chords') return { box: chordOf(id) };
  if (skill.id === 'progressions') {
    const { name, box } = numeralOf(id);
    return { box, note: name };
  }
  return skill.id === 'scales' ? { scale: true } : { dots: Number(id.split('-')[1]) };
}

export class List {
  private blocks: Blocks | null = null;
  /** What the list shows now. */
  private shown = '';
  constructor(private readonly host: HTMLElement, private readonly press: (id: string) => void) {
    host.addEventListener('click', (e) => {
      const id = (e.target as Element).closest<HTMLElement>('.tile')?.dataset.id;
      if (id) this.press(id);
    });
  }
  show(skill: Skill, stateOf: (id: string) => State): void {
    const all = skill.order.map((id) => skill.items.find((item) => item.id === id)!);
    if (skill.id === 'intervals') {
      if (this.shown !== skill.id) {
        const host = document.createElement('div');
        this.host.replaceChildren(host);
        this.blocks = new Blocks(host, this.press);
      }
      this.blocks!.show(all.map(({ id, label, small, tint }) => {
        const state = stateOf(id);
        const mark = state === 'locked' || state === 'picked' || state === 'free' ? state : undefined;
        return { at: SEMIS[id], id, label: label.replace('/', '<br>'), tint, look: state === 'unmet' || state === 'later' ? 'open' : undefined, mark, off: state === 'later', says: `, ${small}${SAYS[state]}` };
      }));
    } else if (this.shown !== skill.id) {
      this.blocks = null;
      this.host.replaceChildren(...all.flatMap((item, i) => {
        const tile = this.tile(skill, item);
        // the chords of a major key, and those of a minor one
        if (skill.id !== 'progressions' || i % 5) return [tile];
        const name = document.createElement('p');
        name.className = 'row-name';
        name.textContent = MINOR.includes(item.id) ? 'In a minor key' : 'In a major key';
        return [name, tile];
      }));
    }
    this.shown = skill.id;
    this.host.className = skill.id === 'intervals' ? 'is-stairs' : 'is-tiles';
    this.host.dataset.skill = skill.id;
    for (const tile of this.host.querySelectorAll<HTMLButtonElement>('.tile')) {
      const state = stateOf(tile.dataset.id!);
      tile.className = `tile is-${state === 'alone' ? 'later' : state}`;
      tile.disabled = state === 'later' || state === 'alone';
      tile.setAttribute('aria-label', spoken(`${tile.dataset.name}${SAYS[state]}`));
      if (state === 'picked' || state === 'free') tile.setAttribute('aria-pressed', String(state === 'picked'));
      else tile.removeAttribute('aria-pressed');
    }
  }
  private tile(skill: Skill, item: Item): HTMLElement {
    const tile = document.createElement('button');
    const { box, note, dots, scale } = picture(skill, item);
    tile.type = 'button';
    tile.className = 'tile';
    tile.dataset.id = item.id;
    const small = note ?? (skill.id === 'play' ? item.small : '');
    tile.dataset.name = [item.label, small].filter(Boolean).join(', ');
    tile.innerHTML = `<span class="name"><b>${item.label}</b>${small ? `<small>${small}</small>` : ''}</span>${box ?? (dots ? `<span class="dots">${'<i></i>'.repeat(dots)}</span>` : '')}`;
    if (scale) {
      const steps = document.createElement('div');
      new Blocks(steps).show(stepsOf(item.id).map(({ at, tint }) => ({ at, tint, label: '' })));
      tile.append(steps);
    }
    return tile;
  }
  /** What is being heard. */
  light(id: string | null): void {
    if (this.blocks) return this.blocks.light(id ? [SEMIS[id]] : []);
    for (const on of this.host.querySelectorAll('.is-on')) on.classList.remove('is-on');
    if (id) this.host.querySelector(`[data-id="${CSS.escape(id)}"]`)?.classList.add('is-on');
  }
}
