import { describe, expect, it } from 'vitest';
import { startingShape } from '../../src/lib/chord-panel';
import { chord, CHORD_TYPES, chordOn, symbolOf, type Chord } from '../../src/lib/harmony/chords';
import { keyName, keyNotes, parallelOf, relativeOf, sharpsOf, type Key } from '../../src/lib/harmony/keys';
import { pitchOf, semitonesOf } from '../../src/lib/harmony/notes';
import { entriesIn, entryChord, findEntry, paletteOf, type Group } from '../../src/lib/harmony/palette';
import { MAJOR_KEYS, MINOR_KEYS } from '../../src/lib/harmony/scales';
import { countedAs, lettersOf, SONG_COUNT, songsWith } from '../../src/lib/harmony/songs';
import { shapesFor } from '../../src/lib/harmony/shapes';
import { companionsOf, difference, spelledIn, swapsFor, usualOn, type Closeness } from '../../src/lib/harmony/suggest';
import { readIn, targetOf, whyInKey } from '../../src/lib/harmony/why';

const C: Key = { tonic: 'C', mode: 'major' };
const Am: Key = { tonic: 'A', mode: 'minor' };
const ALL: Key[] = [...MAJOR_KEYS.map((tonic): Key => ({ tonic, mode: 'major' })), ...MINOR_KEYS.map((tonic): Key => ({ tonic, mode: 'minor' }))];
const TYPES = new Map(CHORD_TYPES.map((t) => [t.symbol, t]));
/** "G7" as a chord. */
const c = (symbol: string): Chord => {
  const [, root, kind] = /^([A-G][♭♯𝄪]*)(.*)$/u.exec(symbol)!;
  return chord(root, TYPES.get(kind)!);
};
const row = (key: Key, group: Group) => entriesIn(key.mode, group).map((e) => `${e.roman} ${symbolOf(entryChord(key, e))}`).join(', ');

