/**
 * Measures the pitch of a ringing string, far finer than naming its note takes.
 *
 * Counting how often a wave repeats is only good for a first guess. The rest is
 * what a strobe does: compare the string with a steady wave of about the same
 * speed and watch how the two drift apart. That drift is the phase, and over a
 * few tenths of a second it gives the speed to a small fraction of a cent. It is
 * followed for the fundamental and the partials above it, because a small
 * microphone hardly hears the fundamental of a low string.
 *
 * Partials of a real string run a little sharp of 2, 3, 4 times the fundamental,
 * the more so the stiffer it is: n * f * sqrt(1 + B * n * n). The fit takes that
 * out. The body of a guitar pulls at single partials too, by up to a few cents,
 * and often most at the fundamental. So the result is the fundamental that all of
 * them together point to, which is what the ear hears, and not that one alone.
 */
import { guess, newness, purity, spectrumOf, type Spectrum } from './guess';

export interface Reading {
  /** The fundamental in Hz over the last moment: keeps up with a peg being turned. */
  quick: number;
  /** The same over up to half a second while the note holds still: calmer, for a number to read. */
  steady: number;
  /** The likely error of `steady`, in cents. */
  spread: number;
  /** Seconds since the string was picked. */
  age: number;
}

/** Looks a second at the phase, with a reading after each. */
export const LOOKS = 100;
const PARTIALS = 8;
/** Looks that `quick` and `steady` go back over, at most. */
const QUICK = 14;
const STEADY = 50;
/** Looks after a pick in which its note may still turn out to be another one. */
const CHECKED = 60;
/** Below this level (as RMS) there is no string to measure. */
const SILENCE = 0.00012;
/** Looks in which a microphone may still be opening: what begins then is the room, not a string. */
const OPENING = 40;
/** A sound that didn't begin like a picked string has to be at least this loud, and so does anything below the lowest guitar tunings: a bump on the table is low too. */
const HUM = 0.001;
const BUMP = 60;
/** Cents of likely error above which a pitch isn't given: while the string settles, and after that many looks. And looks above it after which the string counts as gone. */
const ROUGH = 3;
const DOUBTFUL = 1;
const SETTLED = 80;
const VAGUE = 30;
/** Looks at the room that are kept: the last six seconds of it. How many it takes to know it. And how long a look waits first, because it may yet turn out to be the start of a string. */
const ROOM = 600;
const KNOWN = 60;
const UNSURE = 45;
/** How fast the room is believed to get louder and softer at a frequency, as a power ratio from one spectrum to the next. A hum is there all the time, and notes come and go: so it takes a while to believe in one, and little to stop. */
const RISES = 10 ** 0.05;
const FALLS = 10 ** 0.3;
/** How much louder than the room's loudest moments a string has to be, as a power ratio, and how much louder for its pitch to be given at once. */
const OVER = 2;
const SURE = 6;
/** The same for how much softer than the last string it may be. */
const SOFTER = 300;
const NEARLY = 10;
/** And down to how much softer than the last string a pick gets to show that it is one, however loud the room seems: a chord just before may have been taken for the room. */
const TRIED = 30;
/** The last string counts for a little less with every look, a decibel in a second, so that somebody can go on more softly. */
const FADE = 10 ** (-0.1 / LOOKS);
/** Any other sound first has to hold its pitch for this many looks, as no voice does: within this many cents, or going up or down evenly by at most so many a look, as a peg turns it. */
const HOLDS = 20;
const STILL = 3;
const TURNS = 2;
/** How much of a sound has to belong to one note, from 0 to 1: just after a pick, and without one. */
const PURE = 0.5;
const PURER = 0.7;
/** Cents that the n-th partial is above n times the fundamental, for each (n * n - 1): the usual value, and how much strings differ. */
const STRETCH = 0.1;
const STRETCH_SPREAD = 0.08;
/** Above this many Hz it grows with the square of the pitch, because the string is fretted and so shorter. */
const FRETTED = 220;
/** How far a partial may be, in cents, from where the stiffness alone would put it. The body of a guitar pulls at each one, the fundamental too. */
const WAYWARD = 0.6;
/** Partials this much weaker than the strongest, as a power ratio, count for less and less. */
const FAINT = 100;

