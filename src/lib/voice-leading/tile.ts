/** The way into the voice leading view: a tile after the shapes of a progression, with a small picture of its first changes. */
import type { Progression } from '../../data/progressions';
import { homeName } from '../progressions/keys';
import { arrow, standAside, type Point } from './draw';
import { changesIn, easiest, midiOf, placesOf, stopsIn, stringsFor } from './paths';

const [WIDTH, HEIGHT, R] = [112, 74, 4.6];
/** As many chords as can be told apart at this size. */
const CHORDS = 5;

export function tileHtml(progression: Progression, home: number): string {
  const stops = stopsIn(changesIn(progression).changes, homeName(progression, home));
  const places = placesOf(stops, stringsFor(stops));
  const loop = places.get(easiest(places))!;
  const grips = [...loop, loop[0]].slice(0, CHORDS);
  const heights = grips.flatMap(midiOf);
  const [lowest, highest] = [Math.min(...heights), Math.max(...heights)];
  const step = Math.min(5.2, (HEIGHT - 2 * R - 2) / (highest - lowest));
  const columns = grips.map((grip, i) => {
    const x = R + 2 + (i * (WIDTH - 2 * R - 4)) / (grips.length - 1);
    const points = midiOf(grip).map((midi): Point => ({ x, y: HEIGHT / 2 - (midi - (lowest + highest) / 2) * step }));
    standAside(points, grip, R);
    return points;
  });
  const links = grips.slice(1).flatMap((grip, i) =>
    grip.frets.map((fret, voice) => {
      const [a, b] = [columns[i][voice], columns[i + 1][voice]];
      if (fret === grips[i].frets[voice]) return `<path class="stays" d="M${a.x} ${a.y}L${b.x} ${b.y}"/>`;
      const { line, tip } = arrow(a, b, R + 2, 0.44);
      return `<path class="moves" d="${line}"/><path class="tip" d="${tip}"/>`;
    }),
  );
  const notes = grips.flatMap(({ tones }, i) =>
    columns[i].map(({ x, y }, voice) =>
      tones[voice].degree === '1'
        ? `<rect x="${x - R}" y="${y - R}" width="${2 * R}" height="${2 * R}" rx="1.6"/>`
        : `<circle cx="${x}" cy="${y}" r="${R}"/>`,
    ),
  );
  return `<li class="lead-in"><button type="button" data-do="lead"><b>Voice leading</b><svg viewBox="0 0 ${WIDTH} ${HEIGHT}" aria-hidden="true">${links.join('')}${notes.join('')}</svg></button></li>`;
}