// Written out by hand, so that the code is checked against something it didn't compute.
describe('the chords of a key', () => {
  it('lists them for C major', () => {
    expect(row(C, 'main')).toBe('I C, ii Dm, iii Em, IV F, V G, vi Am, vii° Bdim');
    expect(row(C, 'seventh')).toBe('Imaj7 Cmaj7, ii7 Dm7, iii7 Em7, IVmaj7 Fmaj7, V7 G7, vi7 Am7, viiø7 Bm7♭5');
    expect(row(C, 'borrowed')).toBe('i Cm, iiø7 Dm7♭5, ii° Ddim, ♭III E♭, ♭IIImaj7 E♭maj7, iv Fm, iv(add6) Fm6, v Gm, V7♭9 G7♭9, ♭VI A♭, ♭VImaj7 A♭maj7, ♭VII B♭, ♭VII7 B♭7');
    expect(row(C, 'blues')).toBe('I7 C7, IV7 F7');
    expect(row(C, 'color')).toContain('I(add9) Cadd9, Isus4 Csus4, I(add6) C6');
    expect(row(C, 'color')).toContain('iisus4 Dsus4, iisus2 Dsus2');
    expect(row(C, 'leads')).toBe('V7 G7, vii°7 Bdim7, V7/ii A7, vii°7/ii C♯dim7, V7/iii B7, vii°7/iii D♯dim7, V7/IV C7, vii°7/IV Edim7, V7/V D7, vii°7/V F♯dim7, V7/vi E7, vii°7/vi G♯dim7');
    expect(row(C, 'further')).toBe('subV7 D♭7, subV7/ii E♭7, subV7/iii F7, subV7/IV G♭7, subV7/V A♭7, subV7/vi B♭7, ♭II D♭, V+ Gaug');
  });
  it('lists them for A minor', () => {
    expect(row(Am, 'main')).toBe('i Am, ii° Bdim, ♭III C, iv Dm, v Em, ♭VI F, ♭VII G');
    expect(row(Am, 'raised')).toBe('i(maj7) Am(maj7), V E, V7 E7, V7♭9 E7♭9, vii° G♯dim, vii°7 G♯dim7, ♭III+ Caug');
    expect(row(Am, 'seventh')).toBe('i7 Am7, iiø7 Bm7♭5, ♭IIImaj7 Cmaj7, iv7 Dm7, v7 Em7, ♭VImaj7 Fmaj7, ♭VII7 G7');
    expect(row(Am, 'borrowed')).toBe('I A, ♭II B♭, ii Bm, IV D, IV7 D7, viø7 F♯m7♭5');
    expect(row(Am, 'blues')).toBe('');
    expect(row(Am, 'color')).toContain('V7sus4 E7sus4, Vsus4 Esus4');
    expect(row(Am, 'leads')).toBe('V7 E7, vii°7 G♯dim7, V7/♭III G7, vii°7/♭III Bdim7, V7/iv A7, vii°7/iv C♯dim7, V7/V B7, vii°7/V D♯dim7, V7/♭VI C7, vii°7/♭VI Edim7, V7/♭VII D7, vii°7/♭VII F♯dim7');
  });

  it('spells them in keys with many sharps or flats', () => {
    const [Dflat, Gsharp, F]: Key[] = [{ tonic: 'D♭', mode: 'major' }, { tonic: 'G♯', mode: 'minor' }, { tonic: 'F', mode: 'major' }];
    expect(row(Dflat, 'borrowed')).toBe('i C♯m, iiø7 D♯m7♭5, ii° D♯dim, ♭III E, ♭IIImaj7 Emaj7, iv F♯m, iv(add6) F♯m6, v G♯m, V7♭9 A♭7♭9, ♭VI A, ♭VImaj7 Amaj7, ♭VII B, ♭VII7 B7');
    expect(row(Gsharp, 'raised')).toBe('i(maj7) G♯m(maj7), V D♯, V7 D♯7, V7♭9 D♯7♭9, vii° F𝄪dim, vii°7 F𝄪dim7, ♭III+ Baug');
    expect(row(F, 'further')).toContain('subV7/IV B7'); // and not C♭7
    expect(entryChord(Gsharp, entriesIn('minor', 'raised')[4]).notes).toEqual(['F𝄪', 'A♯', 'C♯']);
  });

  it('means the same in every key, with roots that are easy to read', () => {
    for (const key of ALL)
      for (const e of paletteOf(key.mode)) {
        const made = entryChord(key, e);
        // a double sharp only as a leading note, where nothing else would be right
        expect(made.root, `${e.roman} in ${keyName(key)}`).toMatch(made.type.formula.includes('♭5') ? /^[A-G][♭♯𝄪]?$/u : /^[A-G][♭♯]?$/);
        expect((pitchOf(made.root) - pitchOf(key.tonic) + 12) % 12, `${e.roman} in ${keyName(key)}`).toBe((semitonesOf(e.degree) + 12) % 12);
        expect(findEntry(key, made)).toBeTruthy();
        const to = targetOf(key, e);
        // a dominant stands a fifth above its target, its substitute and the diminished chord a half step away
        if (to) expect((pitchOf(made.root) - pitchOf(to.root) + 12) % 12).toBe({ V: 7, v: 11, s: 1 }[e.roman[0]]);
      }
  });

  it('only calls it color if every note is in the key', () => {
    for (const key of ALL)
      for (const group of ['main', 'seventh', 'color'] as const)
        for (const e of entriesIn(key.mode, group)) expect(keyNotes(key), `${e.roman} in ${keyName(key)}`).toEqual(expect.arrayContaining(entryChord(key, e).notes));
  });

  it('borrows only from the scales that it names', () => {
    for (const key of ALL.filter((k) => k.mode === 'major')) {
      const minor = keyNotes(parallelOf(key));
      for (const e of entriesIn('major', 'borrowed')) {
        const { notes } = entryChord(key, e);
        const where = `${e.roman} in ${keyName(key)}`;
        // V7♭9 is the key's own V7, with one note from the minor scale
        if (e.type === '7b9') expect(minor.map(pitchOf), where).toContain(pitchOf(notes[4]));
        else expect(minor, where).toEqual(expect.arrayContaining(notes));
      }
    }
  });
});