const centsPerHz = (hz: number) => 1200 / Math.LN2 / hz;
/** Whether a partial at `at` could as well be one of a note at `hz`. */
const shared = (at: number, hz: number) => at > 0.9 * hz && Math.abs(at / hz - Math.round(at / hz)) < 0.05;
const near = (a: number, b: number) => Math.abs(a / b - 1) < 0.03;
const wrap = (x: number) => x - 2 * Math.PI * Math.round(x / (2 * Math.PI));

interface Partial {
  /** Phase ahead of n times `base`, look by look, newest last. */
  drift: number[];
  /** How strong it was at each of those looks. */
  power: number[];
  /** How strong it is now. `power` says that too, unless it has just started over. */
  now: number;
  phase: number;
  /** Latest speed in Hz, to know how many whole turns to expect until the next look. */
  hz: number;
  /** How far above the noise it is, as a power ratio. */
  clear: number;
  /** The most it has been since the string was picked. */
  best: number;
}

/** A string as it rang before the next pick, to tell whether it still does. */
interface Old {
  /** The look that the rest is about. */
  at: number;
  hz: number;
  window: Float64Array<ArrayBuffer>;
  /** Speed, strength and phase of each partial. None are left when it was stopped before the pick. */
  partials: { hz: number; size: number; phase: number }[];
  /** Whether it goes on ringing, as soon as that is known. */
  rings?: boolean;
}

export class Meter {
  readonly rate: number;
  private readonly hop: number;
  private readonly ring: Float32Array;
  private readonly mask: number;
  private written = 0;
  private due: number;

  /** Two filters that take out what is below 100 Hz bit by bit: rumble and hum, which reach a microphone from everywhere. They change how loud a partial is, not how fast. */
  private readonly keep: number;
  private low1 = 0;
  private low2 = 0;

  private levels: number[] = [];
  /** How loud the room was, look by look, newest last, and the looks that have yet to show that they were the room. */
  private room: number[] = [];
  private unsure: number[] = [];
  /** How many of them came in since the pick, and how loud the room was before it. */
  private added = 0;
  private calm = 0;
  /** How loud the last string was at its loudest, as far as that still counts; 0 before the first. */
  private loud = 0;
  /** The same as it was, however long ago: what comes near it may be a string, however loud the room seems. */
  private strong = 0;
  /** Whether the note has held its pitch as a string does, whether its pitch is given before that, and the pitches so far. */
  private proven = false;
  private sure = false;
  /** Whether it began with a pick. What didn't may as well be the hum of a fan. */
  private struck = false;
  private ways: number[] = [];
  /** The latest pitch that was given, in cents from `base`. */
  private last: { at: number; cents: number } | null = null;
  /** How loud it got just after the pick, and what it was before. */
  private peak = 0;
  private under = Infinity;
  private looks = 0;
  /** Looks since the string was picked. */
  private since = 999;
  /** The fundamental that the partials are measured against; 0 while there is none. */
  private base = 0;
  private window = new Float64Array(0);
  private partials: Partial[] = [];
  /** How strong the sound is halfway to each next partial, on average, and over how many looks that is. */
  private gaps: number[] = [];
  /** The latest three looks at that, newest first. */
  private lately: number[][] = [];
  private counted = 0;
  /** A different note was guessed this many times in a row. */
  private strange = 0;
  private other = 0;
  private lost = 0;
  /** Looks in a row in which the pitch was too doubtful to give. */
  private vague = 0;
  /** The last few spectra with the look each was taken at, newest first, and the one from just before the string was picked. */
  private spectra: { at: number; spectrum: Spectrum }[] = [];
  private before: Spectrum | null = null;
  /** What the room hums at each frequency, as power, and the look at which a string last rang. */
  private hush: Float64Array | null = null;
  private rang = 0;
  private old: Old | null = null;

  constructor(rate: number) {
    this.rate = rate;
    this.hop = Math.round(rate / LOOKS);
    let size = 1024;
    while (size < rate * 0.35) size *= 2;
    this.ring = new Float32Array(size);
    this.mask = size - 1;
    this.due = this.hop;
    this.keep = Math.exp((-2 * Math.PI * 100) / rate);
  }

  /** Takes in more sound and gives the latest reading, or null while no string can be measured. `each` gets every reading on the way. */
  push(samples: Float32Array, each?: (reading: Reading | null) => void): Reading | null {
    let last: Reading | null = null;
    for (const x of samples) {
      this.low1 = x + this.keep * (this.low1 - x);
      const y = x - this.low1;
      this.low2 = y + this.keep * (this.low2 - y);
      this.ring[this.written++ & this.mask] = y - this.low2;
      if (this.written < this.due) continue;
      this.due += this.hop;
      last = this.look();
      each?.(last);
    }
    return last;
  }

