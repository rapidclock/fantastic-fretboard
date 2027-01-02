/** The bands of Jam Mode, and who plays in them. */
import type { Time } from './times';

export type Style = 'rock' | 'soul' | 'country' | 'blues' | 'jazz' | 'bossa' | 'rock3' | 'waltz' | 'jazz3' | 'rock6' | 'ballad6' | 'slow' | 'ballad12';
export type Member = 'drums' | 'bass' | 'guitar';
export interface StyleInfo {
  id: Style;
  time: Time;
  name: string;
  /** What is left of the name where there is little room. */
  short: string;
  /** What comes closest to it in another time signature, the best first. */
  like: readonly Style[];
}

export const STYLES: readonly StyleInfo[] = [
  { id: 'rock', time: '4/4', name: 'Rock', short: 'Rock', like: ['rock3', 'rock6', 'ballad12'] },
  { id: 'soul', time: '4/4', name: 'Soul', short: 'Soul', like: ['rock3', 'ballad6', 'ballad12'] },
  { id: 'country', time: '4/4', name: 'Country', short: 'Country', like: ['waltz', 'ballad6', 'ballad12'] },
  { id: 'blues', time: '4/4', name: 'Blues shuffle', short: 'Blues', like: ['rock3', 'rock6', 'slow'] },
  { id: 'jazz', time: '4/4', name: 'Jazz swing', short: 'Jazz', like: ['jazz3', 'ballad6', 'slow'] },
  { id: 'bossa', time: '4/4', name: 'Bossa nova', short: 'Bossa', like: ['jazz3', 'ballad6', 'ballad12'] },
  { id: 'rock3', time: '3/4', name: 'Rock', short: 'Rock', like: ['rock', 'rock6', 'ballad12'] },
  { id: 'waltz', time: '3/4', name: 'Waltz', short: 'Waltz', like: ['rock', 'ballad6', 'ballad12'] },
  { id: 'jazz3', time: '3/4', name: 'Jazz waltz', short: 'Jazz', like: ['jazz', 'ballad6', 'slow'] },
  { id: 'rock6', time: '6/8', name: 'Rock', short: 'Rock', like: ['rock', 'rock3', 'ballad12'] },
  { id: 'ballad6', time: '6/8', name: 'Ballad', short: 'Ballad', like: ['rock', 'waltz', 'ballad12'] },
  { id: 'slow', time: '12/8', name: 'Slow blues', short: 'Blues', like: ['blues', 'rock3', 'rock6'] },
  { id: 'ballad12', time: '12/8', name: 'Ballad', short: 'Ballad', like: ['rock', 'waltz', 'ballad6'] },
];
export const styleOf = (id: Style): StyleInfo => STYLES.find((x) => x.id === id) ?? STYLES[0];
export const stylesIn = (time: Time): readonly StyleInfo[] => STYLES.filter((x) => x.time === time);
/** The same kind of band in another time signature. */
export const likeIn = (id: Style, time: Time): Style => (styleOf(id).time === time ? id : styleOf(id).like.find((x) => styleOf(x).time === time)!);

export const MEMBERS: readonly { id: Member; name: string }[] = [
  { id: 'drums', name: 'Drums' },
  { id: 'bass', name: 'Bass' },
  { id: 'guitar', name: 'Guitar' },
];