/** Every "Shares X and Y with Z", "X rises to Y" and the like, checked note by note. */
function check(text: string, own: Chord, home: Chord, where: string): number {
  let claims = 0;
  const pitches = (list: string) => list.replace(/ \(.+?\)/g, '').split(/, | and /).map(pitchOf);
  for (const [, list, name] of text.matchAll(/Shares ([^.]+?) with (home|[A-G][♭♯]? (?:major)|[A-G][^\s,.]*)/g)) {
    const other = name === 'home' ? home : c(name.replace(' major', ''));
    const [mine, theirs] = [own, other].map((o) => o.notes.map(pitchOf));
    expect(pitches(list).sort(), `${where}: ${text}`).toEqual(mine.filter((n) => theirs.includes(n)).sort());
    claims++;
  }
  for (const [, from, way, to] of text.matchAll(/([A-G][♭♯𝄪]*) (rises|falls) to ([A-G][♭♯𝄪]*)/g)) {
    const up = (pitchOf(to) - pitchOf(from) + 12) % 12;
    expect(way === 'rises' ? [1, 2] : [10, 11], `${where}: ${text}`).toContain(up);
    expect(own.notes.map(pitchOf), `${where}: ${text}`).toContain(pitchOf(from));
    claims++;
  }
  for (const [, name] of text.matchAll(/All of it is in ([A-G][^\s,.]*)/g)) {
    expect(c(name).notes.map(pitchOf), `${where}: ${text}`).toEqual(expect.arrayContaining(own.notes.map(pitchOf)));
    claims++;
  }
  for (const [, name, notes] of text.matchAll(/([A-G][♭♯]?7): both have (.+?)\. /g)) {
    for (const n of notes.replace(/ \(.+?\)/g, '').split(' and ')) for (const o of [own, c(name)]) expect(o.notes.map(pitchOf), `${where}: ${text}`).toContain(pitchOf(n));
    claims++;
  }
  // every other name for a note is the same note
  for (const [, there, here] of text.matchAll(/([A-G][♭♯𝄪]*) \(([A-G][♭♯𝄪]*) here\)/gu)) {
    expect(pitchOf(there), `${where}: ${text}`).toBe(pitchOf(here));
    expect(own.notes, `${where}: ${text}`).toContain(here);
    claims++;
  }
  for (const [, name] of text.matchAll(/[Tt]he dominant of ([A-G][^\s,.]*)/g)) if (!text.includes(', the dominant of')) {
    expect((pitchOf(own.root) - pitchOf(c(name).root) + 12) % 12, `${where}: ${text}`).toBe(7);
    claims++;
  }
  return claims;
}

describe('the reasons', () => {
  it('are true in every key', () => {
    let claims = 0;
    for (const key of ALL) {
      const home = chord(key.tonic, key.mode === 'major' ? 'maj' : 'm');
      for (const e of paletteOf(key.mode)) {
        const why = whyInKey(key, e);
        expect(why, `${e.roman} in ${keyName(key)}`).toMatch(/^[A-Z][^]*\.$/);
        expect(why).not.toMatch(/undefined|NaN|null| {2}|with (added|\.)/);
        claims += check(why, entryChord(key, e), home, `${e.roman} in ${keyName(key)}`);
      }
    }
    expect(claims).toBeGreaterThan(1200);
  });
  it('say what a musician would', () => {
    const why = (key: Key, roman: string) => whyInKey(key, paletteOf(key.mode).find((e) => e.roman === roman)!);
    expect(why(C, 'V')).toBe('The dominant. Its B is a half step below C and pulls home.');
    expect(why(C, 'vi')).toBe('The relative minor. Shares C and E with home.');
    expect(why(C, 'V7/ii')).toBe('The dominant of Dm. Its C♯ rises to D and its G falls to F.');
    expect(why(C, 'iv')).toBe('From C minor. Its A♭ falls to G.');
    expect(why(C, 'I7')).toBe('Home with B♭ added, as in the blues. Also the dominant of F.');
    expect(why(C, 'IV7')).toBe('F with E♭ added, the ♭3 of C, as in the blues.');
    expect(why({ tonic: 'D♭', mode: 'major' }, '♭VI')).toBe('From C♯ minor. Shares D♭ (C♯ here) with home.');
    expect(why(Am, 'V7/V')).toBe('The dominant of E. Its D♯ rises to E and its A falls to G♯.');
    expect(why(Am, 'V7sus4')).toBe('A in place of G, and D added. Neither major nor minor until A moves to G or G♯.');
    expect(why(C, 'subV7')).toBe('Takes the place of G7: both have B (C♭ here) and F. Falls a half step to C.');
    expect(why(Am, 'V')).toBe('The dominant. Its G♯ is a half step below A and pulls home.');
    expect(why(Am, 'v')).toBe('It has G where E major has G♯, so it pulls home less.');
    expect(why(Am, '♭III')).toBe('The relative major. Shares C and E with home.');
  });
});