  private look(): Reading | null {
    this.looks++;
    this.since++;
    const { ring, mask, written, rate } = this;
    let level = 0;
    const span = Math.round(rate * 0.03);
    for (let i = written - span; i < written; i++) level += ring[i & mask] ** 2;
    level /= span;
    const before = Math.min(...this.levels.slice(2));
    this.levels = [level, ...this.levels].slice(0, 9);
    if (this.looks > OPENING && (!this.proven || this.since > CHECKED)) {
      const string = this.proven && this.struck;
      const other = string ? this.rest() : level;
      // so much of it can only be more strings
      if (!string || other < level / 10) this.unsure.push(other);
      if (this.unsure.length > UNSURE) {
        this.room.push(this.unsure.shift()!);
        this.added++;
      }
      if (this.room.length > ROOM) this.room.shift();
    }
    if (level < SILENCE * SILENCE) {
      this.forget();
      this.spectra = [];
      return null;
    }
    if (this.looks > OPENING && level > 2.5 * before && this.since > 6 && level > Math.min(this.least(), this.strong / TRIED)) this.pick(4, before);
    if (this.since < 15) this.peak = Math.max(this.peak, level);
    this.loud *= FADE;

    if (this.looks % (this.base && this.since > 30 ? 6 : 3) === 0) this.name();
    if (!this.base) return null;
    this.follow();
    return this.read();
  }

  /** How loud the room is at its loudest moments: voices, a fan, music next door. 0 while that isn't known. */
  private around(): number {
    const now = this.loudest();
    // what came after a pick may be a string that got lost
    return this.since < ROOM ? Math.min(this.calm, now) : now;
  }

  private loudest(): number {
    return [...this.room].sort((a, b) => a - b)[Math.floor(this.room.length * 0.95)] ?? 0;
  }

  /** Whether what began with the latest pick is too loud for the room. A string that rang before doesn't count. */
  private stands(): boolean {
    return this.since < 100 && this.peak - this.under > Math.max(SURE * this.around(), this.loud / NEARLY);
  }

  /** How loud everything else is while a string rings. */
  private rest(): number {
    const { ring, mask, window } = this;
    const from = this.written - window.length;
    let all = 0;
    for (let i = 0; i < window.length; i++) all += window[i] * ring[(from + i) & mask] ** 2;
    return Math.max(0, all - this.own());
  }

  /** How loud the string itself is. */
  private own(): number {
    return 2 * this.partials.reduce((sum, p) => sum + p.now, 0);
  }

  /** How loud a sound has to be to be a string. */
  private least(): number {
    return Math.max(OVER * this.around(), this.loud / SOFTER);
  }

  /** A string was picked: what the phase did before says nothing about what comes after. `ago` is how many looks back it certainly wasn't sounding yet. */
  private pick(ago: number, under: number): void {
    // a finger or a pick that lands on the string first is part of the same stroke
    if (this.since > 15) {
      this.before = this.spectra.find(({ at }) => at <= this.looks - ago)?.spectrum ?? null;
      this.old = this.base ? this.remember(ago) : null;
      this.under = under;
      this.calm = this.loudest();
      this.added = 0;
      this.proven = this.sure = false;
      this.ways = [];
    }
    this.since = 0;
    this.struck = true;
    this.strange = 0;
    this.counted = 0;
    this.peak = 0;
    for (const p of this.partials) p.drift.length = p.power.length = p.best = 0;
  }

  /** How the string was ringing `ago` looks back. */
  private remember(ago: number): Old {
    const step = (2 * Math.PI * this.hop) / this.rate;
    const partials: Old['partials'] = [];
    this.partials.forEach((p, i) => {
      const drift = p.drift.slice(-ago - QUICK, -ago);
      if (drift.length < 6) return;
      const hz = (i + 1) * this.base + (drift[drift.length - 1] - drift[0]) / (drift.length - 1) / step;
      // the phase now, less what it has turned since
      const turned = p.drift[p.drift.length - 1] - drift[drift.length - 1] + (i + 1) * this.base * step * ago;
      partials.push({ hz, size: Math.sqrt(p.power[p.power.length - 1 - ago]), phase: p.phase - turned });
    });
    return { at: this.looks - 1 - ago, hz: this.now(), window: this.window, partials };
  }

