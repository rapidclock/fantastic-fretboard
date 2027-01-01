/**
 * Draws the bar as a piece of neck. Time runs from left to right, a fret wire
 * ends every beat, and the clicks lie on strings: the heavier the string, the
 * heavier the click. Long bars go on in another row.
 */
import { beatsOf, type Meter } from './meter';
import { barsIn, grooveOf, placeOf, type State } from './pattern';
import { DRUMS } from './sounds';

export interface Row {
  /** Beats of the pattern, from the first up to the one after the last. */
  from: number;
  to: number;
}
export interface Spot {
  beat: number;
  /** From 0 up to 1 within its beat. */
  at: number;
  lanes: number;
  /** Where the dots are, by string. */
  dots: Map<number, SVGElement>;
}
interface Look {
  gutter: number;
  pad: number;
  /** Between two strings. */
  gap: number;
  /** The height under the wood, and how far down in it the counts stand. */
  under: number;
  count: number;
  /** The narrowest that a step may get. */
  step: number;
}
export interface Geometry extends Look {
  /** Of the widest row. A shorter one leaves the rest open, so that a beat is as long in every row. */
  width: number;
  rows: Row[];
  /** Pixels for one of the bottom number's notes. */
  unit: number;
  /** From the fret wire to the first click behind it. */
  inset: number;
  lanes: number;
  wood: number;
}

export const laneNames = (state: State): string[] => {
  if (state.kind === 'click') return ['Loud', 'Medium', 'Soft'];
  if (state.kind === 'poly') return [String(state.grid.length), String(state.across)];
  return grooveOf(state.from)!.drums.map((drum) => DRUMS[drum]);
};
/** From thick to thin. */
const GAUGES = [5.4, 3.4, 1.9];
const SIZES = [18, 15, 11.5];
const n1 = (v: number) => Math.round(v * 10) / 10;

/** How many beats go in each row: as many as fit, the same number in every row, and never the end of one bar with the start of the next. */
export function rowsOf(lengths: readonly number[], bars: number, fits: (from: number, to: number) => boolean): Row[] {
  const total = lengths.length;
  if (fits(0, total)) return [{ from: 0, to: total }];
  const beats = total / bars;
  let each = beats;
  const split = (n: number) => {
    const rows: Row[] = [];
    for (let bar = 0; bar < bars; bar++) for (let from = bar * beats; from < (bar + 1) * beats; from += n) rows.push({ from, to: Math.min(from + n, (bar + 1) * beats) });
    return rows;
  };
  while (each > 1 && !split(each).every(({ from, to }) => fits(from, to))) each--;
  // 3 and 1 look better as 2 and 2
  while (each > 1 && Math.ceil(beats / (each - 1)) === Math.ceil(beats / each)) each--;
  return split(each);
}

/** `low` for a window without much height. */
export function measure(state: State, width: number, low = false): Geometry {
  const small = width < 620;
  let look: Look = small ? { gutter: 63, pad: 22, gap: 38, under: 33, count: 25, step: 30 } : { gutter: 92, pad: 32, gap: 54, under: 50, count: 34, step: 34 };
  const beats = beatsOf(state.meter);
  const lengths = state.grid.map((_, i) => beats[i % beats.length].length);
  const room = width - look.gutter;
  /** Steps to the bottom number's note, where they are closest. */
  const dense = state.kind === 'poly' ? state.across / beats.length : Math.max(...state.grid.map((steps, i) => steps.length / lengths[i]));
  const least = Math.max(look.step * dense, look.step * 1.4);
  const units = (from: number, to: number) => lengths.slice(from, to).reduce((a, b) => a + b, 0);
  const rows = rowsOf(lengths, barsIn(state), (from, to) => units(from, to) * least <= room);
  const unit = room / Math.max(...rows.map(({ from, to }) => units(from, to)));
  const lanes = laneNames(state).length;
  // the dial still has to go under it
  if (small && rows.length > 1) look = { ...look, pad: 17, gap: 30, under: 30, count: 23 };
  if (!small && low) look = { ...look, pad: 25, gap: 42, under: 42, count: 30 };
  // in one row, two strings lie on a board as high as that for three, so that nothing below it moves when the pattern changes
  const pad = rows.length > 1 ? look.pad : look.pad + (look.gap * (3 - lanes)) / 2;
  return { ...look, pad, width, rows, unit, inset: Math.min(unit / dense / 2, small ? 22 : 32), lanes, wood: pad * 2 + look.gap * (lanes - 1) };
}