describe('how usual a chord is', () => {
  // what the page shows for C major and A minor: a change in the data shouldn't go unnoticed
  it('matches the songs', () => {
    expect(SONG_COUNT).toBe(915);
    const share = (key: Key, s: string) => Math.round(songsWith(key).share(c(s)));
    expect(['C', 'F', 'G', 'Am', 'Dm', 'B♭', 'Em', 'A♭', 'Fm'].map((s) => share(C, s))).toEqual([100, 92, 88, 51, 44, 33, 29, 16, 13]);
    expect(['Am', 'F', 'G', 'C', 'Dm', 'E', 'D', 'Em'].map((s) => share(Am, s))).toEqual([100, 73, 65, 58, 52, 52, 41, 35]);
    // a dominant 7 counts only itself
    expect(['C7', 'F7', 'G7', 'D7', 'A7', 'E7'].map((s) => share(C, s))).toEqual([28, 11, 40, 15, 9, 9]);
  });
  it('is the same in every key', () => {
    expect(songsWith({ tonic: 'E♭', mode: 'major' }).share(c('A♭'))).toBe(songsWith(C).share(c('F')));
    expect(songsWith(C).share(c('G9'))).toBe(songsWith(C).share(c('G7')));
    expect(songsWith(C).share(c('Gmaj7'))).toBe(songsWith(C).share(c('G')));
  });
});

describe('what goes with some chords', () => {
  const goes = (key: Key, text: string) => companionsOf(key, text.split(' ').map(c)).ideas;
  it('puts the most usual first, and never one that is there already', () => {
    expect(goes(C, 'C').slice(0, 5).map((i) => symbolOf(i.chord))).toEqual(['F', 'G', 'Am', 'Dm', 'B♭']);
    for (const [key, text] of [[C, 'C'], [C, 'C G7 Am'], [Am, 'Am F'], [C, 'Dm7 D♭7'], [Am, 'Am E7']] as const) {
      const ideas = goes(key, text);
      const shares = ideas.map((i) => i.share);
      expect(shares).toEqual([...shares].sort((a, b) => b - a));
      const roots = text.split(' ').map(c);
      for (const i of ideas) expect(roots.some((r) => r.notes.slice(0, 3).join() === i.chord.notes.slice(0, 3).join()), symbolOf(i.chord)).toBe(false);
      expect(new Set(ideas.map((i) => symbolOf(i.chord))).size).toBe(ideas.length);
    }
  });
  it('says which chords the songs were picked by', () => {
    const by = (text: string) => companionsOf(C, text.split(' ').map(c)).having.map(symbolOf).join(' ');
    expect(by('C G7 Am')).toBe('C G7 Am');
    expect(by('C G5')).toBe('C'); // a power chord isn't counted
    expect(by('C5 G5')).toBe('');
    expect(by('C D♭7 F♯dim7 Gaug')).toBe(''); // too few songs have all of them
  });
  it('names the chords as they are counted', () => {
    expect(['Cmaj7', 'Dm7', 'G13', 'Bm7♭5', 'Caug', 'F6'].map((s) => symbolOf(countedAs(c(s))))).toEqual(['C', 'Dm', 'G7', 'Bdim', 'C', 'F']);
    for (const s of ['Cmaj7', 'Dm7', 'G13', 'Bm7♭5', 'Caug', 'F6']) expect(lettersOf(C, countedAs(c(s)))).toBe(lettersOf(C, c(s)));
  });
  it('answers one blues chord with the other', () => {
    expect(goes(C, 'C7').map((i) => symbolOf(i.chord))).toEqual(expect.arrayContaining(['F', 'F7']));
    expect(goes(C, 'C').map((i) => symbolOf(i.chord))).not.toContain('F7');
  });
  it('gives true reasons', () => {
    for (const key of ALL)
      for (const group of ['main', 'borrowed'] as const)
        for (const e of entriesIn(key.mode, group)) {
          const chosen = [entryChord(key, entriesIn(key.mode, 'main')[0]), entryChord(key, e)];
          for (const i of companionsOf(key, chosen).ideas) check(i.why, i.chord, chosen[0], `${symbolOf(i.chord)} with ${symbolOf(chosen[1])} in ${keyName(key)}`);
        }
  });
});