  /** Whether a string was left alone when `hz` was picked: then its phase is where it would have been anyway. Undefined until that can be told. */
  private ringsOn(old: Old, hz: number): boolean | undefined {
    if (old.rings !== undefined) return old.rings;
    if (!old.partials.length) return (old.rings = false);
    if (this.since < old.window.length / this.hop + 1) return undefined;
    const turn = (2 * Math.PI * this.hop * (this.looks - old.at)) / this.rate;
    let same = 0;
    let all = 0;
    for (const p of old.partials) {
      // here the new note has a partial too
      if (shared(p.hz, hz)) continue;
      const { power, phase } = this.listenAt(p.hz, old.window);
      const size = Math.sqrt(power);
      same += p.size * Math.cos(phase - p.phase - p.hz * turn) * Math.min(size / p.size, p.size / size);
      all += p.size;
    }
    return (old.rings = same >= 0.7 * all);
  }

  private forget(): void {
    this.base = 0;
    this.proven = false;
    this.partials = [];
    this.strange = 0;
    this.lost = 0;
    this.vague = 0;
  }

  /** Which note, roughly. Starts over when it is another one than before. */
  private name(): void {
    const spectrum = spectrumOf(this.ring, this.written, this.rate);
    this.spectra = [{ at: this.looks, spectrum }, ...this.spectra].slice(0, 16);
    if (this.proven && this.struck) this.rang = this.looks;
    const past = this.spectra[15];
    if (past && past.at > Math.max(this.rang, OPENING) + 15) {
      const { hush } = this;
      const rise = this.since > 100 ? RISES : 1;
      if (hush) past.spectrum.size.forEach((v, i) => (hush[i] = Math.min(rise * hush[i] + 1e-16, Math.max(hush[i] / FALLS, v * v))));
      // the first idea of it can't come from a string that got lost
      else if (this.since > ROOM) this.hush = past.spectrum.size.map((v) => v * v);
    }
    // among strings that ring as loudly, a new one shows only as new peaks
    const old = this.spectra.find(({ at }) => at <= this.looks - 9);
    if (old && this.looks > OPENING && this.since > 20) {
      const share = newness(spectrum, old.spectrum);
      if (share > 0.3 && share * this.levels[0] > this.least()) this.pick(9, (1 - share) * this.levels[0]);
    }
    let hz = guess(spectrum, this.since < CHECKED ? this.before : null);
    if (hz && this.old && this.since < CHECKED && !near(hz, this.old.hz)) {
      // The old note is still in there. Either that string rings on under a new one, or it was picked again and only some of its partials are louder than before
      const all = guess(spectrum, null);
      if (near(all, this.old.hz)) {
        const rings = this.ringsOn(this.old, hz);
        if (rings === undefined) return;
        if (!rings) hz = all;
      }
    }
    if (!hz) {
      this.strange = 0;
      // nothing new, and the string from before is still there: that was no pick, only a tap on the guitar or the phone
      if (this.base && this.old && this.since < CHECKED && near(guess(spectrum, null), this.old.hz)) return;
      if (++this.lost > 5) this.forget();
      return;
    }
    this.lost = 0;
    const ratio = this.base ? hz / this.now() : 0;
    const is = (times: number) => Math.abs(Math.log2(ratio / times)) < 0.025;
    if (ratio && (is(1) || (this.since >= 30 && this.holds(is, hz)))) {
      this.strange = 0;
      return;
    }
    if (this.strange && Math.abs(Math.log2(hz / this.other)) < 0.02) this.strange++;
    else this.strange = 1;
    this.other = hz;
    // just picked, it can be any note. A sound that nobody picked has to last, and to be more than the hum of a quiet room
    const picked = this.since < 30;
    if (this.strange <= (picked ? 1 : 4)) return;
    const pure = purity(spectrum, hz);
    const sure = this.stands() && (this.room.length >= KNOWN || this.loud > 0 || pure > PURE);
    if (picked && !sure && this.base && this.holds(is, hz)) return;
    const heard = (picked && hz > BUMP) || pure * this.levels[0] > Math.max(HUM * HUM, this.least());
    if (heard && (sure || pure > (this.since < 100 ? PURE : PURER))) this.start(hz, sure);
    // the room is all that is left
    else if (!picked) this.forget();
  }

