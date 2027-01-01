/** The cells above the picture: a chord and its numeral. For screen readers each says the strings and frets, and where every note goes next. */
import type { Progression } from '../../data/progressions';
import { spokenChord, symbolOf } from '../harmony/chords';
import { spoken } from '../harmony/notes';
import { BAR, escape, faceHtml, romanFace, spansOf } from '../progressions/strip';
import { placeName } from '../theory';
import { gripAt, type Scene } from './draw';
import type { Stop } from './paths';

const sentence = (text: string) => text[0].toUpperCase() + text.slice(1);
const AGAIN = '<svg viewBox="0 0 16 16"><path d="M13.2 8A5.2 5.2 0 1 1 11.6 4.2M11.9 1.2v3.3H8.6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/** "G string, fret 5: C. B string, fret 5: E. High E string, fret 3: G. Then C moves down 1 to B, ...". */
export function sayChange(scene: Pick<Scene, 'loop'>, column: number): string {
  const [now, next] = [gripAt(scene, column), gripAt(scene, column + 1)];
  const places = now.frets.map((fret, i) => `${sentence(placeName(now.low + i, fret))}: ${spoken(now.tones[i].note)}`);
  const ways = now.frets.map((fret, i) => {
    const by = next.frets[i] - fret;
    const note = spoken(now.tones[i].note);
    return by ? `${note} moves ${by > 0 ? 'up' : 'down'} ${Math.abs(by)} to ${spoken(next.tones[i].note)}` : `${note} stays`;
  });
  return `${places.join('. ')}. Then ${ways.join(', ')}`;
}

/** `end` are the cells of the page's strip where a closed loop is on its first chord again. */
export function headsHtml(progression: Progression, stops: readonly Stop[], end: readonly number[], scene: Pick<Scene, 'loop'>): string {
  const spans = spansOf(progression);
  const cell = ({ chord, numeral }: Stop, column: number, look: string, lasts: readonly number[], says: string, under: string) => {
    const { bass, ...own } = chord;
    const bars = lasts.reduce((sum, i) => sum + spans[i].units, 0) / BAR;
    return `<button type="button" class="cell${look}" data-column="${column}" style="--bars:${Math.max(1, bars)}"><span class="sr-only">${escape(`${spokenChord(chord)}. ${says}`)}</span><span aria-hidden="true">${faceHtml({ main: symbolOf(own), bass: bass?.note })}<i>${under || faceHtml(romanFace(numeral))}</i></span></button>`;
  };
  return (
    stops.map((stop, i) => cell(stop, i, '', stop.spans, sayChange(scene, i), '')).join('') +
    cell(stops[0], stops.length, end.length ? '' : ' again', end, 'Back to the start', end.length ? '' : AGAIN)
  );
}
