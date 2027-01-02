import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pluckedString } from '../../src/lib/audio';
import { frequencyOf, midiAt } from '../../src/lib/theory';
import { intervals } from '../../src/lib/trainer/intervals';
import { IntervalFollower, listen, NoteFollower, pitchOf, type Heard } from '../../src/lib/trainer/pitch';
import { placeAt, rootFrets, SHAPES } from '../../src/lib/trainer/shapes';
import measured from './recordings.json';

const RATE = 48000;
const cents = (hz: number, target: number) => 1200 * Math.log2(hz / target);
const spots = [0, 1, 2, 3, 4, 5].flatMap((s) => Array.from({ length: 13 }, (_, f) => [s, f] as const));

/** Phase advance of the first harmonic over half a second: far finer than counting samples. */
function measure(samples: Float32Array, near: number): number {
  const phase = (from: number) => {
    let re = 0;
    let im = 0;
    const n = Math.round(RATE * 0.25);
    for (let i = 0; i < n; i++) {
      const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
      const a = (2 * Math.PI * near * (from + i)) / RATE;
      re += samples[from + i] * w * Math.cos(a);
      im -= samples[from + i] * w * Math.sin(a);
    }
    return Math.atan2(im, re);
  };
  const gap = Math.round(RATE * 0.1);
  let turn = phase(RATE * 0.2 + gap) - phase(RATE * 0.2);
  turn -= 2 * Math.PI * Math.round(turn / (2 * Math.PI));
  return near + (turn / (2 * Math.PI)) * (RATE / gap);
}

describe('recordings', () => {
  // recordings.json has the checksum of each of these files. On 2027-01-01 every one was measured: the right note, at most 8 cents off.
  // After making new ones with scripts/build-samples.py, measure their pitch before changing the checksums.
  it('are the ones whose pitch was measured, one for every spot', () => {
    expect(readdirSync('public/audio/notes').sort()).toEqual(spots.map(([s, f]) => `${s}-${f}.mp3`).sort());
    const now = Object.fromEntries(spots.map(([s, f]) => [`${s}-${f}`, createHash('sha256').update(readFileSync(`public/audio/notes/${s}-${f}.mp3`)).digest('hex').slice(0, 16)]));
    expect(now).toEqual(measured);
  });
});

describe('generated notes', () => {
  it('are within two cents of pitch on every spot', () => {
    for (const [s, f] of spots) {
      const target = frequencyOf(midiAt(s, f));
      expect(Math.abs(cents(measure(pluckedString(target, RATE, 0.8), target), target)), `${s}-${f}`).toBeLessThan(2);
    }
  });
});

