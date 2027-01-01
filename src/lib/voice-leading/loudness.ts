import type { Grip } from './paths';

/** A note that stays, next to one in a chord where nothing stands out. */
const SOFT = 0.63;
/** With more than this, a recorded note would be louder than a single one on the other pages. */
const LOUDEST = 1.36;

/**
 * How loud each note of a strum is, next to a usual one. From one chord to the next,
 * the notes that move stand out from those that stay. As a whole every strum is about
 * as loud as the others, on three strings or four, with voice leading or without, so
 * that none of them wins by being louder.
 */
export function levelsOf({ frets }: Grip, before: Grip | null): number[] {
  const even = Math.sqrt(3 / frets.length);
  const stays = frets.map((fret, i) => fret === before?.frets[i]);
  const still = stays.filter(Boolean).length;
  if (!still || still === frets.length) return stays.map(() => even);
  const soft = even * SOFT;
  const loud = Math.min(LOUDEST, Math.sqrt((3 - still * soft ** 2) / (frets.length - still)));
  return stays.map((stay) => (stay ? soft : loud));
}