/** What a player counts on each step, and whether it is one of the numbers that the bar is felt in. */
export function countOf({ bottom }: Meter, before: number, beat: number, step: number, steps: number, length: number): { text: string; main: boolean } {
  if (bottom >= 8) {
    const each = steps / length;
    if (step % each === 0) return { text: String(before + step / each + 1), main: step === 0 };
    return { text: each === 2 ? '&' : '', main: false };
  }
  if (step === 0) return { text: String(beat + 1), main: true };
  if (steps === 8) return { text: step % 2 ? '' : ['', 'e', '&', 'a'][step / 2], main: false };
  return { text: ({ 2: ['', '&'], 3: ['', '&', 'a'], 4: ['', 'e', '&', 'a'] } as Record<number, string[]>)[steps]?.[step] ?? '', main: false };
}
const spokenCount = (text: string, step: number) => (text === '&' ? 'and' : text || `step ${step + 1}`);

export function drawBar(state: State, g: Geometry, id: string): string {
  const { meter, grid, kind, swing, across } = state;
  const beats = beatsOf(meter);
  const names = laneNames(state);
  const lane = (l: number) => g.pad + (g.lanes - 1 - l) * g.gap;
  const lengthOf = (b: number) => beats[b % beats.length].length;
  const scale = g.gap / 54;
  return g.rows
    .map(({ from, to }, r) => {
      let x = g.gutter;
      const lefts = new Map<number, number>();
      for (let b = from; b < to; b++) {
        lefts.set(b, x);
        x += lengthOf(b) * g.unit;
      }
      const end = x;
      const height = g.wood + g.under;
      let h = `<defs><linearGradient id="${id}-${r}" x2="0" y2="1"><stop class="nk-w1"/><stop class="nk-w2" offset=".5"/><stop class="nk-w3" offset="1"/></linearGradient><clipPath id="${id}-c${r}"><rect x="${g.gutter}" width="${n1(end - g.gutter)}" height="${g.wood}" rx="7"/></clipPath></defs>`;
      h += `<g clip-path="url(#${id}-c${r})"><rect x="${g.gutter}" width="${n1(end - g.gutter)}" height="${g.wood}" fill="url(#${id}-${r})"/>${grain(g.gutter, end, g.wood, r)}`;
      for (let b = from; b < to; b++) h += `<rect class="mt-beat" data-b="${b}" x="${n1(lefts.get(b)!)}" width="${n1(lengthOf(b) * g.unit)}" height="${g.wood}"/>`;
      h += `<g class="mt-head"><rect class="mt-trail" x="-110" width="110" height="${g.wood}" fill="url(#${id}-t)"/><rect class="mt-edge" x="-1.5" width="3" height="${g.wood}"/></g>`;
      for (let b = from; b < to; b++) {
        const wire = lefts.get(b)! + lengthOf(b) * g.unit;
        const closes = (b + 1) % beats.length === 0;
        if (closes && b + 1 === to && r === g.rows.length - 1) h += `<rect class="nk-nut" x="${n1(wire - 6)}" width="6" height="${g.wood}"/>`;
        else if (closes && b + 1 < to) h += `<rect class="nk-nut" x="${n1(wire - 3)}" width="6" height="${g.wood}"/>`;
        else if (b + 1 < to || r < g.rows.length - 1) h += `<rect class="nk-fret" x="${n1(wire - 1.6)}" width="3.2" height="${g.wood}"/><rect class="nk-fret-shine" x="${n1(wire - 0.9)}" width="1" height="${g.wood}"/>`;
      }
      for (let l = 0; l < g.lanes; l++) {
        const y = lane(l);
        const line = `M${g.gutter} ${y}Q${n1((g.gutter + end) / 2)} ${y} ${n1(end)} ${y}`;
        h += `<path class="nk-shadow" d="M${g.gutter} ${y + 3}H${n1(end)}" stroke-width="${n1(GAUGES[l] * scale)}"/><path class="nk-string ${l < 2 ? 'nk-wound' : 'nk-plain'}" data-line="${l}" d="${line}" stroke-width="${n1(GAUGES[l] * scale)}"/>`;
      }
      h += '</g>';
      names.forEach((name, l) => {
        const words = g.gutter < 80 && name.includes(' ') ? name.split(' ') : [name];
        h += words.map((word, i) => `<text class="mt-lane" x="${g.gutter - 12}" y="${n1(lane(l) + 5 + (i - (words.length - 1) / 2) * 14)}" text-anchor="end">${word}</text>`).join('');
      });

      const dot = (b: number, at: number, l: number, on: boolean) => {
        const cx = n1(lefts.get(b)! + at * lengthOf(b) * g.unit + g.inset);
        const size = kind === 'poly' ? 17 : SIZES[l];
        return on
          ? `<circle class="mt-dot mt-dot-${l}" data-b="${b}" data-at="${at}" data-l="${l}" cx="${cx}" cy="${lane(l)}" r="${n1(Math.min(size * scale, (g.unit * lengthOf(b)) / 2.2))}"/>`
          : `<circle class="mt-hole" cx="${cx}" cy="${lane(l)}" r="3"/>`;
      };
      let dots = '';
      let press = '';
      let counts = '';
      let before = beats.slice(0, from % beats.length).reduce((sum, b) => sum + b.length, 0);
      for (let b = from; b < to; b++) {
        const left = lefts.get(b)!;
        const length = lengthOf(b);
        const wide = length * g.unit;
        if (b % beats.length === 0) before = 0;
        const count = (at: number, step: number, steps: number) => {
          const { text, main } = countOf(meter, before, b % beats.length, step, steps, length);
          if (text) counts += `<text class="mt-count${main ? ' is-main' : ''}" data-b="${b}" data-at="${at}" x="${n1(left + at * wide + g.inset)}" y="${g.wood + g.count}" text-anchor="middle">${text}</text>`;
        };
        if (kind === 'poly') {
          dots += dot(b, 0, 0, true);
          count(0, 0, 1);
          for (let i = 0; i < across; i++) if (Math.floor((i * beats.length) / across) === b) dots += dot(b, ((i * beats.length) % across) / across, 1, true);
        } else {
          const steps = grid[b].length;
          const ats = grid[b].map((_, i) => placeOf(i, steps, length, swing));
          ats.forEach((at, i) => {
            count(at, i, steps);
            // a finger lands anywhere up to halfway to the next step
            const [a, z] = [i ? ((ats[i - 1] + at) / 2) * wide + g.inset : 0, i < steps - 1 ? ((at + ats[i + 1]) / 2) * wide + g.inset : wide];
            for (let l = 0; l < g.lanes; l++) {
              const on = !!(grid[b][i] & (1 << l));
              dots += dot(b, at, l, on);
              const { text } = countOf(meter, before, b % beats.length, i, steps, length);
              const bar = barsIn(state) > 1 ? `Bar ${Math.floor(b / beats.length) + 1}, ` : '';
              const beat = meter.bottom < 8 && i ? `${(b % beats.length) + 1} ` : '';
              const top = l === g.lanes - 1 ? 0 : lane(l) - g.gap / 2;
              const bottom = l === 0 ? g.wood : lane(l) + g.gap / 2;
              press += `<rect class="mt-press" role="button" tabindex="-1" aria-pressed="${on}" aria-label="${bar}${beat}${spokenCount(text, i)}, ${names[l]}" data-b="${b}" data-i="${i}" data-l="${l}" x="${n1(left + a)}" y="${top}" width="${n1(z - a)}" height="${bottom - top}"/>`;
            }
          });
        }
        before += length;
      }
      if (!r) h += `<defs><linearGradient id="${id}-t"><stop class="mt-t1"/><stop class="mt-t2" offset="1"/></linearGradient></defs>`;
      return `<svg class="mt-row" data-r="${r}" viewBox="0 0 ${n1(g.width)} ${height}" width="${n1(g.width)}" height="${height}">${h}<g aria-hidden="true">${dots}${counts}</g>${press}</svg>`;
    })
    .join('');
}

