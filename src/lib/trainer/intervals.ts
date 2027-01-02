/** The intervals: 66 shapes on the neck, each asked for in another place every time. See shapes.ts. */
import { compare, didYou, octavesOff, type Board, type Choice, type Course, type Place } from './course';
import { capital, degreeOf, hook, INTERVALS, moveLine, nameOf, noteMark, placeFor, placeNear, rootMark, SHAPE_STEPS, shapeLine, SHAPES, shortName, tintFor, titleOf, tour, whereWords, whyLine, type Shape } from './shapes';
import { PLANKS, shapeOn, shapesOn } from './planks';
import { TRITONE, TWELVE, withArticle } from '../harmony/intervals';
import { spoken } from '../harmony/notes';
import type { Pair, Spot } from '../intervals/hear';
import type { Mark } from '../neck';
import { midiAt, placeName, STRING_NAMES } from '../theory';

const shapeOf = (id: string): Shape => SHAPES.get(id)!;
const look = (semis: number): string => `the-interval iv ${tintFor(semis)}`;
const LOWER = 'Lower than the root.';

/** What a note is from the root: its number, counted up, also where it is lower than the root or more than an octave away. */
function degreeFrom(root: Spot, midi: number): string {
  const away = midi - midiAt(...root);
  return Math.abs(away) === 12 ? '8' : degreeOf(((away % 12) + 12) % 12);
}
const calledThe = (degree: string): string => `the ${degree === '1' ? 'root' : degree}`;
/** A root and its interval, with an arrow to it. */
const both = (semis: number, [root, note]: Pair): Board & { marks: Mark[] } => ({ marks: [rootMark(root), noteMark(semis, note)], pair: [root, note] });
const pairOf = (place: Place): Pair => place as Pair;

/** The keys 2 to 8 are the major and perfect intervals, and with Shift the one below. The 4 has none there, so that is the tritone. */
const DIGITS = [2, 4, 5, 7, 9, 11, 12];

