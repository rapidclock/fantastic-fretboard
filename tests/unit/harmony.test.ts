import { describe, expect, it } from 'vitest';
import { chord, chordOn, CHORD_TYPES, otherSpelling, spokenChord, symbolOf } from '../../src/lib/harmony/chords';
import { chordFromHash, chordHash, notesFromHash, notesHash } from '../../src/lib/harmony/links';
import { bestRoot, degreeBetween, intervalName, noteAt, pitchOf, plainly, semitonesOf } from '../../src/lib/harmony/notes';
import { chordsOf, MAJOR_KEYS, MINOR_KEYS, scaleNotes, SCALES, signatureOf } from '../../src/lib/harmony/scales';

// Everything in these tables is written out by hand from music theory, so the code is checked against something it didn't compute.

const TRIADS: Record<string, string> = {
  maj: 'C E G, D♭ F A♭, D F♯ A, E♭ G B♭, E G♯ B, F A C, F♯ A♯ C♯, G B D, A♭ C E♭, A C♯ E, B♭ D F, B D♯ F♯',
  m: 'C E♭ G, C♯ E G♯, D F A, E♭ G♭ B♭, E G B, F A♭ C, F♯ A C♯, G B♭ D, G♯ B D♯, A C E, B♭ D♭ F, B D F♯',
  dim: 'C E♭ G♭, C♯ E G, D F A♭, D♯ F♯ A, E G B♭, F A♭ C♭, F♯ A C, G B♭ D♭, G♯ B D, A C E♭, B♭ D♭ F♭, B D F',
  aug: 'C E G♯, D♭ F A, D F♯ A♯, E♭ G B, E G♯ B♯, F A C♯, G♭ B♭ D, G B D♯, A♭ C E, A C♯ E♯, B♭ D F♯, B D♯ F𝄪',
};
/** One of each kind. */
const CHORDS: Record<string, string> = {
  maj: 'A♭: A♭ C E♭', 6: 'C6: C E G A', 69: 'F6/9: F A C D G', maj7: 'B♭maj7: B♭ D F A', maj9: 'Dmaj9: D F♯ A C♯ E', maj13: 'Gmaj13: G B D F♯ A E',
  maj7s11: 'Fmaj7♯11: F A C E B', add9: 'Gadd9: G B D A', add11: 'Cadd11: C E G F',
  m: 'Cm: C E♭ G', m6: 'Am6: A C E F♯', m69: 'Dm6/9: D F A B E', m7: 'Gm7: G B♭ D F', m9: 'Em9: E G B D F♯', m11: 'Am11: A C E G B D', m13: 'Cm13: C E♭ G B♭ D F A',
  madd9: 'Em(add9): E G B F♯', mmaj7: 'Am(maj7): A C E G♯', mmaj9: 'Cm(maj9): C E♭ G B D',
  7: 'A7: A C♯ E G', 9: 'B9: B D♯ F♯ A C♯', 11: 'G11: G B D F A C', 13: 'E♭13: E♭ G B♭ D♭ F C', '7b5': 'C7♭5: C E G♭ B♭', '7s5': 'C7♯5: C E G♯ B♭', '7b9': 'E7♭9: E G♯ B D F', '7s9': 'E7♯9: E G♯ B D F𝄪',
  '7s11': 'C7♯11: C E G B♭ F♯', '9s5': 'C9♯5: C E G♯ B♭ D', '9s11': 'B♭9♯11: B♭ D F A♭ C E', '7b5b9': 'C7♭5♭9: C E G♭ B♭ D♭', '7b5s9': 'C7♭5♯9: C E G♭ B♭ D♯',
  '7s5b9': 'E7♯5♭9: E G♯ B♯ D F', '7s5s9': 'E7♯5♯9: E G♯ B♯ D F𝄪', '13b9': 'G13♭9: G B D F A♭ E',
  5: 'A5: A E', sus2: 'Dsus2: D E A', sus4: 'Asus4: A D E', '7sus4': 'D7sus4: D G A C', '9sus4': 'A9sus4: A D E G B', '13sus4': 'G13sus4: G C D F A E',
  dim: 'Bdim: B D F', dim7: 'Bdim7: B D F A♭', m7b5: 'Bm7♭5: B D F A', aug: 'Caug: C E G♯', maj7s5: 'Cmaj7♯5: C E G♯ B',
};
const SCALE_NOTES: Record<string, string> = {
  major: 'A♭ B♭ C D♭ E♭ F G', dorian: 'D E F G A B C', phrygian: 'E F G A B C D', lydian: 'F G A B C D E', mixolydian: 'G A B C D E F', minor: 'A B C D E F G', locrian: 'B C D E F G A',
  'major-pentatonic': 'C D E G A', 'minor-pentatonic': 'A C D E G', 'major-blues': 'C D E♭ E G A', 'minor-blues': 'A C D E♭ E G',
  'harmonic-minor': 'A B C D E F G♯', 'melodic-minor': 'A B C D E F♯ G♯', 'hungarian-minor': 'A B C D♯ E F G♯', 'double-harmonic-major': 'C D♭ E F G A♭ B',
};

