/**
 * What is played in a bar. A pattern is a grid: every beat has a number of
 * steps, and every step says which strings sound, one bit for each. For clicks
 * the strings are loud, medium and soft, and a step has one at most. For
 * grooves each string is an instrument.
 */
import { beatsOf, clampTempo, countedNotes, isShort, meterOf, MOST_BEATS, BOTTOMS, TEMPO, type Bottom, type Meter } from './meter';
import type { Beat, Hit } from './sequencer';
import { CLICK_SOUNDS, type ClickSound, type Drum } from './sounds';

export const LOUD = 1;
export const MEDIUM = 2;
export const SOFT = 4;
export type Grid = readonly (readonly number[])[];
export type Kind = 'click' | 'drums' | 'clave' | 'poly';

/* Clicks: a figure that every beat repeats */

export interface Figure {
  id: string;
  name: string;
  /** The steps of a beat: x is played. */
  steps: string;
  /** How it is written: note values, with a dot for dotted notes and r for a rest. A | ends a beam, a / only its inner ones. */
  notes: string;
  /** The number over a tuplet, and whether it needs a bracket because no beam holds it together. */
  tuplet?: number;
  bracket?: boolean;
}
/** For beats that are whole quarter notes. Halves of the values are for bars of half notes. */
const SIMPLE: readonly Figure[] = [
  { id: '1', name: 'Quarters', steps: 'x', notes: '4' },
  { id: '2', name: 'Eighths', steps: 'xx', notes: '8 8' },
  { id: '3', name: 'Triplets', steps: 'xxx', notes: '8 8 8', tuplet: 3 },
  { id: '4', name: 'Sixteenths', steps: 'xxxx', notes: '16 16 16 16' },
  { id: '5', name: 'Quintuplets', steps: 'xxxxx', notes: '16 16 16 16 16', tuplet: 5 },
  { id: '6', name: 'Sextuplets', steps: 'xxxxxx', notes: '16 16 16 16 16 16', tuplet: 6 },
  { id: '7', name: 'Septuplets', steps: 'xxxxxxx', notes: '16 16 16 16 16 16 16', tuplet: 7 },
  { id: '8', name: '32nds', steps: 'xxxxxxxx', notes: '32 32 32 32 / 32 32 32 32' },
  { id: 'offbeat', name: 'Offbeats', steps: '.x', notes: 'r8 8' },
  { id: 'shuffle', name: 'Shuffle', steps: 'x.x', notes: '4 8', tuplet: 3, bracket: true },
  { id: 'gallop', name: 'Gallop', steps: 'x.xx', notes: '8 16 16' },
  { id: 'reverse', name: 'Reverse gallop', steps: 'xxx.', notes: '16 16 8' },
  { id: 'dotted', name: 'Dotted', steps: 'x..x', notes: '8. 16' },
  { id: 'syncopated', name: 'Syncopated', steps: 'xx.x', notes: '16 8 16' },
];
const HALVES: readonly Figure[] = [
  { id: '1', name: 'Halves', steps: 'x', notes: '2' },
  { id: '2', name: 'Quarters', steps: 'xx', notes: '4 4' },
  { id: '3', name: 'Triplets', steps: 'xxx', notes: '4 4 4', tuplet: 3, bracket: true },
  { id: '4', name: 'Eighths', steps: 'xxxx', notes: '8 8 8 8' },
  { id: '8', name: 'Sixteenths', steps: 'xxxxxxxx', notes: '16 16 16 16 | 16 16 16 16' },
];
/** For beats of two or three eighths. `steps` is for one eighth, or for all three. */
const EIGHTHS: readonly Figure[] = [
  { id: 'e1', name: 'Eighths', steps: 'x', notes: '8 8 8' },
  { id: 'e2', name: 'Sixteenths', steps: 'xx', notes: '16 16 16 16 16 16' },
  { id: 'beat', name: 'Beats only', steps: '', notes: '4.' },
  { id: 'lilt', name: 'Long, short', steps: 'x.x', notes: '4 8' },
  { id: 'siciliana', name: 'Siciliana', steps: 'x..xx.', notes: '8. 16 8' },
];
const TWOS: readonly Figure[] = [
  { id: 'e1', name: 'Eighths', steps: 'x', notes: '8 8' },
  { id: 'e2', name: 'Sixteenths', steps: 'xx', notes: '16 16 16 16' },
  { id: 'beat', name: 'Beats only', steps: '', notes: '4' },
];
/** Beats of both lengths in one bar. */
const MIXED: readonly Figure[] = TWOS.map((f) => (f.id === 'beat' ? { ...f, notes: '4 4.' } : f));
/** Where each eighth is a beat, the longer notes are no beats. */
const byName = (f: Figure): Figure => (f.id === 'beat' ? { ...f, name: f.notes === '4.' ? 'Dotted quarters' : 'Quarters' } : f);
const halved = (f: Figure): Figure => ({
  ...f,
  name: ({ Quarters: 'Eighths', 'Dotted quarters': 'Dotted eighths', Eighths: 'Sixteenths', Sixteenths: '32nds', Siciliana: 'Dotted' } as Record<string, string>)[f.name] ?? f.name,
  notes: f.notes.replace(/\d+/g, (value) => String(Number(value) * 2)),
});

