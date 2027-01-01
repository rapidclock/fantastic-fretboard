/**
 * Hears roughly which note is sounding, from the peaks in its spectrum. When a
 * string has just been picked, whatever was sounding before is taken out first,
 * so that the strings that still ring don't get in the way.
 */

/** Lowest and highest note listened for, in Hz: from below the low B of a five-string bass to the top of a piano. */
export const LOWEST = 27;
export const HIGHEST = 4500;

const SIZE = 4096;
/** Partials that count towards a note. */
const MOST = 10;

/** How much weaker than the strongest partial those may be that give away a note further down, by how far down it is. */
const BELOW: Record<number, number> = { 2: 25, 3: 12 };

/** Fourier transform in place; the length is a power of two. */
function transform(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let half = 1; half < n; half *= 2)
    for (let k = 0; k < half; k++) {
      const c = Math.cos((Math.PI * k) / half);
      const s = -Math.sin((Math.PI * k) / half);
      for (let i = k; i < n; i += 2 * half) {
        const j = i + half;
        const a = re[j] * c - im[j] * s;
        const b = re[j] * s + im[j] * c;
        re[j] = re[i] - a;
        im[j] = im[i] - b;
        re[i] += a;
        im[i] += b;
      }
    }
}

export interface Spectrum {
  /** Strength at each step of `step` Hz. */
  size: Float64Array;
  step: number;
}

/** The spectrum of the last sixth of a second in a ring of samples, whose length is a power of two. `end` counts every sample ever written to it. */
export function spectrumOf(ring: Float32Array, end: number, rate: number): Spectrum {
  // a coarser wave is enough here, and a quarter of the work
  const every = Math.max(1, Math.round(rate / 24000));
  const mask = ring.length - 1;
  const re = new Float64Array(SIZE);
  const im = new Float64Array(SIZE);
  for (let i = 0, at = end - SIZE * every; i < SIZE; i++) {
    let x = 0;
    for (let k = 0; k < every; k++, at++) if (at >= 0) x += ring[at & mask];
    re[i] = (x * (0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / SIZE)) * 4) / SIZE / every;
  }
  transform(re, im);
  const size = new Float64Array(SIZE / 2);
  for (let i = 0; i < size.length; i++) size[i] = Math.hypot(re[i], im[i]);
  return { size, step: rate / every / SIZE };
}

/** How much of a sound wasn't there before, from 0 to 1. */
export function newness(now: Spectrum, before: Spectrum): number {
  let fresh = 0;
  let all = 0;
  now.size.forEach((v, i) => {
    all += v * v;
    fresh += Math.max(0, v - 1.6 * Math.max(before.size[i], before.size[i - 1] ?? 0, before.size[i + 1] ?? 0)) ** 2;
  });
  return all ? fresh / all : 0;
}

/** How much of a sound, up to its tenth partial, is the note at `hz`: from about 0 for noise to 1. Further up, nobody knows where the partials of a stiff string are. */
export function purity({ size, step }: Spectrum, hz: number): number {
  const last = Math.min(size.length - 1, Math.floor(((MOST + 0.5) * hz) / step));
  let all = 0;
  for (let i = 0; i <= last; i++) all += size[i] ** 2;
  let own = 0;
  let steps = 0;
  let from = 0;
  for (let n = 1; n <= MOST; n++) {
    const at = Math.round((hz * n * (1 + 0.00006 * (n * n - 1))) / step);
    // no step counts twice, however close the partials are
    for (from = Math.max(from, at - 2); from <= Math.min(last, at + 2); from++, steps++) own += size[from] ** 2;
  }
  // that much of any noise falls on the partials by chance
  const chance = steps / (last + 1);
  return all && chance < 1 ? Math.max(0, own / all - chance) / (1 - chance) : 0;
}

