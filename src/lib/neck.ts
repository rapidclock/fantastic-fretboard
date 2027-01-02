/**
 * Draws a guitar neck as SVG. Pure string building, so the same code runs at
 * build time (for the first paint) and in the browser (to fit the real width).
 *
 * Wide layout: nut on the left, high E on top, the way tablature is written.
 * Tall layout (phones): nut on top, low E on the left.
 */
import { fullName, pitchClassAt, placeName, spokenName } from './theory';

/**
 * root, tone and ghost are for chords and scales: the root, the other notes, and ones that are only hinted at.
 * ghost-root is a root that is only hinted at, and blue the note that turns a pentatonic into a blues scale.
 * interval is a note in the color of its interval, see `tint`.
 * free is one that could be picked, and later one that can't be yet.
 */
export type MarkKind = 'natural' | 'accidental' | 'hit' | 'bad' | 'unmet' | 'met' | 'locked' | 'free' | 'later' | 'root' | 'tone' | 'ghost' | 'ghost-root' | 'blue' | 'ghost-blue' | 'interval';
export interface Mark {
  string: number;
  fret: number;
  kind: MarkKind;
  /** One line, or two for a note shown under both of its names. The tritone can have two lines for each of its names, side by side. */
  label: string | [string, string] | [[string, string], [string, string]];
  /** The color of an interval: "i3 alt" for a ♭3, or "half" for the tritone, which has two. The classes are in src/styles/intervals.css. */
  tint?: string;
  /** Overrides the spoken label of the mark's button. */
  spoken?: string;
  /** With press 'marks': this one is no button. */
  still?: boolean;
}

export interface NeckOptions {
  id: string;
  width: number;
  tall?: boolean;
  /** Size across the strings. */
  across?: number;
  /** Tall layout only: length from the open strings to the last fret. */
  length?: number;
  /** More of the head before the open strings, as room for something else. It is a part of the length. */
  lead?: number;
  firstFret?: number;
  lastFret?: number;
  lefty?: boolean;
  marks?: Mark[];
  /** Fingers that lie across several strings, as [fret, first string, last string]. */
  barres?: [fret: number, from: number, to: number][];
  /** Strings that aren't played: a cross where the open string would be. */
  mutes?: number[];
  /** Lights one string and dims the others. */
  litString?: number | null;
  /** What can be pressed: the marks, whole frets, every spot, or nothing. */
  press?: 'marks' | 'frets' | 'spots' | null;
  /** With press 'spots': the ones that are switched on, as "string-fret". */
  pressed?: string[];
  numbers?: boolean;
  /** Words to put where the fret numbers go, by fret. The other frets then have none. */
  captions?: Record<number, string>;
  /** Frets to shade across all strings. */
  columns?: number[];
  /** The marks in the wood. Leave them out for a pattern that belongs to no fret in particular. */
  inlays?: boolean;
  /** Frets per halving of width. 12 is a real neck; larger is more even. */
  taper?: number;
}

export interface NeckGeometry {
  width: number;
  height: number;
  /** From the open strings to where the drawing ends. */
  length: number;
  /** Edge positions along the neck; cell i lies between edges[i] and edges[i + 1]. */
  edges: number[];
  strings: number[];
  toPoint: (along: number, across: number) => [number, number];
  cellCenter: (fret: number) => number;
  radius: number;
}

const GAUGES = [5, 4.1, 3.3, 2.6, 2, 1.6];
const INLAYS = [3, 5, 7, 9, 15, 17, 19, 21];
const n1 = (v: number) => Math.round(v * 10) / 10;
const isBox = (m: Mark) => m.kind === 'root' || m.kind === 'ghost-root' || !!m.tint?.startsWith('i1');
const isWide = (m: Mark) => Array.isArray(m.label) && Array.isArray(m.label[0]);
const GUTTER = 28;

/** The root is a box among round notes, so that its color isn't the only thing that marks it. */
export function rootBox(x: number, y: number, radius: number, attrs = ''): string {
  const half = radius * 0.98;
  return `<rect ${attrs}${attrs && ' '}x="${n1(x - half)}" y="${n1(y - half)}" width="${n1(half * 2)}" height="${n1(half * 2)}" rx="${n1(radius * 0.34)}"/>`;
}

/** Half the width of a tritone that shows two notes and two degrees. */
export const wideHalf = (radius: number, tall: boolean): number => radius * (tall ? 1.3 : 1.45);
/** The two colors of the tritone, half and half: for the inside and for the rim. */
export const twoColors = (id: string): string =>
  ['soft', 'full'].map((shade) => `<linearGradient id="${id}-${shade}"><stop offset=".5" class="iv-${shade} i4"/><stop offset=".5" class="iv-${shade} i5"/></linearGradient>`).join('');

