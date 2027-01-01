/** The recordings that the bands play, and how loud everybody is. */
import type { Lane } from './parts';
import type { Member, Style } from './styles';

/** "nylon" is the guitar that the whole site plays, with a recording for every spot on the neck. Each of the others comes in one file. */
export type Instrument = 'drums' | 'electric' | 'upright' | 'guitar' | 'nylon';
const LOUD: readonly Instrument[] = ['drums', 'electric', 'guitar'];
const DRY: readonly Instrument[] = ['drums', 'upright', 'guitar'];
const SOFT: readonly Instrument[] = ['drums', 'upright', 'nylon'];
export const INSTRUMENTS: Record<Style, readonly Instrument[]> = {
  rock: LOUD, rock3: LOUD, rock6: LOUD, ballad6: LOUD, ballad12: LOUD, soul: LOUD,
  country: DRY, blues: DRY, slow: DRY,
  jazz: SOFT, jazz3: SOFT, bossa: SOFT, waltz: SOFT,
};

/** Each drum was hit softly and hard, which sounds different, and every time a little different again. */
export const HITS: Record<Lane, { /** From soft to hard. */ layers: number; /** Recordings of each layer. */ takes: readonly number[] }> = {
  kick: { layers: 2, takes: [3, 3] },
  snare: { layers: 3, takes: [2, 3, 3] },
  rim: { layers: 2, takes: [2, 2] },
  hat: { layers: 3, takes: [4, 4, 4] },
  foot: { layers: 2, takes: [3, 3] },
  open: { layers: 1, takes: [2] },
  ride: { layers: 3, takes: [4, 4, 3] },
  crash: { layers: 1, takes: [2] },
};
/** The notes of the electric guitar that were recorded. The others are the nearest of them, played faster or slower. */
export const RECORDED = [40, 41, 45, 48, 50, 52, 55, 59, 61, 64, 67];
/** The lowest and the highest note of each bass that were recorded. */
export const BASSES = { electric: [28, 39], upright: [28, 47] } as const;

/** How loud each drum is next to the others. The recordings already have their natural balance. */
export const DRUM: Record<Lane, number> = { kick: 1.05, snare: 0.9, rim: 1.9, hat: 1.35, foot: 2.6, open: 1, ride: 1.5, crash: 0.5 };
/** How loud everybody is. Measured, so that all the bands are about as loud as each other. */
export const LEVELS: Record<Style, Record<Member, number>> = {
  rock: { drums: 1, bass: 0.48, guitar: 0.38 },
  rock3: { drums: 1, bass: 0.48, guitar: 0.38 },
  rock6: { drums: 1, bass: 0.48, guitar: 0.38 },
  ballad6: { drums: 0.94, bass: 0.59, guitar: 0.71 },
  ballad12: { drums: 0.94, bass: 0.6, guitar: 0.72 },
  soul: { drums: 1.04, bass: 0.6, guitar: 0.51 },
  country: { drums: 1, bass: 0.6, guitar: 0.6 },
  blues: { drums: 1, bass: 0.46, guitar: 0.46 },
  slow: { drums: 1.05, bass: 0.54, guitar: 0.56 },
  jazz: { drums: 1.92, bass: 0.52, guitar: 0.42 },
  jazz3: { drums: 2.12, bass: 0.55, guitar: 0.45 },
  bossa: { drums: 0.74, bass: 0.5, guitar: 0.54 },
  waltz: { drums: 1.15, bass: 0.67, guitar: 0.78 },
};
/** How much of the bass is added again with more overtones, because a phone's speaker has no low notes. */
export const biteOf = (style: Style): number => (INSTRUMENTS[style].includes('nylon') ? 0.42 : 0.5);
/** How loud the page is, so that the loudest moments of a band stay below what a speaker can take. */
export const LEVEL = 0.78;
/** Styles whose guitar stops its strings at once. */
export const SHORT: readonly Style[] = ['soul', 'blues', 'slow', 'jazz', 'jazz3'];