interface Peak {
  hz: number;
  size: number;
}
function peaksOf({ size, step }: Spectrum, before: Spectrum | null): Peak[] {
  const x = before ? size.map((v, i) => Math.max(0, v - 1.3 * Math.max(before.size[i], before.size[i - 1] ?? 0, before.size[i + 1] ?? 0))) : size;
  const last = Math.min(x.length - 2, Math.floor(6000 / step));
  const first = Math.max(2, Math.floor(LOWEST / step));
  /** The noise around each spot, in steps: a room is much louder at the bottom than at the top. */
  const STEP = 40;
  const floors: number[] = [];
  for (let at = 0; at < last + STEP; at += STEP) {
    const near = Array.from(size.subarray(Math.max(2, at - STEP), at + STEP)).sort((a, b) => a - b);
    floors.push(6 * near[Math.floor(near.length * 0.35)]);
  }
  const peaks: Peak[] = [];
  for (let i = first; i < last; i++) {
    const [a, b, c] = [x[i - 1], x[i], x[i + 1]];
    if (b <= floors[Math.round(i / STEP)] || b < a || b <= c) continue;
    // the top of the curve through the three points, on a log scale
    const [p, q, r] = [a, b, c].map((v) => Math.log(v + 1e-12));
    const bend = p + r - 2 * q;
    peaks.push({ hz: (i + (before || !bend ? 0 : Math.max(-0.5, Math.min(0.5, (p - r) / (2 * bend))))) * step, size: b });
  }
  const top = peaks.reduce((most, p) => Math.max(most, p.size), 0);
  return peaks.filter((p) => p.size > top / 100);
}

/** Gives 0 when there is no clear note. */
export function guess(now: Spectrum, before: Spectrum | null): number {
  const peaks = peaksOf(now, before);
  if (!peaks.length) return 0;
  const top = Math.max(...peaks.map((p) => p.size));
  /** The partials of a note that are there. */
  const partials = (hz: number) => {
    const found: { n: number; hz: number; size: number }[] = [];
    for (let n = 1; n <= MOST; n++) {
      // stiff strings run sharp towards the top
      const at = hz * n * (1 + 0.00006 * (n * n - 1));
      const near = Math.max(1.2 * now.step, 0.012 * at);
      let best: Peak | null = null;
      for (const p of peaks) if (Math.abs(p.hz - at) < near && (!best || p.size > best.size)) best = p;
      if (best) found.push({ n, ...best });
    }
    return found;
  };
  // Two strings a fourth apart repeat together at a note far below both. Only every third and fourth of its partials is there
  const real = (found: ReturnType<typeof partials>) => found.some((f) => f.n < 3) || found.filter((f) => f.n < 8).length > 3;
  let best = { hz: 0, score: 0, found: [] as ReturnType<typeof partials> };
  const strong = [...peaks].sort((a, b) => b.size - a.size).slice(0, 10);
  for (const p of strong)
    for (let k = 1; k <= 8; k++) {
      const hz = p.hz / k;
      if (hz < LOWEST || hz > HIGHEST) continue;
      const found = partials(hz);
      // loudness as the ear has it, more or less: a small microphone hides how strong the low partials are
      const score = found.reduce((sum, f) => sum + Math.sqrt(f.size / top) / (f.n + 1.5), 0);
      if (score > best.score && real(found)) best = { hz, score, found };
    }
  if (!best.hz) return 0;
  // It is the note an octave down, or an octave and a fifth, when the partials that only that one has are there: they are often weak
  for (let lower = true; lower; ) {
    lower = false;
    for (const k of [3, 2]) {
      const found = best.hz / k >= LOWEST ? partials(best.hz / k) : [];
      if (real(found) && found.filter((f) => f.n % k && f.size > top / BELOW[k]).length > 1) {
        best = { hz: best.hz / k, score: 0, found };
        lower = true;
        break;
      }
    }
  }
  // the first few partials together place it better than one of them
  let sum = 0;
  let weight = 0;
  for (const f of best.found) {
    if (f.n > 5) continue;
    const w = f.size * f.n;
    sum += (w * f.hz) / f.n;
    weight += w;
  }
  return weight ? sum / weight : best.hz;
}
