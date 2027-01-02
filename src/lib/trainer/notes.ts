/** The notes: 72 spots, each one string and one fret. Fret 12 is the open string again. */
import { compare, didYou, octavesOff, type Choice, type Course, type Headline, type Known } from './course';
import { NOTES, ORDER, parse, STEPS, spot as idOf } from './engine';
import { hints } from './hints';
import type { Spot } from '../intervals/hear';
import type { Mark } from '../neck';
import { fullName, isNatural, midiAt, pitchClassAt, placeName, spokenName, STRING_NAMES } from '../theory';

const nameAt = ([s, f]: Spot): string => fullName(pitchClassAt(s, f));
const markAt = (at: Spot, kind: Mark['kind'] = 'hit'): Mark => {
  const name = nameAt(at);
  return { string: at[0], fret: at[1], kind, label: name.length === 1 ? name : (name.split(' / ') as [string, string]) };
};
const onString = (text: string, string: number, what = ''): Headline => ({ text, what, before: 'on the', strings: `${STRING_NAMES[string]} string` });
const isSharpOrFlat = (id: string) => !isNatural(pitchClassAt(...parse(id)));
/** Alphabetical, from A. */
const NAMES = [9, 10, 11, 0, 1, 2, 3, 4, 5, 6, 7, 8];
const LETTERS: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };

export const notes: Course = {
  ...NOTES,
  one: 'spot',
  steps: STEPS,
  titleOf: (id) => `${nameAt(parse(id))} on the ${STRING_NAMES[parse(id)[0]]} string`,
  groups: Object.fromEntries(STRING_NAMES.map((_, s) => [`string-${s}`, ORDER.filter((id) => parse(id)[0] === s)])),

  introduce(id) {
    const [s, f] = parse(id);
    return { ask: onString('New spot:', s, nameAt([s, f])), sub: f ? `Fret ${f}.` : 'Played open.', tips: hints(s, f) };
  },
  tour: (id) => [[parse(id)]],
  present: (_, [spot]) => ({ marks: [markAt(spot)] }),
  moveTo: () => null,

  placeFor: (id) => [parse(id)],
  ask({ kind, place: [[s, f]] }, byHand) {
    if (kind === 'name')
      return { ask: onString('Name this note', s), sub: 'Pick its name below.', aside: f ? `It is at fret ${f}.` : 'It is the open string.', board: { marks: [{ string: s, fret: f, kind: 'hit', label: '?' }] } };
    const find = kind === 'find';
    return { ask: onString(find ? 'Find' : 'Play', s, nameAt([s, f])), sub: find ? 'Press its fret.' : byHand, board: { litString: s, press: find ? 'frets' : null } };
  },
  /** Sharps and flats only once one was met. */
  choices: (met) =>
    NAMES.filter((pc) => isNatural(pc) || met.some(isSharpOrFlat)).map((pc): Choice => ({
      key: pc,
      spoken: spokenName(pc),
      html: fullName(pc).split(' / ').map((part) => `<span>${part}</span>`).join(''),
      ...(isNatural(pc) ? { shortcut: fullName(pc) } : {}),
    })),
  keyOf({ key, shiftKey }) {
    const pc = LETTERS[key.toLowerCase()];
    return pc == null ? null : shiftKey ? (pc + 1) % 12 : pc;
  },
  judge: ({ place: [spot] }, pc) => [pc === pitchClassAt(...spot), { name: fullName(pc) }],
  tap: ({ place: [[s, f]] }, fret) => [fret % 12 === f, fret === 12 && !f ? { twelfth: true } : { fret, name: nameAt([s, fret]) }],
  hear: ({ place: [spot] }, heard) => compare(midiAt(...spot), heard),
  reply({ place: [spot] }, heard) {
    const off = octavesOff(midiAt(...spot), heard);
    return off ? `That ${nameAt(spot)} is ${off}.` : `Heard ${fullName(heard.midi % 12)}. Try again.`;
  },
  uncover: ({ place: [spot] }) => ({ sub: didYou(spot[1]), board: { litString: spot[0], marks: [markAt(spot)] } }),

  answered({ kind, place: [spot] }, ok, said) {
    const [string] = spot;
    const marks = [markAt(spot)];
    if (said?.twelfth) marks.push({ ...markAt(spot), fret: 12 });
    if (!ok && said?.fret != null) marks.push(markAt([string, said.fret], 'bad'));
    return { marks, litString: kind === 'name' ? null : string };
  },
  verdict({ kind, place: [spot] }, ok, said) {
    const name = nameAt(spot);
    if (ok) return name;
    const at = spot[1] ? `fret ${spot[1]}` : 'the open string';
    if (kind === 'name') return `${said?.name ? `Not ${said.name}. ` : ''}This is ${name}, ${at}.`;
    return `${said?.name ? `That was ${said.name}. ` : ''}${name} is ${at}.`;
  },
  tips: (id) => hints(...parse(id)),
  onMap: (spot) => ({ place: [spot], item: { id: idOf(...spot), words: `${nameAt(spot)}, ${placeName(...spot)}.` } }),
};

/** Every spot, marked by how well it is known. */
export const mapOfNotes = (known: Known): Mark[] =>
  STRING_NAMES.flatMap((_, s) =>
    Array.from({ length: 13 }, (_, f): Mark => {
      const { kind, how } = known(idOf(s, f));
      return { ...markAt([s, f], kind), spoken: `${spokenName(pitchClassAt(s, f))}, ${placeName(s, f)}, ${how}` };
    }),
  );
