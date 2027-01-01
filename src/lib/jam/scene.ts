/** What the neck shows while a chord sounds: its notes and those around them for the lead, or one shape for the rhythm. */
import { spokenChord } from '../harmony/chords';
import { pitchOf } from '../harmony/notes';
import { barresOf, voicesOf } from '../harmony/shapes';
import { pitchClassAt } from '../theory';
import { aroundOf, type Tile } from './jam';
import type { Session } from './session';
import { NOTHING, type Scene } from './stage';
import { nameFor } from './voices';

/** The frets of each place on the neck. */
const FRETS = { low: [0, 4], middle: [4, 8], high: [8, 12], whole: [0, 12] } as const;
/** Where the lead plays. A phone held upright has no room for the whole neck. */
const leadAt = ({ s }: Session, tall: boolean) => FRETS[tall ? s.lead.tall : s.lead.wide];

/** The first and the last fret that can be seen. */
export function fretsFor(jam: Session, tall: boolean): readonly [first: number, last: number] {
  const isRhythm = jam.s.role === 'rhythm';
  const frets = [...jam.shapes.values()].flatMap((shape) => shape.frets.filter((fret) => fret !== null));
  const top = Math.max(0, ...frets);
  if (!tall) return [0, isRhythm ? Math.max(12, top) : 12];
  if (!isRhythm) return leadAt(jam, tall);
  const low = frets.length ? Math.min(...frets) : 0;
  return [low, Math.max(low + 4, top)];
}

export function sceneFor(jam: Session, t: Tile | undefined, tall: boolean): Scene {
  const { s, key, shapes } = jam;
  // a rest leaves the scale to those who play lead, and the others have nothing to hold
  if (!t || (!t.chord && s.role === 'rhythm')) return NOTHING;
  const { chord } = t;
  if (chord && s.role === 'rhythm') {
    const shape = shapes.get(nameFor(chord))!;
    const voices = voicesOf(chord, shape.frets);
    const says = (string: number) => (s.rhythmSays === 'fingers' ? String(shape.fingers[string] ?? 0) : voices[string]?.[s.rhythmSays === 'degrees' ? 'degree' : 'note'] ?? '');
    return {
      spots: shape.frets.flatMap((fret, string) => (fret === null ? [] : [{ string, fret, root: voices[string]?.degree === '1', label: says(string) }])),
      around: [],
      mutes: shape.frets.flatMap((fret, string) => (fret === null ? [string] : [])),
      barres: barresOf(shape).filter(([, fret]) => fret > 0).map(([, fret, from, to]) => [fret, from, to]),
    };
  }
  const [from, to] = leadAt(jam, tall);
  const names = new Map(chord?.notes.map((note, i) => [pitchOf(note), { note, degree: chord.type.formula[i] }]));
  const near = new Set(aroundOf(key, s.jam, chord, s.around).map(pitchOf));
  const scene: Scene = { spots: [], around: [], mutes: [], barres: [] };
  for (let string = 0; string < 6; string++)
    for (let fret = from; fret <= to; fret++) {
      const own = names.get(pitchClassAt(string, fret));
      if (own) scene.spots.push({ string, fret, root: own.degree === '1', label: s.leadSays === 'degrees' ? own.degree : own.note });
      else if (near.has(pitchClassAt(string, fret))) scene.around.push({ string, fret });
    }
  return scene;
}
/** The same in words. */
export const saidOf = (t: Tile | undefined): string => (t?.chord ? `${spokenChord(t.chord)} on the neck` : 'The neck');
