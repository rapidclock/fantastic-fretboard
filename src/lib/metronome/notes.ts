/** Draws rhythms the way they are written. Ten units are one space of a staff. */
import { noteOf, type Bottom } from './meter';
import type { Figure } from './pattern';

/** Outlines from the Bravura font by Steinberg (SIL Open Font License 1.1). */
const FULL = 'M3.9 5C7.4 5 11.8 1.7 11.8 -1.7C11.8 -3.7 10.2 -5 7.9 -5C3.5 -5 0 -1.8 0 1.7C0 3.8 1.7 5 3.9 5Z';
const HALF =
  'M3.9 5C10.5 5 11.8 -0.4 11.8 -1.7C11.8 -3.7 10.2 -5 7.8 -5C1.9 -5 0 -0.4 0 1.7C0 3.8 1.7 5 3.9 5ZM3 3.5C2.2 3.5 1.7 3 1.4 2.6C1.3 2.3 1.2 2 1.2 1.8C1.2 -0.2 7 -3.4 8.8 -3.4C9.6 -3.4 10 -3 10.3 -2.5C10.4 -2.3 10.6 -2 10.6 -1.8C10.6 -0 4.9 3.5 3 3.5Z';
const FLAG =
  'M9.5 31.6C9.5 31.6 10.6 27.8 10.6 24.7C10.6 19.7 8.5 15 6 11C3.9 7.8 2.2 4.4 1.6 0.5C1.5 -0.1 1.2 -0.4 0.8 -0.4C0.3 -0.4 0 -0.2 0 0.2V9.8C2.6 10.3 6.4 15.7 7.9 19.1C8.5 20.5 8.8 22.8 8.8 25.1C8.8 26.9 8.6 28.8 7.9 30.6C7.8 30.8 7.8 31 7.8 31.2C7.8 31.8 8.2 32.2 8.4 32.4C8.6 32.5 9.3 32.3 9.5 31.6Z';
const FLAGS =
  'M10.9 31.8C11 31.6 11.2 29.4 11.2 27.4V26.6C11.2 24.9 10.7 23.2 10 21.8C10 21.6 10 21.6 10 21.4C10 21.3 10 21.2 10 21.1C10.1 20.9 11 18.5 11 16C11 15.5 11 15.1 10.9 14.6C10.5 11.9 9.4 10.8 6.6 7.6C4.4 5.3 2.2 4.7 1.5 0.4C1.4 0 0.9 -0.1 0.7 -0.1C0.4 -0.1 0 0 0 0.3V15.8H0.2C2.7 15.9 5.5 16 8.3 21.6C9.2 23.5 9.6 25.5 9.6 27.6C9.6 28.7 9.4 29.9 9.2 31.1C9.2 31.3 9.2 31.4 9.2 31.5C9.2 32 9.5 32.5 10.1 32.5C10.4 32.5 10.6 32.4 10.9 31.8ZM8.4 18.4C7.7 17.4 7 16.6 6.2 15.6C4.3 13.4 2.5 12.5 1.6 9.2C1.6 9.2 1.6 9.1 1.6 9.1C1.6 8.9 1.8 8.7 2.2 8.7H2.5C4.9 8.7 7.1 10.9 8.4 12.9C9.1 13.9 9.5 15.2 9.5 16.4C9.5 16.7 9.5 17 9.4 17.2C9.4 17.6 9.4 18 9.2 18.3C9.1 18.4 8.8 18.5 8.6 18.5C8.5 18.5 8.4 18.5 8.4 18.4Z';
const REST =
  'M5.4 -4.3C5.4 -5.8 4.2 -7 2.7 -7C1.2 -7 0 -5.8 0 -4.3C0 -3.4 0.5 -2.7 1.1 -2.2C1.7 -1.8 2.5 -1.6 3.2 -1.6C3.8 -1.6 4.4 -1.7 4.8 -1.8C5.4 -2 5.7 -2.2 6.2 -2.4C6.3 -2.5 6.4 -2.5 6.4 -2.5C6.6 -2.5 6.6 -2.3 6.6 -2.1C6.6 -2 6.6 -1.8 6.6 -1.7C6.5 -1.1 3.6 6.9 2.9 9.5C2.9 10 3.8 10 4 10C4.5 10 5 10 5.4 9.6C5.6 9.6 9.5 -4.5 9.5 -4.5C9.6 -5.2 9.8 -5.8 9.9 -6C9.9 -6.4 9.5 -6.6 9.4 -6.7C9.3 -6.7 9.2 -6.7 9 -6.5C8.7 -6.3 6.7 -3.9 5.4 -3.9Z';

const STEM = 1.5;
const BEAM = 5;
const BEAMS_APART = 7.5;
/** Room for a note, by its value. */
const ROOM: Record<number, number> = { 2: 27, 4: 25, 8: 21, 16: 17.5, 32: 15.5 };
const n1 = (v: number) => Math.round(v * 10) / 10;
const beamsOf = (value: number) => (value < 8 ? 0 : Math.log2(value) - 2);

