import { describe, expect, it } from 'vitest';
import { chordsOn, ringOf, spokeOf } from '../../src/lib/circle/chords';
import { drawCircle, drawSignature, pitchAt, placeOf } from '../../src/lib/circle/draw';
import { chordOn, symbolOf } from '../../src/lib/harmony/chords';
import { guessKeys } from '../../src/lib/harmony/guess-key';
import { keyFromHash, keyHash, keyName, keyNotes, keysOn, parallelOf, relativeOf, sharpsOf, type Key } from '../../src/lib/harmony/keys';
import { pitchOf } from '../../src/lib/harmony/notes';
import { entryChord } from '../../src/lib/harmony/palette';
import { chordsHash, keptHash, stateOf } from '../../src/lib/harmonizer/state';
import { chordFromHash } from '../../src/lib/harmony/links';

// Written out by hand, so that the code is checked against something it didn't compute.

/** Major key, its relative minor and its signature: sharps count up, flats down. */
const CIRCLE = 'C Am 0, G Em 1, D Bm 2, A F♯m 3, E C♯m 4, B G♯m 5, F♯ D♯m 6, C♯ A♯m 7, F Dm -1, B♭ Gm -2, E♭ Cm -3, A♭ Fm -4, D♭ B♭m -5, G♭ E♭m -6, C♭ A♭m -7';
const key = (name: string): Key => (name.endsWith('m') ? { tonic: name.slice(0, -1), mode: 'minor' } : { tonic: name, mode: 'major' });
const ALL: Key[] = CIRCLE.split(', ').flatMap((line) => line.split(' ').slice(0, 2).map(key));
/** "Am F C7" as chords. */
const read = (text: string) => text.split(' ').map((s) => {
  const [, letter, sign, kind] = /^([A-G])([♭♯]?)(.*)$/.exec(s)!;
  return chordFromHash(`#chord=${letter}${{ '♭': 'b', '♯': 's' }[sign] ?? ''}-${{ '': 'maj', '7♭5': '7b5', 'm7♭5': 'm7b5' }[kind] ?? kind}`)!;
});

describe('keys', () => {
  it('knows every signature, relative and parallel key', () => {
    for (const line of CIRCLE.split(', ')) {
      const [major, minor, sharps] = line.split(' ');
      expect(sharpsOf(key(major)), major).toBe(Number(sharps));
      expect(sharpsOf(key(minor)), minor).toBe(Number(sharps));
      expect(relativeOf(key(major))).toEqual(key(minor));
      expect(relativeOf(key(minor))).toEqual(key(major));
      expect(new Set(keyNotes(key(major)))).toEqual(new Set(keyNotes(key(minor))));
    }
    expect(['C', 'A', 'E♭', 'F♯', 'D♭', 'A♯m', 'Am', 'G♯m', 'E♭m'].map((k) => keyName(parallelOf(key(k))))).toEqual(['C minor', 'A minor', 'E♭ minor', 'F♯ minor', 'C♯ minor', 'B♭ major', 'A major', 'A♭ major', 'E♭ major']);
  });

  it('writes a key the simplest way first', () => {
    expect([1, 6, 8, 10, 11].map((p) => keysOn(p, 'major').map((k) => k.tonic))).toEqual([['D♭', 'C♯'], ['F♯', 'G♭'], ['A♭'], ['B♭'], ['B', 'C♭']]);
    expect([3, 8, 10, 1].map((p) => keysOn(p, 'minor').map((k) => k.tonic))).toEqual([['D♯', 'E♭'], ['G♯', 'A♭'], ['B♭', 'A♯'], ['C♯']]);
  });

  it('comes back from an address', () => {
    for (const k of ALL) expect(keyFromHash(keyHash(k))).toEqual(k);
    for (const bad of ['', '#key=H-major', '#key=C', '#key=Gs-major', '#key=C-dorian', '#key=C-major&x']) expect(keyFromHash(bad), bad).toBeNull();
  });

  it('keeps the chords too, on show or not', () => {
    for (const hash of ['#chords=', '#chords=A-m.F-maj.Bb-7', '#chords=C-maj7.G-7&key=C-major', '#chords=Fss-dim7.Gs-m&key=Gs-minor']) {
      const s = stateOf(hash)!;
      expect(s.view).toBe('chords');
      expect(chordsHash(s.picked!)).toBe(hash);
    }
    for (const hash of ['#key=Fs-minor', '#key=C-major&chords=A-m.F-maj', '#key=C-major&chords=A-m.F-maj&key=A-minor']) {
      const s = stateOf(hash)!;
      expect(s.view).toBe('key');
      expect(keptHash(s.key!, s.picked ?? { chords: [], key: null })).toBe(hash);
    }
    for (const bad of ['', '#', '#chords=C', '#chords=C-nope', '#chords=C-maj-G', '#chord=C-maj', '#chords=C-maj&key', '#chords=<b>', '#key=C-major&chords=X', '#key=H-major&chords=C-maj', '#key=C-major&nope']) expect(stateOf(bad), bad).toBeNull();
    expect(stateOf('#chords=C-maj&key=Hb-major')).toEqual({ view: 'chords', key: null, picked: { chords: read('C'), key: null } });
    expect(stateOf(`#chords=${Array(20).fill('C-maj').join('.')}`)!.picked!.chords).toHaveLength(8);
  });
});

