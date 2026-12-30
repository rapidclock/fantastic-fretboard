/**
 * The circle of fifths as SVG. Pure string building, so that the same code runs
 * at build time and in the tests. Twelve spokes, each with a major key, its
 * relative minor and the diminished chord of both. The rim holds the notes of
 * the chosen key.
 *
 * A spoke is drawn at the top and turned into place, and its words are turned
 * back, so the page can mirror the circle by turning every spoke.
 */
import { keysOn, sharpsOf } from '../harmony/keys';
import { noteAt, spoken } from '../harmony/notes';
import { rootBox } from '../neck';

export const CENTER = 500;
/** From the outside in: the edges of the three rings. The last one is the hole. */
export const RINGS = [398, 290, 196, 122] as const;
const RIM = 433;
const NAMES = 480;

const at = (radius: number, degrees: number) => {
  const a = (degrees * Math.PI) / 180;
  return `${(CENTER + radius * Math.sin(a)).toFixed(1)} ${(CENTER - radius * Math.cos(a)).toFixed(1)}`;
};
/** One cell of the top spoke, or the line just inside its edges. */
function wedge(outer: number, inner: number, inset = 0): string {
  const [o, i] = [outer - inset, inner + inset];
  const [a, b] = [15 - ((inset / o) * 180) / Math.PI, 15 - ((inset / i) * 180) / Math.PI];
  return `M${at(o, -a)}A${o} ${o} 0 0 1 ${at(o, a)}L${at(i, b)}A${i} ${i} 0 0 0 ${at(i, -b)}Z`;
}
/** Where a spoke stands with fifths clockwise and with fourths clockwise, written so that the way from one to the other is short. */
const turns = (place: number) => {
  const a = place > 8 ? place * 30 - 360 : place * 30;
  return `--a:${a}deg;--b:${place > 3 && place < 9 ? 360 - a : -a}deg`;
};

/** The pitch that sits a number of fifths clockwise from C. */
export const pitchAt = (place: number): number => (((place * 7) % 12) + 12) % 12;
/** How many fifths clockwise from C a pitch is. */
export const placeOf = (pitch: number): number => (pitch * 7) % 12;

/** "2♯", "3♭", or nothing. */
export const signs = (sharps: number): string => (sharps ? `${Math.abs(sharps)}${sharps > 0 ? '♯' : '♭'}` : '');
export const spokenSigns = (sharps: number): string => (sharps ? `${Math.abs(sharps)} ${sharps > 0 ? 'sharp' : 'flat'}${Math.abs(sharps) > 1 ? 's' : ''}` : 'no sharps or flats');

/** Words that stay upright, around a point on the middle line of the top spoke. */
const upright = (radius: number, inner: string) => `<g class="cf-up" style="transform-origin:${CENTER}px ${CENTER - radius}px">${inner}</g>`;
const middle = (outer: number, inner: number) => (outer + inner) / 2;

export function drawCircle(): string {
  let h = '';
  for (let place = 0; place < 12; place++) {
    const major = keysOn(pitchAt(place), 'major')[0];
    const minor = keysOn(pitchAt(place + 3), 'minor')[0];
    const [m1, m2, m3] = [middle(RINGS[0], RINGS[1]), middle(RINGS[1], RINGS[2]), middle(RINGS[2], RINGS[3])];
    const key = (mode: 'major' | 'minor', name: string, ring: 0 | 1, mid: number, label: string) =>
      `<g class="cf-key cf-${mode}" role="radio" aria-checked="false" tabindex="-1" data-place="${place}" data-mode="${mode}" aria-label="${spoken(name)} ${mode}, ${spokenSigns(sharpsOf(major))}"><path class="cf-cell" d="${wedge(RINGS[ring], RINGS[ring + 1])}"/><path class="cf-ring" d="${wedge(RINGS[ring], RINGS[ring + 1], 9)}"/>${upright(mid, `<text class="cf-name" x="${CENTER}" y="${CENTER - mid}">${label}</text><text class="cf-sub" x="${CENTER}" y="${CENTER - mid}"></text>`)}</g>`;
    h +=
      `<g class="cf-spoke" style="${turns(place)}">` +
      key('major', major.tonic, 0, m1, major.tonic) +
      key('minor', minor.tonic, 1, m2, `${minor.tonic}m`) +
      `<g class="cf-dim" data-place="${place}" aria-hidden="true"><path class="cf-cell" d="${wedge(RINGS[2], RINGS[3])}"/>${upright(m3, `<text class="cf-name" x="${CENTER}" y="${CENTER - m3}">${noteAt(major.tonic, '7')}°</text>`)}</g>` +
      `<g class="cf-note" data-place="${place}" aria-hidden="true">${upright(RIM, `<circle cx="${CENTER}" cy="${CENTER - RIM}" r="25"/>${rootBox(CENTER, CENTER - RIM, 21.5)}<text class="cf-degree" x="${CENTER}" y="${CENTER - RIM}"></text>`)}${upright(NAMES, `<text class="cf-pitch" x="${CENTER}" y="${CENTER - NAMES}"></text>`)}</g>` +
      '</g>';
  }
  return h;
}

