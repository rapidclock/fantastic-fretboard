/**
 * How a plucked string moves. A pick pulls the string into a corner and lets go. The corner splits in two and
 * the halves run to the ends, which turn them upside down. They meet again as far from the other end as they
 * started from this one, and one more round trip, a full cycle of the note, brings back the first shape.
 *
 * Worked out as the string's own modes: whole-number multiples of its lowest frequency, each fading at its own
 * rate. The high ones fade first, which rounds the corners off, as on a real string.
 */
import { frequencyOf, OPEN_STRINGS } from '../theory';

export interface Pluck {
  /** When the pick lets go, in seconds. */
  at: number;
  /** Where along the string it was picked, from 0 to 1. */
  place: number;
  /** How far it was pulled: above zero is up and toward the player. */
  pull: number;
}

/** The swing is slowed this much so the eye can follow it. It is the same for all six, so their pitches keep their true ratios. */
export const SLOWED = 220;
/** Swings per second on screen, low E to high E. */
export const RATES = OPEN_STRINGS.map((midi) => frequencyOf(midi) / SLOWED);

const MODES = 24;
/** Seconds the pick takes to pull a string aside before it lets go. */
export const PULLING = 0.16;
// fading per second on screen: the same amount for every mode, plus more for the higher ones.
// Only the swing is slowed. Slowed as well, the ringing of one pluck would last for many minutes.
const FADE = 0.3;
const FADE_HIGH = 0.012;

const smooth = (v: number) => v * v * (3 - 2 * v);

/** Size of each mode right after a pluck: the sine series of a string pulled into one corner. */
export function modesOf({ place, pull }: Pluck): number[] {
  return Array.from({ length: MODES }, (_, i) => {
    const n = i + 1;
    return ((2 * pull) / (n * n * Math.PI * Math.PI * place * (1 - place))) * Math.sin(n * Math.PI * place);
  });
}

export interface Shape {
  /** Displacement, slope along the string and speed, at evenly spaced points from end to end. */
  fill(string: number, plucks: Pluck[], time: number, out: Float32Array, offset: number): void;
  points: number;
}

/** `points` places along the string, both ends included. Writes the first three of every four numbers: displacement, slope, speed. */
export function shaper(points: number): Shape {
  const sin = new Float32Array(MODES * points);
  const cos = new Float32Array(MODES * points);
  for (let m = 0; m < MODES; m++)
    for (let i = 0; i < points; i++) {
      const a = ((m + 1) * Math.PI * i) / (points - 1);
      // the ends are held still, so they are exactly zero
      sin[m * points + i] = i === 0 || i === points - 1 ? 0 : Math.sin(a);
      cos[m * points + i] = Math.cos(a) * (m + 1) * Math.PI;
    }
  const size = new Float64Array(MODES);
  const speed = new Float64Array(MODES);

  return {
    points,
    fill(string, plucks, time, out, offset) {
      size.fill(0);
      speed.fill(0);
      // each pluck takes over from the ones before it while the pick pulls the string aside
      for (const p of plucks) {
        const since = time - p.at;
        const hold = smooth(Math.min(1, Math.max(0, since / PULLING + 1)));
        if (!hold) continue;
        const free = Math.max(0, since);
        const modes = modesOf(p);
        for (let m = 0; m < MODES; m++) {
          const n = m + 1;
          const a = modes[m] * Math.exp(-free * (FADE + FADE_HIGH * n * n));
          const turn = 2 * Math.PI * RATES[string] * n * free;
          size[m] = size[m] * (1 - hold) + hold * a * Math.cos(turn);
          // measured in swings, so a high string and a low one plucked alike compare alike
          speed[m] = speed[m] * (1 - hold) - hold * a * n * Math.sin(turn);
        }
      }
      for (let i = 0; i < points; i++) {
        let y = 0;
        let slope = 0;
        let v = 0;
        for (let m = 0; m < MODES; m++) {
          const s = sin[m * points + i];
          y += size[m] * s;
          slope += size[m] * cos[m * points + i];
          v += speed[m] * s;
        }
        const at = offset + i * 4;
        out[at] = y;
        out[at + 1] = slope;
        out[at + 2] = v;
      }
    },
  };
}

/**
 * What gets played: a slow strum over all six open strings, then a finger-picked pattern, round and round.
 * Times are in beats from the start of the round.
 */
const BEAT = 0.6;
const ROUND = 24;
// one stroke pushes every string the same way: down and across, toward the high E
const strum = [0, 1, 2, 3, 4, 5].map((string) => ({ beat: string * 0.16, string, pull: -1 }));
// the thumb pushes the three low strings that way too, and the fingers pull the three high ones back toward the palm
const picked = [0, 3, 4, 5, 1, 4, 3, 5, 2, 4, 5, 3, 0, 4, 3, 5].map((string, i) => ({ beat: 7 + i, string, pull: (i % 4 ? 0.74 : 0.95) * (string < 3 ? -1 : 1) }));
const SCORE = [...strum, ...picked];
const FIRST = 0.5;

/** The plucks of one string that still matter at a moment in time, oldest first. */
export function scored(string: number, time: number): Pluck[] {
  const round = Math.floor((time - FIRST) / (ROUND * BEAT));
  const out: Pluck[] = [];
  for (let r = Math.max(0, round - 1); r <= round + 1; r++)
    SCORE.forEach((note, i) => {
      if (note.string !== string) return;
      const at = FIRST + (r * ROUND + note.beat) * BEAT;
      // a hand never picks in quite the same place twice
      const wander = Math.abs(Math.sin((r * SCORE.length + i) * 12.9898) * 43758.5453) % 1;
      if (at - PULLING <= time) out.push({ at, place: 0.86 - 0.1 * wander, pull: note.pull });
    });
  return out.slice(-3);
}