describe('the circle', () => {
  it('goes up by a fifth clockwise', () => {
    expect(Array.from({ length: 12 }, (_, i) => keysOn(pitchAt(i), 'major')[0].tonic).join(' ')).toBe('C G D A E B F♯ D♭ A♭ E♭ B♭ F');
    for (let p = 0; p < 12; p++) expect(pitchAt(placeOf(p))).toBe(p);
    const names = [...drawCircle().matchAll(/cf-name"[^>]*>([^<]+)</g)].map((m) => m[1]);
    expect(names.filter((_, i) => i % 3 === 1).join(' ')).toBe('Am Em Bm F♯m C♯m G♯m D♯m B♭m Fm Cm Gm Dm');
    expect(names.filter((_, i) => i % 3 === 2).join(' ')).toBe('B° F♯° C♯° G♯° D♯° A♯° E♯° C° G° D° A° E°');
  });

  it('puts the chords of a key where they belong', () => {
    const on = (k: Key) => chordsOn(k).map((e) => entryChord(k, e)).map((c) => `${symbolOf(c)}:${ringOf(c)}${spokeOf(c)}`).join(' ');
    expect(on(key('C'))).toBe('C:major0 Dm:minor11 Em:minor1 F:major11 G:major1 Am:minor0 Bdim:dim0 G7:major1');
    expect(on(key('Am'))).toBe('Am:minor0 Bdim:dim0 C:major0 Dm:minor11 Em:minor1 F:major11 G:major1 E:major4 E7:major4');
    // in every key the seven chords of the scale are on three spokes in a row, around the major key
    for (const k of ALL) {
      const middle = placeOf(pitchOf(k.mode === 'major' ? k.tonic : relativeOf(k).tonic));
      const steps = chordsOn(k).slice(0, 7).map((e) => (spokeOf(entryChord(k, e)) - middle + 12) % 12);
      expect(steps.sort((a, b) => a - b), keyName(k)).toEqual([0, 0, 0, 1, 1, 11, 11]);
    }
  });

  it('draws as many signs as the key has', () => {
    for (let n = -7; n <= 7; n++) expect(drawSignature(n).match(/translate/g)).toHaveLength(Math.abs(n) + 1); // and the clef
    expect(drawSignature(-1)).toContain('1 flat"');
    expect(drawSignature(3)).toContain('3 sharps"');
  });
});

describe('guessing the key', () => {
  const guess = (text: string, most = 1) => guessKeys(read(text)).slice(0, most).map(keyName);
  it.each([
    ['C F G', 'C major'], ['G D Em C', 'G major'], ['C Am F G', 'C major'], ['Dm7 G7 Cmaj7', 'C major'], ['Dm7 G7', 'C major'], ['Bdim C', 'C major'], ['A7 D7 E7', 'A major'],
    ['Am F C G', 'A minor'], ['Am Dm E7', 'A minor'], ['Em C D Bm', 'E minor'], ['E5 G5 A5', 'E minor'], ['F♯m D A E', 'F♯ minor'], ['B♭ E♭ F', 'B♭ major'], ['E A B7', 'E major'],
    ['Dm7 D♭7 Cmaj7', 'C major'], ['Gmaj7 Dmaj7', 'D major'],
  ])('reads %s as %s', (text, name) => expect(guess(text)).toEqual([name]));

  it('keeps the other reading close', () => {
    expect(guess('Am F C G', 2)).toContain('C major');
    expect(guess('C Am F G', 2)).toContain('A minor');
    expect(guessKeys([])).toEqual([]);
    expect(new Set(guessKeys(read('C')).map(keyName)).size).toBe(24);
    expect(guess('Fm7 B♭7 Cmaj7', 4)).toContain('C major'); // a major 7 chord rests
  });
  it('answers the same in every key, also when two keys fit as well', () => {
    for (const text of ['E5 G5 A5', 'C5 F5', 'Csus4 Fsus2', 'Bdim7', 'C F G', 'Am F C G', 'Dm7 D♭7 Cmaj7']) {
      const chords = read(text);
      const order = (up: number) => guessKeys(chords.map((c) => chordOn((pitchOf(c.root) + up) % 12, c.type))).map((k) => `${(pitchOf(k.tonic) - up + 12) % 12} ${k.mode}`);
      for (let up = 1; up < 12; up++) expect(order(up), `${text}, ${up} up`).toEqual(order(0));
    }
  });
});
