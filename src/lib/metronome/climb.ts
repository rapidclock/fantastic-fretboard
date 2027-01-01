/**
 * Speed up: a climb from one tempo to another, with the same number of bars at
 * each, which then stays at the last one. How long it takes to get there is
 * known before it starts, and a small timeline shows it: a neck that gets
 * higher with every tempo, and goes on at the last.
 */

export interface Climb {
  from: number;
  to: number;
  /** Beats a minute from one step to the next. The last step may be smaller. */
  add: number;
  /** Bars at each tempo but the last, which has no end. */
  every: number;
}
export function temposOf({ from, to, add }: Climb): number[] {
  const all: number[] = [];
  for (let bpm = from; bpm < to; bpm += add) all.push(bpm);
  return [...all, to];
}
/** Bars before the last tempo. */
export const barsOf = (climb: Climb): number => (temposOf(climb).length - 1) * climb.every;

/** Seconds from the first click to a place in the climb or after it, which is in bars and need not be whole. `long` is a bar's length in the note that the tempo counts. */
export function secondsTo(climb: Climb, long: number, bars = barsOf(climb)): number {
  let seconds = 0;
  for (const bpm of temposOf(climb)) {
    const here = bpm === climb.to ? bars : Math.min(climb.every, bars);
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

/** How wide each step is. The last one goes on, so it is as wide as its number needs, or as the others if they are wider. */
export function widths(steps: number, width: number): { each: number; last: number } {
  const last = steps === 1 ? width : Math.max(APART, width / steps);
  return { each: steps === 1 ? 0 : (width - last) / (steps - 1), last };
}
/** The steps that get their numbers: as many as there is room for, and always the last. */
export function numbered(steps: number, width: number): number[] {
  const { each } = widths(steps, width);
  const last = steps - 1;
  const nth = Math.ceil(APART / each);
  return [...Array.from({ length: last }, (_, i) => i).filter((i) => i % nth === 0 && (last - i) * each >= APART), last];
}

export class ClimbView {
  private climb: Climb = { from: 80, to: 120, add: 5, every: 4 };
  private width = 0;
  private past: Element | null = null;
  private head: Element | null = null;
  private at: number | null = null;
  private waits = false;
  private tops: number[] = [];
  private each = 0;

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
      const x = e.clientX - root.getBoundingClientRect().left;
      if (!steps.length || x < 0 || x >= this.width) return;
      const last = steps.length - 1;
      const i = last && Math.min(last, Math.floor(x / this.each));
      steps[i].classList.add('is-on');
      tip.textContent = tell(this.climb, i);
      root.append(tip);
      const half = tip.offsetWidth / 2;
      const middle = i < last ? (i + 0.5) * this.each : (i * this.each + this.width) / 2;
      tip.style.left = `${n2(Math.max(half, Math.min(middle, this.width - half)))}px`;
      tip.style.bottom = `${n2(HEIGHT - this.tops[i] + 5)}px`;
    };
    for (const how of ['pointermove', 'pointerdown'] as const) root.addEventListener(how, over);
    for (const how of ['pointerleave', 'pointercancel'] as const) root.addEventListener(how, out);
  }

  show(climb: Climb): void {
    this.climb = climb;
    this.draw();
  }
  /** How far it is, in bars, or null when it isn't playing. At the last tempo there is nothing left to go through, unless it still waits for the next bar to get there. */
  move(bars: number | null, waits = false): void {
    this.at = bars;
    this.waits = waits;
    if (!this.width || !this.past || !this.head) return; // it has no size while another tab is open
    const step = Math.floor((bars ?? 0) / this.climb.every);
    const there = bars !== null && !waits && step >= this.tops.length - 1;
    const x = n2(there ? this.width : ((bars ?? 0) / this.climb.every) * this.each);
    this.past.setAttribute('width', String(x));
    // no higher than its step, or it would run through the numbers
    this.head.setAttribute('d', bars === null || there ? '' : `M${x} ${this.tops[step] - 4}V${GROUND}`);
  }

  private draw(): void {
    const { from, to, every } = this.climb;
    const width = (this.width = this.root.clientWidth);
    const tempos = temposOf(this.climb);
    const { each, last } = widths(tempos.length, width);
    this.each = each;
    this.root.setAttribute('aria-label', tempos.length === 1 ? `Stays at ${to}` : `From ${from} to ${to} in ${many(tempos.length - 1, 'step')} of ${many(every, 'bar')}, then stays at ${to}`);
    if (!width) return;
    const top = (bpm: number) => n2(to === from ? (HIGH + LOW) / 2 : LOW - ((bpm - from) / (to - from)) * (LOW - HIGH));
    this.tops = tempos.map(top);
    const line = tempos.map((bpm, i) => `${i ? 'V' : `M0 `}${top(bpm)}H${n2(i < tempos.length - 1 ? (i + 1) * each : width)}`).join('');
    const under = `${line}V${GROUND}H0Z`;
    const steps = tempos.map((bpm, i) => `<rect class="cl-step" x="${n2(i * each)}" y="${top(bpm)}" width="${n2(i < tempos.length - 1 ? each : last)}" height="${n2(GROUND - top(bpm))}"/>`).join('');
    // frets, unless they would be all there is to see
    const frets = each < 5 ? '' : tempos.slice(1).map((bpm, i) => `M${n2((i + 1) * each)} ${top(bpm)}V${GROUND}`).join('');
    const numbers = numbered(tempos.length, width)
      .map((i) => {
        const x = n2(i * each);
        return `<text class="cl-bpm" x="${x}" y="${n2(top(tempos[i]) - 7)}">${tempos[i]}</text><text class="cl-bar" x="${x}" y="${HEIGHT - 3}">${i ? '' : 'Bar '}${i * every + 1}</text>`;
      })
      .join('');
    this.root.innerHTML = `<svg viewBox="0 0 ${width} ${HEIGHT}" width="${width}" height="${HEIGHT}" aria-hidden="true"><defs><clipPath id="cl-past"><rect y="0" width="0" height="${GROUND}"/></clipPath><linearGradient id="cl-on" gradientUnits="userSpaceOnUse" x1="${n2(width - last * 0.7)}" x2="${width}"><stop stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient><mask id="cl-open" maskUnits="userSpaceOnUse" x="-3" y="0" width="${width + 3}" height="${HEIGHT}"><rect x="-3" width="${width + 3}" height="${HEIGHT}" fill="url(#cl-on)"/></mask></defs><g mask="url(#cl-open)"><path class="cl-wood" d="${under}"/>${steps}<path class="cl-past" clip-path="url(#cl-past)" d="${under}"/><path class="cl-frets" d="${frets}"/><path class="cl-top" d="${line}"/></g>${numbers}<path class="cl-head"/></svg>`;
    this.past = this.root.querySelector('#cl-past rect');
    this.head = this.root.querySelector('.cl-head');
    this.move(this.at, this.waits);
  }
}