describe('chords', () => {
  it.each(Object.entries(TRIADS))('spells every %s triad', (type, list) => {
    for (const notes of list.split(', ')) expect(chord(notes.split(' ')[0], type).notes.join(' ')).toBe(notes);
  });

  it('spells one of every kind, and writes its name', () => {
    expect(Object.keys(CHORDS).sort()).toEqual(CHORD_TYPES.map((t) => t.id).sort());
    for (const [type, line] of Object.entries(CHORDS)) {
      const c = chord(line.split(': ')[1].split(' ')[0], type);
      expect(`${symbolOf(c)}: ${c.notes.join(' ')}`).toBe(line);
    }
  });

  it('starts from the root whose spelling is easiest to read', () => {
    const roots = (type: string) => Array.from({ length: 12 }, (_, p) => chordOn(p, type).root).join(' ');
    expect(roots('maj')).toBe('C D♭ D E♭ E F F♯ G A♭ A B♭ B');
    expect(roots('m')).toBe('C C♯ D E♭ E F F♯ G G♯ A B♭ B');
    expect(roots('7')).toBe('C D♭ D E♭ E F F♯ G A♭ A B♭ B');
    expect(bestRoot(1, ['1', '3', '♯5'])).toBe('D♭');
  });

  it('offers the other spelling where a root has two names', () => {
    expect(symbolOf(otherSpelling(chord('D♭', 'm'))!)).toBe('C♯m');
    expect(chord('D♭', 'm').notes.join(' ')).toBe('D♭ F♭ A♭');
    expect(otherSpelling(chord('G', '7'))).toBeNull();
  });

  it('says names in words', () => {
    expect(spokenChord(chord('C♯', 'm7b5'))).toBe('C sharp minor 7 flat 5');
    expect(plainly('E♭♭')).toBe('D');
    expect(plainly('F♭')).toBe('F♭');
  });

  it('keeps no two kinds with the same notes or the same symbol', () => {
    for (const key of ['formula', 'symbol', 'name'] as const) expect(new Set(CHORD_TYPES.map((t) => String(t[key]))).size).toBe(CHORD_TYPES.length);
    for (const t of CHORD_TYPES) for (const d of t.optional) expect(t.formula).toContain(d);
  });
});

describe('notes and distances', () => {
  it('finds borrowed steps with the right letter', () => {
    expect([noteAt('E♭', '♭6'), noteAt('E♭', '♭7'), noteAt('E', '♭2'), noteAt('B', '♯4'), noteAt('D♭', '♭3'), noteAt('F♯', '7')]).toEqual(['C♭', 'D♭', 'F', 'E♯', 'F♭', 'E♯']);
    expect(['1', '♭2', '2', '♭3', '3', '4', '♯4', '♭5', '5', '♭6', '6', '♭7', '7', '9', '♯11', '13'].map(semitonesOf)).toEqual([0, 1, 2, 3, 4, 5, 6, 6, 7, 8, 9, 10, 11, 14, 18, 21]);
    for (const root of MAJOR_KEYS) for (const d of ['1', '♭3', '4', '♯4', '♭7']) expect(degreeBetween(root, noteAt(root, d))).toBe(d);
  });
  it('names intervals', () => {
    expect(['1', '♭3', '3', '4', '♭5', '♯4', '5', '♯5', '♭♭7', '♭7', '7'].map(intervalName)).toEqual(
      ['unison', 'minor third', 'major third', 'perfect fourth', 'diminished fifth', 'augmented fourth', 'perfect fifth', 'augmented fifth', 'diminished seventh', 'minor seventh', 'major seventh'],
    );
  });
});