describe('listening', () => {
  const note = (s: number, f: number, seconds = 1) => pluckedString(frequencyOf(midiAt(s, f)), RATE, seconds);
  const at = (level: number, samples: Float32Array) => {
    const loud = Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length);
    return samples.map((x) => (x * 10 ** (level / 20)) / loud);
  };
  /** One sound over another, `after` seconds later. */
  const over = (first: Float32Array, second: Float32Array, after: number) => {
    const start = Math.round(after * RATE);
    const both = new Float32Array(Math.max(first.length, start + second.length));
    both.set(first);
    second.forEach((x, i) => (both[start + i] += x));
    return both;
  };
  const silence = (seconds: number) => new Float32Array(Math.round(seconds * RATE));
  let seed = 7;
  const hiss = (level: number, seconds: number) => at(level, silence(seconds).map(() => (seed = (seed * 48271) % 2147483647) / 2147483647 - 0.5));

  /** A microphone in a still room: never quite zero. */
  const quiet = (seconds: number) => hiss(-90, seconds);

  /** Listens the way the page does, a look every 60 ms, and lists what it heard. `take` says which notes the page deals with. */
  function listenTo(samples: Float32Array, take: (note: Heard) => boolean = (n) => n.sure): Heard[] {
    const follower = new NoteFollower();
    const heard: Heard[] = [];
    for (let end = 2880; end <= samples.length; end += 2880) {
      const look = new Float32Array(4096);
      look.set(samples.subarray(Math.max(0, end - 4096), end), Math.max(0, 4096 - end));
      const n = follower.hear(look, RATE);
      if (n && take(n)) {
        heard.push(n);
        follower.accept();
      }
    }
    return heard;
  }

  it('hears the right note on every spot it asks for, loud or as soft as a laptop may pick it up', () => {
    for (const [s, f] of spots)
      for (const level of f === 12 ? [] : f % 6 ? [-56] : [-20, -56]) {
        const sound = over(hiss(level - 20, 0.8), at(level, note(s, f, 0.5)), 0.3);
        expect(listenTo(sound, () => true)[0]?.midi, `${s}-${f} at ${level} dB`).toBe(midiAt(s, f));
      }
  }, 30_000);

  it('hears low notes at their own pitch when a small microphone loses their bass', () => {
    for (let f = 0; f < 6; f++) {
      // a string without its lowest tone, as a filter leaves it
      const hz = frequencyOf(midiAt(0, f));
      const sound = silence(0.6).map((_, i) => [0.03, 0.6, 0.25, 0.3, 0.15, 0.2].reduce((sum, a, h) => sum + a * Math.sin((2 * Math.PI * hz * (h + 1) * i) / RATE + h), 0));
      expect(listenTo(over(quiet(0.3), at(-40, sound), 0.3)).map((n) => n.midi), `fret ${f}`).toEqual([midiAt(0, f)]);
    }
  });

  it('ignores silence and noise', () => {
    const noise = hiss(-20, 0.1);
    expect(pitchOf(new Float32Array(4096), RATE).hz).toBe(0);
    expect(pitchOf(noise.slice(0, 4096), RATE).hz).toBe(0);
    expect(listenTo(hiss(-30, 5), () => true)).toEqual([]);
  });

  it('does not take a steady hum in the room for a note', () => {
    // what 50 Hz mains gives off is a G, and a fan can hum any note
    for (const hz of [100, 196])
      for (const start of [0, 0.01, 0.03, 0.05, 0.2]) {
        // the first looks are empty, until the microphone has opened
        const hum = at(-60, silence(2.5).map((_, i) => Math.sin((2 * Math.PI * hz * i) / RATE)));
        expect(listenTo(over(silence(start), hum, start), () => true), `${hz} Hz after ${start} s`).toEqual([]);
      }
  });

  it('reports a note once while it rings, and again when it is picked again', () => {
    expect(listenTo(over(quiet(0.3), note(1, 3, 2), 0.3))).toHaveLength(1);
    const twice = over(over(quiet(0.3), note(1, 3, 2).map((x) => x * 0.2), 0.3), note(1, 3), 1.3);
    expect(listenTo(twice, () => true).map((n) => n.midi)).toEqual([48, 48]);
  });

  it('does not take a string that was already ringing for a wrong note', () => {
    // the open A string rings on, then D is played over it
    const heard = listenTo(over(over(quiet(0.3), at(-30, note(1, 0, 3)), 0.3), at(-24, note(3, 7)), 1.3), (n) => n.midi !== midiAt(1, 0) || n.sure);
    expect(heard.map((n) => n.midi)).toEqual([midiAt(1, 0), midiAt(3, 7)]);
    expect(heard[1].alone).toBe(false);
  });

  it('is not sure of a voice, whose pitch slides', () => {
    let turn = 0;
    const voice = silence(0.3).map((_, i) => {
      turn += (130 * 2 ** ((-3 * i) / (0.3 * RATE) / 12)) / RATE;
      return [1, 0.8, 0.6, 0.9, 0.5].reduce((sum, a, h) => sum + a * Math.sin(2 * Math.PI * (h + 1) * turn), 0);
    });
    expect(listenTo(over(over(quiet(0.3), at(-26, voice), 0.3), silence(0.3), 0.6))).toEqual([]);
  });

  it('hears a line one note after the other, while the one before rings on', () => {
    // Ear Training's Play by ear: after each note the microphone is told which one may still be ringing
    const lines: [number, number][][] = [
      [[1, 3], [2, 2], [2, 5], [3, 2], [1, 5]], [[3, 4], [2, 6], [3, 7], [4, 5], [4, 8]], [[4, 5], [3, 7], [4, 8], [5, 5], [4, 6]], [[0, 5], [1, 7], [0, 8], [1, 5]],
    ];
    for (const line of lines) {
      const start = (i: number) => 0.5 + i * 0.8;
      // a string stops when it is played again
      const until = (i: number) => line.findIndex(([string], k) => k > i && string === line[i][0]);
      const sound = line.reduce((all, spot, i) => over(all, at(-26, note(...spot, until(i) > 0 ? start(until(i)) - start(i) : 1.6)), start(i)), quiet(0.5));
      const heard: number[] = [];
      let follower = new IntervalFollower(midiAt(...line[0]));
      for (let end = 2880; end <= sound.length; end += 2880) {
        const memory = new Float32Array(16384);
        memory.set(sound.subarray(Math.max(0, end - 16384), end), Math.max(0, 16384 - end));
        follower.follow(memory, RATE, ({ midi }) => {
          heard.push(midi);
          follower = new IntervalFollower(midi);
          return true;
        });
      }
      expect(heard, line.join(' ')).toEqual(line.map((spot) => midiAt(...spot)));
    }
  });

  describe('for an interval', () => {
    /** A question about a shape, somewhere on the neck. */
    const ask = (id: string, turn = 0) => {
      const shape = SHAPES.get(id)!;
      const frets = rootFrets(shape);
      return { id, kind: 'play' as const, place: placeAt(shape, [shape.from[turn % shape.from.length], frets[(turn * 5 + 1) % frets.length]]) };
    };
    /** What the page makes of it, a look every 60 ms: "root", "right", or the half steps from the root to a wrong note. It can't look while it is busy. */
    function answersTo(question: ReturnType<typeof ask>, sound: Float32Array, [busy, free] = [0, 0]): (string | number)[] {
      const root = midiAt(...question.place[0]);
      const follower = new IntervalFollower(root);
      const said: (string | number)[] = [];
      for (let end = 2880; end <= sound.length && said.at(-1) !== 'right'; end += 2880) {
        if (end > busy * RATE && end < free * RATE) continue;
        const memory = new Float32Array(16384);
        memory.set(sound.subarray(Math.max(0, end - 16384), end), Math.max(0, 16384 - end));
        follower.follow(memory, RATE, (heard) => {
          const what = intervals.hear(question, heard);
          if (what !== 'unsure') said.push(what === 'wrong' ? heard.midi - root : what);
          return what !== 'unsure';
        });
      }
      return said;
    }
    /** Two strings after a moment of silence. The first rings on, unless both notes are on the same one. */
    const play = (first: readonly [number, number], second: readonly [number, number], after: number) => {
      const one = at(-26, note(...first, first[0] === second[0] ? after : after + 0.7));
      return over(quiet(0.5), over(one, at(-26, note(...second, 0.7)), after), 0.4);
    };

    it('hears every shape while the root rings on under its note', () => {
      for (const [turn, id] of [...SHAPES.keys()].entries()) {
        const question = ask(id, turn);
        const said = answersTo(question, play(...question.place, 0.4));
        expect(said.at(-1), `${id} at ${question.place.join(' and ')}: ${said}`).toBe('right');
        expect(said.filter((what) => what !== 'root'), id).toEqual(['right']);
      }
    }, 60_000);

    it('hears them without the root too', () => {
      for (const [turn, id] of ['7/1', '12/2', '5/1', '4/0', '7/-1', '12/-2', '12/-2b'].entries()) {
        const question = ask(id, turn);
        expect(answersTo(question, over(quiet(0.5), at(-26, note(...question.place[1])), 0.4)), id).toEqual(['right']);
      }
    });

    it('names a wrong note as seen from the root, and does not take it for the right one', () => {
      for (const [id, wrong] of [['7/1', -1], ['7/1', 1], ['12/2', -1], ['12/2', 1], ['4/1', 1], ['12/-2', 2], ['7/-1', -2], ['10/2b', 2]] as const) {
        const question = ask(id, 1);
        const [root, [string, fret]] = question.place;
        const said = answersTo(question, play(root, [string, fret + wrong], 0.4));
        expect(said.filter((what) => what !== 'root'), `${id}, ${wrong} off`).toEqual([midiAt(string, fret + wrong) - midiAt(...root)]);
      }
    });

    it('hears which wrong note it was when both strings are picked together', () => {
      // those two can sound like the octave below the root, which would be right, but which nobody played
      for (const fret of [8, 9, 10])
        for (const wrong of [-1, 1, 2]) {
          const question = { ...ask('12/-2b'), place: placeAt(SHAPES.get('12/-2b')!, [5, fret]) };
          const [root, [string, right]] = question.place;
          const both = over(at(-26, note(...root)), at(-36, note(string, right + wrong)), 0.03);
          const said = answersTo(question, over(quiet(0.5), both, 0.4));
          expect(said.filter((what) => what !== 'root'), `${wrong} off, root at fret ${fret}`).toEqual([-12 + wrong]);
        }
    });

    it('follows a guitar that is not quite in tune', () => {
      const sharp = (s: number, f: number) => at(-26, pluckedString(frequencyOf(midiAt(s, f)) * 2 ** (30 / 1200), RATE, 1.1));
      for (const [id, from] of [['7/1', [0, 1]], ['7/1', [1, 7]], ['12/2', [1, 4]], ['5/1', [0, 1]], ['4/1', [1, 1]], ['12/2b', [2, 4]]] as const) {
        const question = { ...ask(id), place: placeAt(SHAPES.get(id)!, from) };
        const [root, other] = question.place;
        const sound = over(quiet(0.5), over(sharp(...root), sharp(...other), 0.4), 0.4);
        const said = answersTo(question, sound.subarray(0, 1.3 * RATE)); // half a second after the note
        expect(said.filter((what) => what !== 'root'), `${id} from ${from}`).toEqual(['right']);
      }
    });

    it('never takes the root for its octave, however often it is played', () => {
      for (const id of ['12/2', '12/2b', '7/1'])
        for (const turn of [0, 1, 2]) {
          const question = ask(id, turn);
          const [root] = question.place;
          const said = answersTo(question, over(play(root, root, 0.5), at(-32, note(...root)), 1.5));
          expect(new Set(said), `${id} from ${root}`).toEqual(new Set(['root']));
        }
    });

    it('does not take a note two octaves above the ringing root for the next one up', () => {
      for (let fret = 0; fret <= 10; fret++) {
        const question = { ...ask('12/2'), place: placeAt(SHAPES.get('12/2')!, [0, fret]) };
        for (const after of [0.4, 0.5]) {
          const said = answersTo(question, play([0, fret], [5, fret], after));
          expect(said, `root at fret ${fret}, after ${after} s`).not.toContain('right');
        }
      }
    });

    it('hears an octave without its root, also where its lowest tone is weak', () => {
      // as from an electric guitar that isn't plugged in
      const thin = (hz: number) => silence(0.7).map((_, i) => [0.1, 1, 0.7, 0.4].reduce((sum, size, h) => sum + size * Math.exp((-3 * i) / RATE) * Math.sin((2 * Math.PI * hz * (h + 1) * i) / RATE), 0));
      for (const turn of [0, 1, 2]) {
        const question = ask('12/2', turn);
        expect(answersTo(question, over(quiet(0.5), at(-26, thin(frequencyOf(midiAt(...question.place[1])))), 0.4)), `from ${question.place[0]}`).toEqual(['right']);
      }
    });

    it('does not hear the octave when a root that has faded into it is played again', () => {
      for (const id of ['12/2', '12/2b']) {
        const question = ask(id, 1);
        const hz = frequencyOf(midiAt(...question.place[0]));
        // the lowest tone of a string can die away first, and then it sounds an octave higher
        const root = (seconds: number) =>
          silence(seconds).map((_, i) => [[1, 7], [0.5, 1], [0.3, 7], [0.2, 7]].reduce((sum, [size, fade], h) => sum + size * Math.exp((-fade * i) / RATE) * Math.sin((2 * Math.PI * hz * (h + 1) * i) / RATE), 0));
        for (let after = 1.4; after < 1.46; after += 0.01) {
          const said = answersTo(question, over(quiet(0.5), over(at(-26, root(after)), at(-26, root(0.7)), after), 0.4));
          expect(new Set(said), `${id}, after ${after.toFixed(2)} s`).toEqual(new Set(['root']));
        }
      }
    });

    it('does not hear the octave when the page is busy just after the root was played', () => {
      for (let turn = 0; turn < 8; turn++) {
        const question = ask('7/1', turn);
        const hz = frequencyOf(midiAt(...question.place[0]));
        // a tone as even as a keyboard's, and something very soft beside its second overtone
        const tone = at(-26, silence(1).map((_, i) => (((i * hz) / RATE) % 1) - 0.5));
        const hum = at(-76, silence(1.5).map((_, i) => Math.sin((2 * Math.PI * (2 * hz + 3) * i) / RATE)));
        const said = answersTo(question, over(over(quiet(1.5), hum, 0), tone, 0.5), [0.55, 0.95]);
        expect(new Set(said), `root at ${question.place[0]}`).toEqual(new Set(['root']));
      }
    });
  });
});