export function figuresFor(meter: Meter): readonly Figure[] {
  const { top, bottom, groups } = meter;
  if (bottom === 2) return HALVES;
  if (bottom === 4) return SIMPLE;
  const some = groups.every((g) => g === 3) ? EIGHTHS : groups.includes(3) ? MIXED : TWOS;
  const all = top === 1 ? some.filter((f) => f.id !== 'beat') : isShort(meter) ? some.map(byName) : some;
  return bottom === 8 ? all : all.map(halved);
}

/** Fills a bar with a figure: the first beat loud, the others medium, and what lies between soft. In a bar with groups only their first beats stand out. */
export function gridOf(meter: Meter, { steps }: Figure): number[][] {
  const beats = beatsOf(meter);
  const fill = (length: number) => (steps === '' ? 'x'.padEnd(length, '.') : steps.length < 3 ? steps.repeat(length) : steps);
  const filled = meter.bottom < 8 ? beats.map(() => steps) : isShort(meter) ? shared(meter.groups.map(fill), meter.groups) : beats.map(({ length }) => fill(length));
  const between = filled[0][0] === 'x' ? SOFT : MEDIUM;
  return filled.map((all, b) => [...all].map((step, i) => (step !== 'x' ? 0 : i ? between : [LOUD, MEDIUM, SOFT][beats[b].weight])));
}
/** In short bars a figure of two or three eighths goes over as many beats. */
const shared = <T extends string | readonly number[]>(figures: readonly T[], lengths: readonly number[]): T[] =>
  figures.flatMap((steps, g) => Array.from({ length: lengths[g] }, (_, i) => steps.slice((i * steps.length) / lengths[g], ((i + 1) * steps.length) / lengths[g]) as T));

/* Grooves */

export interface Groove {
  id: string;
  name: string;
  kind: 'drums' | 'clave';
  meter: Meter;
  bars: number;
  /** From the lowest string up. */
  drums: readonly Drum[];
  /** One line for each of them, a space between the beats. */
  rows: readonly string[];
}
const four = meterOf(4, 4);
const kit: readonly Drum[] = ['kick', 'snare', 'hat'];
const soft: readonly Drum[] = ['kick', 'rim', 'hat'];
const groove = (id: string, name: string, drums: readonly Drum[], rows: readonly string[], meter = four, bars = 1): Groove => ({ id, name, kind: 'drums', meter, bars, drums, rows });
const clave = (id: string, name: string, row: string, meter = four, bars = 2, drums: readonly Drum[] = ['beat', 'claves']): Groove => ({
  id,
  name,
  kind: 'clave',
  meter,
  bars,
  drums,
  rows: [row.split(' ').map((beat) => 'x'.padEnd(beat.length, '.')).join(' '), row],
});
/**
 * Checked against published lessons. Where teachers differ, the plainest form is
 * here, and beats that they disagree on, such as the train beat, are left out.
 */
