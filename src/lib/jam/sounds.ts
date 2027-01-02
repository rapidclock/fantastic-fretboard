/** Brings the recordings of the band, and gets each of them ready for the sound's own thread. */
import { recordingAt } from '../audio';
import { to } from '../url';
import { INSTRUMENTS, type Instrument } from './instruments';
import type { Clip } from './sampler';
import { spotsIn, type Song } from './song';

/** What most computers and phones play. Where it is something else, that is worked out while it plays. */
const RATE = 48_000;
/** The rest of the site has this one. */
type Packed = Exclude<Instrument, 'nylon'>;

/** One file for each instrument: see src/pages/audio/band. */
async function fetchPack(instrument: Packed): Promise<[name: string, bytes: ArrayBuffer][]> {
  const answer = await fetch(to(`/audio/band/${instrument}.bin`));
  if (!answer.ok) throw new Error(`${instrument} didn't load`);
  const all = await answer.arrayBuffer();
  const line = new Uint8Array(all).indexOf(10);
  const list = JSON.parse(new TextDecoder().decode(all.slice(0, line))) as [name: string, size: number][];
  let at = line + 1;
  return list.map(([name, size]) => [name, all.slice(at, (at += size))]);
}

/** The loudest sample of the first 0.3 seconds tells where a note begins: where it gets to a fifth of that, and a moment before. */
function clipOf(buffer: AudioBuffer): Clip {
  const data = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c).slice());
  const start = data[0].subarray(0, Math.round(0.3 * buffer.sampleRate));
  const top = start.reduce((most, x) => Math.max(most, Math.abs(x)), 0);
  const at = Math.max(0, start.findIndex((x) => Math.abs(x) >= 0.2 * top));
  return { data, rate: buffer.sampleRate, from: Math.max(0, at / buffer.sampleRate - 0.003) };
}

export class Sounds {
  private readonly packs = new Map<Packed, Promise<[string, ArrayBuffer][]>>();
  /** What has been asked for, by instrument or by spot of the nylon guitar. */
  private readonly asked = new Map<string, Promise<void>>();
  /** What is ready and hasn't been taken yet. */
  private ready: [name: string, clip: Clip][] = [];

  /** Everything that a song can ask for. Fails if some of it didn't come, and can be tried again. */
  async load(song: Song): Promise<void> {
    const all = INSTRUMENTS[song.style].flatMap((instrument) => (instrument === 'nylon' ? spotsIn(song).map(({ string, fret }) => this.nylon(string, Math.min(fret, 12))) : this.instrument(instrument)));
    const failed = (await Promise.allSettled(all)).find((one) => one.status === 'rejected');
    if (failed) throw failed.reason;
  }
  /** The files of all instruments, for when someone picks another style. */
  fetchAll(): void {
    for (const instrument of Object.values(INSTRUMENTS).flat()) if (instrument !== 'nylon') void this.pack(instrument).catch(() => {});
  }
  /** What has come since the last time. */
  take(): [name: string, clip: Clip][] {
    const { ready } = this;
    this.ready = [];
    return ready;
  }

  private pack(instrument: Packed): Promise<[string, ArrayBuffer][]> {
    return this.once(this.packs, instrument, () => fetchPack(instrument));
  }
  private instrument(instrument: Packed): Promise<void> {
    return this.once(this.asked, instrument, async () => {
      const decoder = new OfflineAudioContext(1, 1, RATE);
      const clips = await Promise.all((await this.pack(instrument)).map(async ([name, bytes]) => [`${instrument} ${name}`, clipOf(await decoder.decodeAudioData(bytes.slice(0)))] as [string, Clip]));
      this.ready.push(...clips);
    });
  }
  private nylon(string: number, fret: number): Promise<void> {
    const name = `nylon ${string}-${fret}`;
    return this.once(this.asked, name, async () => {
      const buffer = await recordingAt(string, fret);
      if (!buffer) throw new Error(`${name} didn't load`);
      this.ready.push([name, clipOf(buffer)]);
    });
  }
  private once<K, T>(all: Map<K, Promise<T>>, key: K, make: () => Promise<T>): Promise<T> {
    let found = all.get(key);
    if (!found) {
      found = make();
      found.catch(() => all.delete(key)); // try again next time
      all.set(key, found);
    }
    return found;
  }
}
