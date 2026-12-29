import { describe, expect, it } from 'vitest';
import { GAUGES, lensFor, restAt, swingOf, THICK, through, viewFor } from '../../src/lib/strings/scene';
import { PULLING, RATES, scored, shaper, SLOWED, type Pluck } from '../../src/lib/strings/motion';

const POINTS = 201;
const shape = shaper(POINTS);
/** Displacement along one string, end to end. */
const at = (string: number, plucks: Pluck[], time: number) => {
  const out = new Float32Array(POINTS * 2);
  shape.fill(string, plucks, time, out, 0);
  return Array.from({ length: POINTS }, (_, i) => out[i * 2]);
};
const pluck: Pluck = { at: 0, place: 0.8, pull: 1 };
/** A string pulled into one corner, by plain geometry. */
const corner = (x: number, place = 0.8) => (x < place ? x / place : (1 - x) / (1 - place));

describe('the plucked strings', () => {
  it('swing at the open strings of standard tuning, all slowed alike', () => {
    expect(RATES.map((r) => +(r * SLOWED).toFixed(2))).toEqual([82.41, 110, 146.83, 196, 246.94, 329.63]);
  });

  it('start as a corner where the pick was', () => {
    at(0, [pluck], 0).forEach((y, i) => expect(Math.abs(y - corner(i / (POINTS - 1)))).toBeLessThan(0.05));
  });

  it('move as two halves of that corner running apart, the way a string really does', () => {
    // d'Alembert: half the shape goes each way, and comes back upside down from the ends
    const f = (x: number): number => (x < 0 ? -f(-x) : x > 1 ? -f(2 - x) : corner(x));
    for (const cycles of [0.04, 0.08, 0.12]) {
      const time = cycles / RATES[5];
      at(5, [pluck], time).forEach((y, i) => {
        const x = i / (POINTS - 1);
        expect(Math.abs(y - (f(x - 2 * cycles) + f(x + 2 * cycles)) / 2)).toBeLessThan(0.08);
      });
    }
  });

  it('are the same shape upside down and end for end after half a cycle, only smaller', () => {
    const start = at(2, [pluck], 0);
    const half = at(2, [pluck], 0.5 / RATES[2]);
    const [low, high] = [Math.min(...half), Math.max(...start)];
    expect(low).toBeLessThan(-0.5);
    expect(-low).toBeLessThan(high);
    expect(Math.abs(half.indexOf(low) / (POINTS - 1) - 0.2)).toBeLessThan(0.05);
  });

  it('never move at the ends, and ring out', () => {
    for (const time of [0, 0.3, 2, 9]) {
      const y = at(3, [pluck], time);
      expect([y[0], y[POINTS - 1]]).toEqual([0, 0]);
    }
    expect(Math.max(...at(3, [pluck], 30).map(Math.abs))).toBeLessThan(0.001);
  });

  it('never jump, even when picked again while still ringing', () => {
    const again = [pluck, { at: 1, place: 0.75, pull: -1 }, { at: 1.1, place: 0.5, pull: 0.8 }];
    let before = at(5, again, 1 - PULLING - 0.002);
    for (let time = 1 - PULLING; time < 1.3; time += 0.002) {
      const now = at(5, again, time);
      // at its fastest it moves 0.049 in this time
      expect(Math.max(...now.map((y, i) => Math.abs(y - before[i])))).toBeLessThan(0.06);
      before = now;
    }
  });

  it('open with a strum from the low E to the high E, picked near the bridge', () => {
    const first = [0, 1, 2, 3, 4, 5].map((s) => scored(s, 2)[0]);
    expect(first.map((p) => p.at)).toEqual([...first.map((p) => p.at)].sort((a, b) => a - b));
    for (let s = 0; s < 6; s++) for (const p of scored(s, 500)) expect(p.place > 0.75 && p.place < 0.87).toBe(true);
    expect(scored(0, 0)).toEqual([]);
  });

  it('strum pushes all six the same way', () => {
    expect([0, 1, 2, 3, 4, 5].map((s) => scored(s, 2)[0].pull)).toEqual([-1, -1, -1, -1, -1, -1]);
  });

  it('never touch each other', () => {
    const places = Array.from({ length: 16 }, (_, i) => 20 + i * 10);
    // the shapes of screen the view changes between, and the furthest the eye wanders
    const looks = [0.46, 1, 2.4].flatMap((aspect) => {
      const view = viewFor(aspect);
      return [[0, 0], [0.1, 0.07], [0.1, -0.07], [-0.1, 0.07], [-0.1, -0.07]].map(([x, y]) => {
        const lens = lensFor({ ...view, eye: [view.eye[0] + x, view.eye[1] + y, view.eye[2]] }, aspect);
        const see = (s: number, i: number, y: number) => {
          const [a, b, far] = through(lens, restAt(s, i / (POINTS - 1)).map((v, k) => v + swingOf(s)[k] * y) as [number, number, number]);
          return { x: (a / far) * aspect, y: b / far, half: (2 * GAUGES[s] * THICK) / far };
        };
        // the point of the next string that lies straight across, at rest
        const facing = [0, 1, 2, 3, 4].map((s) =>
          places.map((i) => {
            const p = see(s, i, 0);
            const away = Array.from({ length: POINTS }, (_, j) => { const q = see(s + 1, j, 0); return Math.hypot(p.x - q.x, p.y - q.y); });
            return away.indexOf(Math.min(...away));
          }),
        );
        return { see, facing };
      });
    });
    let least = Infinity;
    for (let time = 0; time < 30; time += 1 / 60) {
      const y = [0, 1, 2, 3, 4, 5].map((s) => at(s, scored(s, time), time));
      for (const { see, facing } of looks)
        for (let s = 0; s < 5; s++)
          places.forEach((i, n) => {
            const j = Math.min(POINTS - 4, Math.max(3, facing[s][n]));
            const p = see(s, i, y[s][i]);
            const [q, r] = [see(s + 1, j - 3, y[s + 1][j - 3]), see(s + 1, j + 3, y[s + 1][j + 3])];
            const across = ((r.y - q.y) * (p.x - q.x) - (r.x - q.x) * (p.y - q.y)) / Math.hypot(r.x - q.x, r.y - q.y);
            least = Math.min(least, across - p.half - (q.half + r.half) / 2);
          });
    }
    // as part of half the height of the picture
    expect(least).toBeGreaterThan(0.004);
  });

  it('lie as a right-handed player sees them: low E nearest, nut to the left, bridge away to the right', () => {
    for (const aspect of [0.46, 0.75, 1, 1.6, 2.2]) {
      const lens = lensFor(viewFor(aspect), aspect);
      const seen = (s: number, x: number) => { const [a, b, far] = through(lens, restAt(s, x)); return { x: a / far, y: b / far, far }; };
      for (let s = 0; s < 6; s++) {
        expect(seen(s, 0.3).x).toBeLessThan(seen(s, 0.9).x);
        expect(seen(s, 0.3).far).toBeLessThan(seen(s, 0.9).far);
        // every string crosses the picture
        expect(Math.max(Math.abs(seen(s, 0.6).x), Math.abs(seen(s, 0.6).y))).toBeLessThan(1);
        if (s) expect(seen(s, 0.6).far).toBeGreaterThan(seen(s - 1, 0.6).far);
        if (s) expect(seen(s, 0.6).y).toBeGreaterThan(seen(s - 1, 0.6).y);
      }
    }
  });
});