  /** Whether the note being measured is still there, although another one was guessed. */
  private holds(is: (times: number) => boolean, hz: number): boolean {
    // The same note from a lower or higher octave. A string doesn't change its own: some of its partials have only faded
    for (const k of [2, 3, 4]) if (is(k)) return this.partials.filter((p, i) => (i + 1) % k && p.best > 30).length > 1;
    if (this.since < CHECKED && (is(1 / 2) || is(1 / 3))) return false;
    // two strings together repeat at a note far below both, whose partials the real one only seems to share
    if (this.since >= CHECKED && [2, 3, 4, 5, 6].some((k) => is(1 / k)) && !this.sounds(hz)) return this.partials.filter((p) => p.clear > 60 && p.drift.length > 5).length > 1;
    // or a string that rings along. What both would have says nothing, and neither does a partial that keeps slipping off: it is one of the other note
    return this.partials.filter((p) => p.clear > 60 && p.drift.length > 5 && !shared(p.hz, hz)).length > 1;
  }

  /** Whether a low note sounds itself. Its first, fifth and seventh partial belong to no two strings whose others it shares. */
  private sounds(hz: number): boolean {
    const { size, step } = this.spectra[0].spectrum;
    const at = (n: number) => {
      const i = Math.round((n * hz * (1 + 0.00006 * (n * n - 1))) / step);
      return Math.max(size[i - 1] ?? 0, size[i] ?? 0, size[i + 1] ?? 0);
    };
    return [1, 5, 7].filter((n) => at(n) > 4 * Math.max(at(n - 0.5), at(n + 0.5))).length > 1;
  }

  /** The fundamental as last heard. */
  private now(): number {
    const best = this.partials.reduce((a, p, i) => (p.clear > a.clear ? { clear: p.clear, hz: p.hz / (i + 1) } : a), { clear: -1, hz: this.base });
    return best.hz;
  }

  private start(hz: number, sure: boolean): void {
    this.proven = false;
    this.ways = [];
    this.sure = sure;
    this.struck = this.since < 100;
    this.last = null;
    this.base = hz;
    this.strange = 0;
    this.counted = 0;
    const count = Math.max(1, Math.min(PARTIALS, Math.floor(Math.min(5500, this.rate * 0.42) / hz)));
    this.partials = Array.from({ length: count }, (_, i) => ({ drift: [], power: [], now: 0, phase: NaN, hz: hz * (i + 1), clear: 0, best: 0 }));
    // ten turns of the string: long enough that no partial leaks into the next
    const length = Math.round(this.rate * Math.min(0.33, Math.max(0.06, 10 / hz)));
    this.window = new Float64Array(length);
    let sum = 0;
    for (let i = 0; i < length; i++) {
      const a = (2 * Math.PI * (i + 0.5)) / length;
      sum += this.window[i] = 0.35875 - 0.48829 * Math.cos(a) + 0.14128 * Math.cos(2 * a) - 0.01168 * Math.cos(3 * a);
    }
    for (let i = 0; i < length; i++) this.window[i] /= sum;
  }

  /** It is a string. So what was taken for the room since it was picked wasn't. */
  private prove(): void {
    this.proven = true;
    this.unsure.length = 0;
    if (this.since < ROOM) this.room.length -= Math.min(this.added, this.room.length);
    this.added = 0;
    // only the string itself: a bump on the table may have come with it
    this.loud = this.strong = Math.max(this.loud, this.own());
  }

  /** How strong the sound is at `hz` in the window, and its phase there in the middle of it. */
  private listenAt(hz: number, window = this.window): { power: number; phase: number } {
    const { ring, mask } = this;
    const from = this.written - window.length;
    const turn = (2 * Math.PI * hz) / this.rate;
    const cosStep = Math.cos(turn);
    const sinStep = Math.sin(turn);
    const middle = (window.length - 1) / 2;
    let c = Math.cos(-turn * middle);
    let s = Math.sin(-turn * middle);
    let re = 0;
    let im = 0;
    for (let i = 0; i < window.length; i++) {
      const x = ring[(from + i) & mask] * window[i];
      re += x * c;
      im -= x * s;
      const next = c * cosStep - s * sinStep;
      s = s * cosStep + c * sinStep;
      c = next;
    }
    return { power: re * re + im * im, phase: Math.atan2(im, re) };
  }