/** Always the same grain, a little different in every row. */
function grain(from: number, to: number, height: number, row: number): string {
  let seed = 77 + row * 131;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let d = '';
  for (let i = 0; i < height / 8; i++) {
    const y = ((i + next()) / (height / 8)) * height;
    const drift = (next() - 0.5) * 10;
    const [a, z] = [next() < 0.5 ? from : from + next() * (to - from) * 0.6, next() < 0.5 ? to : to - next() * (to - from) * 0.4];
    d += `M${n1(a)} ${n1(y)}C${n1(a + (z - a) * 0.3)} ${n1(y + drift)} ${n1(a + (z - a) * 0.65)} ${n1(y - drift)} ${n1(z)} ${n1(y + drift * 0.4)}`;
  }
  return `<path class="nk-grain" d="${d}"/>`;
}

/** Runs the drawing: lights what sounds, moves the line through the bar and lets the strings swing. */
export class BarView {
  private g: Geometry | null = null;
  private state: State | null = null;
  private spots: Spot[] = [];
  private lengths: number[] = [];
  private rows: { row: Row; head: SVGElement; strings: SVGElement[]; end: number }[] = [];
  /** Strings that move: how far, and since when. */
  private swinging = new Map<string, { line: SVGElement; y: number; end: number; far: number; since: number }>();
  private beats: SVGElement[] = [];
  private counts: SVGElement[] = [];
  private lit: SVGElement[] = [];
  private last: { bar: number; beat: number; phase: number } | null = null;
  private focus = '0-0-1';

