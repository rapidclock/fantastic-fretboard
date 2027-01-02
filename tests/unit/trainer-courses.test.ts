import { describe, expect, it } from 'vitest';
import { listOf, type Headline, type Question, type Said } from '../../src/lib/trainer/course';
import type { Kind } from '../../src/lib/trainer/engine';
import { intervals } from '../../src/lib/trainer/intervals';
import { mapOfNotes, notes } from '../../src/lib/trainer/notes';
import { marksOn, PLANKS } from '../../src/lib/trainer/planks';
import { placeNear, rootFrets, SHAPES } from '../../src/lib/trainer/shapes';

// As in trainer-shapes.test.ts: what the page says is worked out a second way, from the open strings and a table written by hand.
const OPEN: Record<string, number> = { 'low E': 40, A: 45, D: 50, G: 55, B: 59, 'high E': 64 };
const STRINGS = Object.keys(OPEN);
const midi = ([s, f]: readonly [number, number]) => OPEN[STRINGS[s]] + f;
const DEGREES = ['root', '♭2', '2', '♭3', '3', '4', '♯4/♭5', '5', '♭6', '6', '♭7', '7', '8'];
const NAMES = ['', 'a minor 2nd', 'a major 2nd', 'a minor 3rd', 'a major 3rd', 'a perfect 4th', 'a tritone', 'a perfect 5th', 'a minor 6th', 'a major 6th', 'a minor 7th', 'a major 7th', 'an octave'];
/** The number of a note, counted up from the root wherever the note is. */
const numberOf = (away: number) => (Math.abs(away) === 12 ? 12 : ((away % 12) + 12) % 12);

const line = ({ text, what, before, strings }: Headline) => [text, what, before, strings].filter(Boolean).join(' ');
/** Every shape in every place it can be asked in. */
const places = [...SHAPES.values()].flatMap((shape) => shape.from.flatMap((s) => rootFrets(shape).map((f) => ({ id: shape.id, place: placeNear(shape, [s, f]) }))));
/** One shape, asked in one way. */
const asked = (id: string, kind: Kind, root: [number, number]): Question => ({ id, kind, place: placeNear(SHAPES.get(id)!, root) });