export const GROOVES: readonly Groove[] = [
  groove('rock', 'Rock', kit, ['x. .. x. ..', '.. x. .. x.', 'xx xx xx xx']),
  groove('rock16', 'Rock in sixteenths', kit, ['x... .... x... ....', '.... x... .... x...', 'xxxx xxxx xxxx xxxx']),
  groove('floor', 'Four on the floor', ['kick', 'snare', 'open'], ['x. x. x. x.', '.. x. .. x.', '.x .x .x .x']),
  groove('half', 'Half time', kit, ['x. .. .. ..', '.. .. x. ..', 'xx xx xx xx']),
  groove('double', 'Double time', kit, ['x. x. x. x.', '.x .x .x .x', 'xx xx xx xx']),
  groove('shuffle', 'Shuffle', kit, ['x.. ... x.. ...', '... x.. ... x..', 'x.x x.x x.x x.x']),
  groove('swing', 'Swing', ['foot', 'ride'], ['... x.. ... x..', 'x.. x.x x.. x.x']),
  groove('blues', 'Blues in 12/8', kit, ['x.. ... x.. ...', '... x.. ... x..', 'xxx xxx xxx xxx'], meterOf(12, 8)),
  groove('six', 'Groove in 6/8', kit, ['x.. ...', '... x..', 'xxx xxx'], meterOf(6, 8)),
  groove('waltz', 'Waltz', ['kick', 'snare'], ['x. .. ..', '.. x. x.'], meterOf(3, 4)),
  groove('bossa', 'Bossa nova', soft, ['x. .x x. .x x. .x x. .x', 'x. .x .. x. .. x. .x ..', 'xx xx xx xx xx xx xx xx'], four, 2),
  groove('onedrop', 'One drop', soft, ['.. .. x. ..', '.. .. x. ..', 'xx xx xx xx']),
  // https://en.wikipedia.org/wiki/Clave_(rhythm), https://en.wikipedia.org/wiki/Bell_pattern
  clave('son32', 'Son 3-2', 'x. .x .. x. .. x. x. ..'),
  clave('son23', 'Son 2-3', '.. x. x. .. x. .x .. x.'),
  clave('rumba32', 'Rumba 3-2', 'x. .x .. .x .. x. x. ..'),
  clave('rumba23', 'Rumba 2-3', '.. x. x. .. x. .x .. .x'),
  clave('bossaclave', 'Bossa nova', 'x. .x .. x. .. x. .x ..'),
  clave('tresillo', 'Tresillo', 'x. .x .. x.', four, 1),
  clave('bell', 'Bell in 12/8', 'x.x .xx .x. x.x', meterOf(12, 8), 1, ['beat', 'bell']),
];
export const grooveOf = (id: string): Groove | undefined => GROOVES.find((g) => g.id === id);
export function gridOfGroove({ rows }: Groove): number[][] {
  const lines = rows.map((row) => row.split(' '));
  return lines[0].map((beat, b) => [...beat].map((_, step) => lines.reduce((sum, line, lane) => sum + (line[b][step] === 'x' ? 1 << lane : 0), 0)));
}

/* Two rhythms at once */

export const POLYRHYTHMS: readonly [number, number][] = [[3, 2], [2, 3], [4, 3], [3, 4], [5, 4], [5, 3], [5, 2], [7, 4]];
export const MOST_ACROSS = 9;

/* Everything that says what to play */

export interface State {
  bpm: number;
  kind: Kind;
  meter: Meter;
  /** The note that the tempo counts, in the bottom number's note. */
  counted: number;
  /** The figure or groove it came from, even if steps have changed since. */
  from: string;
  grid: Grid;
  /** Where the second of two steps falls, in percent of both: 50 is straight. */
  swing: number;
  /** For two rhythms at once: how many clicks are spread across the bar. */
  across: number;
  sound: ClickSound;
}
export const SWING = { least: 50, most: 75, triplet: 67 };

export const barsIn = ({ grid, meter }: State): number => Math.max(1, grid.length / beatsOf(meter).length);
export const usual = (): State => {
  const meter = meterOf(4, 4);
  return { bpm: TEMPO.usual, kind: 'click', meter, counted: 1, from: '1', grid: gridOf(meter, SIMPLE[0]), swing: 50, across: 3, sound: 'wood' };
};

/** Steps that come in pairs can swing: two, four or eight to a beat, or sixteenths in a bar of eighths. */
export function canSwing({ kind, grid, meter }: State): boolean {
  if (kind === 'poly') return false;
  const beats = beatsOf(meter);
  return grid.some((steps, i) => [2, 4, 8].includes(steps.length / beats[i % beats.length].length));
}
/** Where a step falls in its beat. */
export function placeOf(step: number, steps: number, units: number, swing: number): number {
  const pairs = [2, 4, 8].includes(steps / units);
  if (!pairs || step % 2 === 0) return step / steps;
  const late = swing === SWING.triplet ? 2 / 3 : swing / 100;
  return (step - 1 + 2 * late) / steps;
}