describe('a microphone', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** Opens one that gives this sound, with as many samples a second as its device likes, and lists what is heard. */
  async function hear(rate: number, make: (rate: number) => Float32Array, root?: number): Promise<number[]> {
    vi.useFakeTimers();
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ addEventListener() {}, stop() {} }] }) } });
    const sound = make(rate);
    const start = Date.now();
    const context = {
      sampleRate: rate,
      createMediaStreamSource: () => ({ connect() {}, disconnect() {} }),
      createAnalyser: () => ({
        size: 2048,
        set fftSize(size: number) {
          if (size > 32768 || size < 32 || size % 1 || Math.log2(size) % 1) throw new RangeError(`${size} is more than a browser gives, or no power of two`);
          this.size = size;
        },
        getFloatTimeDomainData(into: Float32Array) {
          const end = Math.round(((Date.now() - start) / 1000) * rate);
          into.set(sound.subarray(Math.max(0, end - this.size), end), Math.max(0, this.size - end));
        },
      }),
    } as unknown as AudioContext;
    const heard: number[] = [];
    const listener = await listen(context, ({ midi, sure }) => sure && !!heard.push(midi), () => {}, root);
    vi.advanceTimersByTime((sound.length / rate) * 1000);
    listener.stop();
    return heard;
  }
  /** Notes one after the other, each of which rings on. */
  const ringing = (...notes: [string: number, fret: number, at: number][]) => (rate: number) => {
    let seed = 7;
    const sound = new Float32Array(2 * rate).map(() => ((seed = (seed * 48271) % 2147483647) / 2147483647 - 0.5) * 1e-4);
    for (const [s, f, at] of notes) pluckedString(frequencyOf(midiAt(s, f)), rate, 2 - at).forEach((x, i) => (sound[Math.round(at * rate) + i] += x * 0.1));
    return sound;
  };

  it('hears the same, however many samples a second it has', async () => {
    for (const rate of [44100, 48000, 96000, 192000]) {
      for (const [s, f] of [[0, 0], [1, 3], [3, 7], [5, 12]]) expect(await hear(rate, ringing([s, f, 0.5])), `${s}-${f} at ${rate} Hz`).toEqual([midiAt(s, f)]);
      // a root, and its 5th or octave while it rings
      for (const [s, f] of [[1, 5], [2, 5]]) expect(await hear(rate, ringing([0, 3, 0.5], [s, f, 1]), midiAt(0, 3)), `${s}-${f} over its root at ${rate} Hz`).toEqual([midiAt(0, 3), midiAt(s, f)]);
    }
  });
});