describe('questions about intervals', () => {
  it('name the right note everywhere on the neck, and take no other answer', () => {
    expect(places).toHaveLength(1772);
    for (const { id, place } of places) {
      const [root, note] = place;
      const away = midi(note) - midi(root);
      const number = numberOf(away);
      const where = `${id} at ${place.join(' and ')}`;
      const ask = (kind: Kind) => intervals.ask({ id, kind, place }, 'By hand.');

      const name = ask('name');
      expect([line(name.ask), name.sub]).toEqual(['Name this interval', away < 0 ? 'Lower than the root. Count up to name it.' : 'Pick its name below.']);
      expect(name.board.marks!.map((m) => [m.string, m.fret, m.label])).toEqual([[...root, '1'], [...note, '?']]);
      for (let key = 1; key <= 12; key++) expect(intervals.judge({ id, kind: 'name', place }, key)[0], `${where}: ${key}`).toBe(key === number);

      for (const kind of ['find', 'play'] as const) {
        const q = ask(kind);
        expect(line(q.ask), where).toBe(`${kind === 'find' ? 'Find' : 'Play'} the ${DEGREES[number]} on the ${STRINGS[note[0]]} string`);
        const title = away < 0 ? 'Lower than the root.' : `${NAMES[number].replace(/^an? /, '').replace(/^./, (c) => c.toUpperCase())}.`;
        expect(q.sub, where).toBe(`${title} ${kind === 'find' ? 'Press its fret.' : 'By hand.'}`);
        // the note itself stays hidden
        expect(q.board.marks!.map((m) => [m.string, m.fret, m.label])).toEqual([[...root, '1']]);
        expect(q.board.litString).toBe(note[0]);
      }
      for (let fret = 0; fret <= 12; fret++) {
        const [ok, said] = intervals.tap({ id, kind: 'find', place }, fret);
        const far = midi([note[0], fret]) - midi(root);
        expect(ok, `${where}: fret ${fret}`).toBe((far - away) % 12 === 0);
        if (!ok) expect(said, `${where}: fret ${fret}`).toEqual({ fret, name: far ? DEGREES[numberOf(far)].replace('root', '1') : '1' });
        else expect(said).toEqual(fret === note[1] ? {} : { twelfth: true });
      }
    }
  });

  it('say how far it is down only when that was the answer', () => {
    for (const { id, place } of places) {
      const away = midi(place[1]) - midi(place[0]);
      const number = numberOf(away);
      for (const kind of ['name', 'find', 'play'] as const)
        for (let key = 0; key <= 12; key++) {
          const said: Said | null = !key ? null : kind === 'name' ? intervals.judge({ id, kind, place }, key)[1] : { name: DEGREES[key] };
          if (key === number || (key && kind === 'play')) continue;
          const words = intervals.verdict({ id, kind, place }, false, said);
          const named = [...words.matchAll(/(?:an?) (?:[a-z]+ )?(?:\d(?:st|nd|rd|th)|octave|tritone)/g)].map(([w]) => NAMES.indexOf(w));
          // the numbers that are named are true of this note, apart from the one that was wrong
          if (away < 0) {
            expect(named, words).toEqual(kind === 'name' && key === -away ? [-away] : []);
            expect(words).toContain(`the ${DEGREES[number]}`);
          } else expect(named.filter((n) => n !== key || kind !== 'name'), words).toEqual([number]);
        }
      expect(intervals.verdict({ id, kind: 'name', place }, true, null)).toBe(away < 0 ? `the ${DEGREES[number]}` : NAMES[number].replace(/^an? /, ''));
    }
  });

  it('explain a wrong answer in plain words', () => {
    const say = (id: string, kind: Kind, key: number | null, root: [number, number] = [2, 5]) => {
      const q = asked(id, kind, root);
      return intervals.verdict(q, false, key == null ? null : (kind === 'name' ? intervals.judge(q, key) : intervals.tap(q, key))[1]);
    };
    expect(say('7/1', 'name', 5, [0, 5])).toBe('Not a perfect 4th. This is a perfect 5th.');
    expect(say('7/1', 'name', null, [0, 5])).toBe('This is a perfect 5th.');
    expect(say('12/2', 'name', 11, [0, 5])).toBe('Not a major 7th. This is an octave.');
    // the 4 is a 5th below the root
    expect(say('5/-1', 'name', 7)).toBe('It is a perfect 5th down. Counted up, it is the 4.');
    expect(say('7/-1', 'name', 5)).toBe('It is a perfect 4th down. Counted up, it is the 5.');
    expect(say('7/-1', 'name', 4)).toBe('Not the 3. Counted up, this is the 5.');
    expect(say('7/-1', 'name', null)).toBe('This is the 5.');
    // these are the same both ways, so there is nothing to explain
    expect(say('6/-1', 'name', 7)).toBe('Not the 5. Counted up, this is the ♯4/♭5.');
    expect(say('12/-2', 'name', 7)).toBe('Not the 5. Counted up, this is the 8.');

    expect(say('7/1', 'find', 6, [0, 5])).toBe('That was the ♯4/♭5. This is the 5, a perfect 5th.');
    expect(say('7/1', 'find', 0, [0, 5])).toBe('That was the root. This is the 5, a perfect 5th.');
    expect(say('7/1', 'find', null, [0, 5])).toBe('This is the 5, a perfect 5th.');
    expect(say('7/-1', 'find', 6)).toBe('That was the ♭6. This is the 5.');
    // on the root's own string, the root can be pressed too
    expect(say('2/0', 'find', 5)).toBe('That was the root. This is the 2, a major 2nd.');
    expect(intervals.answered(asked('2/0', 'find', [2, 5]), false, { fret: 5, name: '1' }).marks).toHaveLength(2);
    expect(intervals.answered(asked('2/0', 'find', [2, 5]), false, { fret: 9, name: '3' }).marks!.at(-1)).toMatchObject({ string: 2, fret: 9, kind: 'bad', label: '3' });
    // fret 12 is the open string again, and the other way around
    const open = asked('5/1', 'find', [0, 0]);
    expect(intervals.tap(open, 12)).toEqual([true, { twelfth: true }]);
    expect(intervals.answered(open, true, { twelfth: true }).marks!.map((m) => [m.string, m.fret])).toEqual([[0, 0], [1, 0], [1, 12]]);
  });

  it('hear the root before the note, and say what else was played', () => {
    const q = asked('10/2', 'play', [0, 5]); // G on the D string, over A on the low E string
    const heard = (note: number, more = {}) => ({ midi: note, sure: true, alone: true, ...more });
    const hear = (note: number, more = {}) => [intervals.hear(q, heard(note, more)), intervals.reply(q, heard(note, more))];
    expect(intervals.hear(q, heard(55))).toBe('right');
    expect(hear(45)).toEqual(['root', 'That is the root. Now the ♭7.']);
    expect(hear(57)).toEqual(['wrong', 'That was the 8. Try again.']);
    expect(hear(53)).toEqual(['wrong', 'That was the ♭6. Try again.']);
    expect(hear(69)).toEqual(['wrong', 'That was the root. Try again.']);
    expect(hear(67)).toEqual(['wrong', 'That ♭7 is an octave too high.']);
    expect(hear(43)).toEqual(['wrong', 'That ♭7 is an octave too low.']);
    expect(intervals.hear(q, heard(57, { sure: false }))).toBe('unsure');
    // the right note over the ringing root can sound like one much lower note
    expect(intervals.hear(q, heard(43, { alone: false }))).toBe('unsure');

    // an octave below the root, the 8 is a root too
    const low = asked('12/-2', 'play', [2, 5]);
    expect([intervals.hear(low, heard(43)), intervals.hear(low, heard(55)), intervals.reply(low, heard(55))]).toEqual(['right', 'root', 'That is the root. Now the 8.']);
  });

  it('can be answered with the number keys, on any keyboard', () => {
    const press = (key: string, code: string, shiftKey = false) => intervals.keyOf({ key, code, shiftKey });
    const names = (shift: boolean) => [2, 3, 4, 5, 6, 7, 8].map((n) => NAMES[press(shift ? '"' : String(n), `Digit${n}`, shift)!]);
    expect(names(false)).toEqual(['a major 2nd', 'a major 3rd', 'a perfect 4th', 'a perfect 5th', 'a major 6th', 'a major 7th', 'an octave']);
    expect(names(true)).toEqual(['a minor 2nd', 'a minor 3rd', 'a tritone', 'a tritone', 'a minor 6th', 'a minor 7th', 'an octave']);
    // French keyboards have other signs on those keys
    expect(press('(', 'Digit5')).toBe(7);
    expect(press('5', 'Numpad5')).toBe(7);
    for (const [key, code] of [['ArrowDown', 'Numpad2'], ['1', 'Digit1'], ['9', 'Digit9'], ['0', 'Digit0'], ['a', 'KeyA'], ['F2', 'F2'], ['Enter', 'Enter']]) expect(press(key, code), key).toBeNull();
    // the keys that the buttons name for screen readers
    expect(intervals.choices([]).flatMap(({ key, shortcut }) => (shortcut ? [[shortcut, press(shortcut, `Digit${shortcut}`) === key]] : []))).toEqual(['2', '3', '4', '5', '6', '7', '8'].map((key) => [key, true]));
  });

  it('offer all twelve from the first day, each with its own color and name', () => {
    const choices = intervals.choices([]);
    expect(choices.map(({ key }) => key)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(choices.map(({ html }) => html.replace(/<\/b><small>/, ', ').replace(/<[^>]+>/g, ''))).toEqual(['♭2, min 2nd', '2, maj 2nd', '♭3, min 3rd', '3, maj 3rd', '4, perfect 4th', '♯4/♭5, tritone', '5, perfect 5th', '♭6, min 6th', '6, maj 6th', '♭7, min 7th', '7, maj 7th', '8, octave']);
    expect(choices.map((c) => c.spoken)).toEqual(['minor 2nd, flat 2', 'major 2nd, 2', 'minor 3rd, flat 3', 'major 3rd, 3', 'perfect 4th, 4', 'tritone, sharp 4 or flat 5', 'perfect 5th, 5', 'minor 6th, flat 6', 'major 6th, 6', 'minor 7th, flat 7', 'major 7th, 7', 'octave, 8']);
    expect(new Set(choices.map((c) => c.look)).size).toBe(12);
  });
});

describe('a list of titles', () => {
  it('puts a semicolon between titles that have a comma', () => {
    expect(listOf(['a'])).toBe('a');
    expect(listOf(['a', 'b'])).toBe('a and b');
    expect(listOf(['a', 'b', 'c'])).toBe('a, b and c');
    expect(listOf(['a', 'b, d', 'c'])).toBe('a; b, d and c');
  });
  it('can be read, because no title holds what stands between two of them', () => {
    for (const course of [notes, intervals]) for (const id of course.order) expect(course.titleOf(id)).not.toContain(';');
  });
});

describe('something new', () => {
  it('gets the words that help, and no more than fit', () => {
    const say = (id: string, met: string[]) => {
      const { ask, sub, tips } = intervals.introduce(id, met);
      return [line(ask), sub, ...tips.filter(Boolean)];
    };
    expect(say('7/1', [])).toEqual(['New shape: 5 on the next higher string', 'Perfect 5th, two frets up.', 'Root and 5 together are a power chord.', 'Press another fret to move it.']);
    expect(say('4/1', ['7/1', '12/2', '5/1'])).toEqual(['New shape: 3 on the next higher string', 'Major 3rd, one fret back.', 'One fret below the 4.']);
    expect(say('9/2b', ['7/1', '12/2'])).toEqual(['New shape: 6 from the D or G string', 'Major 6th, two strings higher, same fret.', 'G and B are tuned one fret closer than the other strings, so everything moves up one fret.']);
    // why a lower note has this number is said with the very first one
    const higher = intervals.order.slice(0, 33);
    expect(say('7/-1', [...higher])).toEqual(['New shape: 5 on the next lower string', 'Lower than the root, same fret.', 'The 5 you know, an octave lower.', 'A power chord with the 5 at the bottom.']);
    expect(say('12/-2', [...higher, '7/-1'])).toEqual(['New shape: 8 two strings lower', 'Lower than the root, two frets back.', 'The same note, an octave lower.']);
  });

  it('can be moved with a press, and a note stays where it is', () => {
    expect(intervals.moveTo('7/1', [1, 3])).toEqual([[1, 3], [2, 5]]);
    expect(notes.moveTo('1-3', [1, 3])).toBeNull();
    expect(notes.tour('1-3')).toEqual([[[1, 3]]]);
  });
});

describe('the map of intervals', () => {
  it('has every shape in one place, and sounds and names it', () => {
    const found: string[] = [];
    PLANKS.forEach((plank, part) => {
      const marks = marksOn(plank, () => ({ kind: 'met', how: 'coming back' }));
      expect(marks[0]).toMatchObject({ string: plank.root[0], fret: plank.root[1], label: '1', spoken: 'The root' });
      expect(intervals.onMap([...plank.root], part)).toEqual({ place: [plank.root] });
      for (const mark of marks.slice(1)) {
        const { place, item } = intervals.onMap([mark.string, mark.fret], part);
        const away = midi(place[1]) - midi(place[0]);
        const number = numberOf(away);
        const { id, words } = item!;
        found.push(id);
        expect(place).toEqual([plank.root, [mark.string, mark.fret]]);
        expect([mark.label].flat().join('/')).toBe(DEGREES[number]);
        expect(away < 0).toBe(plank.lower);
        expect(words.startsWith(away < 0 ? `The ${DEGREES[number]}, lower than the root. ` : `${NAMES[number].replace(/^an? /, '').replace(/^./, (c) => c.toUpperCase())}. `), words).toBe(true);
        expect(mark.spoken).toMatch(/, coming back$/);
      }
      // dots that lie on each other couldn't both be pressed
      expect(new Set(marks.map((m) => `${m.string}-${m.fret}`)).size).toBe(marks.length);
    });
    expect(found.sort()).toEqual([...SHAPES.keys()].sort());
  });

  it('has captions that say what is on each plank', () => {
    for (const { name, lower, crosses, root, strings } of PLANKS) {
      expect(name).toMatch(lower ? /^Lower\b/ : /^Higher\b/);
      const [, from, to, moved] = /, from (\w) to (\w): one fret (up|back)$/.exec(name) ?? [];
      if (!crosses) {
        expect(name).toMatch(/^\w+ than the root$/);
        continue;
      }
      expect([from, to]).toEqual([STRINGS[root[0]], STRINGS[root[0] + (lower ? -1 : 1)]]);
      // how far its notes are from where they would be with five half steps between all strings
      for (let string = strings[0]; string <= strings[1]; string++) {
        if (string === root[0]) continue;
        const usual = midi(root) + 5 * (string - root[0]);
        expect(usual - midi([string, root[1]]), name).toBe(moved === 'up' ? 1 : -1);
      }
    }
  });
});

describe('questions about notes', () => {
  const ask = (id: string, kind: Kind) => notes.ask({ id, kind, place: notes.placeFor(id, 0, []) }, 'By hand.');
  const at = (id: string, kind: Kind): Question => ({ id, kind, place: notes.placeFor(id, 0, []) });

  it('say what they always said', () => {
    expect([line(ask('0-0', 'name').ask), ask('0-0', 'name').sub, ask('0-0', 'name').aside]).toEqual(['Name this note on the low E string', 'Pick its name below.', 'It is the open string.']);
    expect([line(ask('1-3', 'find').ask), ask('1-3', 'find').sub]).toEqual(['Find C on the A string', 'Press its fret.']);
    expect([line(ask('5-9', 'play').ask), ask('5-9', 'play').sub]).toEqual(['Play C♯ / D♭ on the high E string', 'By hand.']);
    expect(line(notes.introduce('2-10', []).ask)).toBe('New spot: C on the D string');
    expect(notes.titleOf('1-4')).toBe('C♯ / D♭ on the A string');
    expect(notes.uncover(at('1-3', 'play')).sub).toBe('Fret 3. Did you play that one?');
    const judged = (id: string, pc: number) => notes.verdict(at(id, 'name'), false, notes.judge(at(id, 'name'), pc)[1]);
    expect(judged('0-0', 0)).toBe('Not C. This is E, the open string.');
    expect(judged('1-3', 2)).toBe('Not D. This is C, fret 3.');
    expect(notes.verdict(at('1-3', 'find'), false, notes.tap(at('1-3', 'find'), 5)[1])).toBe('That was D. C is fret 3.');
    expect(notes.verdict(at('1-3', 'find'), false, null)).toBe('C is fret 3.');
    expect(notes.tap(at('1-0', 'find'), 12)).toEqual([true, { twelfth: true }]);
    expect(notes.reply(at('1-3', 'play'), { midi: 60, sure: true, alone: true })).toBe('That C is an octave too high.');
    expect(notes.reply(at('1-3', 'play'), { midi: 50, sure: true, alone: true })).toBe('Heard D. Try again.');
  });

  it('offer sharps and flats once one was met, and take the letters as keys', () => {
    expect(notes.choices(['0-0', '0-3']).map((c) => c.spoken)).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G']);
    expect(notes.choices(['0-0', '0-4']).map((c) => c.spoken)).toEqual(['A', 'A sharp or B flat', 'B', 'C', 'C sharp or D flat', 'D', 'D sharp or E flat', 'E', 'F', 'F sharp or G flat', 'G', 'G sharp or A flat']);
    const press = (key: string, shiftKey = false) => notes.keyOf({ key, code: '', shiftKey });
    expect([press('c'), press('C', true), press('b'), press('B', true), press('h'), press('1')]).toEqual([0, 1, 11, 0, null, null]);
    for (const { key, shortcut } of notes.choices(['0-4'])) if (shortcut) expect(press(shortcut)).toBe(key);
  });

  it('have a map of all 78 places, where fret 12 is the open string again', () => {
    const marks = mapOfNotes((id) => (id === '1-0' ? { kind: 'locked', how: 'locked in' } : { kind: 'unmet', how: 'not met yet' }));
    expect(marks).toHaveLength(78);
    expect([marks[0].spoken, marks.at(-1)!.spoken]).toEqual(['E, open low E string, not met yet', 'E, high E string, fret 12, not met yet']);
    expect(marks.filter((m) => m.kind === 'locked').map((m) => [m.string, m.fret, m.label])).toEqual([[1, 0, 'A'], [1, 12, 'A']]);
    expect(notes.onMap([1, 12], -1)).toEqual({ place: [[1, 12]], item: { id: '1-0', words: 'A, A string, fret 12.' } });
  });
});