export function geometry(o: NeckOptions): NeckGeometry {
  const first = o.firstFret ?? 0;
  const last = o.lastFret ?? 12;
  const tall = !!o.tall;
  const taper = o.taper ?? 12;
  const gutter = o.numbers === false ? 0 : GUTTER;
  // on a small screen, a little wood past the 12th fret keeps its notes off the edge of the page
  const tail = !tall && first === 0 && last >= 12 && o.width < 1000 ? 10 : 0;
  const full = tall ? (o.length ?? 560) : o.width;
  const length = full - tail;
  const across = o.across ?? (tall ? o.width - gutter : Math.min(290, Math.max(214, o.width * 0.19)));
  const widths = Array.from({ length: last - first + 1 }, (_, i) => 2 ** (-i / taper));
  const total = widths.reduce((a, b) => a + b, 0);
  const lead = o.lead ?? 0;
  const edges = [lead];
  for (const w of widths) edges.push(edges[edges.length - 1] + (w / total) * (length - lead));
  const gap = across / 6.2;
  const pad = (across - 5 * gap) / 2;
  const strings = Array.from({ length: 6 }, (_, s) => pad + (tall ? s : 5 - s) * gap);
  const toPoint = (along: number, c: number): [number, number] =>
    tall ? [gutter + (o.lefty ? across - c : c), along] : [o.lefty ? full - along : along, c];
  const smallest = Math.min(...edges.slice(1).map((e, i) => e - edges[i]));
  return {
    width: o.width,
    height: tall ? full : across + gutter,
    length: full,
    edges,
    strings,
    toPoint,
    cellCenter: (fret) => (edges[fret - first] + edges[fret - first + 1]) / 2,
    radius: Math.min(gap * 0.43, smallest * 0.46, 21),
  };
}