export const intervals: Course = {
  ...INTERVALS,
  one: 'shape',
  steps: SHAPE_STEPS.map(({ ids }) => ids),
  titleOf: (id) => titleOf(shapeOf(id)),
  groups: Object.fromEntries([
    ...PLANKS.map((plank, i) => [`plank-${i}`, shapesOn(plank).map(({ id }) => id)]),
    ...Array.from({ length: 12 }, (_, i) => [`interval-${i + 1}`, [...SHAPES.values()].filter(({ semis }) => semis === i + 1).map(({ id }) => id)]),
  ]),

  introduce(id, met) {
    const shape = shapeOf(id);
    const { semis, lower, crosses } = shape;
    // why a lower note has this number, when the first of them comes
    const first = lower && !met.some((other) => shapeOf(other).lower) ? `The ${degreeOf(semis)} you know, an octave lower.` : '';
    return {
      ask: { text: 'New shape:', what: degreeOf(semis), look: look(semis), ...whereWords(shape) },
      sub: shapeLine(shape),
      tips: [first, crosses ? whyLine(shape) : hook(shape), met.length < 2 ? 'Press another fret to move it.' : ''],
    };
  },
  tour: (id) => tour(shapeOf(id)),
  present: (id, place) => ({ ...both(shapeOf(id).semis, pairOf(place)), press: 'spots' }),
  moveTo: (id, spot) => placeNear(shapeOf(id), spot),

  placeFor: (id, asked, [before]) => placeFor(shapeOf(id), asked, before),
  ask({ id, kind, place }, byHand) {
    const { semis, lower } = shapeOf(id);
    const [root, note] = pairOf(place);
    const where = `Root: ${placeName(...root)}.`;
    if (kind === 'name')
      return {
        ask: { text: 'Name this interval' },
        sub: lower ? `${LOWER} Count up to name it.` : 'Pick its name below.',
        aside: `${where} Other note: ${placeName(...note)}.`,
        board: { marks: [rootMark(root), { string: note[0], fret: note[1], kind: 'hit', label: '?' }], pair: [root, note] },
      };
    const find = kind === 'find';
    return {
      ask: { text: find ? 'Find the' : 'Play the', what: degreeOf(semis), look: look(semis), before: 'on the', strings: `${STRING_NAMES[note[0]]} string` },
      sub: [lower ? LOWER : `${capital(nameOf(semis))}.`, find ? 'Press its fret.' : byHand].filter(Boolean).join(' '),
      aside: where,
      board: { marks: [rootMark(root)], litString: note[0], press: find ? 'frets' : null },
    };
  },
  choices: () =>
    Array.from({ length: 12 }, (_, i): Choice => {
      const semis = i + 1;
      const degree = semis === TRITONE ? TWELVE[TRITONE].map((d) => `<span>${d}</span>`).join('<i>/</i>') : degreeOf(semis);
      return {
        key: semis,
        look: `iv ${tintFor(semis)}`,
        spoken: semis === TRITONE ? 'tritone, sharp 4 or flat 5' : `${nameOf(semis)}, ${spoken(degreeOf(semis))}`,
        html: `<b>${degree}</b><small>${shortName(semis).replace('perfect ', '<i>perfect </i>')}</small>`,
        ...(DIGITS.includes(semis) ? { shortcut: String(DIGITS.indexOf(semis) + 2) } : {}),
      };
    }),
  keyOf({ key, code, shiftKey }) {
    const [, pad, digit] = /^(Digit|Numpad)([2-8])$/.exec(code) ?? [];
    if (!digit || (pad === 'Numpad' && key !== digit)) return null; // without Num Lock, those keys scroll
    const semis = DIGITS[Number(digit) - 2];
    return !shiftKey || semis === 12 ? semis : semis === 5 ? TRITONE : semis - 1;
  },
  judge({ id }, semis) {
    const { semis: wanted, lower } = shapeOf(id);
    return [semis === wanted, { name: lower ? `the ${degreeOf(semis)}` : withArticle(nameOf(semis)) }];
  },
  tap({ place }, fret) {
    const [root, [string, wanted]] = pairOf(place);
    if (fret === wanted) return [true, {}];
    return fret % 12 === wanted % 12 ? [true, { twelfth: true }] : [false, { fret, name: degreeFrom(root, midiAt(string, fret)) }];
  },
  hear({ place }, heard) {
    const [root, note] = pairOf(place);
    const what = compare(midiAt(...note), heard);
    return what === 'wrong' && heard.midi === midiAt(...root) ? 'root' : what;
  },
  reply({ id, place }, heard) {
    const [root, note] = pairOf(place);
    const degree = degreeOf(shapeOf(id).semis);
    if (heard.midi === midiAt(...root)) return `That is the root. Now the ${degree}.`;
    const off = octavesOff(midiAt(...note), heard);
    return off ? `That ${degree} is ${off}.` : `That was ${calledThe(degreeFrom(root, heard.midi))}. Try again.`;
  },
  uncover({ id, place }) {
    const [, [string, fret]] = pairOf(place);
    return { sub: didYou(fret), board: { ...both(shapeOf(id).semis, pairOf(place)), litString: string } };
  },

  answered({ id, kind, place }, ok, said) {
    const { semis } = shapeOf(id);
    const [root, [string, fret]] = pairOf(place);
    const board = both(semis, pairOf(place));
    if (said?.twelfth) board.marks.push(noteMark(semis, [string, fret ? 0 : 12]));
    // the root itself can be the wrong one that was pressed: it already has its mark
    if (!ok && said?.fret != null && !(string === root[0] && said.fret === root[1])) {
      const name = said.name!;
      board.marks.push({ string, fret: said.fret, kind: 'bad', label: name.includes('/') ? (name.split('/') as [string, string]) : name });
    }
    return { ...board, litString: kind === 'name' ? null : string };
  },
  verdict({ id, kind }, ok, said) {
    const { semis, lower } = shapeOf(id);
    const the = `the ${degreeOf(semis)}`;
    const wrong = !said?.name ? '' : kind === 'name' ? `Not ${said.name}. ` : `That was ${calledThe(said.name)}. `;
    if (lower) {
      // the distance down to a lower note isn't its number: down to the 5 it is a 4th
      if (ok) return the;
      if (kind !== 'name') return `${wrong}This is ${the}.`;
      if (said?.name === `the ${degreeOf(12 - semis)}`) return `It is ${withArticle(nameOf(12 - semis))} down. Counted up, it is ${the}.`;
      return wrong ? `${wrong}Counted up, this is ${the}.` : `This is ${the}.`;
    }
    if (ok) return nameOf(semis);
    const name = withArticle(nameOf(semis));
    // a pressed note can be lower than the root, and then its number is right but the name of the distance isn't
    return kind === 'name' ? `${wrong}This is ${name}.` : `${wrong}This is ${the}, ${name}.`;
  },
  tips: (id) => [moveLine(shapeOf(id)), hook(shapeOf(id))],
  onMap(spot, part) {
    const plank = PLANKS[part];
    const shape = shapeOn(plank, spot);
    if (!shape) return { place: [spot] }; // the root
    const what = shape.lower ? `The ${degreeOf(shape.semis)}, lower than the root` : capital(nameOf(shape.semis));
    return { place: [plank.root, spot], item: { id: shape.id, words: `${what}. ${moveLine(shape)}` } };
  },
};