describe('scales', () => {
  it('spells one of each', () => {
    expect(Object.keys(SCALE_NOTES)).toEqual(SCALES.map((s) => s.id));
    for (const [id, notes] of Object.entries(SCALE_NOTES)) expect(scaleNotes(notes.split(' ')[0], id).join(' '), id).toBe(notes);
  });

  it('knows the signature of all 15 major keys, and their relative minors', () => {
    const order = 'F♯ C♯ G♯ D♯ A♯ E♯ B♯'.split(' ');
    const flats = 'B♭ E♭ A♭ D♭ G♭ C♭ F♭'.split(' ');
    for (const key of MAJOR_KEYS) {
      const n = signatureOf(key);
      const signs = scaleNotes(key, 'major').filter((note) => note.length > 1);
      expect(new Set(signs), key).toEqual(new Set(n < 0 ? flats.slice(0, -n) : order.slice(0, n)));
    }
    expect(MINOR_KEYS).toEqual('A♭ E♭ B♭ F C G D A E B F♯ C♯ G♯ D♯ A♯'.split(' '));
  });

  it.each([
    ['major', 3, 'I ii iii IV V vi vii°'],
    ['major', 4, 'Imaj7 ii7 iii7 IVmaj7 V7 vi7 viiø7'],
    ['minor', 3, 'i ii° ♭III iv v ♭VI ♭VII'],
    ['minor', 4, 'i7 iiø7 ♭IIImaj7 iv7 v7 ♭VImaj7 ♭VII7'],
    ['harmonic-minor', 3, 'i ii° ♭III+ iv V ♭VI vii°'],
    ['harmonic-minor', 4, 'i(maj7) iiø7 ♭III+maj7 iv7 V7 ♭VImaj7 vii°7'],
    ['melodic-minor', 3, 'i ii ♭III+ IV V vi° vii°'],
    // some steps have no chord with a common name: B D♯ F and D♯ F A in A Hungarian minor
    ['hungarian-minor', 3, 'i - ♭III+ - V ♭VI vii'],
    ['double-harmonic-major', 3, 'I ♭II iii iv - ♭VI+ -'],
  ] as const)('builds the chords of %s with %i notes', (scale, size, expected) => {
    expect(chordsOf(scale, size).map((c) => c.roman ?? '-').join(' ')).toBe(expected);
  });
});

describe('addresses', () => {
  it('lead back to the same chord or notes', () => {
    for (const t of CHORD_TYPES)
      for (let p = 0; p < 12; p++) {
        const c = chordOn(p, t);
        expect(symbolOf(chordFromHash(chordHash(c))!)).toBe(symbolOf(c));
      }
    expect(notesFromHash(notesHash([null, 3, 2, 0, 1, 0]), 15)).toEqual([null, 3, 2, 0, 1, 0]);
  });
  it('ignore anything they cannot read', () => {
    for (const bad of ['', '#chord=H-maj', '#chord=C-nothing', '#chord=C', '#notes=1-2-3', '#notes=x-x-x-x-x-16', '#notes=1-2-3-4-5-<b>']) {
      expect(chordFromHash(bad)).toBeNull();
      expect(notesFromHash(bad, 15)).toBeNull();
    }
  });
  it('spells a root the way the address does', () => expect(pitchOf(chordFromHash('#chord=Bb-7')!.root)).toBe(10));
});
