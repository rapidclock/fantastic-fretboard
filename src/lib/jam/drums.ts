/**
 * The drums. Most grooves are those of the Metronome, which were checked
 * against lessons. The others:
 * Soul: the soul grooves 9 and 10 of the Groove MIDI Dataset, as most of its
 * drummers play them. https://magenta.tensorflow.org/datasets/groove (CC BY 4.0)
 * Country: https://www.drumeo.com/beat/a-drummers-guide-to-country/, with the
 * bass drum on the "and" of 2 from https://www.notreble.com (January 14, 2026).
 * Rock in 3/4: Open Music Theory, "Drumbeats".
 * Jazz waltz: ride on 1, 2, the swung "and" of 2, and 3, hi-hat on 2.
 */
import type { BarToPlay, Lane, Note } from './parts';
import { styleOf, type Style } from './styles';
import { timeOf } from './times';

/** One group for each beat of the tempo, so a bar of 6/8 has two groups of three. X is loud, x is usual, o is soft. */
type Rows = Partial<Record<Lane, string>>;
const LEVEL: Record<string, number> = { X: 0.95, x: 0.75, o: 0.5 };

/** Where there are two bars, they take turns. */
export const GROOVES: Record<Style, readonly Rows[]> = {
  rock: [
    { kick: 'X. .. x. ..', snare: '.. X. .. X.', hat: 'Xo xo Xo xo' },
    { kick: 'X. .. xx ..', snare: '.. X. .. X.', hat: 'Xo xo Xo xo' },
  ],
  // bass drum on 1 and the "and" of 3, and softly right before the next 1. The hi-hat is strongest with the snare
  soul: [
    { kick: 'X... .... ..x. ...o', snare: '.... X... .... X...', hat: 'x.o. X.o. x.o. X.o.' },
    { kick: 'X... .... ..x. ....', snare: '.... X... .... X...', hat: 'x.o. X.o. x.o. X.o.' },
  ],
  // bass drum on 1 and 3, in every second bar also on the "and" of 2, and the stick on the rim on 2 and 4
  country: [
    { kick: 'X. .. x. ..', rim: '.. X. .. X.', hat: 'xo xo xo xo' },
    { kick: 'X. .o x. ..', rim: '.. X. .. X.', hat: 'xo xo xo xo' },
  ],
  blues: [{ kick: 'X.. ... x.. ...', snare: '... X.. ... X..', hat: 'X.o x.o X.o x.o' }],
  jazz: [{ foot: '... x.. ... x..', ride: 'x.. X.o x.. X.o' }],
  bossa: [
    { kick: 'x. .o x. .o', rim: 'X. .x .. x.', hat: 'xo xo xo xo' },
    { kick: 'x. .o x. .o', rim: '.. x. .x ..', hat: 'xo xo xo xo' },
  ],
  rock3: [{ kick: 'X. .. ..', snare: '.. .. X.', hat: 'Xo xo xo' }],
  waltz: [{ kick: 'x. .. ..', snare: '.. o. o.' }],
  jazz3: [{ foot: '... x.. ...', ride: 'x.. X.o x..' }],
  rock6: [{ kick: 'X.. ...', snare: '... X..', hat: 'Xoo xoo' }],
  ballad6: [{ kick: 'x.. ...', rim: '... x..', hat: 'xoo xoo' }],
  slow: [{ kick: 'X.. ... x.. ...', snare: '... X.. ... X..', hat: 'Xoo xoo Xoo xoo' }],
  ballad12: [{ kick: 'x.. ... x.. ...', rim: '... x.. ... x..', hat: 'xoo xoo xoo xoo' }],
};
/** What takes the place of the last beat before a new round. */
const FILLS: Partial<Record<Style, string>> = { rock: 'oxxX', soul: 'oxxX', country: 'ooxx', blues: 'oxX', rock3: 'oxxX', rock6: 'oxX', slow: 'oxX' };

export function drums(style: Style, { count, fill, crash }: BarToPlay): Note[] {
  const rows = GROOVES[style][count % GROOVES[style].length];
  const last = timeOf(styleOf(style).time).beats - 1;
  const end = fill ? FILLS[style] : undefined;
  const notes: Note[] = [];
  const hit = (lane: Lane, beat: string, at: number) =>
    [...beat].forEach((c, i) => c !== '.' && notes.push({ who: 'drums', lane, at: at + i / beat.length, vel: LEVEL[c] }));
  for (const [lane, row] of Object.entries(rows) as [Lane, string][]) row.split(' ').forEach((beat, b) => !(end && b === last) && hit(lane, beat, b));
  if (end) hit('snare', end, last);
  if (crash && FILLS[style]) notes.push({ who: 'drums', lane: 'crash', at: 0, vel: 0.6 });
  return notes;
}