/* A staff with a treble clef and a key signature */

/** Outlines from the Bravura font by Steinberg (SIL Open Font License 1.1), at ten units for each space of the staff. */
const CLEF =
  'M15 -16.6Q15 -17 15 -17.1Q15.1 -17.2 15.3 -17.4Q18.6 -20.4 20.7 -24.2Q22.8 -28 22.9 -32.6Q22.9 -35.2 22.2 -37.7Q21.5 -40.1 20.3 -41.9Q19.8 -42.6 19.2 -43.2Q18.6 -43.9 18.2 -43.9Q17.8 -43.9 17 -43.3Q16.2 -42.7 15.6 -42Q13.4 -39.5 12.5 -36.1Q11.6 -32.8 11.7 -29.6Q11.7 -27.8 11.8 -26Q12 -24.3 12.2 -23Q12.3 -22.7 12.3 -22.5Q12.2 -22.3 11.9 -22Q7.4 -18.5 3.8 -14Q0.2 -9.5 0 -3.5Q0 1.9 3.6 5.9Q7.2 9.9 14.6 10.1Q15.3 10.1 16 10Q16.7 10 17.3 9.8Q17.6 9.8 17.8 9.8Q17.9 9.8 17.9 10.2Q18.3 12.3 18.6 14.5Q19 16.8 19 18.2Q18.8 22.5 16.7 23.8Q14.6 25 12.6 24.9Q11 24.8 10.2 24.5Q9.4 24.1 9.4 23.7Q9.4 23.5 9.7 23.4Q10 23.2 10.7 23Q11.7 22.8 12.5 21.9Q13.4 21 13.4 19.3Q13.4 17.6 12.4 16.4Q11.4 15.2 9.6 15.2Q7.5 15.2 6.4 16.6Q5.3 17.9 5.3 19.8Q5.2 21.9 6.8 24Q8.4 26.2 12.9 26.3Q15.1 26.4 17.8 24.9Q20.5 23.3 20.8 18.3Q20.7 16.5 20.4 14.1Q20 11.7 19.6 9.8Q19.5 9.4 19.6 9.3Q19.7 9.2 20.1 9.1Q23.2 7.8 25 5.4Q26.8 3 26.8 -0.4Q26.8 -4.4 24.2 -7.2Q21.7 -10 17.2 -10.1Q16.4 -10 16.3 -10.2Q16.1 -10.3 16 -10.8ZM18.8 -37.7Q19.8 -37.7 20.5 -36.9Q21.2 -36.1 21.2 -34.4Q21.1 -31.1 18.9 -28.4Q16.8 -25.7 14.2 -23.6Q14 -23.4 13.9 -23.5Q13.8 -23.6 13.7 -24Q13.6 -24.8 13.6 -25.7Q13.5 -26.7 13.5 -27.6Q13.6 -32.4 15.2 -35Q16.9 -37.7 18.8 -37.7ZM14.4 -10.5Q14.6 -10 14.4 -9.8Q14.4 -9.7 13.8 -9.5Q11.2 -8.6 9.6 -6.5Q8.1 -4.4 8 -1.8Q8.1 1 9.3 2.8Q10.6 4.6 12.6 5.3Q12.9 5.4 13.2 5.5Q13.5 5.6 13.7 5.6Q14 5.6 14.1 5.4Q14.2 5.3 14.2 5.1Q14.2 4.9 14 4.8Q13.8 4.7 13.6 4.6Q12.3 4 11.5 2.9Q10.8 1.7 10.7 0.3Q10.8 -1.4 11.8 -2.6Q12.9 -3.8 14.7 -4.4Q15.2 -4.5 15.3 -4.4Q15.5 -4.4 15.5 -4L17.5 7.9Q17.6 8.2 17.5 8.3Q17.4 8.4 17 8.4Q16.5 8.5 15.9 8.6Q15.3 8.6 14.7 8.6Q9.4 8.6 6.3 6Q3.3 3.4 3.2 -0.8Q3.1 -2.6 3.8 -4.9Q4.5 -7.2 6.9 -10.1Q8.7 -12 10.2 -13.4Q11.6 -14.6 13 -15.8Q13.3 -16 13.4 -16Q13.6 -15.9 13.6 -15.6ZM17.2 -4.1Q17.1 -4.5 17.2 -4.6Q17.3 -4.7 17.6 -4.7Q20.1 -4.4 21.8 -2.6Q23.5 -0.8 23.6 1.8Q23.5 3.8 22.5 5.2Q21.5 6.7 19.8 7.5Q19.4 7.7 19.3 7.7Q19.2 7.6 19.2 7.3Z';
