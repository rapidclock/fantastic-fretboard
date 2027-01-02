/**
 * The band's guitar. Where each pattern was learned:
 * Soul: short chords on 2 and 4, as Steve Cropper and Joe Messina play them:
 * https://www.guitarworld.com ("Talkin' Blues: how to play soul-blues")
 * Country: bass note, strum, the other bass note, strum:
 * https://nationalguitaracademy.com/alternating-bass-strumming/
 * Jazz: four to the bar, on the four strings of a shell.
 * Jazz waltz: on 1 and the swung "and" of 2: https://jazz-school.de/lesson/jazz-waltz
 * 6/8: https://www.musictheoryforguitar.com/6-8-Rhythms-Every-Guitar-Player-Needs-To-Know
 * Slow blues: short chords on the strings on top, on 2 and 4:
 * https://happybluesman.com/why-blues-rhythm-guitar-sounds-flat-how-fix-it/
 */
import type { Chord } from '../harmony/chords';
import { pitchOf, semitonesOf, type Degree } from '../harmony/notes';
import { steps, type BarToPlay, type Held, type Note, type Part } from './parts';
import type { Style } from './styles';

type Grip = readonly Held[];

/** What nobody leaves out of this chord. The bass has the root, or else the note after the slash, and then the root is the guitar's. */
const tells = ({ type, bass }: Chord, degree: Degree): boolean => (degree === '1' ? !!bass : !type.optional.includes(degree));
const pitchIn = ({ root }: Chord, degree: Degree): number => (pitchOf(root) + semitonesOf(degree)) % 12;
/** How much a note tells about the chord: the most its 3 and its 7, or what stands for them, and then its root. Without a 9 it is only plainer, but without its root it is another chord. */
function weight(chord: Chord, pitch: number): number {
  const degree = chord.type.formula.find((d) => pitchIn(chord, d) === pitch);
  if (!degree || !tells(chord, degree)) return 0;
  return degree === '1' ? 2.5 : /^[♭♯]*[23467]$/u.test(degree) ? 3 : 2;
}
const upTo = (n: number): number[] => Array.from({ length: n }, (_, i) => i);
const pitchesOf = (strings: Grip): number[] => strings.map(({ midi }) => midi % 12);
const inBass = ({ root, bass }: Chord): number => pitchOf(bass?.note ?? root);
/**
 * As many of these strings as a pattern has room for, beside those that the thumb has. They tell
 * the most together with the bass. Of two ways that tell the same it is the one where the guitar
 * says more of it by itself, for small speakers and for those who leave out the bass, and then
 * the one on this side.
 */
function telling(chord: Chord, strings: Grip, room: number, side: 'low' | 'high', thumb: Grip = []): Grip {
  if (strings.length <= room) return strings;
  const sum = (all: readonly number[]) => all.reduce((a, b) => a + b, 0);
  const told = (pitches: readonly number[]) => sum([...new Set(pitches)].map((pitch) => weight(chord, pitch)));
  const worth = (some: Grip) => {
    const own = pitchesOf([...thumb, ...some]);
    return told([inBass(chord), ...own]) + told(own) / 10 + (sum(some.map((n) => n.string)) / 100) * (side === 'high' ? 1 : -1);
  };
  const ways = upTo(2 ** strings.length).map((n) => strings.filter((_, i) => n & (1 << i))).filter((some) => some.length === room);
  return ways.reduce((a, b) => (worth(b) > worth(a) ? b : a));
}
/** What the fingers play above the lowest string, which the thumb has. */
const above = ({ chord, grip }: Part, room: number): Grip => telling(chord, grip.slice(1), room, 'high', grip.slice(0, 1));
/** So many notes are left to tell beside the bass and the thumb. */
function left({ chord, grip }: Part): number {
  const heard = [inBass(chord), ...pitchesOf(grip.slice(0, 1))];
  return chord.type.formula.filter((d) => tells(chord, d) && !heard.includes(pitchIn(chord, d))).length;
}
/** Three fingers, and one more for a chord that has so much to tell. */
const fingers = (part: Part): number => Math.max(3, left(part));