/** The beats as the clock plays them. */
export function beatsToPlay(state: State): Beat[] {
  const { meter, counted, grid, kind, across, swing } = state;
  const beats = beatsOf(meter);
  if (kind === 'poly') {
    const top = beats.length;
    return beats.map(({ length }, b) => {
      const hits: Hit[] = Array.from({ length: across }, (_, i) => i * top)
        .filter((at) => Math.floor(at / across) === b)
        .map((at) => ({ at: (at % across) / across, lanes: at % across ? 2 : 3 }));
      if (hits[0]?.at !== 0) hits.unshift({ at: 0, lanes: 1 });
      return { length: length / counted, hits, bar: b === 0 };
    });
  }
  return grid.map((steps, b) => {
    const { length } = beats[b % beats.length];
    const hits = steps.map((lanes, i) => ({ at: placeOf(i, steps.length, length, swing), lanes })).filter((hit) => hit.lanes);
    return { length: length / counted, hits, bar: b % beats.length === 0 };
  });
}

/** The tempo that is as fast when another note is counted. Not always a whole number, or one that can be played. */
export const tempoIn = ({ bpm, counted }: State, other: number): number => (bpm * counted) / other;
/** How fast the beats go, whichever note is counted. */
export const beatTempo = (state: State): number => tempoIn(state, countedNotes(state.meter)[0]);

/* A new time signature, figure or groove. The beats stay as fast as they were. */

const figureOf = (meter: Meter, id: string): Figure => figuresFor(meter).find((f) => f.id === id) ?? figuresFor(meter)[0];

export function withMeter(state: State, meter: Meter): State {
  const [first, ...others] = countedNotes(meter);
  // the same bar in other groups lasts as long as before
  const isSame = meter.top === state.meter.top && meter.bottom === state.meter.bottom;
  const kept = isSame && others.includes(state.counted) ? state.counted : first;
  const bpm = clampTempo(isSame ? tempoIn(state, kept) : beatTempo(state));
  const beats = beatsOf(meter);
  // two rhythms at once need a few beats of one length, and two numbers that differ
  if (state.kind === 'poly' && beats.length > 1 && beats.length <= MOST_ACROSS && new Set(beats.map((b) => b.length)).size === 1) {
    const across = state.across !== beats.length ? state.across : beats.length < MOST_ACROSS ? beats.length + 1 : beats.length - 1;
    return { ...state, bpm, meter, counted: kept, across, grid: beats.map(() => [LOUD]) };
  }
  const figure = figureOf(meter, state.kind === 'click' ? state.from : '');
  return { ...state, bpm, kind: 'click', meter, counted: kept, from: figure.id, grid: gridOf(meter, figure) };
}
export function withFigure(state: State, id: string): State {
  const figure = figureOf(state.meter, id);
  return { ...state, kind: 'click', from: figure.id, grid: gridOf(state.meter, figure) };
}
export function withGroove(state: State, id: string): State {
  const g = grooveOf(id)!;
  return { ...state, bpm: clampTempo(beatTempo(state)), kind: g.kind, meter: g.meter, counted: countedNotes(g.meter)[0], from: g.id, grid: gridOfGroove(g) };
}
export function withPolyrhythm(state: State, across: number, beats: number): State {
  const meter = meterOf(beats, 4);
  return { ...state, bpm: clampTempo(beatTempo(state)), kind: 'poly', meter, counted: 1, from: '', across, grid: beatsOf(meter).map(() => [LOUD]) };
}
/** What a pattern is called, for example in the list of saved ones. */
export const nameOf = ({ kind, meter, from }: State): string => (kind === 'poly' ? '' : kind === 'click' ? figureOf(meter, from).name : grooveOf(from)!.name);
/** Whether steps have been changed since. */
export function isEdited({ kind, meter, from, grid }: State): boolean {
  if (kind === 'poly') return false;
  const g = kind === 'click' ? undefined : grooveOf(from);
  return JSON.stringify(g ? gridOfGroove(g) : gridOf(meter, figureOf(meter, from))) !== JSON.stringify(grid);
}
/** The same speed, counted in another note, to the nearest whole number. */
export function withCounted(state: State, counted: number): State {
  return { ...state, counted, bpm: clampTempo(tempoIn(state, counted)) };
}
/** One from before, with its beats as fast as they are now. */
export const atTempoOf = (old: State, now: State): State => ({ ...old, sound: now.sound, bpm: clampTempo((beatTempo(now) * countedNotes(old.meter)[0]) / old.counted) });
/** Presses a step: for clicks it moves there or goes away, for grooves each string is by itself. */
export function withStep(state: State, beat: number, step: number, lane: number): State {
  const grid = state.grid.map((steps) => [...steps]);
  const now = grid[beat][step];
  const bit = 1 << lane;
  grid[beat][step] = state.kind === 'click' ? (now === bit ? 0 : bit) : now ^ bit;
  return { ...state, grid };
}