describe('what can take the place of a chord', () => {
  const swaps = (key: Key, symbol: string, closeness: Closeness) => swapsFor(key, c(symbol)).filter((s) => s.closeness === closeness).map((s) => symbolOf(s.chord));
  it('knows the usual ones', () => {
    expect(swaps(C, 'C', 'shares')).toEqual(['Em', 'Am']);
    expect(swaps(C, 'F', 'shares')).toEqual(['Dm', 'Am']);
    expect(swaps(C, 'F', 'borrowed')).toEqual(['Fm']);
    expect(swaps(C, 'G7', 'color')).toEqual(expect.arrayContaining(['G9', 'G13', 'G']));
    expect(swaps(C, 'G7', 'bold')).toEqual(['B♭7', 'Bdim7', 'Gaug', 'D♭7']);
    expect(swaps(C, 'Dm', 'bold')).toEqual(['D7', 'D♭']);
    // a substitute goes back to the dominant that it stands for, and an applied dominant to the key's own chord
    expect(swaps(C, 'D♭7', 'plain')).toEqual(['G7']);
    expect(swaps(C, 'D♭7', 'bold')).toEqual(['Bdim7']);
    expect(swaps(C, 'E♭7', 'plain')).toEqual(['A7']);
    expect(swaps(C, 'B♭7', 'plain')).toEqual(['G7']);
    expect(swaps(C, 'B♭7', 'bold')).toEqual([]);
    expect(swaps(C, 'D7', 'plain')).toEqual(['Dm7']);
    expect(swaps(C, 'E7', 'bold')).toEqual(['G♯dim7', 'B♭7']);
    expect(swaps(Am, 'A7', 'plain')).toEqual(['Am7']);
    expect(swaps(Am, 'A', 'borrowed')).toContain('Am');
    // in the blues
    expect(swaps(C, 'C7', 'color')).toEqual(['C', 'C9', 'C13', 'C7♯9']);
    expect(swaps(C, 'F7', 'bold')).toEqual(['F♯dim7']);
    expect(swaps(Am, 'E7sus4', 'color')).toEqual(['E', 'E7', 'E7♭9']);
    // without the notes on top first, and never a color that takes the pull away
    expect(swaps(C, 'G7', 'color')).toEqual(['G', 'G9sus4', 'G9', 'G13']);
    expect(swaps(C, 'G13', 'color')).toEqual(['G', 'G7']);
    expect(swaps(C, 'G9sus4', 'color').slice(0, 2)).toEqual(['G', 'G7']);
    expect(swaps(Am, 'Am(maj7)', 'color').slice(0, 2)).toEqual(['Am', 'Am7']);
    expect(swaps(Am, 'Caug', 'color')[0]).toBe('C');
    expect(swaps(C, 'E', 'color')).toEqual(['E7', 'E7sus4', 'E7♭9', 'E7♯5']);
    // what is on top doesn't count: G13 has an E, but it doesn't rest
    expect(swaps(C, 'G13', 'shares')).toEqual(['Em7', 'Bm7♭5']);
    expect(swaps(C, 'C6', 'shares')).toEqual(['Am7']);
    expect(swaps(C, 'Fm6', 'shares')).toEqual(['Dm7♭5']);
    expect(swaps(Am, 'Am', 'shares')).toEqual(['C', 'F']);
    expect(swaps(Am, 'E7', 'bold')).toEqual(['G♯dim7', 'Caug', 'B♭7']);
  });
  it('goes by the notes that the chord really has', () => {
    const why = (key: Key, from: string, to: string) => swapsFor(key, c(from)).find((s) => symbolOf(s.chord) === to)?.why;
    expect(why(C, 'A5', 'A7')).toBe('Adds C♯ and G. That makes it the dominant of Dm.');
    expect(why(C, 'Asus4', 'A7')).toBe('C♯ in place of D, and G added. That makes it the dominant of Dm.');
    // half of a power chord is one note, and that says nothing
    expect(swaps(C, 'A5', 'shares')).toEqual([]);
    expect(swaps(C, 'Csus4', 'shares')).toEqual(['F']);
    expect(swaps(C, 'Cadd9', 'shares')).toEqual(['Em7', 'Am7']);
    // a sus chord moves to the same chord with a third, also outside the key
    expect(swaps(C, 'E♭7sus4', 'color')).toEqual(['E♭7', 'E♭m7']);
    expect(swaps(C, 'D♭13sus4', 'color')).toEqual(['D♭13', 'D♭m13', 'D♭7']);
    for (const key of [C, Am, { tonic: 'F♯', mode: 'major' }, { tonic: 'E♭', mode: 'minor' }] as Key[])
      for (let pitch = 0; pitch < 12; pitch++)
        for (const type of CHORD_TYPES) {
          const own = spelledIn(key, chordOn(pitch, type));
          const there = own.notes.map(pitchOf);
          for (const s of swapsFor(key, own)) {
            const where = `${symbolOf(s.chord)} for ${symbolOf(own)} in ${keyName(key)}`;
            if (s.closeness === 'shares') expect(s.chord.notes.filter((n) => there.includes(pitchOf(n))).length * 2, where).toBeGreaterThan(own.notes.length);
            // what gives way is in the chord that was chosen
            for (const [, gone] of s.why.matchAll(/ in place of ([A-G][♭♯𝄪]*)/gu)) if (s.closeness === 'color') expect(own.notes, `${where}: ${s.why}`).toContain(gone);
          }
        }
  });
  it('names each one by the job it does', () => {
    const roman = (key: Key, from: string, to: string) => swapsFor(key, c(from)).find((s) => symbolOf(s.chord) === to)?.roman;
    expect(roman(C, 'E7', 'B♭7')).toBe('subV7/vi');
    expect(roman(C, 'G7', 'B♭7')).toBe('♭VII7');
    expect(roman(C, 'D7', 'D')).toBe('V/V');
    expect(roman(C, 'D7', 'D9')).toBe('V9/V');
    expect(roman(C, 'E', 'E7sus4')).toBe('V7sus4/vi');
    expect(roman(Am, 'D7', 'D7sus4')).toBe('IV7sus4');
    expect(roman(C, 'D♭7', 'D♭9')).toBe('subV9');
    expect(roman(C, 'D♭7', 'D♭')).toBe('♭II');
    expect(roman(Am, 'Bm7♭5', 'G♯dim7')).toBe('vii°7');
    expect(swapsFor(Am, c('Bm7♭5')).map((s) => symbolOf(s.chord))).not.toContain('Bdim7');
  });
  it('gives true reasons, and never the chord itself', () => {
    for (const key of ALL)
      for (const group of ['main', 'seventh', 'raised', 'blues', 'leads', 'borrowed', 'further'] as const)
        for (const e of entriesIn(key.mode, group)) {
          const own = entryChord(key, e);
          for (const s of swapsFor(key, own)) {
            const where = `${symbolOf(s.chord)} for ${symbolOf(own)} in ${keyName(key)}`;
            expect(symbolOf(s.chord), where).not.toBe(symbolOf(own));
            expect(s.chord.root, where).toMatch(/^[A-G][♭♯𝄪]?$/u);
            expect(s.why, where).toMatch(/^[A-Z][^]*\.$/);
            check(s.why, s.chord, chord(key.tonic, key.mode === 'major' ? 'maj' : 'm'), where);
            if (s.closeness === 'color') expect(pitchOf(s.chord.root), where).toBe(pitchOf(own.root));
            if (s.closeness === 'shares') expect(s.chord.notes.filter((n) => own.notes.map(pitchOf).includes(pitchOf(n))).length, where).toBeGreaterThanOrEqual(own.notes.length > 3 ? 3 : 2);
          }
        }
  });
  it('has an answer for any chord, also in the keys with the most signs', () => {
    for (const key of ALL.filter((k) => [0, 7].includes(Math.abs(sharpsOf(k)))))
      for (let pitch = 0; pitch < 12; pitch++)
        for (const type of CHORD_TYPES) {
          const own = spelledIn(key, chordOn(pitch, type));
          expect(own.type).toBe(type);
          for (const s of swapsFor(key, own)) check(s.why, s.chord, chord(key.tonic, key.mode === 'major' ? 'maj' : 'm'), `${symbolOf(s.chord)} for ${symbolOf(own)} in ${keyName(key)}`);
        }
  });
  it('says what changes between two chords on one root', () => {
    expect(difference(c('C'), c('Cmaj7'))).toBe('Adds B.');
    expect(difference(c('C'), c('Csus4'))).toBe('F in place of E.');
    expect(difference(c('G7'), c('G'))).toBe('The same without F.');
    expect(difference(c('G'), c('G7sus4'))).toBe('C in place of B, and F added.');
    expect(difference(c('G9sus4'), c('G'))).toBe('B in place of C, and no F or A.');
  });
  it('spells a chord the way the key does', () => {
    const E: Key = { tonic: 'E', mode: 'major' };
    expect(['A♭m', 'D♭m', 'G♭'].map((s) => symbolOf(spelledIn(E, c(s))))).toEqual(['G♯m', 'C♯m', 'F♯']);
    expect(['D♯', 'G♯', 'A♯'].map((s) => symbolOf(spelledIn(C, c(s))))).toEqual(['E♭', 'A♭', 'B♭']);
    expect(symbolOf(spelledIn(relativeOf(C), c('A♭dim')))).toBe('G♯dim');
    // the everyday name for a chord that the key doesn't have
    expect(['B', 'Bm', 'E'].map((s) => symbolOf(spelledIn({ tonic: 'F', mode: 'major' }, c(s))))).toEqual(['B', 'Bm', 'E']);
    expect(symbolOf(spelledIn(E, c('Fm')))).toBe('Fm');
    // the name that a note has for one kind of chord is not always right for another
    expect(['E♭', 'E♭7', 'E♭dim7', 'E♭maj7'].map((s) => symbolOf(spelledIn(Am, c(s))))).toEqual(['E♭', 'E♭7', 'D♯dim7', 'E♭maj7']);
    expect(symbolOf(spelledIn({ tonic: 'E♭', mode: 'major' }, c('F♯m')))).toBe('F♯m');
    expect(symbolOf(spelledIn({ tonic: 'G♯', mode: 'minor' }, c('B♭')))).toBe('A♯');
    expect(['G', 'Gdim'].map((s) => symbolOf(spelledIn({ tonic: 'G♯', mode: 'minor' }, c(s))))).toEqual(['G', 'F𝄪dim']);
  });
  it('names a chord without a third like the major chord on that note', () => {
    const in_ = (tonic: string, symbol: string) => symbolOf(spelledIn({ tonic, mode: 'major' }, c(symbol)));
    expect([in_('E', 'G5'), in_('A', 'C5'), in_('G', 'B♭5'), in_('D', 'Fsus4'), in_('C', 'A♭5')]).toEqual(['G5', 'C5', 'B♭5', 'Fsus4', 'A♭5']);
    for (const key of ALL)
      for (let pitch = 0; pitch < 12; pitch++)
        for (const type of CHORD_TYPES.filter((t) => !t.formula.includes('3') && !t.formula.includes('♭3'))) {
          const named = spelledIn(key, chordOn(pitch, type));
          const like = ['maj', '7'].map((id) => spelledIn(key, chordOn(pitch, id)).root);
          expect(like, `${symbolOf(named)} in ${keyName(key)}`).toContain(named.root);
          // double signs only where neither name does without
          if (named.notes.some((n) => /𝄪|♭♭/u.test(n))) for (const root of like) expect(chordOn(pitch, type).root === root && root !== named.root, `${symbolOf(named)} in ${keyName(key)}`).toBe(false);
        }
    expect([in_('E♭', 'Bsus4'), in_('E♭', 'B7sus4'), in_('E♭', 'Esus4'), in_('A♭', 'E7sus4')]).toEqual(['C♭sus4', 'B7sus4', 'Esus4', 'E7sus4']);
  });
});