/** The strings of a chord one right after the other. An upstroke begins with the highest and gets softer. */
function strum(grip: Grip, at: number, len: number, vel: number, { up = false, gap = 0.006, most = 6 } = {}): Note[] {
  const held = up ? [...grip].reverse().slice(0, most) : grip.slice(-most);
  return held.map(({ string, fret, midi }, i) => ({ who: 'guitar', at, len, vel: vel * (up ? 1 - i * 0.06 : 1 - Math.abs(i - 2) * 0.03), string, fret, midi, late: i * gap }));
}
/** The bass note that takes turns with the root: the chord's 5, on the string below at the root's fret, or from the low E string on one above. */
function other(chord: Chord, grip: Grip): Held {
  const [root] = grip;
  const { fifth } = steps(chord);
  if (chord.bass) return root;
  const fret = root.fret + fifth - 7;
  if (root.string && fret >= 0) return { string: root.string - 1, fret, midi: root.midi + fifth - 12 };
  return grip.find((n) => n.string < 3 && n.midi === root.midi + fifth) ?? root;
}

/** What is played while a chord lasts. Downstrokes and upstrokes are counted from its first beat. */
type Player = (part: Part) => Note[];
const hands = ({ at, grip }: Part) => ({
  down: (b: number, len: number, vel: number, most = 6) => strum(grip, at + b, len, vel, { most }),
  up: (b: number, len: number, vel: number) => strum(grip, at + b, len, vel, { up: true, most: 4, gap: 0.005 }),
});