const SHARP =
  'M9.5 -4.7Q9.7 -4.8 9.8 -5Q10 -5.2 10 -5.4V-8.2Q10 -8.4 9.9 -8.5Q9.8 -8.6 9.7 -8.6Q9.6 -8.6 9.6 -8.6Q9.5 -8.6 9.5 -8.5Q9.4 -8.5 9 -8.4Q8.7 -8.2 8.5 -8.2Q8.3 -8.2 8.1 -8.3Q7.9 -8.4 7.9 -8.7V-13.6Q7.9 -13.8 7.8 -13.9Q7.6 -14 7.4 -14Q7 -14 6.9 -13.9Q6.7 -13.8 6.7 -13.6V-8.4Q6.7 -8 6.6 -7.7Q6.5 -7.4 6.2 -7.2Q5.8 -7 5 -6.6Q4.2 -6.4 3.7 -6.2Q3.4 -6.2 3.3 -6.5Q3.2 -6.8 3.2 -7V-11.8Q3.2 -12 3 -12.1Q2.8 -12.2 2.6 -12.2Q2.3 -12.2 2.2 -12.1Q2 -12 2 -11.8V-6.4Q2 -6 1.8 -5.7Q1.7 -5.4 1.5 -5.3Q1.3 -5.2 0.9 -5Q0.5 -4.9 0.5 -4.9Q0.3 -4.8 0.1 -4.6Q0 -4.4 0 -4.2V-1.4Q0 -1 0.4 -1L0.4 -1.1Q0.5 -1.1 0.8 -1.2Q1.1 -1.4 1.4 -1.5Q1.7 -1.5 1.8 -1.3Q2 -1 2 -0.8V3.2Q2 3.5 1.9 3.7Q1.8 4 1.6 4.1Q1.3 4.2 0.9 4.3Q0.5 4.5 0.5 4.5Q0.3 4.6 0.1 4.8Q0 5 0 5.2V8Q0 8.4 0.4 8.4L0.4 8.3Q0.5 8.3 0.8 8.2Q1.1 8.1 1.4 8Q1.5 7.9 1.5 7.9Q1.7 8 1.9 8.2Q2 8.4 2 8.6V13.5Q2 13.7 2.2 13.8Q2.3 13.9 2.5 13.9Q2.8 13.9 3 13.8Q3.2 13.7 3.2 13.5V7.9Q3.2 7.5 3.3 7.3Q3.4 7.1 3.6 7L6 6Q6.1 6 6.1 6L6.2 6Q6.4 6 6.6 6.3Q6.7 6.5 6.7 6.7V11.7Q6.7 11.9 6.9 12Q7 12.2 7.2 12.2Q7.6 12.2 7.8 12Q7.9 11.9 7.9 11.7V6Q7.9 5.8 8 5.5Q8.2 5.2 8.4 5.1Q8.6 5 9 4.8Q9.4 4.7 9.5 4.7Q9.7 4.6 9.8 4.4Q10 4.2 10 4V1.2Q10 1 9.9 0.9Q9.8 0.8 9.7 0.8Q9.6 0.8 9.6 0.8Q9.5 0.8 9.5 0.9L8.4 1.3Q8.2 1.3 8.1 1.1Q7.9 0.9 7.9 0.6V-3.2Q7.9 -3.4 8.1 -3.8Q8.2 -4.2 8.4 -4.3ZM6.7 1.8Q6.4 2.4 5.4 2.9Q4.4 3.4 3.7 3.4Q3.5 3.4 3.4 3.4Q3.2 3.3 3.2 3.2Q3.2 3 3.1 2.5Q3.1 1.9 3.1 1.2Q3.1 0.2 3.1 -0.6Q3.2 -1.5 3.2 -1.8Q3.4 -2.3 4.3 -2.8Q5.3 -3.2 6.1 -3.3Q6.3 -3.3 6.5 -3.2Q6.6 -3.2 6.7 -3Q6.8 -2.9 6.8 -2.2Q6.9 -1.6 6.9 -0.8Q6.9 0.1 6.8 0.8Q6.8 1.5 6.7 1.8Z';
