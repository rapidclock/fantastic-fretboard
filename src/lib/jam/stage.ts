/**
 * The neck of the jam. The wood is the site's own drawing (lib/neck.ts). The
 * notes on it are drawn here, because they move: each slides along its string to
 * the nearest note of the next chord and lands on the beat.
 *
 * A note has three looks. A small dot is in the key, an outline comes with the
 * next chord, and a full mark is in the chord that sounds.
 */
import { preload } from '../audio';
import { geometry, rootBox, type NeckGeometry } from '../neck';
import { mountNeck, type NeckContent, type NeckView } from '../neck-view';
import { isTall } from '../screen';

interface Place {
  string: number;
  fret: number;
}
export interface Spot extends Place {
  label: string;
  root: boolean;
}
export interface Scene {
  spots: Spot[];
  /** Small dots: the key's other notes. */
  around: Place[];
  /** Strings that aren't played. */
  mutes: number[];
  barres: [fret: number, from: number, to: number][];
}
export const NOTHING: Scene = { spots: [], around: [], mutes: [], barres: [] };

const NS = 'http://www.w3.org/2000/svg';
/** The numbers of the frets take this much of the height. */
const NUMBERS = 28;
const n1 = (v: number) => Math.round(v * 10) / 10;
const nameOf = ({ string, fret }: Place) => `${string}-${fret}`;
type Point = [x: number, y: number];
/** A note on its way to the next chord. */
interface Mover {
  el: SVGGElement;
  from: Point;
  /** Null for one that only fades. */
  to: Point | null;
  /** Its class and its inside once it is there. */
  then: [look: string, inside: string] | null;
  turned: boolean;
}
/** A note goes this many frets at most: less far when its string has others, which are nearer. */
const FAR = { alone: 4, among: 2 };

/** Who goes where: on each string the nearest pairs first. */
function pairsOf(now: readonly Spot[], next: readonly Spot[]): Map<Spot, Spot> {
  const gone = new Map<Spot, Spot>();
  const taken = new Set<Spot>();
  for (let string = 0; string < 6; string++) {
    const from = now.filter((spot) => spot.string === string);
    const to = next.filter((spot) => spot.string === string);
    const most = from.length > 1 ? FAR.among : FAR.alone;
    const pairs = from.flatMap((a) => to.map((b) => ({ a, b, far: Math.abs(a.fret - b.fret) }))).sort((p, q) => p.far - q.far);
    for (const { a, b, far } of pairs) {
      if (gone.has(a) || taken.has(b) || far > most) continue;
      gone.set(a, b);
      taken.add(b);
    }
  }
  return gone;
}

export class Stage {
  private readonly view: NeckView;
  private g!: NeckGeometry;
  private tall = false;
  private layer!: SVGGElement;
  private scene: [now: Scene, next: Scene | null] = [NOTHING, null];
  private frets: readonly [first: number, last: number] = [0, 12];
  private movers: Mover[] = [];
  private gliding = 0;
  private high = 0;
  private width = 0;

  constructor(private readonly svg: SVGSVGElement, press: (string: number, fret: number) => void) {
    this.view = mountNeck(svg, this.wood, {
      onPress: (string, fret) => {
        press(string, fret);
        this.view.swing(string, fret);
      },
      onReach: (string, fret) => void preload(string, fret),
      onDraw: (options) => {
        this.g = geometry(options);
        this.width = options.width;
        this.tall = !!options.tall;
        this.layer = document.createElementNS(NS, 'g');
        svg.insertBefore(this.layer, svg.querySelector('.nk-press')); // what can be pressed stays above the notes
        this.drawNotes();
      },
      tallLength: () => this.room(),
    });
    new ResizeObserver(() => {
      const before = this.high;
      if (svg.getClientRects().length && this.room() !== before) this.view.show(this.wood);
    }).observe(svg.parentElement!);
  }
  /** The neck is as high as the box that it is in. */
  private room(): number {
    return (this.high = Math.max(208, Math.round(this.svg.parentElement!.getBoundingClientRect().height)));
  }
  private readonly wood = (): NeckContent => ({ firstFret: this.frets[0], lastFret: this.frets[1], across: this.room() - NUMBERS, press: 'spots' });

  /** The chord that sounds, the one after it, and the first and the last fret that can be seen. */
  show(now: Scene, next: Scene | null, frets: readonly [first: number, last: number]): void {
    const isOther = frets[0] !== this.frets[0] || frets[1] !== this.frets[1];
    this.frets = frets;
    this.scene = [now, next];
    if (isOther || this.isOff) this.view.show(this.wood);
    else this.drawNotes();
  }
  /** Its room has changed while it was hidden. */
  private get isOff(): boolean {
    const { width } = this.svg.getBoundingClientRect();
    const before = this.high;
    return !!width && (Math.round(width) !== this.width || isTall() !== this.tall || this.room() !== before);
  }

