/**
 * The strobe: four rings of stripes behind glass, and a pointer on the rim.
 *
 * Every ring turns with the difference between the string and its note, to the
 * right when the string is sharp and to the left when it is flat. Each is about
 * three times as fast as the one inside it, so they come to rest one after the
 * other, from the inside out. The outermost still creeps at a tenth of a cent.
 *
 * Stripes that pass faster than three a second would flicker, which is a danger
 * to some people. A ring that would go faster is an even glow instead, and stays
 * one for a while, or a vibrato would make it flicker between the two.
 */

const RAD = Math.PI / 180;
/** Stripes a second for each cent, from the inner ring to the outer one. */
export const GEARS = [1 / 30, 1 / 10, 1 / 3, 1] as const;
/** Degrees from one stripe to the next. */
export const STRIPES = [19, 13.5, 9.5, 6.8];
const DEPTHS = [0.82, 0.94, 1.06, 1.18];
/** Stripes a second at which a ring starts to blur, and at which nothing of them is left. */
const CLEAR = 1.4;
const BLURRED = 2.8;
const HOLE = 0.46;
/** How dark the shadow is from one end of the window to the other. */
const SHADE = [[0, 1], [0.05, 0.9], [0.22, 0.46], [0.42, 0], [0.58, 0], [0.78, 0.46], [0.95, 0.9], [1, 1]];
/** Cents at either end of the rim. */
const SPAN = 50;

type Rgb = [number, number, number];
const GLASS: Rgb = [7, 18, 16];
const DARK: Rgb = [24, 25, 17];
const AMBER: Rgb = [255, 184, 74];
const MINT: Rgb = [125, 240, 190];

const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const css = ([r, g, b]: Rgb, alpha = 1) => `rgb(${r.toFixed(1)} ${g.toFixed(1)} ${b.toFixed(1)} / ${alpha})`;
const clamp = (x: number, low = 0, high = 1) => Math.min(high, Math.max(low, x));

/** How clearly the stripes of a ring show at this many a second, from 0 to 1. */
export function clarity(speed: number): number {
  const t = clamp((BLURRED - Math.abs(speed)) / (BLURRED - CLEAR));
  return t * t * (3 - 2 * t);
}

/** The furthest off that it has been in the last moment. */
export class Recent {
  private readonly past: { at: number; off: number }[] = [];
  /** Takes in how far off it is at this many seconds, and gives the most it was in the last six tenths of one. */
  add(at: number, off: number): number {
    // whatever is older and smaller will never be the most again
    while (this.past.length && this.past[this.past.length - 1].off <= Math.abs(off)) this.past.pop();
    this.past.push({ at, off: Math.abs(off) });
    while (this.past[0].at < at - 0.6) this.past.shift();
    return this.past[0].off;
  }
}

export interface Shape {
  /** Half the angle that the window spans, in radians. */
  half: number;
  radius: number;
  x: number;
  y: number;
}
/** Where the window sits in a box this wide. A narrow box gets a flatter piece of a larger disc. */
export function shapeIn(width: number): Shape {
  const half = (width < 560 ? 50 : 64) * RAD;
  const top = width < 560 ? 26 : 34;
  const radius = (width / 2 - (width < 560 ? 14 : 18)) / Math.sin(half);
  return { half, radius, x: width / 2, y: top + radius };
}

export class Strobe {
  private readonly canvas: HTMLCanvasElement;
  private readonly pen: CanvasRenderingContext2D;
  private width = 0;
  private height = 0;
  private ink = '';
  private soft = '';
  private accent = '';
  private good = '';

