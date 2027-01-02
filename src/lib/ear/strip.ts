/** Everything there is to hear, as boxes from left to right. What belongs together has a line under it that says what it is for. Each box lights up as it sounds. */
export interface Chip {
  text: string;
  /** A few small words below it, as HTML. */
  small?: string;
  /** Its color, as classes of intervals.css. */
  tint?: string;
  unknown?: boolean;
}
const look = ({ tint, unknown }: Chip): string => `chip${tint ? ` iv ${tint}` : unknown ? ' is-unknown' : ''}`;
const inside = ({ text, small }: Chip): string => (small ? `<b>${text}</b><small>${small}</small>` : text);
export interface Group {
  /** Where it may go on in a second line, it has a bar: "Sets the key:|C is 1". */
  says: string;
  chips: readonly Chip[];
  /** The one to listen to. */
  main?: boolean;
}
export class Strip {
  private chips: HTMLElement[] = [];
  constructor(private readonly host: HTMLElement) {}
  show(groups: readonly Group[]): void {
    this.host.hidden = !groups.length;
    const chip = (one: Chip) => `<span class="${look(one)}">${inside(one)}</span>`;
    this.host.innerHTML = groups.map(({ says, chips, main }) => `<li${main ? ' class="is-main"' : ''}><div>${chips.map(chip).join('')}</div><p>${says.split('|').map((part) => `<span>${part}</span>`).join(' ')}</p></li>`).join('');
    this.chips = [...this.host.querySelectorAll<HTMLElement>('.chip')];
  }
  light(i: number | null): void {
    for (const on of this.chips) on.classList.remove('is-on');
    if (i !== null) this.chips[i]?.classList.add('is-on');
  }
  /** An unknown one gets its name. */
  reveal(i: number, one: Chip): void {
    const chip = this.chips[i];
    if (!chip) return;
    chip.className = look(one);
    chip.innerHTML = inside(one);
  }
  /** The next one to find. */
  next(i: number | null): void {
    this.chips.forEach((chip, n) => chip.classList.toggle('is-next', n === i));
  }
}