  private point({ string, fret }: Place): Point {
    return this.g.toPoint(this.g.cellCenter(fret), this.g.strings[string]);
  }
  private at(place: Place): string {
    const [x, y] = this.point(place);
    return `transform="translate(${n1(x)} ${n1(y)})"`;
  }
  private inside({ label, root }: Spot): string {
    const r = this.g.radius;
    const size = (r < 12 ? 12 : r < 16 ? 13 : r < 19 ? 16 : 18) * (label.length > 2 ? 0.8 : 1);
    return `${root ? rootBox(0, 0, r, 'class="nk-dot"') : `<circle class="nk-dot" r="${n1(r)}"/>`}<text y="${n1(size * 0.35)}" text-anchor="middle" font-size="${n1(size)}">${label}</text>`;
  }

  private drawNotes(): void {
    const { layer } = this;
    const [now, next] = this.scene;
    const [first, last] = this.frets;
    const seen = <T extends Place>(list: readonly T[]) => list.filter(({ fret }) => fret >= first && fret <= last);
    const r = this.g.radius;
    const spots = seen(now.spots);
    const coming = seen(next?.spots ?? []);
    const stays = new Map(spots.map((spot) => [nameOf(spot), spot]));
    let html = '<g class="jam-around">';
    for (const spot of seen(now.around)) html += `<circle r="${n1(Math.max(4, r * 0.27))}" ${this.at(spot)}/>`;
    html += '</g><g>';
    for (const [fret, from, to] of now.barres) {
      if (fret < first || fret > last) continue;
      const [[x0, y0], [x1, y1]] = [from, to].map((string) => this.point({ string, fret }));
      const wide = r * 0.62;
      const [dx, dy] = this.tall ? [0, wide] : [wide, 0];
      html += `<rect class="nk-barre" x="${n1(Math.min(x0, x1) - dx)}" y="${n1(Math.min(y0, y1) - dy)}" width="${n1(Math.abs(x1 - x0) + 2 * dx)}" height="${n1(Math.abs(y1 - y0) + 2 * dy)}"/>`;
    }
    for (const string of now.mutes) {
      const [x, y] = this.point({ string, fret: first });
      const a = n1(r * 0.4);
      html += `<path class="nk-mute" d="M${n1(x - a)} ${n1(y - a)}l${2 * a} ${2 * a}m0 ${-2 * a}l${-2 * a} ${2 * a}"/>`;
    }
    html += '</g><g class="jam-next">';
    for (const spot of coming) {
      const before = stays.get(nameOf(spot));
      // a note that stays and becomes the root gets the root's outline around it
      if (before && spot.root && !before.root) html += `<g class="nk-mark is-root is-halo" ${this.at(spot)}>${rootBox(0, 0, r + 4.5, 'class="nk-dot"')}</g>`;
      if (!before) html += `<g class="nk-mark${spot.root ? ' is-root' : ''}" ${this.at(spot)}>${this.inside(spot)}</g>`;
    }
    html += '</g><g class="jam-now">';
    for (const spot of spots) html += `<g class="nk-mark nk-${spot.root ? 'root' : 'tone'}" data-at="${nameOf(spot)}" ${this.at(spot)}>${this.inside(spot)}</g>`;
    layer.innerHTML = `${html}</g>`;
    layer.classList.remove('is-ahead');
    this.gliding = 0;

    this.movers = [];
    if (!next) return;
    const pairs = pairsOf(spots, coming);
    for (const a of spots) {
      const b = pairs.get(a);
      if (b && a.fret === b.fret && a.label === b.label && a.root === b.root) continue;
      const el = layer.querySelector<SVGGElement>(`.jam-now > [data-at="${nameOf(a)}"]`)!;
      this.movers.push({ el, from: this.point(a), to: b ? this.point(b) : null, then: b ? [`nk-mark nk-${b.root ? 'root' : 'tone'}`, this.inside(b)] : null, turned: false });
    }
  }
  /** Outlines of the next chord. */
  ahead(on: boolean): void {
    this.layer?.classList.toggle('is-ahead', on);
  }
  /** 0 is the chord that sounds, 1 the next one. */
  glide(part: number): void {
    if (part === this.gliding) return;
    this.gliding = part;
    const p = part * part * (3 - 2 * part);
    for (const m of this.movers) {
      if (!m.to) {
        m.el.style.opacity = String(1 - p);
        continue;
      }
      m.el.setAttribute('transform', `translate(${n1(m.from[0] + (m.to[0] - m.from[0]) * p)} ${n1(m.from[1] + (m.to[1] - m.from[1]) * p)})`);
      if (m.turned || part <= 0.5 || !m.then) continue;
      m.turned = true;
      m.el.setAttribute('class', m.then[0]);
      m.el.innerHTML = m.then[1];
    }
  }
}
