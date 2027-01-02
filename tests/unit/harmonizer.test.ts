import { describe, expect, it } from 'vitest';
import { PROGRESSIONS } from '../../src/data/progressions';
import { chordsFromHash, chordsHash, MOST_CHORDS } from '../../src/lib/harmonizer/address';
import { homesOf } from '../../src/lib/harmonizer/homes';
import { namesIn } from '../../src/lib/harmonizer/names';
import { completes } from '../../src/lib/harmonizer/patterns';
import { chordsIn, EMPTY, pitchesOf, sameChords, songFrom, songOf, written, type Song, type Spot } from '../../src/lib/harmonizer/song';
import { canPlay, farFrom, startingWay, waysOf } from '../../src/lib/harmonizer/ways';
import { chord, CHORD_TYPES, chordOn, over, symbolOf, type Chord } from '../../src/lib/harmony/chords';
import { keyNotes, type Key } from '../../src/lib/harmony/keys';
import { pitchOf } from '../../src/lib/harmony/notes';
import type { Frets } from '../../src/lib/harmony/shapes';
import { jamOf, tilesOf } from '../../src/lib/jam/jam';

/** "Dm7" or "C/E" as a chord. */
const c = (symbol: string): Chord => {
  const [, root, kind, bass] = /^([A-G][♭♯]?)(.*?)(?:\/([A-G][♭♯]?))?$/.exec(symbol)!;
  const plain = chord(root, CHORD_TYPES.find((t) => t.symbol === kind)!);
  return bass ? over(plain, pitchOf(bass)) : plain;
};
const all = (text: string): Chord[] => text.split(' ').filter(Boolean).map(c);
const names = (keys: readonly Key[]) => keys.map((k) => k.tonic + (k.mode === 'minor' ? 'm' : '')).join(' ');
const symbols = (song: Song | null) => song && chordsIn(song.places).map(symbolOf).join(' ');
const homes = (chords: readonly Chord[]): Key[] => homesOf(chords.map((chord) => ({ chord, tune: [] })));
const fretsOf = (song: Song) => song.places.map((p) => p.way?.shape.frets.map((f) => f ?? 'x').join('.'));

describe('where home could be', () => {
  // worked out by hand from the chords of each key
  it.each([
    ['C Gm', 'F Dm C Gm'],
    ['C Gm F', 'F Dm C'],
    ['C F G7', 'C'],
    ['G D Em C', 'G'],
    ['Am F C G', 'Am C'],
    ['Am G F E', 'Am'],
    ['Em', 'Em'],
    ['Am E7 Am', 'Am'],
    ['A7 D7 E7', 'A'],
    ['Dm7 G7 Cmaj7', 'C'],
    // a flat 7 on the home chord or on the 4
    ['C C7 F C G C', 'C'],
    ['C C7 F Fm C', 'C F Fm'],
    ['C E7 Am C7 F G C', 'C Am'],
    ['G C7 G D', 'G'],
    // a raised 6 or 7 in the home chord of a minor key
    ['Am Am(maj7) Am7 Am6', 'Am'],
    ['Am6', 'Am'],
    ['Am7 D9 Am7 D9', 'G Em Am'],
  ])('%s: %s', (chords, wanted) => expect(names(homes(all(chords)))).toBe(wanted));
  it('names the home of every progression on the Chord Progressions page', () => {
    for (const p of PROGRESSIONS) {
      const jam = jamOf(p);
      const key: Key = { tonic: jam.mode === 'minor' ? 'A' : 'C', mode: jam.mode };
      const chords = tilesOf(key, jam).flatMap((t) => t.chord ?? []);
      expect(names(homes(chords)).split(' '), p.id).toContain(names([key]));
    }
  });
  it('is the same for the same chords in another key', () => {
    for (const song of ['C Gm', 'C Gm F', 'Am F C G', 'A7 D7 E7', 'F♯m D A E'])
      for (let by = 1; by < 12; by++) {
        const moved = all(song).map((one) => chordOn((pitchOf(one.root) + by) % 12, one.type));
        const away = (k: Key, up: number) => `${(pitchOf(k.tonic) - up + 12) % 12} ${k.mode}`;
        expect(homes(moved).map((k) => away(k, by)), `${song} up ${by}`).toEqual(homes(all(song)).map((k) => away(k, 0)));
      }
  });
  it('takes the tune into account, and says nothing if there is too little', () => {
    const over = (chords: string, ...tune: number[]) => names(homesOf([...all(chords).map((chord) => ({ chord, tune: [] })), { chord: null, tune }]));
    expect(over('')).toBe('');
    expect(over('', 0, 9)).toBe('');
    expect(over('C Gm', 10)).not.toBe('C');
    expect(names(homesOf([{ chord: null, tune: [0, 2, 4, 5, 7, 9, 11] }]))).toBe('C Dm Am'); // D minor with a raised 6
  });
});

