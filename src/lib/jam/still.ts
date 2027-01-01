/** Jam Mode as a small picture that stands still, for the list of tools: four chords, and the notes of the one that sounds. Runs at build time. */
import { drawNeck, geometry, type Mark } from '../neck';
import { pitchClassAt } from '../theory';

const [WIDE, HIGH] = [400, 174];
/** So much of the height is for the chords. */
const CHART = 54;
const GAP = 5;
/** The loop that the page opens with. The first chord sounds, and is halfway through. */
const CHORDS = ['G', 'D', 'Em', 'C'];
/** Its notes, and the others of its key. */
const CHORD = new Map([[7, 'G'], [11, 'B'], [2, 'D']]);
const AROUND = new Set([9, 0, 4, 6]);

export function stillJam(): string {
  const wide = (WIDE - 3 * GAP) / 4;
  const boxes = CHORDS.map((name, i) => {
    const x = i * (wide + GAP);
    const [paper, line, letters] = i ? ['var(--raised)', 'var(--line)', 'var(--ink)'] : ['var(--accent)', 'var(--accent-edge)', 'var(--on-accent)'];
    const dash = (wide - 20 - 3 * 4) / 4;
    const beats = [0, 1, 2, 3].map((n) => `<rect x="${x + 10 + n * (dash + 4)}" y="${CHART - 11}" width="${dash}" height="3.6" rx="1.8" opacity="${!i && n < 2 ? 1 : 0.22}"/>`).join('');
    return `<rect x="${x + 0.75}" y="0.75" width="${wide - 1.5}" height="${CHART - 1.5}" rx="6" style="fill:${paper};stroke:${line};stroke-width:1.5"/><g style="fill:${letters}"><text x="${x + wide / 2}" y="31" text-anchor="middle" style="font:800 23px var(--display)">${name}</text>${beats}</g>`;
  }).join('');
  const places = [0, 1, 2, 3, 4, 5].flatMap((string) => [1, 2, 3, 4, 5].map((fret) => ({ string, fret, pitch: pitchClassAt(string, fret) })));
  const marks = places.flatMap(({ string, fret, pitch }): Mark[] => (CHORD.has(pitch) ? [{ string, fret, kind: pitch === 7 ? 'root' : 'tone', label: CHORD.get(pitch)! }] : []));
  const options = { id: 'view-jam-mode', firstFret: 1, lastFret: 5, width: WIDE, across: HIGH - CHART - GAP, numbers: false, marks };
  const g = geometry(options);
  const dots = places.filter(({ pitch }) => AROUND.has(pitch)).map(({ string, fret }) => {
    const [x, y] = g.toPoint(g.cellCenter(fret), g.strings[string]);
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3"/>`;
  }).join('');
  return `<svg class="neck jam-still" viewBox="0 0 ${WIDE} ${HIGH}">${boxes}<g transform="translate(0 ${CHART + GAP})">${drawNeck(options).inner}<g style="fill:var(--dot);opacity:0.45">${dots}</g></g></svg>`;
}
