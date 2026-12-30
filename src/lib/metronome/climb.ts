/**
 * Speed up: a climb from one tempo to another, with the same number of bars at
 * each. How long it takes is known before it starts, and a small timeline shows
 * it: a neck that gets higher with every tempo.
 */

export interface Climb {
  from: number;
  to: number;
  /** Beats a minute from one step to the next. The last step may be smaller. */
  add: number;
  /** Bars at each tempo. */
  every: number;
}
export function temposOf({ from, to, add }: Climb): number[] {
  const all: number[] = [];
  for (let bpm = from; bpm < to; bpm += add) all.push(bpm);
  return [...all, to];
}
export const barsOf = (climb: Climb): number => temposOf(climb).length * climb.every;

/** Seconds from the first click to a place in the climb, which is in bars and need not be whole. `long` is a bar's length in the note that the tempo counts. */
export function secondsTo(climb: Climb, long: number, bars: number): number {
  let seconds = 0;
  for (const bpm of temposOf(climb)) {
    const here = Math.min(climb.every, bars);
    if (here <= 0) break;
    seconds += (here * long * 60) / bpm;
    bars -= here;
  }
  return seconds;
}

export const many = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;
/** Whole seconds, rounded up, but not because of what a computer adds in the last decimal. */
const whole = (seconds: number): number => Math.max(0, Math.ceil(seconds - 0.001));
/** 1:05, or 1:02:05 from an hour on. */
export function clock(seconds: number): string {
  const s = whole(seconds);
  const two = (n: number) => String(n).padStart(2, '0');
  const [h, m] = [Math.floor(s / 3600), Math.floor((s % 3600) / 60)];
  return `${h ? `${h}:${two(m)}` : m}:${two(s % 60)}`;
}
/** 1 min 5 s. Hours need no seconds. */
export function inWords(seconds: number): string {
  const s = whole(seconds);
  if (s >= 3600) {
    const m = Math.ceil(s / 60);
    return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
  }
  return [s >= 60 && `${Math.floor(s / 60)} min`, (s % 60 || s < 60) && `${s % 60} s`].filter(Boolean).join(' ');
}

/** Heights in the drawing, from the top: room for a number, the highest and the lowest step, the ground, and the numbers of the bars. */
const [HIGH, LOW, GROUND, HEIGHT] = [22, 62, 86, 106];
/** A number and the space to the next, in pixels. */
const APART = 42;
const n2 = (v: number) => Math.round(v * 100) / 100;

/** The steps that get their numbers: as many as there is room for, and always the last. */
export function numbered(steps: number, width: number): number[] {
  const step = width / steps;
  const last = steps - 1;
  const each = Math.ceil(APART / step);
  // the last one's number ends with the drawing
  const free = Math.min(last * step, width - APART) - APART;
  return [...Array.from({ length: Math.ceil(last / each) }, (_, i) => i * each).filter((i) => i * step <= free), last];
}

export class ClimbView {
  private climb: Climb = { from: 80, to: 120, add: 5, every: 4 };
  private width = 0;
  private past: Element | null = null;
  private head: Element | null = null;
  private at: number | null = null;
  private tops: number[] = [];

  /** `tell` has the words for the step that a mouse or finger is on. */
  constructor(private readonly root: HTMLElement, tell: (climb: Climb, step: number) => string) {
    // also when its tab opens, because it has no size before
    new ResizeObserver(() => Math.abs(root.clientWidth - this.width) >= 1 && this.draw()).observe(root);
    const tip = document.createElement('p');
    tip.className = 'cl-tip';
    const out = () => {
      root.querySelector('.is-on')?.classList.remove('is-on');
      tip.remove();
    };
    const over = (e: PointerEvent) => {
      out();
      const steps = root.querySelectorAll('.cl-step');
      const i = Math.floor(((e.clientX - root.getBoundingClientRect().left) / this.width) * steps.length);
      if (!steps[i]) return;
      steps[i].classList.add('is-on');
      tip.textContent = tell(this.climb, i);
      root.append(tip);
      const half = tip.offsetWidth / 2;
      tip.style.left = `${n2(Math.max(half, Math.min(((i + 0.5) / steps.length) * this.width, this.width - half)))}px`;
      tip.style.bottom = `${n2(HEIGHT - this.tops[i] + 5)}px`;
    };
    for (const how of ['pointermove', 'pointerdown'] as const) root.addEventListener(how, over);
    for (const how of ['pointerleave', 'pointercancel'] as const) root.addEventListener(how, out);
  }

  show(climb: Climb): void {
    this.climb = climb;
    this.draw();
  }
  /** How far it is, in bars, or null when it isn't playing. */
  move(bars: number | null): void {
    this.at = bars;
    if (!this.past || !this.head) return;
    const x = n2(bars === null ? 0 : Math.min(1, bars / barsOf(this.climb)) * this.width);
    this.past.setAttribute('width', String(x));
    // no higher than its step, or it would run through the numbers
    const top = this.tops[Math.min(this.tops.length - 1, Math.floor((bars ?? 0) / this.climb.every))] - 4;
    this.head.setAttribute('d', bars === null ? '' : `M${x} ${top}V${GROUND}`);
  }

  private draw(): void {
    const { from, to, every } = this.climb;
    const width = (this.width = this.root.clientWidth);
    const tempos = temposOf(this.climb);
    const each = width / tempos.length;
    this.root.setAttribute('aria-label', tempos.length === 1 ? `${many(every, 'bar')} at ${to}` : `From ${from} to ${to} in ${tempos.length} steps, ${many(every, 'bar')} at each`);
    if (!width) return;
    const top = (bpm: number) => n2(to === from ? (HIGH + LOW) / 2 : LOW - ((bpm - from) / (to - from)) * (LOW - HIGH));
    this.tops = tempos.map(top);
    const line = tempos.map((bpm, i) => `${i ? 'V' : `M0 `}${top(bpm)}H${n2((i + 1) * each)}`).join('');
    const steps = tempos.map((bpm, i) => `<rect class="cl-step" x="${n2(i * each)}" y="${top(bpm)}" width="${n2(each)}" height="${n2(GROUND - top(bpm))}"/>`).join('');
    // frets, unless they would be all there is to see
    const frets = each < 5 ? '' : tempos.slice(1).map((bpm, i) => `M${n2((i + 1) * each)} ${top(bpm)}V${GROUND}`).join('');
    const numbers = numbered(tempos.length, width)
      .map((i) => {
        const end = i > 0 && i * each + APART > width;
        const [x, anchor] = end ? [width, ' text-anchor="end"'] : [n2(i * each), ''];
        return `<text class="cl-bpm" x="${x}" y="${n2(top(tempos[i]) - 7)}"${anchor}>${tempos[i]}</text><text class="cl-bar" x="${x}" y="${HEIGHT - 3}"${anchor}>${i ? '' : 'Bar '}${i * every + 1}</text>`;
      })
      .join('');
    this.root.innerHTML = `<svg viewBox="0 0 ${width} ${HEIGHT}" width="${width}" height="${HEIGHT}" aria-hidden="true"><defs><clipPath id="cl-past"><rect y="0" width="0" height="${GROUND}"/></clipPath></defs>${steps}<path class="cl-past" clip-path="url(#cl-past)" d="${line}V${GROUND}H0Z"/><path class="cl-frets" d="${frets}"/><path class="cl-top" d="${line}"/>${numbers}<path class="cl-head"/></svg>`;
    this.past = this.root.querySelector('#cl-past rect');
    this.head = this.root.querySelector('.cl-head');
    this.move(this.at);
  }
}