  /** Cents off: this instant for the rings, and as the number says for the pointer. */
  private cents = 0;
  private aim = 0;
  private readonly recent = new Recent();
  private most = 0;
  private pointer = 0;
  private live = false;
  private tuned = false;
  /** 0 is dark, 1 is lit. */
  private light = 0;
  private hue = 0;
  private readonly turns = GEARS.map(() => 0);
  private next = 0;
  private before = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.pen = canvas.getContext('2d')!;
    new ResizeObserver(() => this.fit()).observe(canvas);
    const repaint = () => {
      this.colors();
      this.draw();
    };
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', repaint);
    new MutationObserver(repaint).observe(document.documentElement, { attributeFilter: ['data-theme'] });
    this.colors();
  }

  /** What is heard: how far off this instant and by the steadier number, or null once nothing is. */
  show(cents: number | null, tuned: boolean, steady = cents): void {
    if (cents !== null) {
      this.cents = cents;
      this.aim = steady!;
      if (!this.live && this.light < 0.05) this.pointer = this.aim;
    }
    this.live = cents !== null;
    this.tuned = tuned;
    if (!this.next) {
      this.before = 0;
      this.next = requestAnimationFrame(this.frame);
    }
  }

  private readonly frame = (now: number): void => {
    const step = this.before ? Math.min(now - this.before, 100) / 1000 : 0;
    this.before = now;
    const toward = (from: number, to: number, seconds: number) => to + (from - to) * Math.exp(-step / seconds);
    this.light = toward(this.light, this.live ? 1 : 0, this.live ? 0.05 : 0.5);
    this.hue = toward(this.hue, this.tuned ? 1 : 0, 0.12);
    this.pointer = toward(this.pointer, this.aim, 0.05);
    this.most = this.recent.add(now / 1000, this.cents);
    GEARS.forEach((gear, i) => (this.turns[i] = (this.turns[i] + this.cents * gear * step) % 1));
    const lit = this.live || this.light > 0.01;
    if (!lit) this.cents = this.most = 0;
    this.draw();
    this.next = lit ? requestAnimationFrame(this.frame) : 0;
  };

  private colors(): void {
    const style = getComputedStyle(this.canvas);
    const probe = this.canvas.parentElement!.appendChild(document.createElement('i'));
    const read = (name: string) => {
      probe.style.color = `var(--${name})`;
      return getComputedStyle(probe).color;
    };
    this.ink = style.color;
    this.soft = read('strong-line');
    this.accent = read('accent-line');
    this.good = read('good');
    probe.remove();
  }

  private fit(): void {
    const { width, height } = this.canvas.getBoundingClientRect();
    if (!width || !height) return;
    const ratio = Math.min(Math.max(devicePixelRatio, 1.5), 3);
    this.width = width;
    this.height = height;
    this.canvas.width = Math.round(width * ratio);
    this.canvas.height = Math.round(height * ratio);
    this.pen.setTransform(this.canvas.width / width, 0, 0, this.canvas.height / height, 0, 0);
    this.draw();
  }

  /** Adds a piece of a ring to the path. Angles go clockwise from the top. */
  private piece({ x, y }: Shape, inner: number, outer: number, from: number, to: number): void {
    const { pen } = this;
    pen.moveTo(x + outer * Math.sin(from), y - outer * Math.cos(from));
    pen.arc(x, y, outer, from - Math.PI / 2, to - Math.PI / 2);
    pen.arc(x, y, inner, to - Math.PI / 2, from - Math.PI / 2, true);
    pen.closePath();
  }

  private draw(): void {
    const { pen, width, height } = this;
    if (!width) return;
    const shape = shapeIn(width);
    const { half, radius, x, y } = shape;
    const small = width < 560;
    pen.clearRect(0, 0, width, height);

    // the case
    const edge = small ? 7 : 11;
    pen.beginPath();
    this.piece(shape, radius * HOLE + edge / 2, radius - edge / 2, -half + edge / 2 / radius, half - edge / 2 / radius);
    pen.fillStyle = pen.strokeStyle = css(GLASS);
    pen.lineJoin = 'round';
    pen.lineWidth = edge;
    pen.fill();
    pen.stroke();

    // the rings
    const lamp = mix(DARK, mix(AMBER, MINT, this.hue), 0.2 + 0.8 * this.light);
    const gap = small ? 2 : 3;
    const depth = radius * (1 - HOLE) - 2 * edge + gap;
    const parts = DEPTHS.reduce((a, b) => a + b);
    const end = half - (edge + 1) / radius;
    let inner = radius * HOLE + edge;
    GEARS.forEach((gear, i) => {
      const outer = inner + (depth * DEPTHS[i]) / parts - gap;
      const sharp = clarity(this.most * gear);
      const even = mix(DARK, lamp, 0.4);
      const stop = half - edge / inner;
      pen.beginPath();
      this.piece(shape, inner, outer, -stop, stop);
      pen.fillStyle = css(mix(even, DARK, sharp));
      pen.fill();
      if (sharp > 0) {
        const step = STRIPES[i] * RAD;
        pen.beginPath();
        for (let k = Math.floor(-stop / step) - 1; k * step < stop + step; k++) {
          const at = (k + this.turns[i]) * step;
          const from = Math.max(-stop, at - step / 4);
          const to = Math.min(stop, at + step / 4);
          if (from < to) this.piece(shape, inner, outer, from, to);
        }
        pen.fillStyle = css(mix(even, lamp, sharp));
        pen.fill();
      }
      inner = outer + gap;
    });

    // the lamp is in the middle: the disc falls into shadow on both sides
    const shade = pen.createConicGradient(-Math.PI / 2 - half, x, y);
    for (const [at, alpha] of SHADE) shade.addColorStop((at * half) / Math.PI, css(GLASS, alpha));
    pen.beginPath();
    this.piece(shape, radius * HOLE + edge / 2, radius - edge / 2, -end, end);
    pen.fillStyle = shade;
    pen.fill();

    // something that stands still, to see the slowest creep against
    pen.fillStyle = css([255, 255, 255], 0.9);
    pen.fillRect(x - 1, y - radius + 2, 2, edge - 2);
    pen.fillRect(x - 1, y - radius * HOLE - edge, 2, edge - 2);
    pen.fillStyle = css([255, 255, 255], 0.4);
    pen.fillRect(x - 0.5, y - radius + edge, 1, radius * (1 - HOLE) - 2 * edge);

    // the rim: fifty cents to either side
    const angle = (cents: number) => (clamp(cents / SPAN, -1, 1) * (half - 3.5 * RAD)); // the whole pointer stays in the picture at either end
    pen.strokeStyle = this.soft;
    for (let c = -SPAN; c <= SPAN; c += small ? 10 : 5) {
      const a = angle(c);
      const long = c % 10 ? 5 : 9;
      pen.beginPath();
      pen.lineWidth = c ? 1.5 : 2.5;
      if (!c) pen.strokeStyle = this.ink;
      pen.moveTo(x + (radius + 5) * Math.sin(a), y - (radius + 5) * Math.cos(a));
      pen.lineTo(x + (radius + 5 + long) * Math.sin(a), y - (radius + 5 + long) * Math.cos(a));
      pen.stroke();
      pen.strokeStyle = this.soft;
    }

    // the pointer
    pen.save();
    pen.globalAlpha = this.light;
    pen.translate(x, y);
    pen.rotate(angle(this.pointer));
    const size = small ? 8 : 11;
    pen.beginPath();
    pen.moveTo(0, -radius - 2);
    pen.lineTo(size, -radius - 2 - size * 1.9);
    pen.lineTo(-size, -radius - 2 - size * 1.9);
    pen.closePath();
    pen.fillStyle = this.tuned ? this.good : this.accent;
    pen.fill();
    pen.restore();
  }
}