  constructor(private readonly box: HTMLElement, private readonly press: (beat: number, step: number, lane: number) => void, private readonly still: () => boolean, private readonly low: () => boolean) {
    box.addEventListener('click', (e) => {
      const spot = (e.target as Element).closest<SVGElement>('.mt-press');
      if (!spot) return;
      this.focus = this.nameOf(spot);
      this.press(Number(spot.dataset.b), Number(spot.dataset.i), Number(spot.dataset.l));
    });
    box.addEventListener('keydown', (e) => this.key(e));
  }

  show(state: State): void {
    this.state = state;
    const width = this.box.clientWidth;
    if (!width) return;
    const had = this.box.contains(document.activeElement);
    this.g = measure(state, width, this.low());
    this.box.innerHTML = drawBar(state, this.g, 'mt');
    this.box.dataset.rows = String(this.g.rows.length);
    const beats = beatsOf(state.meter);
    this.lengths = state.grid.map((_, i) => beats[i % beats.length].length);
    const all = <T extends Element>(what: string, inside: ParentNode = this.box) => [...inside.querySelectorAll<T & SVGElement>(what)];
    this.rows = all('.mt-row').map((svg, r) => {
      const row = this.g!.rows[r];
      const units = this.lengths.slice(row.from, row.to).reduce((a, b) => a + b, 0);
      return { row, head: svg.querySelector<SVGElement>('.mt-head')!, strings: all('[data-line]', svg), end: this.g!.gutter + units * this.g!.unit };
    });
    this.beats = all('.mt-beat');
    this.counts = all('.mt-count');
    const spots = new Map<string, Spot>();
    for (const dot of all('.mt-dot')) {
      const { b, at, l } = dot.dataset as Record<string, string>;
      const key = `${b} ${at}`;
      const spot = spots.get(key) ?? { beat: Number(b), at: Number(at), lanes: 0, dots: new Map() };
      spot.lanes |= 1 << Number(l);
      spot.dots.set(Number(l), dot);
      spots.set(key, spot);
    }
    this.spots = [...spots.values()].sort((a, b) => a.beat - b.beat || a.at - b.at);
    this.swinging.clear();
    this.lit = [];
    const target = this.find(this.focus) ?? this.box.querySelector<SVGElement>('.mt-press');
    if (target) {
      this.focus = this.nameOf(target);
      target.setAttribute('tabindex', '0');
      if (had) target.focus({ preventScroll: true });
    }
  }

  /** Everything at rest. */
  rest(): void {
    this.last = null;
    this.light([]);
    for (const { head } of this.rows) head.style.visibility = 'hidden';
    this.box.classList.remove('is-playing', 'is-silent');
    this.swing(performance.now(), true);
  }