describe('the names of chords', () => {
  const inSong = (text: string) => namesIn(homes(all(text))[0], all(text)).map((one) => symbolOf(one!)).join(' ');
  it('stay as they came where two keys would do', () => {
    for (const text of ['E♭m', 'D♯m', 'Ddim7', 'Gdim7', 'Fm7♭5', 'Fm7♭5 B♭7 E♭m', 'D♭7', 'G♭ D♭7', 'F♯ C♯7', 'D♭ A♭7', 'C♯m G♯7']) expect(inSong(text), text).toBe(text);
  });
  it('follow the chord that they pull to', () => {
    expect(['F G♭7 Bm', 'C D♭7 F♯m', 'Am A♭7 C♯m', 'G7 G♭7 B7', 'C D♭dim7 Dm'].map(inSong)).toEqual(['F F♯7 Bm', 'C C♯7 F♯m', 'Am G♯7 C♯m', 'G7 F♯7 B7', 'C C♯dim7 Dm']);
  });
  it('are easy to read', () => {
    for (const type of CHORD_TYPES)
      for (let p = 0; p < 12; p++) {
        const one = chordOn(p, type);
        for (const with_ of ['C', 'F♯m', 'E♭', 'G♯m', 'C♯m']) {
          const song = [c(with_), one];
          const [key] = homes(song);
          for (const { root } of namesIn(key, song) as Chord[]) if (/𝄪|♭♭|[EB]♯|[CF]♭/u.test(root)) expect(keyNotes(key), `${with_} ${symbolOf(one)}`).toContain(root);
        }
      }
  });
});

describe('well-known progressions', () => {
  const G: Key = { tonic: 'G', mode: 'major' };
  const after = (key: Key, chords: string, next: string, blues = false) => completes(key, all(chords), blues)(c(next));
  it('are named once a chord completes them', () => {
    expect(after(G, 'G D Em', 'C')).toBe('Completes I–V–vi–IV.');
    expect(after(G, 'G D Em', 'Cmaj7')).toBe('Completes I–V–vi–IV.');
    expect(after(G, 'Am D', 'G')).toBe('Completes ii–V–I.');
    expect(after({ tonic: 'A', mode: 'minor' }, 'Am G F', 'E')).toBe('Completes the Andalusian cadence.');
  });
  it('are not named for anything else', () => {
    expect(after(G, 'G D Em', 'Am')).toBe('');
    expect(after(G, 'G', 'D')).toBe('');
    expect(after(G, 'G D Em', 'Cm')).toBe('');
  });
});

describe('the ways to play a chord', () => {
  const OPEN = [4, 9, 2, 7, 11, 4];
  const sounds = (frets: Frets) => frets.flatMap((f, s) => (f == null ? [] : [(OPEN[s] + f) % 12]));
  it('sound that chord, with the right note at the bottom, from low to high on the neck', () => {
    for (const type of CHORD_TYPES)
      for (let p = 0; p < 12; p++) {
        const one = chordOn(p, type);
        const { turns } = waysOf(one, null);
        expect(turns[0]?.chord.bass, symbolOf(one)).toBeUndefined();
        expect(turns[0].says).toBe('root position');
        for (const { chord: turned, ways } of turns) {
          const own = new Set(one.notes.map(pitchOf));
          for (const { shape } of ways) {
            const heard = sounds(shape.frets);
            expect(heard[0], `${symbolOf(turned)} ${shape.frets}`).toBe(pitchOf(turned.bass?.note ?? turned.root));
            expect(heard.filter((n) => !own.has(n)), `${symbolOf(turned)} ${shape.frets}`).toEqual([]);
          }
          const places = ways.map(({ shape: { frets } }) => {
            const low = Math.min(...frets.filter((f): f is number => !!f));
            return low === Infinity || (frets.includes(0) && low < 4) ? 0 : low;
          });
          expect(places, symbolOf(turned)).toEqual([...places].sort((a, b) => a - b));
        }
      }
  });
  it('have a note from outside the chord only at the bottom, and only if someone asks for it', () => {
    for (const type of ['maj', 'm7', '7', 'sus4'])
      for (let p = 0; p < 12; p++)
        for (let b = 0; b < 12; b++) {
          const one = over(chordOn(p, type), b);
          const isOwn = one.notes.some((n) => pitchOf(n) === b);
          const { turns } = waysOf(one, null);
          expect(turns.some((t) => t.isOther), symbolOf(one)).toBe(!isOwn && canPlay(one));
          for (const { shape } of turns.filter((t) => t.isOther).flatMap((t) => t.ways)) expect(sounds(shape.frets)[0]).toBe(b);
        }
  });
  it('are called root position and inversions', () => {
    expect(waysOf(c('A7'), null).turns.map((t) => `${symbolOf(t.chord)} ${t.says}`)).toEqual(['A7 root position', 'A7/C♯ 1st inversion, C♯ at the bottom', 'A7/E 2nd inversion, E at the bottom', 'A7/G 3rd inversion, G at the bottom']);
    expect(waysOf(c('A7/D'), null).turns[4]).toMatchObject({ says: 'D at the bottom', isOther: true });
  });
  it('start where the hand is already', () => {
    const before = startingWay(c('Gm'), null).shape.frets;
    for (const type of CHORD_TYPES)
      for (let p = 0; p < 12; p++) {
        const one = chordOn(p, type);
        const { turns, nearest } = waysOf(one, before);
        const far = (frets: Frets) => farFrom(before, frets);
        const mine = startingWay(one, before);
        expect(mine.chord.bass).toBeUndefined();
        expect(far(mine.shape.frets)).toBeCloseTo(Math.min(...turns[0].ways.map((w) => far(w.shape.frets))), 9);
        expect(far(nearest!.shape.frets)).toBeCloseTo(Math.min(...turns.flatMap((t) => t.ways).map((w) => far(w.shape.frets))), 9);
      }
  });
});