describe('any chord in a key', () => {
  const read = (key: Key, symbol: string) => {
    const { roman, why } = readIn(key, c(symbol));
    return `${roman}: ${why}`;
  };
  it('says what it is, also if it is not on the list', () => {
    expect(read(C, 'G')).toBe('V: The dominant. Its B is a half step below C and pulls home.');
    expect(read(C, 'C5')).toBe('I5: Every note is in C major. Works like C major.');
    expect(read(C, 'D5')).toBe('ii5: Every note is in C major. Works like Dm.');
    expect(read(C, 'D')).toBe('V/V: The dominant of G. Its F♯ rises to G.');
    expect(read(C, 'D9')).toBe('V9/V: D7 with E added. The dominant of G. Its F♯ rises to G and its C falls to B.');
    expect(read(C, 'Fsus4')).toBe('IVsus4: B♭ is not in C major.');
    expect(read(C, 'F♯m')).toBe(': F♯ and C♯ are not in C major.');
    expect(read(C, 'G7♯5')).toBe('V+7: D♯ is not in C major. Works like G7.');
    expect(read(C, 'Fm7')).toBe('iv7: Fm with E♭ added. From C minor. Its A♭ falls to G.');
    expect(read(Am, 'G♯m7♭5')).toMatch(/^viiø7: G♯dim with F♯ added/);
    expect(read(Am, 'Am9')).toMatch(/^i9: /);
    expect(read(Am, 'E5')).toBe('V5: Every note is in A minor. Works like E major.');
    expect(read(Am, 'Fm')).toBe(': A♭ is not in A minor.');
  });
  it('says of a richer chord only what is true of it, too', () => {
    // C minor has no A, E or D♭
    expect(read(C, 'B♭maj7')).toBe('♭VIImaj7: B♭ with A added. Works like B♭ major.');
    expect(read(C, 'Gm6')).toBe('v(add6): Gm with E added. Works like Gm.');
    expect(read(C, 'Fm(maj7)')).toBe('iv(maj7): Fm with E added. Works like Fm.');
    expect(read(C, 'A♭maj9')).toBe('♭VImaj9: A♭ with G and B♭ added. From C minor. Shares C and G with home.');
    expect(read(C, 'B♭9')).toBe('♭VII9: B♭7 with C added. The backdoor dominant. Shares D and F with G7, but steps up to C.');
    expect(read(Am, 'E9')).toBe('V9: E7 with F♯ added. The dominant of Am. Its G♯ rises to A and its D falls to C.');
    expect(read(Am, 'D9')).toBe('IV9: D7 with E added. From A Dorian: F♯ in place of F.');
    for (const key of ALL.filter((k) => k.mode === 'major')) {
      const minor = keyNotes(parallelOf(key)).map(pitchOf);
      for (let pitch = 0; pitch < 12; pitch++)
        for (const type of CHORD_TYPES) {
          const own = spelledIn(key, chordOn(pitch, type));
          const { why } = readIn(key, own);
          // the key's own V7♭9 takes one note from there
          if (/From \S+ minor\./.test(why)) for (const n of own.notes) expect(minor, `${symbolOf(own)} in ${keyName(key)}: ${why}`).toContain(pitchOf(n));
        }
    }
  });
  it('is true for every kind of chord on every note, in every key', () => {
    for (const key of ALL) {
      const scale = keyNotes(key).map(pitchOf);
      const home = chord(key.tonic, key.mode === 'major' ? 'maj' : 'm');
      for (let pitch = 0; pitch < 12; pitch++)
        for (const type of CHORD_TYPES) {
          const own = spelledIn(key, chordOn(pitch, type));
          const { why, entry } = readIn(key, own);
          const where = `${symbolOf(own)} in ${keyName(key)}`;
          expect(why, where).toMatch(/^[A-Z][^]*\.$/);
          const outside = own.notes.filter((n) => !scale.includes(pitchOf(n)));
          if (why.startsWith(`Every note is in ${keyName(key)}.`)) expect(outside, where).toEqual([]);
          const named = / (?:is|are) not in /.exec(why);
          if (named) expect(why.slice(0, named.index).split(/, | and /), where).toEqual(outside);
          if (entry) expect(pitchOf(entryChord(key, entry).root), where).toBe(pitchOf(own.root));
          if (!why.includes(' with ')) check(why, own, home, where);
        }
    }
  });
  it('offers the triad that a key has on each note', () => {
    const all = (key: Key) => Array.from({ length: 12 }, (_, p) => symbolOf(usualOn(key, (pitchOf(key.tonic) + p) % 12))).join(' ');
    expect(all(C)).toBe('C D♭ Dm E♭ Em F F♯ G A♭ Am B♭ Bdim');
    expect(all(Am)).toBe('Am B♭ Bdim C C♯ Dm E♭ E F F♯ G G♯dim');
  });
});

describe('the shape that a chord starts with', () => {
  const start = (symbol: string, choices: Record<string, string> = {}) => {
    const kept = { get: (name: string, other: unknown) => choices[name] ?? other } as unknown as Parameters<typeof startingShape>[0];
    const shapes = shapesFor(c(symbol));
    return shapes[startingShape(kept, c(symbol))].frets.map((f) => f ?? 'x').join(' ');
  };
  it('is a barre chord that moves, near the nut', () => {
    expect(start('C')).toBe('x 3 5 5 5 3');
    expect(start('E')).toBe('x 7 9 9 9 7');
    expect(start('Am')).toBe('5 7 7 5 5 5');
    expect(start('B♭7')).toBe('x 1 3 1 3 1');
  });
  it('has no open strings for any chord', () => {
    for (const type of CHORD_TYPES) for (let p = 0; p < 12; p++) expect(start(symbolOf(chordOn(p, type))), type.id).not.toMatch(/\b0\b/);
  });
  it('is the favorite if there is one', () => {
    const favorite = shapesFor(c('C'))[7];
    expect(start('C', { 'shape.maj': favorite.id })).toBe(favorite.frets.map((f) => f ?? 'x').join(' '));
  });
});