  /** How strong the i-th partial would seem without the string: what lies between the partials, or what the room hums there. */
  private floor(i: number): number {
    const { gaps, hush, spectra, under } = this;
    let there = 0;
    // before the first pick, a hum is all there is to measure
    if (hush && under < Infinity) {
      const k = Math.round((this.base * (i + 1)) / spectra[0].spectrum.step);
      // it can't have been louder than everything was just before the pick
      there = Math.min(under / 2, Math.max(hush[k - 1] ?? 0, hush[k] ?? 0, hush[k + 1] ?? 0));
    }
    return Math.max(Math.min(gaps[i], gaps[Math.max(0, i - 1)]), there) + 1e-14;
  }

  /** One more look at the phase of every partial. */
  private follow(): void {
    const f = this.now();
    const step = (2 * Math.PI * this.hop) / this.rate;
    // between the partials there is only noise, and other strings
    // One look at noise says little about how loud it is, so these are averaged
    if (this.looks % 5 === 0 || !this.counted) {
      const weight = 1 / Math.min(++this.counted, 8);
      const now = this.partials.map((_, i) => this.listenAt(f * (i + 1.5)).power);
      this.lately = [now, ...(this.counted > 1 ? this.lately : [])].slice(0, 3);
      // a bump is over in a moment, and shouldn't hide the string for seconds
      this.gaps = now.map((power, i) => Math.min((this.gaps[i] ?? 0) * (1 - weight) + weight * power, 4 * Math.max(...this.lately.map((all) => all[i]))));
    }
    const jumps: number[] = [];
    this.partials.forEach((p, i) => {
      const n = i + 1;
      const { power, phase } = this.listenAt(p.hz);
      p.now = power;
      p.clear = power / this.floor(i);
      if (this.since > 8) p.best = Math.max(p.best, p.clear);
      if (p.drift.length) {
        const extra = wrap(phase - p.phase - p.hz * step);
        const hz = p.hz + extra / step;
        // a partial that fades for a moment may turn around while it is weak: that is no jump
        if (p.clear > 60 && power > 0.5 * Math.max(...p.power.slice(-20))) jumps.push(Math.abs(hz / p.hz - 1));
        p.drift.push(p.drift[p.drift.length - 1] + extra + (p.hz - n * this.base) * step);
        // it has slipped off its partial, onto noise or another string
        if (Math.abs(Math.log2(hz / n / f)) > 0.03) {
          p.hz = f * n;
          p.drift.length = p.power.length = 0;
        } else p.hz += 0.3 * (hz - p.hz);
      } else p.drift.push(0);
      if (p.drift.length) p.power.push(power);
      if (p.drift.length > STEADY) {
        p.drift.shift();
        p.power.shift();
      }
      p.phase = phase;
    });
    // A pitch that jumps is no string: the pick is still on it, or the device lost a bit of sound. Go on from here
    jumps.sort((a, b) => a - b);
    if (jumps[jumps.length >> 2] > 0.008) for (const p of this.partials) p.drift.length = p.power.length = 0;
  }

  private read(): Reading | null {
    const short = this.fit(QUICK);
    const long = this.fit(STEADY);
    // while a peg turns, half a second ago is too long ago
    const moving = short && long ? Math.min(1, Math.max(0, Math.abs(short.cents - long.cents) / 1.5 - 0.5)) : 0;
    const between = (a: number, b: number) => a + moving * (b - a);
    // the room makes the pitch doubtful long before it hides the string
    if (!short || !long || between(long.spread, short.spread) > (this.since < SETTLED ? ROUGH : DOUBTFUL)) {
      if (this.since > SETTLED && ++this.vague > VAGUE) this.forget();
      return null;
    }
    // two pitches close together pull at each other: no peg turns that fast
    const cents = between(long.cents, short.cents);
    if (this.last && this.since > 30 && Math.abs(cents - this.last.cents) > STILL * (1 + this.looks - this.last.at)) return null;
    this.vague = 0;
    if (!this.proven) {
      this.ways = [...this.ways, short.cents].slice(-HOLDS);
      if (this.loud > 0 && this.stands()) this.sure = true;
      if (this.straight()) this.prove();
      else if (!this.sure) return null;
    }
    this.last = { at: this.looks, cents };
    const hz = (cents: number) => this.base * (1 + cents / centsPerHz(1));
    return { quick: hz(short.cents), steady: hz(cents), spread: between(long.spread, short.spread), age: this.since / LOOKS };
  }