interface Note {
  x: number;
  value: number;
  dotted: boolean;
  rest: boolean;
}

function draw(words: string, tuplet?: number, bracket?: boolean): { inner: string; width: number; top: number } {
  const groups: Note[][] = [[]];
  /** Notes after which the inner beams stop. */
  const breaks = new Set<Note>();
  let x = 0;
  for (const word of words.split(' ')) {
    const group = groups[groups.length - 1];
    if (word === '/') breaks.add(group[group.length - 1]);
    else if (word === '|') groups.push([]);
    else {
      const value = parseInt(word.replace('r', ''), 10);
      const note = { x, value, dotted: word.endsWith('.'), rest: word.startsWith('r') };
      group.push(note);
      x += ROOM[value] + (note.dotted ? 6 : 0);
    }
  }
  const notes = groups.flat();
  const last = notes[notes.length - 1];
  const most = Math.max(...notes.map((n) => beamsOf(n.value)));
  const top = -35 - Math.max(0, most - 2) * 6;
  const stem = (n: Note) => n.x + 11.8 - STEM;
  let inner = '';
  for (const n of notes) {
    if (n.rest) {
      inner += `<path d="${REST}" transform="translate(${n1(n.x)} -14)"/>`;
      continue;
    }
    inner += `<path d="${n.value === 2 ? HALF : FULL}" fill-rule="evenodd" transform="translate(${n1(n.x)} 0)"/><path d="M${n1(stem(n))} -1.7V${top}h${STEM}V-1.7z"/>`;
  }
  const hooked = new Set<Note>();
  for (const group of groups) {
    const beamed = group.filter((n) => !n.rest && n.value >= 8);
    if (beamed.length === 1) {
      const [n] = beamed;
      inner += `<path d="${n.value === 8 ? FLAG : FLAGS}" transform="translate(${n1(stem(n))} ${top})"/>`;
      hooked.add(n);
      continue;
    }
    const bar = (from: number, end: number, level: number) => `<path d="M${n1(from)} ${n1(top + level * BEAMS_APART)}H${n1(end)}v${BEAM}H${n1(from)}z"/>`;
    for (let level = 0; level < most; level++)
      beamed.forEach((n, i) => {
        if (beamsOf(n.value) <= level) return;
        const next = beamed[i + 1];
        const reaches = (other: Note | undefined, before: Note) => !!other && beamsOf(other.value) > level && !(level && breaks.has(before));
        if (reaches(next, n)) inner += bar(stem(n), stem(next) + STEM, level);
        // alone on this beam: a short piece, toward the note that it shares a beat with
        else if (!reaches(beamed[i - 1], beamed[i - 1])) inner += i ? bar(stem(n) - 9, stem(n) + STEM, level) : bar(stem(n), stem(n) + STEM + 9, level);
      });
  }
  // a dot stands beside the note, and clear of a flag that hangs down there
  const dotAt = (n: Note) => n.x + (hooked.has(n) ? 25 : 17);
  for (const n of notes) if (n.dotted) inner += `<circle cx="${n1(dotAt(n))}" cy="-3" r="2.2"/>`;
  const width = last.dotted ? dotAt(last) + 2.8 : last.x + 11.8 + (hooked.has(last) ? 9 : 0);
  if (!tuplet) return { inner, width, top };
  // over the middle of the beam, or in the gap of a bracket that goes from the first note to the end of the last
  const [left, right] = bracket ? [notes[0].x, last.x + 11.8] : [stem(notes[0]), stem(last) + STEM];
  const middle = (left + right) / 2;
  const up = top - (bracket ? 9 : 5);
  if (bracket) inner += `<path class="nt-bracket" d="M${n1(left)} ${n1(up + 5)}V${n1(up)}H${n1(middle - 7)}M${n1(middle + 7)} ${n1(up)}H${n1(right)}V${n1(up + 5)}"/>`;
  inner += `<text class="nt-number" x="${n1(middle)}" y="${n1(up + (bracket ? 4.5 : 0))}" text-anchor="middle">${tuplet}</text>`;
  return { inner, width, top: up - (bracket ? 8 : 12) };
}

/** A figure, always as tall as the others so that a row of them lines up. */
export function drawFigure({ notes, tuplet, bracket }: Figure): string {
  const { inner, width } = draw(notes, tuplet, bracket);
  return `<svg class="nt" viewBox="-1 -58 ${n1(width + 2)} 65" height="65" width="${n1(width + 2)}" aria-hidden="true">${inner}</svg>`;
}
/** The note that a tempo counts. */
export function drawCounted(length: number, bottom: Bottom): string {
  const { value, dotted } = noteOf(length, bottom);
  const { inner, width, top } = draw(`${value}${dotted ? '.' : ''}`);
  return `<svg class="nt" viewBox="-1 ${top - 1} ${n1(width + 2)} ${7 - top}" height="${7 - top}" width="${n1(width + 2)}" aria-hidden="true">${inner}</svg>`;
}