/* As one short line of text, for the account */

export function toText({ bpm, kind, meter, counted, from, grid, swing, across, sound }: State): string {
  return [bpm, kind, `${meter.top}/${meter.bottom}`, meter.groups.join('+'), counted, from, grid.map((steps) => steps.join('')).join('.'), swing, across, sound].join(' ').replace(/ {2}/, ' - ');
}
/**
 * Until January 2027 the beats of a short bar were its groups: 3/8 had one of
 * three eighths. Now each eighth is one, and no longer as soft as what lies between beats.
 */
function fromBefore(kind: string, { bottom, groups }: Meter, bpm: number, counted: number, grid: number[][]): { meter: Meter; bpm: number; counted: number; grid: number[][] } {
  // another rhythm went against these beats, so that they stay
  if (kind === 'poly') return { meter: meterOf(groups.length, (bottom / 2) as Bottom), bpm: clampTempo((bpm * counted) / 2), counted: 1, grid };
  const all = shared(grid, groups).map((steps, b) => steps.map((lane, i) => (b && !i && lane === SOFT ? MEDIUM : lane)));
  return { meter: meterOf(groups.reduce((a, b) => a + b), bottom, groups), bpm, counted, grid: all };
}
/** Null for anything that isn't whole and possible. */
export function fromText(text: string): State | null {
  const parts = text.split(' ');
  if (parts.length !== 10) return null;
  const [bpm, kind, sign, groups, counted, from, steps, swing, across, sound] = parts;
  const [top, bottom] = sign.split('/').map(Number);
  const whole = (value: string, least: number, most: number) => /^\d+$/.test(value) && Number(value) >= least && Number(value) <= most;
  if (!whole(bpm, TEMPO.least, TEMPO.most) || !whole(swing, SWING.least, SWING.most) || !whole(across, 2, MOST_ACROSS)) return null;
  if (!['click', 'drums', 'clave', 'poly'].includes(kind) || !Object.hasOwn(CLICK_SOUNDS, sound)) return null;
  if (!Number.isInteger(top) || top < 1 || top > MOST_BEATS || !BOTTOMS.includes(bottom as Bottom)) return null;
  let meter = meterOf(top, bottom as Bottom, groups.split('+').map(Number));
  if (meter.groups.join('+') !== groups || !countedNotes(meter).includes(Number(counted))) return null;
  const id = top === 1 && from === 'beat' ? 'e1' : from;
  const known = kind === 'click' ? figuresFor(meter).some((f) => f.id === id) : kind === 'poly' ? from === '-' : grooveOf(from)?.kind === kind;
  if (!known) return null;
  let now = { meter, bpm: Number(bpm), counted: Number(counted), grid: steps.split('.').map((beat) => [...beat].map(Number)) };
  if (isShort(meter) && top > 1 && now.grid.length === meter.groups.length) now = fromBefore(kind, meter, now.bpm, now.counted, now.grid);
  const { grid } = now;
  meter = now.meter;
  const beats = beatsOf(meter).length;
  const bars = kind === 'drums' || kind === 'clave' ? grooveOf(from)!.bars : 1;
  const most = kind === 'click' ? [0, LOUD, MEDIUM, SOFT] : [0, 1, 2, 3, 4, 5, 6, 7];
  if (grid.length !== beats * bars || grid.some((beat) => !beat.length || beat.length > 8 || beat.some((step) => !most.includes(step)))) return null;
  return { ...now, kind: kind as Kind, from: id === '-' ? '' : id, swing: Number(swing), across: Number(across), sound: sound as ClickSound };
}