  /** Whether the pitch has held still, or gone up or down as evenly as a peg turns it. A voice does neither for long. */
  private straight(): boolean {
    const { ways } = this;
    if (ways.length < HOLDS) return false;
    const climb = (ways[HOLDS - 1] - ways[0]) / (HOLDS - 1);
    const strays = ways.map((cents, i) => cents - climb * i);
    return Math.abs(climb) < TURNS && Math.max(...strays) - Math.min(...strays) < STILL;
  }

  /** The fundamental that fits the drift of all partials best over the last looks, in cents (as a plain ratio) from `base`. */
  private fit(most: number): { cents: number; spread: number } | null {
    const found: { n: number; cents: number; doubt: number; power: number; faint: number }[] = [];
    const step = (2 * Math.PI * this.hop) / this.rate;
    const wide = this.window.length / this.hop;
    this.partials.forEach((p, i) => {
      const n = i + 1;
      const m = Math.min(most, p.drift.length);
      if (m < 5 || p.clear < 8) return;
      const drift = p.drift.slice(-m);
      const power = p.power.slice(-m);
      // Weighted by power: two waves close together in one partial swell and fade, and the pitch swings each time they fade
      let sum = 0;
      let squares = 0;
      let mean = 0;
      let middle = 0;
      power.forEach((w, k) => {
        sum += w;
        squares += w * w;
        mean += w * drift[k];
        middle += w * k;
      });
      mean /= sum;
      middle /= sum;
      let up = 0;
      let across = 0;
      power.forEach((w, k) => {
        up += w * (k - middle) * (drift[k] - mean);
        across += w * (k - middle) ** 2;
      });
      const slope = up / across;
      let off = 0;
      power.forEach((w, k) => (off += w * (drift[k] - mean - slope * (k - middle)) ** 2));
      const clear = sum / m / this.floor(i);
      if (clear < 8) return;
      const rms = Math.sqrt(off / sum + 1 / clear / 2);
      // looks overlap, so there are fewer independent ones than looks, and a few in a row can agree on the wrong speed
      const doubt = rms / Math.sqrt((across / sum) * (1 + (2 * sum * sum) / squares / wide) + (wide / 5) ** 2);
      const cents = centsPerHz(this.base * n) / step;
      found.push({ n, cents: slope * cents, doubt: doubt * cents, power: sum / m, faint: 1 });
    });
    if (!found.length) return null;

    const top = Math.max(...found.map((f) => f.power));
    for (const f of found) f.faint = Math.max(1, top / f.power / FAINT);

    // Weighted least squares for the fundamental and the stretch. Each pass trusts strays less, and learns how well this string keeps to the rule
    const shorter = Math.max(1, this.base / FRETTED) ** 2;
    const usual = STRETCH * shorter;
    const certain = 1 / (STRETCH_SPREAD * shorter) ** 2;
    let cents = 0;
    let stretch = usual;
    let spread = 0;
    let wayward = WAYWARD ** 2;
    const trust = found.map(() => 1);
    for (let pass = 0; pass < 6; pass++) {
      let a = 0;
      let b = 0;
      let c = certain;
      let u = 0;
      let v = usual * certain;
      found.forEach(({ n, cents: y, doubt, faint }, i) => {
        const w = trust[i] / (doubt * doubt + wayward * faint);
        const k = n * n - 1;
        a += w;
        b += w * k;
        c += w * k * k;
        u += w * y;
        v += w * k * y;
      });
      const d = a * c - b * b;
      cents = (u * c - v * b) / d;
      stretch = (a * v - b * u) / d;
      spread = Math.sqrt(c / d);
      let strays = 0;
      found.forEach(({ n, cents: y, doubt, faint }, i) => {
        const off = Math.abs(y - cents - stretch * (n * n - 1));
        const far = off / Math.hypot(doubt, Math.sqrt(wayward * faint));
        trust[i] = far > 1.5 ? 1.5 / far : 1;
        strays += (trust[i] * Math.max(0, off * off - doubt * doubt)) / faint;
      });
      // a first idea of it counts as a fifth of a partial, and the fundamental and the stretch take two away
      wayward = Math.min(WAYWARD ** 2, (0.2 * WAYWARD ** 2 + strays) / (0.2 + Math.max(0, found.length - 2)));
    }
    return { cents, spread };
  }
}