  /** Called for every frame with the place that can be heard now. */
  move(bar: number, beat: number, phase: number, silent: boolean, now: number): void {
    const { g, state, last } = this;
    if (!g || !state || beat >= this.lengths.length) return;
    this.box.classList.add('is-playing');
    this.box.classList.toggle('is-silent', silent);
    const on = this.rows.findIndex(({ row }) => beat >= row.from && beat < row.to);
    const { row, end } = this.rows[on];
    const units = (from: number, to: number) => this.lengths.slice(from, to).reduce((a, b) => a + b, 0);
    let x = g.gutter + (units(row.from, beat) + phase * this.lengths[beat]) * g.unit + g.inset;
    let at = on;
    if (x > end) {
      // between the last wire and the first click of the next row
      x -= end - g.gutter;
      at = (on + 1) % this.rows.length;
    }
    this.rows.forEach(({ head }, r) => {
      head.style.visibility = r === at && !this.still() && !silent ? 'visible' : 'hidden';
      if (r === at) head.setAttribute('transform', `translate(${n1(x)} 0)`);
    });
    // everything that was passed since the last frame
    const jumped = !last || bar !== last.bar || beat < last.beat;
    const passed = this.spots.filter((s) => {
      const reached = s.beat < beat || (s.beat === beat && s.at <= phase);
      const before = last && !jumped && (s.beat < last.beat || (s.beat === last.beat && s.at <= last.phase));
      const recent = s.beat === beat || (!jumped && s.beat === beat - 1);
      return reached && !before && recent;
    });
    if (!silent) for (const s of passed) this.strike(s, now);
    if (!last || bar !== last.bar || beat !== last.beat || passed.length) {
      const counted = (e: SVGElement) => Number(e.dataset.b) === beat && Number(e.dataset.at) <= phase + 1e-9;
      const count = this.counts.filter(counted).pop();
      this.light([this.beats[beat], ...(count ? [count] : [])]);
    }
    this.last = { bar, beat, phase };
    this.swing(now);
  }

  private light(next: SVGElement[]): void {
    for (const e of this.lit) if (!next.includes(e)) e.classList.remove('is-now');
    for (const e of next) e.classList.add('is-now');
    this.lit = next;
  }
  private strike(spot: Spot, now: number): void {
    const r = this.rows.findIndex(({ row }) => spot.beat >= row.from && spot.beat < row.to);
    for (const [lane, dot] of spot.dots) {
      if (this.still()) {
        dot.animate([{ strokeWidth: '7px' }, { strokeWidth: '7px' }], { duration: 130 });
        continue;
      }
      dot.animate([{ transform: 'scale(1.6)' }, { transform: 'scale(1)' }], { duration: 300, easing: 'cubic-bezier(.2,.7,.3,1)' });
      const { strings, end } = this.rows[r];
      this.swinging.set(`${r} ${lane}`, { line: strings[lane], y: this.g!.pad + (this.g!.lanes - 1 - lane) * this.g!.gap, end, far: [15, 12, 9][lane], since: now });
    }
  }
  private swing(now: number, stop = false): void {
    const g = this.g;
    if (!g) return;
    for (const [key, { line, y, end, far, since }] of this.swinging) {
      const t = (now - since) / 1000;
      const size = stop ? 0 : far * Math.exp(-t / 0.16);
      const bend = size < 0.3 ? 0 : size * Math.cos(2 * Math.PI * 17 * t);
      line.setAttribute('d', `M${g.gutter} ${y}Q${n1((g.gutter + end) / 2)} ${n1(y + bend)} ${n1(end)} ${y}`);
      if (!bend && size < 0.3) this.swinging.delete(key);
    }
  }

  private nameOf = (spot: SVGElement) => `${spot.dataset.b}-${spot.dataset.i}-${spot.dataset.l}`;
  private find(name: string): SVGElement | null {
    const [b, i, l] = name.split('-');
    return this.box.querySelector<SVGElement>(`.mt-press[data-b="${b}"][data-i="${i}"][data-l="${l}"]`);
  }
  private key(e: KeyboardEvent): void {
    const spot = (e.target as Element).closest<SVGElement>('.mt-press');
    if (!spot || !this.state || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!e.repeat) spot.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      return;
    }
    const steps = this.state.grid.flatMap((beat, b) => beat.map((_, i) => [b, i]));
    const { b, i, l } = spot.dataset as Record<string, string>;
    const at = steps.findIndex(([x, y]) => x === Number(b) && y === Number(i));
    const go: Record<string, [number, number]> = { ArrowLeft: [at - 1, 0], ArrowRight: [at + 1, 0], ArrowUp: [at, 1], ArrowDown: [at, -1], Home: [0, 0], End: [steps.length - 1, 0] };
    const move = go[e.key];
    if (!move) return;
    e.preventDefault();
    e.stopPropagation();
    const [step, up] = move;
    const next = steps[step] && this.find(`${steps[step][0]}-${steps[step][1]}-${Number(l) + up}`);
    if (!next) return;
    spot.setAttribute('tabindex', '-1');
    next.setAttribute('tabindex', '0');
    this.focus = this.nameOf(next);
    next.focus();
  }
}
