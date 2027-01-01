/** The band's mixing desk: who is heard, a small room around them, and more of the bass for speakers that have no low notes. */
import { biteOf } from './instruments';
import { seeded } from './parts';
import { OUTPUTS, type Output } from './sampler';
import { MEMBERS, type Member, type Style } from './styles';

/** How much of each goes into the room. */
const ROOM: Record<Output, number> = { drums: 0.1, bass: 0, guitar: 0.42, count: 0.3 };
/** How long a change of the faders takes, so that it doesn't click. */
const SOFT = 0.02;

/** What a small room sends back, for as long as it takes: noise that gets darker and softer. */
function echoOf(context: BaseAudioContext): AudioBuffer {
  const { sampleRate } = context;
  const size = Math.round(0.7 * sampleRate);
  const echo = context.createBuffer(2, size, sampleRate);
  for (const side of [0, 1]) {
    const samples = echo.getChannelData(side);
    const chance = seeded(77 + side * 1000);
    let soft = 0;
    for (let i = Math.round(0.011 * sampleRate); i < size; i++) {
      soft += 0.35 * (chance() * 2 - 1 - soft);
      samples[i] = soft * Math.exp((-6.9 * i) / (0.55 * sampleRate));
    }
  }
  return echo;
}

export class Desk {
  /** Everything together. */
  readonly out: GainNode;
  private readonly faders: Record<Output, GainNode>;
  private readonly bite: GainNode;

  constructor(private readonly context: BaseAudioContext, band: AudioNode) {
    const gain = (value: number) => {
      const node = context.createGain();
      node.gain.value = value;
      return node;
    };
    const filter = (type: BiquadFilterType, frequency: number) => {
      const node = context.createBiquadFilter();
      node.type = type;
      node.frequency.value = frequency;
      return node;
    };
    this.out = gain(1);
    this.faders = { drums: gain(1), bass: gain(1), guitar: gain(1), count: gain(0.9) };
    OUTPUTS.forEach((name, i) => {
      band.connect(this.faders[name], i);
      this.faders[name].connect(this.out);
    });

    const drive = context.createWaveShaper();
    drive.curve = new Float32Array(2049).map((_, i) => Math.tanh(7 * (i / 1024 - 1) + 1.2) - Math.tanh(1.2));
    this.bite = gain(0);
    this.faders.bass.connect(drive).connect(filter('highpass', 220)).connect(filter('lowpass', 1500)).connect(this.bite).connect(this.out);

    const room = context.createConvolver();
    room.buffer = echoOf(context);
    const sends = gain(0.5);
    sends.connect(filter('highpass', 260)).connect(room).connect(this.out);
    for (const name of OUTPUTS) if (ROOM[name]) this.faders[name].connect(gain(ROOM[name])).connect(sends);
  }

  /** Who is heard. */
  seat(on: Record<Member, boolean>): void {
    for (const { id } of MEMBERS) this.faders[id].gain.setTargetAtTime(on[id] ? 1 : 0, this.context.currentTime, SOFT);
  }
  /** Which band it is. */
  style(style: Style): void {
    this.bite.gain.setTargetAtTime(biteOf(style), this.context.currentTime, SOFT);
  }
}