/** Deterministic noise, so the wood looks the same on every draw. */
function seeded(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

function grain(length: number, across: number, tall: boolean): string {
  const rnd = seeded(77);
  let fine = '';
  let bold = '';
  const lines = Math.round(across / 7);
  for (let i = 0; i < lines; i++) {
    const c = ((i + rnd() * 0.9) / lines) * across;
    const drift = (rnd() - 0.5) * 9;
    const start = rnd() < 0.55 ? 0 : rnd() * length * 0.7;
    const end = rnd() < 0.55 ? length : start + rnd() * (length - start);
    const at = (a: number, x: number) => (tall ? `${n1(x)} ${n1(a)}` : `${n1(a)} ${n1(x)}`);
    const span = end - start;
    const d = `M${at(start, c)}C${at(start + span * 0.3, c + drift)} ${at(start + span * 0.65, c - drift)} ${at(end, c + drift * 0.4)}`;
    if (i % 3) fine += d;
    else bold += d;
  }
  return `<path class="nk-grain" d="${fine}"/><path class="nk-grain nk-grain-bold" d="${bold}"/>`;
}

/** A tritone's two notes side by side, each over its degree. */
function wideText(names: [[string, string], [string, string]], x: number, y: number, r: number, tall: boolean): string {
  const size = Math.min(13.5, r * 0.62);
  const at = wideHalf(r, tall) * 0.47;
  return names
    .map(([note, degree], i) => {
      const X = n1(x + (i ? at : -at));
      const word = (cls: string, text: string, down: number, px: number) => `<text class="${cls}" x="${X}" y="${n1(y + r * down)}" text-anchor="middle" font-size="${n1(text.length > 2 ? px * 0.82 : px)}">${text}</text>`;
      return word('nk-note', note, -0.06, size) + word('nk-degree', degree, 0.54, size * 0.9);
    })
    .join('');
}

export function markLabel(m: Mark): string {
  return m.spoken ?? `${spokenName(pitchClassAt(m.string, m.fret))}, ${placeName(m.string, m.fret)}`;
}

/** The inside of the <svg>, plus the size its viewBox needs. */
export function drawNeck(o: NeckOptions): { inner: string; width: number; height: number } {
  const g = geometry(o);
  const tall = !!o.tall;
  const first = o.firstFret ?? 0;
  const last = o.lastFret ?? 12;
  const end = g.length;
  const across = tall ? g.width - (o.numbers === false ? 0 : GUTTER) : g.height - (o.numbers === false ? 0 : GUTTER);
  const nut = first === 0 ? g.edges[1] : 0;

  const rect = (a0: number, a1: number, c0: number, c1: number, attrs: string) => {
    const [x0, y0] = g.toPoint(a0, c0);
    const [x1, y1] = g.toPoint(a1, c1);
    return `<rect x="${n1(Math.min(x0, x1))}" y="${n1(Math.min(y0, y1))}" width="${n1(Math.abs(x1 - x0))}" height="${n1(Math.abs(y1 - y0))}" ${attrs}/>`;
  };

  let h = `<defs><linearGradient id="${o.id}-w" ${tall ? 'x2="1" y2="0"' : 'x2="0" y2="1"'}><stop class="nk-w1"/><stop class="nk-w2" offset=".5"/><stop class="nk-w3" offset="1"/></linearGradient>${o.marks?.some((m) => m.tint?.includes('half')) ? twoColors(o.id) : ''}</defs>`;
  h += rect(0, end, 0, across, `fill="url(#${o.id}-w)"`);
  h += `<g${tall ? ` transform="translate(${o.numbers === false ? 0 : GUTTER} 0)"` : ''}>${grain(end, across, tall)}</g>`;
  if (first === 0) h += rect(0, nut, 0, across, 'class="nk-head"');

  // block inlays, wide enough to show behind the notes: one each, a pair for 12
  for (let f = Math.max(1, first); f <= last; f++) {
    if (o.inlays === false || (!INLAYS.includes(f) && f !== 12)) continue;
    const c = g.cellCenter(f);
    const half = (g.edges[f - first + 1] - g.edges[f - first]) * 0.27;
    const spans = f === 12 ? [[0.13, 0.46], [0.54, 0.87]] : [[0.13, 0.87]];
    for (const [from, to] of spans) h += rect(c - half, c + half, across * from, across * to, 'class="nk-inlay" rx="3"');
  }
  for (let f = Math.max(1, first); f <= last; f++) {
    const e = Math.min(g.edges[f - first + 1], end - 1.6);
    h += rect(e - 1.6, e + 1.6, 0, across, 'class="nk-fret"') + rect(e - 0.9, e + 0.1, 0, across, 'class="nk-fret-shine"');
  }
  if (first === 0) h += rect(nut - 6, nut + 1, 0, across, 'class="nk-nut"');
  for (const f of o.columns ?? []) h += rect(g.edges[f - first], Math.min(g.edges[f - first + 1], end), 0, across, 'class="nk-column"');

  for (let s = 0; s < 6; s++) {
    const [x0, y0] = g.toPoint(0, g.strings[s]);
    const [x1, y1] = g.toPoint(end, g.strings[s]);
    const w = GAUGES[s] * Math.min(1, across / 260 + 0.1);
    const cls = `nk-string ${s < 4 ? 'nk-wound' : 'nk-plain'}${o.litString == null ? '' : o.litString === s ? ' nk-lit' : ' nk-dim'}`;
    h += `<path class="nk-shadow" d="M${n1(x0 + (tall ? 2 : 0))} ${n1(y0 + (tall ? 0 : 2.5))}L${n1(x1 + (tall ? 2 : 0))} ${n1(y1 + (tall ? 0 : 2.5))}" stroke-width="${n1(w)}"/>`;
    h += `<path class="${cls}" data-line="${s}" d="M${n1(x0)} ${n1(y0)}L${n1(x1)} ${n1(y1)}" stroke-width="${n1(w)}"/>`;
  }

  if (o.numbers !== false)
    for (let f = first; f <= last; f++) {
      const c = g.cellCenter(f);
      const [x, y] = tall ? [o.captions ? 13 : 11, c + 5] : [g.toPoint(c, 0)[0], across + 20];
      const text = o.captions ? (o.captions[f] ?? '') : String(f);
      const key = o.columns?.includes(f) ? ' nk-num-key nk-num-root' : INLAYS.includes(f) || f === 12 ? ' nk-num-key' : '';
      if (text) h += `<text class="nk-num${key}${tall && text.length > 2 ? ' nk-num-word' : ''}" x="${n1(x)}" y="${n1(y)}" text-anchor="middle">${text}</text>`;
    }

  const r = g.radius;
  let marks = '';
  for (const [fret, from, to] of o.barres ?? []) {
    const wide = r * 0.62;
    const c = g.cellCenter(fret);
    const [c0, c1] = [g.strings[from], g.strings[to]].sort((a, b) => a - b);
    marks += rect(c - wide, c + wide, c0, c1, 'class="nk-barre"');
  }
  for (const s of o.mutes ?? []) {
    const [x, y] = g.toPoint(g.cellCenter(first), g.strings[s]);
    const a = n1(r * 0.42);
    marks += `<path class="nk-mute" d="M${n1(x - a)} ${n1(y - a)}l${2 * a} ${2 * a}m0 ${-2 * a}l${-2 * a} ${2 * a}"/>`;
  }
  for (const m of o.marks ?? []) {
    const [x, y] = g.toPoint(g.cellCenter(m.fret), g.strings[m.string]);
    const X = n1(x);
    const Y = n1(y);
    const size = r < 12 ? 12 : r < 16 ? 13 : 16;
    const two = r < 13 ? 10 : r < 15 ? 10.75 : 12;
    const text = isWide(m)
      ? wideText(m.label as [[string, string], [string, string]], x, y, r, tall)
      : Array.isArray(m.label)
      ? `<text class="nk-two" x="${X}" y="${n1(y - 1.5)}" text-anchor="middle" font-size="${two}">${m.label[0]}</text><text class="nk-two" x="${X}" y="${n1(y + (two === 12 ? 11 : 8.5))}" text-anchor="middle" font-size="${two}">${m.label[1]}</text>`
      : `<text x="${X}" y="${n1(y + size * 0.35)}" text-anchor="middle" font-size="${size}">${m.label}</text>`;
    const pressable = o.press === 'marks' && !m.still ? ` role="button" tabindex="-1" data-s="${m.string}" data-f="${m.fret}" aria-label="${markLabel(m)}"` : '';
    // a finger-sized target for small dots, which ends halfway to the next string and the next fret
    const [halfway, long] = [across / 12.4, (g.edges[m.fret - first + 1] - g.edges[m.fret - first]) / 2];
    const reach = o.press === 'marks' && !m.still ? rect(g.cellCenter(m.fret) - Math.min(24, long), g.cellCenter(m.fret) + Math.min(24, long), g.strings[m.string] - Math.min(24, halfway), g.strings[m.string] + Math.min(24, halfway), 'class="nk-reach"') : '';
    const half = isWide(m) ? wideHalf(r, tall) : r;
    const colors = m.tint?.includes('half') ? ` fill="url(#${o.id}-soft)" stroke="url(#${o.id}-full)"` : '';
    const dot = isBox(m)
      ? rootBox(x, y, r, 'class="nk-dot"')
      : half > r
        ? `<rect class="nk-dot"${colors} x="${n1(x - half)}" y="${n1(y - r)}" width="${n1(half * 2)}" height="${n1(r * 2)}" rx="${n1(r)}"/>`
        : `<circle class="nk-dot"${colors} cx="${X}" cy="${Y}" r="${n1(r)}"/>`;
    // what is locked in differs from the rest by more than its color
    const ring = m.kind === 'locked' ? `<circle class="nk-ring" cx="${X}" cy="${Y}" r="${n1(Math.min(r + 3.5, halfway - 0.8, long - 0.8))}"/>` : '';
    marks += `<g class="nk-mark nk-${m.kind}${m.tint ? ` ${m.tint}` : ''}" data-at="${m.string}-${m.fret}"${pressable}>${reach}${dot}${ring}${text}</g>`;
  }
  // the buttons over the marks say all that the marks show
  const said = o.press === 'spots' && !!o.marks?.every((m) => m.spoken);
  h += `<g class="nk-marks"${said ? ' aria-hidden="true"' : ''}>${marks}</g>`;

  if (o.press === 'frets')
    for (let f = first; f <= last; f++)
      h += rect(g.edges[f - first], g.edges[f - first + 1], 0, across, `class="nk-press" role="button" tabindex="${f === first ? 0 : -1}" data-f="${f}" aria-label="${f ? `Fret ${f}` : 'Open string'}"`);
  if (o.press === 'spots') {
    const half = (g.strings[tall ? 1 : 0] - g.strings[tall ? 0 : 1]) / 2;
    for (let s = 0; s < 6; s++)
      for (let f = first; f <= last; f++)
        h += rect(g.edges[f - first], g.edges[f - first + 1], g.strings[s] - half, g.strings[s] + half, `class="nk-press" role="button" tabindex="${f || s ? -1 : 0}" data-s="${s}" data-f="${f}" aria-label="${(said && o.marks!.find((m) => m.string === s && m.fret === f)?.spoken) || `${spokenName(pitchClassAt(s, f))}, ${placeName(s, f)}`}"${o.pressed ? ` aria-pressed="${o.pressed.includes(`${s}-${f}`)}"` : ''}`);
  }
  return { inner: h, width: g.width, height: Math.ceil(g.height) };
}

/** Marks for every spot on the neck, naturals always and the rest as asked. */
export function noteMarks(sharps: boolean, flats: boolean, lastFret = 12, firstFret = 0): Mark[] {
  const marks: Mark[] = [];
  for (let s = 5; s >= 0; s--)
    for (let f = firstFret; f <= lastFret; f++) {
      const name = fullName(pitchClassAt(s, f));
      if (name.length === 1) marks.push({ string: s, fret: f, kind: 'natural', label: name });
      else if (sharps || flats) {
        const [sharp, flat] = name.split(' / ') as [string, string];
        const place = placeName(s, f);
        marks.push({
          string: s,
          fret: f,
          kind: 'accidental',
          label: sharps && flats ? [sharp, flat] : sharps ? sharp : flat,
          spoken: sharps && flats ? undefined : `${sharps ? `${sharp[0]} sharp` : `${flat[0]} flat`}, ${place}`,
        });
      }
    }
  return marks;
}