const FLAT =
  'M0.5 6.8Q0.7 7 0.8 7Q0.9 7 1 7Q1.1 6.9 1.1 6.9Q2 6.4 2.7 5.7Q3.5 5 4.2 4.5Q6.9 2.6 8 0.8Q9.1 -0.9 9 -2.3Q9 -4 7.9 -5Q6.9 -6 5.4 -6.1Q4.9 -6.1 4.3 -5.9Q3.7 -5.7 3.2 -5.4Q3 -5.3 2.8 -5.1Q2.5 -4.9 2.4 -4.9Q2.3 -4.9 2.3 -4.9Q2.2 -4.9 2.2 -4.9Q2 -5 1.8 -5.2Q1.7 -5.4 1.7 -5.6Q1.8 -6.8 1.9 -11.3Q2 -15.7 2 -16.9Q2 -17.2 1.8 -17.4Q1.6 -17.6 1.2 -17.6Q0.8 -17.6 0.4 -17.3Q0 -17 0 -16.4Q0 -15 0.1 -5Q0.2 5.1 0.5 6.8ZM1.9 3.2Q1.9 3.1 1.8 1.8Q1.8 0.5 1.8 -0.8Q1.8 -1.2 1.8 -1.6Q1.8 -1.9 1.8 -2Q2.1 -2.7 3 -3.3Q3.9 -4 4.6 -4Q5.5 -4 5.9 -3.2Q6.3 -2.5 6.3 -1.7Q6.2 -0 5.2 1.4Q4.1 2.9 2.7 3.7Q2.5 3.8 2.3 3.8Q2 3.8 2 3.6Q1.9 3.4 1.9 3.2Z';
export const SHARPS = ['F♯', 'C♯', 'G♯', 'D♯', 'A♯', 'E♯', 'B♯'];
export const FLATS = ['B♭', 'E♭', 'A♭', 'D♭', 'G♭', 'C♭', 'F♭'];
/** Where engravers put each sign, from the top line down, in halves of a space. */
const SHARP_LINES = [0, 3, -1, 2, 5, 1, 4];
const FLAT_LINES = [4, 1, 5, 2, 6, 3, 7];

export function drawSignature(sharps: number): string {
  const top = 24;
  const lines = [0, 1, 2, 3, 4].map((i) => `<path class="cf-line" d="M0 ${top + i * 10}H132"/>`).join('');
  const [glyph, places, step] = sharps > 0 ? [SHARP, SHARP_LINES, 11] : [FLAT, FLAT_LINES, 10.5];
  const marks = places.slice(0, Math.abs(sharps)).map((line, i) => `<path d="${glyph}" transform="translate(${40 + i * step} ${top + line * 5})"/>`).join('');
  return `<svg class="cf-staff" viewBox="0 0 132 94" role="img" aria-label="Key signature: ${spokenSigns(sharps)}">${lines}<path d="${CLEF}" transform="translate(6 ${top + 30})"/>${marks}</svg>`;
}
