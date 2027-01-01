/**
 * A jam as a short text, because an account has room for only so many letters.
 * "G 4/4 80 rock 1 1.5.6m.4 Slow evening" is I V vi IV in G major, a bar each:
 *
 * - the home note, with b for flat and s for sharp, then m for minor and + for a blues
 * - time signature, beats a minute and band
 * - how many bars each of the written ones lasts
 * - the chords as steps of the key. 0 is a rest, and ":2" means two beats instead of a bar.
 * - its name
 */
import { CHORD_TYPES } from '../harmony/chords';
import { keysOn, type Key } from '../harmony/keys';
import { pitchOf, type NoteName } from '../harmony/notes';
import { MOST_BARS, alike, piecesOf, type Bar, type Jam, type Slot } from './jam';
import { STYLES, likeIn, type Style } from './styles';
import { TIMES, type Time } from './times';

/** The slowest and the fastest that a jam can be. */
export const TEMPO = { least: 40, most: 240 };
/** A jam can have more bars than someone can put in: chords that share a bar of 4/4 take two of 6/8. */
const MOST = 4 * MOST_BARS;
/** A jam, and how it is played. */
export interface Tune {
  jam: Jam;
  /** The home note under the name that it has on the page. */
  home: NoteName;
  time: Time;
  bpm: number;
  style: Style;
}
export const keyIn = ({ jam, home }: Pick<Tune, 'jam' | 'home'>): Key => ({ tonic: home, mode: jam.mode });

const plain = (name: string) => name.replace(/♭/g, 'b').replace(/♯/g, 's');
const signed = (name: string) => name.replace(/b/g, '♭').replace(/s/g, '♯');
const slotText = ({ degree, type, bass }: Slot) => `${plain(degree)}${type === 'maj' ? '' : type}${bass ? `/${plain(bass)}` : ''}`;
function slotFrom(text: string): Slot | null {
  const [, degree, type = '', bass] = /^([bs]{0,2}[1-7])(\w*)(?:\/([bs]{0,2}[1-7]))?$/.exec(text) ?? [];
  const id = type || 'maj';
  return degree && CHORD_TYPES.some((t) => t.id === id) ? { degree: signed(degree), type: id, ...(bass ? { bass: signed(bass) } : {}) } : null;
}

/** A chord that goes on over a bar line is written once. */
function barsText({ bars, per }: Jam): string {
  const runs: { slot: Slot | null; len: number }[] = [];
  for (const { slot, len } of bars.flatMap(piecesOf)) {
    const last = runs.at(-1);
    if (last && alike(last.slot, slot)) last.len += len;
    else runs.push({ slot, len });
  }
  return runs.map(({ slot, len }) => `${slot ? slotText(slot) : 0}${len === per ? '' : `:${len}`}`).join('.');
}
function barsFrom(text: string, per: number): Bar[] | null {
  const beats: (Slot | null)[] = [];
  for (const part of text ? text.split('.') : []) {
    const [chord, long, more] = part.split(':');
    const slot = chord === '0' ? null : slotFrom(chord);
    const len = long === undefined ? per : Number(long);
    if ((!slot && chord !== '0') || more !== undefined || !Number.isInteger(len) || len < 1 || len > MOST * per) return null;
    beats.push(...Array<Slot | null>(len).fill(slot));
  }
  if (beats.length % per || beats.length > MOST * per) return null;
  return Array.from({ length: beats.length / per }, (_, bar) => beats.slice(bar * per, (bar + 1) * per));
}

export const tuneText = ({ jam, home, time, bpm, style }: Tune): string =>
  [`${plain(home)}${jam.mode === 'minor' ? 'm' : ''}${jam.blues ? '+' : ''}`, time, bpm, style, jam.times ?? 1, barsText(jam) || '-', jam.name ?? ''].join(' ').trim();

/** Null if it isn't one, whatever has happened to it. */
export function tuneFrom(text: string): Tune | null {
  const [, home, minor, blues, sign, bpm, band, times, chords, name] = /^([A-G][bs]?)(m?)(\+?) (\S+) (\d{2,3}) (\w+) (\d) (\S+)(?: (.+))?$/s.exec(text) ?? [];
  const time = TIMES.find(({ id }) => id === sign);
  const style = STYLES.find(({ id }) => id === band);
  const bars = time && barsFrom(chords === '-' ? '' : chords, time.beats);
  const mode = minor ? 'minor' : 'major';
  const tonic = home && signed(home);
  if (!bars || !style || !keysOn(pitchOf(tonic), mode).some((key) => key.tonic === tonic) || ![1, 2, 4].includes(Number(times)) || bars.length * Number(times) > MOST) return null;
  return {
    jam: { mode, ...(blues ? { blues: true } : {}), per: time.beats, bars, ...(times === '1' ? {} : { times: Number(times) }), ...(name ? { name } : {}) },
    home: tonic,
    time: time.id,
    bpm: Math.min(TEMPO.most, Math.max(TEMPO.least, Number(bpm))),
    style: likeIn(style.id, time.id),
  };
}