/** Down, down-up, up-down, and for shorter chords as much of that as there is room for. */
const rock: Player = (part) => {
  const { at, beats } = part;
  const { down, up } = hands(part);
  if (beats === 1) return down(0, 0.95, 0.9);
  if (beats === 2) return [...down(0, 1, 0.95), ...down(1, 0.5, 0.75), ...up(1.5, 0.5, 0.55)];
  if (at) return [...down(0, 0.5, 0.95), ...up(0.5, 1, 0.6), ...up(1.5, 0.5, 0.6), ...down(2, 1, 0.8)];
  return [...down(0, 1, 0.95), ...down(1, 0.5, 0.78), ...up(1.5, 1, 0.6), ...up(2.5, 0.5, 0.6), ...(beats > 3 ? down(3, 1, 0.8) : [])];
};
/** On 2 and 4. A chord that has neither is heard on its own beat. */
const backbeat = (len: number, gap: number): Player => ({ at, beats, grip }) => {
  const on = [1, 3].filter((b) => b >= at && b < at + beats);
  return (on.length ? on : [at]).flatMap((b) => strum(grip, b, len, 0.9, { most: 4, gap }));
};
/** A bass note on 1 and 3, root and 5 in turn, and the strings above on 2 and 4. */
const country: Player = (part) => {
  const { at, beats, chord, grip } = part;
  if (beats === 1) return hands(part).down(0, 0.9, 0.8);
  const top = above(part, 4);
  return upTo(beats).map((i) => at + i).flatMap((b) =>
    b % 2
      ? strum(b === at ? grip : top, b, 0.5, 0.74, { gap: 0.005 })
      : strum([b && !at ? other(chord, grip) : grip[0]], b, 0.95, 0.86));
};
const jazz: Player = ({ at, beats, grip }) => upTo(beats).flatMap((b) => strum(grip, at + b, 0.5, (at + b) % 2 ? 0.8 : 0.6, { gap: 0.004 }));
const rock3: Player = (part) => {
  const { down, up } = hands(part);
  return [...down(0, part.beats > 1 ? 1 : 0.95, 0.95), ...upTo(part.beats - 1).flatMap((i) => [...down(1 + i, 1, 0.75), ...up(1.5 + i, 0.5, 0.55)])];
};
/** On 1 and the swung "and" of 2. A chord that comes in later is heard once. */
const jazz3: Player = (part) => {
  const { at, beats } = part;
  const { down } = hands(part);
  return [...down(0, beats > 1 ? 1.4 : 0.7, 0.75), ...(beats > 1 && !at ? down(5 / 3, Math.min(1.1, beats - 5 / 3), 0.68) : [])];
};
/** Down, up, down in the time of each dotted quarter: on 1, between 2 and 3, and on 3. */
const rock6: Player = (part) => {
  const { down, up } = hands(part);
  return upTo(part.beats).flatMap((b) => [...down(b, 2 / 3, b + part.at ? 0.82 : 0.95), ...up(b + 0.5, 1 / 6, 0.5), ...down(b + 2 / 3, 1 / 3, 0.66, 5)]);
};
/** One string after another: the lowest, then up and down the ones above it. In one beat there is time for three. If the chord needs all of them, the lowest note is left to the bass. */
const ballad: Player = (part) => {
  const { at, beats, chord, grip } = part;
  const top = above(part, beats > 1 ? fingers(part) : 2);
  const turn = Math.max(1, top.length * 2 - 2);
  const order = beats < 2 && left(part) > 2 ? telling(chord, grip, 3, 'high') : [grip[0], ...upTo(5).map((i) => top[Math.min(i % turn, turn - (i % turn))])];
  return upTo(beats * 3).flatMap((i) => strum([order[i % 6]], at + i / 3, beats - i / 3, i % 6 === 0 ? 0.85 : i % 3 ? 0.62 : 0.72));
};
/** The thumb has the lowest string, the fingers the ones on top. */
const waltz: Player = (part) => {
  const { at, beats, grip } = part;
  if (beats < 2) return hands(part).down(0, 0.95, 0.72);
  const top = above(part, 4);
  return [...strum([grip[0]], at, beats, 0.85), ...upTo(beats - 1).flatMap((i) => strum(top, at + 1 + i, 0.8, i ? 0.6 : 0.66, { gap: 0.007 }))];
};
/** The same hand. Here each time is a beat of the bar and not of the chord. */
const bossa: Player = (part) => {
  const { at, beats, grip } = part;
  const end = at + beats;
  const held = above(part, fingers(part));
  const low = (b: number, len: number) => strum([grip[0]], b, Math.min(len, end - b), 0.7);
  const top = (b: number, len: number, vel: number) => strum(held, b, Math.min(len, end - b), vel, { gap: 0.0015 });
  if (beats === 2 && at % 2 === 0) return [...low(at, 1.8), ...top(at, 0.9, 0.7), ...top(at + 1, 0.9, 0.6)];
  const after = (b: number) => b >= at + 1 && b < end;
  return [...low(at, at % 2 ? 0.94 : 1.9), ...top(at, 0.9, 0.72), ...(after(1) ? top(1, 1.3, 0.62) : []), ...(after(2) ? low(2, 1.9) : []), ...(after(2.5) ? top(2.5, 1.3, 0.7) : [])];
};
const PLAYERS: Record<Style, Player> = {
  rock, rock3, rock6, jazz, jazz3, country, waltz, bossa,
  soul: backbeat(0.27, 0.003), blues: backbeat(0.34, 0.004), slow: backbeat(0.5, 0.004),
  ballad6: ballad, ballad12: ballad,
};

export const guitar = (style: Style, { parts }: BarToPlay): Note[] => parts.flatMap(PLAYERS[style]);

/** What the band's guitar holds of a shape: all of it, or four strings on the side that suits the style. */
export function gripFor(style: Style, chord: Chord, held: Grip): Grip {
  if (style === 'jazz' || style === 'jazz3') return telling(chord, held, 4, 'low');
  if (style === 'blues' || style === 'slow' || style === 'soul') return telling(chord, held, 4, 'high');
  return held;
}