describe('chords in an address', () => {
  it('come back from it', () => {
    for (const hash of ['#chords=A-m.F-maj.Bb-7', '#chords=C-maj7.G-7&key=C-major', '#chords=D-maj-Fs.Fss-dim7.Gs-m&key=Gs-minor']) expect(chordsHash(chordsFromHash(hash)!)).toBe(hash);
    expect(chordsFromHash('#chords=D-maj-Fs')!.chords.map(symbolOf)).toEqual(['D/F♯']);
    expect(chordsFromHash('#chords=C-maj&key=Hb-major')).toEqual({ chords: [c('C')], key: null });
    expect(chordsFromHash(`#chords=${Array(MOST_CHORDS + 9).fill('C-maj').join('.')}`)!.chords).toHaveLength(MOST_CHORDS);
  });
  it('are refused if one of them is none', () => {
    for (const bad of ['', '#', '#chords=', '#chords=.', '#chords=C', '#chords=C-nope', '#chords=C-maj-H', '#chord=C-maj', '#chords=C-maj&key', '#chords=<b>', '#key=C-major', '#key=C-major&chords=C-maj']) expect(chordsFromHash(bad), bad).toBeNull();
  });
});

describe('a song for the next visit', () => {
  const spots: Spot[] = [[5, 8], [5, 10], [0, 0], [3, 12]];
  it('comes back with its shapes, its tune and the place that was open', () => {
    const { places } = songOf(all('C Gm F♯m7♭5/E'));
    const way = waysOf(c('A7'), null).turns[2].ways[1];
    const song: Song = { places: [...places, { way, notes: spots }, { way: null, notes: spots.slice(1) }, EMPTY], open: 5 };
    const back = songFrom(written(song))!;
    expect(written(back)).toBe(written(song));
    expect([symbols(back), back.open, back.places.length]).toEqual(['C Gm F♯m7♭5/E A7/E', 5, 6]);
    expect(fretsOf(back)).toEqual(fretsOf(song));
    expect(back.places.map((p) => p.notes)).toEqual([[], [], [], spots, spots.slice(1), []]);
    expect(pitchesOf(back.places[3])).toEqual([0, 2, 4, 7]);
  });
  it('comes back in every shape that the page offers', () => {
    for (const type of CHORD_TYPES)
      for (const p of [0, 1, 6, 10])
        for (const way of waysOf(chordOn(p, type), null).turns.flatMap((t) => t.ways)) {
          const song: Song = { places: [{ way, notes: [] }], open: 0 };
          expect([fretsOf(songFrom(written(song))!), symbols(songFrom(written(song)))]).toEqual([fretsOf(song), symbols(song)]);
        }
  });
  it('comes back from before there were shapes and tunes', () => {
    expect([symbols(songFrom('#chords=C-maj.G-m')), songFrom('#chords=C-maj.G-m')!.open]).toEqual(['C Gm', 1]);
    expect(symbols(songFrom('#key=D-major&chords=C-maj.G-m'))).toBe('C Gm');
    expect(songFrom('#key=D-major')).toBeNull();
  });
  it('is refused if it makes no sense', () => {
    for (const bad of ['', '0/', '1/C-maj:x32010:', '0/C-nope:x32010:', '0/C-maj:x32010:9z', '0/::5d', `0/::${'58'.repeat(9)}`, 'x/::', '<b>']) expect(songFrom(bad), bad).toBeNull();
    expect(fretsOf(songFrom('0/C-maj:999999:')!)).toEqual(fretsOf(songOf(all('C')))); // a shape that isn't there any more
  });
  it('fits in the account even if it is very long', () => {
    const way = waysOf(c('C♯7♯5♯9'), null).turns[1].ways[0];
    const eight = Array.from({ length: 8 }, (_, f): Spot => [5, f]);
    expect(written({ places: Array(MOST_CHORDS).fill({ way, notes: eight }), open: 63 }).length).toBeLessThan(2700);
  });
  it('knows the same chords under other names', () => {
    expect(sameChords(all('C♯m7 A/C♯'), all('D♭m7 A/D♭'))).toBe(true);
    for (const other of ['C♯m7', 'C♯m7 A', 'C♯m A/C♯', 'A/C♯ C♯m7']) expect(sameChords(all('C♯m7 A/C♯'), all(other)), other).toBe(false);
  });
});
