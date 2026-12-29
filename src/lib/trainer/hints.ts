/** One or two true things about a spot that help place it. */
import { fullName, isNatural, midiAt, OPEN_STRINGS, STRING_NAMES } from '../theory';

export function hint(string: number, fret: number): string {
  const midi = midiAt(string, fret);
  const pc = midi % 12;
  const below = (n: number) => fullName((pc + 12 - n) % 12);
  const lines: string[] = [];
  if (!fret) lines.push('The open string. Thick to thin, the six are E, A, D, G, B, E.');
  else if (string < 5 && midi === OPEN_STRINGS[string + 1]) lines.push(`Same pitch as the open ${STRING_NAMES[string + 1]} string, the match used for tuning by ear.`);
  else if (!isNatural(pc)) lines.push(`One fret above ${below(1)} and one below ${fullName((pc + 1) % 12)}, so it has two names.`);
  else if (isNatural((pc + 11) % 12)) lines.push(`One fret above ${below(1)}. E to F and B to C are the only neighbors with no fret between.`);
  else lines.push(`Two frets above ${below(2)}.`);

  // two strings down (thicker), the octave is two frets back, or three from the B string
  if (string === 5) lines.push('Same names as the low E string.');
  else if ((string === 2 || string === 3) && fret > 1) lines.push(`Octave shape: the ${STRING_NAMES[string - 2]} string, two frets back, is also ${fullName(pc)}.`);
  else if (string === 4 && fret > 2) lines.push(`Octave shape: the D string, three frets back, is also ${fullName(pc)}.`);
  return lines.join(' ');
}
