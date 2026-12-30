import { afterEach, describe, expect, it, test, vi } from 'vitest';
import { DECADES } from '../../src/data/progression-decades';
import { GENRES, PARTS, PROGRESSIONS, SONGS, type Genre, type Progression } from '../../src/data/progressions';
import { symbolOf } from '../../src/lib/harmony/chords';
import { bassIn, chordIn, homeName, KEYS } from '../../src/lib/progressions/keys';
import { lengthOf, Player, strumsOf, tempoFrom } from '../../src/lib/progressions/player';
import { barsOf, byId, changesOf, decadesOf, find, genresOf, partnersOf, PLACES, placesOf, readChords, swapsFor, usesFor } from '../../src/lib/progressions/related';
import { chordKey, readNumeral, romanName, type Numeral } from '../../src/lib/progressions/roman';
import { REACH, rootsOf } from '../../src/lib/progressions/roots';
import { BAR, sayStrip, spansOf, spokenNumeral, stripHtml, toneOf } from '../../src/lib/progressions/strip';
import { handAt, voicingsFor, writtenAs, type Position } from '../../src/lib/progressions/voicings';
import { noteAt, pitchOf } from '../../src/lib/harmony/notes';
import { SHAPE_FRETS } from '../../src/lib/harmony/shapes';
import { midiAt } from '../../src/lib/theory';

const get = (id: string): Progression => byId(id)!;
const ids = (all: { progression: Progression }[]) => all.map(({ progression }) => progression.id);
const spell = (id: string, home: number) => {
  const tonic = homeName(get(id), home);
  return changesOf(get(id)).map((c) => symbolOf(chordIn(tonic, c)) + (c.bass ? `/${bassIn(tonic, c)}` : '')).join(' ');
};

describe('numerals', () => {
  test.each([
    ['I', '1', 0, 'maj'], ['ii', '2', 2, 'm'], ['bVII', '♭7', 10, 'maj'], ['bII', '♭2', 1, 'maj'], ['iv7', '4', 5, 'm7'],
    ['V7', '5', 7, '7'], ['bVImaj7', '♭6', 8, 'maj7'], ['vi', '6', 9, 'm'],
  ])('%s is degree %s, %i half steps up, %s', (text, degree, semitones, quality) => {
    expect(readNumeral(text)).toMatchObject({ degree, semitones, quality });
  });

  it('reads the note in the bass', () => {
    expect(readNumeral('V/7')).toMatchObject({ semitones: 7, bass: '7', bassSemitones: 11 });
    expect(readNumeral('i/b7')).toMatchObject({ semitones: 0, bass: '♭7', bassSemitones: 10 });
  });

  it('refuses what it cannot name', () => {
    for (const text of ['H', 'VIII', 'iI', 'ivmaj7', '', 'I/9']) expect(() => readNumeral(text), text).toThrow();
  });
});

describe('the list', () => {
  it('has no id twice, and every id fits in an address and says what the loop is', () => {
    for (const { id } of PROGRESSIONS) expect(id).toMatch(/^[\w-]+$/);
    expect(new Set(PROGRESSIONS.map(({ id }) => id)).size).toBe(PROGRESSIONS.length);
    for (const progression of PROGRESSIONS.filter(({ blues, id }) => !blues && !/7|-bass/.test(id))) {
      expect(changesOf(progression).map((c) => romanName(c).replace('♭', 'b')), progression.id)
        .toEqual(progression.id.replace(/^(I-.*)-I$/, '$1').split('-'));
    }
  });

  it('uses every song, and knows its genres', () => {
    const used = new Set(PROGRESSIONS.flatMap(({ uses }) => uses.map(({ song }) => song)));
    expect(Object.keys(SONGS).filter((song) => !used.has(song))).toEqual([]);
    for (const song of Object.values(SONGS)) expect(song.genres.every((genre) => genre in GENRES), song.title).toBe(true);
    // Hip hop and reggae are not among the genres here, and no source gives one for this version of Walk Right In.
    expect(Object.values(SONGS).filter((song) => !song.genres.length).map(({ title }) => title)).toEqual(['Just a Friend', 'Lose Yourself', 'No Brainer', 'No Woman, No Cry', 'Red Red Wine', 'Walk Right In']);
  });

  it('names a part for every use, and never lists a part of a song twice for one progression', () => {
    for (const { id, uses } of PROGRESSIONS) {
      expect(uses.length, id).toBeGreaterThan(0);
      const seen = uses.flatMap(({ song, parts }) => parts.map((part) => `${song} ${part}`));
      expect(new Set(seen).size, id).toBe(seen.length);
      expect(uses.every(({ parts }) => parts.length && parts.every((part) => part in PARTS)), id).toBe(true);
    }
  });

  it('starts minor progressions from a minor home chord and major ones from a major one', () => {
    for (const progression of PROGRESSIONS) {
      const home = barsOf(progression).flat().filter((c) => c.semitones === 0);
      if (home.length) expect(home.some((c) => chordKey(c).endsWith('m')), progression.id).toBe(progression.mode === 'minor');
    }
  });
});

describe('badges', () => {
  it('need two songs', () => {
    for (const progression of PROGRESSIONS) {
      for (const genre of genresOf(progression)) {
        const songs = progression.uses.filter(({ song }) => SONGS[song].genres.includes(genre));
        expect(songs.length >= 2 || (genre === 'blues' && progression.blues), `${progression.id} ${genre}`).toBeTruthy();
      }
      for (const place of placesOf(progression)) {
        const songs = progression.uses.filter(({ parts }) => parts.includes(place) || (parts.includes('whole') && (progression.blues ? /verse/ : /verse|chorus/).test(place)));
        expect(songs.length, `${progression.id} ${place}`).toBeGreaterThanOrEqual(2);
      }
    }
  });
});

describe('decades', () => {
  it('belong to progressions in the list, follow one another, and are never more than two', () => {
    for (const [id, decades] of Object.entries(DECADES)) {
      expect(byId(id), id).toBeDefined();
      expect(decades.length === 1 || (decades.length === 2 && decades[1] - decades[0] === 10), id).toBe(true);
    }
  });

  it('are written as one badge, or none', () => {
    expect(decadesOf(get('i-bVII'))).toBe('1980s');
    expect(decadesOf(get('vi-IV-I-V'))).toBe('2000s–2010s');
    expect(decadesOf(get('I-IV-V'))).toBe('');
  });

  it('are the same for one loop heard in the major or in the relative minor key', () => {
    expect(DECADES['i-bVI-bIII-bVII']).toEqual(DECADES['vi-IV-I-V']);
  });

  it('can be searched for', () => {
    for (const words of ['1980s', '80s']) expect(ids(find({ words })), words).toEqual(Object.keys(DECADES).filter((id) => DECADES[id].includes(1980)));
  });
});

describe('the songs of a progression', () => {
  const first = (id: string, search: Parameters<typeof usesFor>[1]) => SONGS[usesFor(get(id), search)[0].song];

  it('start with the ones that were searched for', () => {
    expect(first('I-V-vi-IV', { words: 'someone like' }).title).toBe('Someone Like You');
    expect(first('I-V-vi-IV', { words: 'blink182' }).artist).toBe('Blink-182');
    expect(first('I-V-vi-IV', { genre: 'country' }).genres).toContain('country');
    const verses = usesFor(get('I-V-vi-IV'), { place: 'verse' }).map(({ parts }) => parts.some((part) => part === 'verse' || part === 'whole'));
    expect(verses).toContain(false);
    expect(verses).toEqual([...verses].sort((a, b) => Number(b) - Number(a)));
  });

  it('keep their order otherwise, and none gets lost', () => {
    for (const progression of PROGRESSIONS) {
      expect(usesFor(progression, { words: 'Am F C G' })).toEqual(progression.uses);
      expect(new Set(usesFor(progression, { words: 'the', genre: 'rock', place: 'chorus' }))).toEqual(new Set(progression.uses));
    }
  });
});

describe('try instead', () => {
  const pitches = (progression: Progression, shift = 0) => changesOf(progression).map((c) => chordKey({ ...c, semitones: (c.semitones + shift) % 12 }));

  it('works both ways', () => {
    for (const from of PROGRESSIONS) {
      for (const { to, why } of swapsFor(from, 99)) {
        const back = swapsFor(to, 99).find((swap) => swap.to === from);
        const [, now, before] = / instead of /.test(why) ? /^(\S+) instead of (\S+)$/.exec(why)! : [];
        if (now) expect(back?.why, `${from.id} and ${to.id}`).toBe(`${before} instead of ${now}`);
        if (why.startsWith('Same loop')) expect(back?.why).toMatch(/^Same loop/);
      }
    }
  });

  it('says what is true of the chords', () => {
    for (const from of PROGRESSIONS) {
      for (const { to, why, shift } of swapsFor(from, 99)) {
        const [a, b] = [pitches(from), pitches(to, shift)];
        if (why.startsWith('Same')) expect([...new Set(b)].sort(), `${from.id} ${to.id}`).toEqual([...new Set(a)].sort());
        else expect(b.filter((chord, i) => chord !== a[i]), `${from.id} ${to.id}`).toHaveLength(1);
      }
    }
  });

  it('names the same chords the same way in the relative key', () => {
    for (const { home } of KEYS) expect(spell('vi-IV-I-V', home)).toBe(spell('i-bVI-bIII-bVII', (home + 9) % 12));
  });

  it('knows the relative key', () => {
    expect(swapsFor(get('vi-IV-I-V')).find(({ to }) => to.id === 'i-bVI-bIII-bVII')).toMatchObject({ why: 'Same chords, with vi as home', shift: 9 });
    expect(swapsFor(get('i-bVI-bIII-bVII')).find(({ to }) => to.id === 'vi-IV-I-V')).toMatchObject({ why: 'Same chords, with ♭III as home', shift: 3 });
    expect(spell('vi-IV-I-V', 7)).toBe(spell('i-bVI-bIII-bVII', 7 + 9));
  });
});

describe('goes well with', () => {
  it('always rests on a song that plays both, and works both ways', () => {
    let links = 0;
    for (const progression of PROGRESSIONS) {
      for (const { to, song, mine, its, shift } of partnersOf(progression)) {
        expect(to).not.toBe(progression);
        const plays = (one: Progression, part: string) => one.uses.some((use) => use.song === song && !use.ownKey && use.parts.some((at) => at === part));
        expect(plays(progression, mine) && plays(to, its), `${song}: ${progression.id} and ${to.id}`).toBe(true);
        const back = partnersOf(to).find((other) => other.to === progression && other.song === song && other.mine === its && other.its === mine);
        expect((back!.shift + shift) % 12, `${song}: ${progression.id} and ${to.id}`).toBe(0);
        links++;
      }
    }
    expect(links).toBeGreaterThan(30);
  });

  it('says which part each one plays, in the right key', () => {
    expect(partnersOf(get('V-IV-I'))).toContainEqual({ to: get('vi-IV-V'), song: 'go-your-own-way', mine: 'verse', its: 'chorus', shift: 0 });
    expect(partnersOf(get('i-bVII-bVI'))).toContainEqual({ to: get('I-V-IV'), song: 'rockin-free-world', mine: 'verse', its: 'chorus', shift: 3 });
  });

  it('leaves out parts in another key', () => {
    const songs = PROGRESSIONS.flatMap(partnersOf).map(({ song }) => song);
    for (const song of ['hey-stoopid', 'southern-cross', 'day-in-the-life']) expect(songs).not.toContain(song);
  });
});

describe('finding', () => {
  it('finds something for every choice in every filter', () => {
    for (const sound of ['major', 'minor', 'blues'] as const) expect(find({ sound }), sound).not.toEqual([]);
    for (const genre of Object.keys(GENRES) as Genre[]) expect(find({ genre }), genre).not.toEqual([]);
    for (const place of PLACES) expect(find({ place }), place).not.toEqual([]);
  });

  it('finds a loop from its chords in any key', () => {
    expect(find({ words: 'Am F C G' })[0]).toMatchObject({ progression: { id: 'vi-IV-I-V' }, home: 0 });
    expect(find({ words: 'Am F C G' })[1]).toMatchObject({ progression: { id: 'i-bVI-bIII-bVII' }, home: 9 });
    expect(find({ words: 'g d em c' })[0]).toMatchObject({ progression: { id: 'I-V-vi-IV' }, home: 7 });
    expect(find({ words: 'D♭ - A♭ - B♭m - G♭' })[0]).toMatchObject({ progression: { id: 'I-V-vi-IV' }, home: 1 });
    expect(find({ words: 'G D Em C G D Em C' })[0].progression.id).toBe('I-V-vi-IV');
    expect(find({ words: 'Dm7 G7 Cmaj7' })[0]).toMatchObject({ progression: { id: 'ii-V-I' }, home: 0 });
    expect(find({ words: 'C G Am F C G' })[0]).toMatchObject({ progression: { id: 'I-V-vi-IV' }, home: 0 }); // a loop and a half
    expect(find({ words: 'AM F C G' })[0]).toMatchObject({ progression: { id: 'vi-IV-I-V' }, home: 0 });
    expect(readChords('CM7 Fm7')!.chords).toEqual([{ at: 0, minor: false }, { at: 5, minor: true }]);
    expect(find({ words: 'Csus4 — G → Am — Fadd9' })[0]).toMatchObject({ progression: { id: 'I-V-vi-IV' }, home: 0 });
  });

  it('finds a loop from numerals, where capitals matter, and from plain numbers', () => {
    expect(ids(find({ words: 'IV iv' }))).toEqual(expect.arrayContaining(['IV-iv-I', 'I-III-IV-iv']));
    expect(ids(find({ words: 'IV iv' }))).not.toContain('I-IV-V');
    for (const words of ['1 5 6 4', '1-5-6-4', '1564', 'I–V–vi–IV']) expect(ids(find({ words }))[0], words).toBe('I-V-vi-IV');
    expect(ids(find({ words: 'bVI bVII I' }))[0]).toBe('bVI-bVII-I');
  });

  it('finds songs and artists, whatever the accents and marks', () => {
    expect(ids(find({ words: 'with or without' }))).toContain('I-V-vi-IV');
    expect(ids(find({ words: "rockin' in the free" }))).toContain('i-bVII-bVI');
    expect(ids(find({ words: 'GREEN DAY' })).length).toBeGreaterThan(1);
    expect(ids(find({ words: '12 bar blues' }))).toEqual(['12-bar', '12-bar-quick']);
    for (const words of ['blink 182', 'blink-182', 'Blink182']) expect(ids(find({ words })), words).toEqual(['I-V-vi-IV', 'I-IV-V']);
    for (const words of ['AC/DC', 'acdc', 'ac dc']) expect(ids(find({ words })), words).toEqual(['I-bVII-IV']);
    expect(ids(find({ words: 'pink' }))).toEqual(ids(find({ words: 'P!nk' })));
    expect(ids(find({ words: 'pink' }))).toContain('I-iii-vi-IV');
    expect(ids(find({ words: 'Simon and Garfunkel' }))).toEqual(ids(find({ words: 'simon & garfunkel' })));
    expect(find({ words: 'no such song' })).toEqual([]);
  });

  it('takes one word for a song, not for a chord', () => {
    for (const word of ['A', 'Em', 'V', '4']) expect(readChords(word), word).toBeUndefined();
    expect(readChords('hey jude')).toBeUndefined();
  });

  it('filters by sound, genre and part', () => {
    expect(find({ sound: 'blues' }).every(({ progression }) => progression.blues)).toBe(true);
    expect(find({ sound: 'minor' }).every(({ progression }) => progression.mode === 'minor' && !progression.blues)).toBe(true);
    expect(find({ genre: 'metal', place: 'chorus' }).length).toBeGreaterThan(0);
    expect(find({}).length).toBe(PROGRESSIONS.length);
  });

  it('has something for every genre in the menu', () => {
    for (const genre of Object.keys(GENRES) as (keyof typeof GENRES)[]) expect(find({ genre }).length, genre).toBeGreaterThan(0);
  });
});

describe('the strip', () => {
  it('is as long as the progression, and no cell runs over a row', () => {
    for (const progression of PROGRESSIONS) {
      const spans = spansOf(progression);
      expect(lengthOf(spans), progression.id).toBe(progression.bars.length * BAR);
      for (const { start, units } of spans) {
        expect(units, progression.id).toBeGreaterThan(0);
        expect(Math.floor(start / (BAR * 4)), progression.id).toBe(Math.floor((start + units - 1) / (BAR * 4)));
      }
    }
  });

  it('keeps a held chord in one cell', () => {
    expect(spansOf(get('12-bar')).map(({ chord, units }) => `${chord.text} ${units / BAR}`))
      .toEqual(['I7 4', 'IV7 2', 'I7 2', 'V7 1', 'IV7 1', 'I7 2']);
  });

  it('marks home and what comes from outside the key', () => {
    const tones = (id: string) => changesOf(get(id)).map((c) => toneOf(c, get(id)));
    expect(tones('I-bVII-IV')).toEqual(['home', 'out', 'in']);
    expect(tones('i-bVII-bVI-V')).toEqual(['home', 'in', 'in', 'in']); // V belongs to harmonic minor
    expect(tones('i-IV')).toEqual(['home', 'out']);
    expect(tones('12-bar')).not.toContain('out');
  });

  it('can be read aloud', () => {
    expect(sayStrip(get('vi-IV-V'))).toBe('6 minor, 4, 5 for 2 bars');
    expect(spokenNumeral(readNumeral('bVII'))).toBe('flat 7');
    expect(spokenNumeral(readNumeral('V/7'))).toBe('5 over 7');
    expect(stripHtml(get('vi-IV-V'))).toContain('aria-hidden="true"');
    expect(stripHtml(get('vi-IV-V'), { press: spokenNumeral })).toContain('<span class="sr-only">6 minor</span>');
  });
});

describe('the player', () => {
  it('strums where chords change and on beats one and three', () => {
    for (const progression of PROGRESSIONS) {
      const spans = spansOf(progression);
      const strums = strumsOf(spans);
      expect(strums.map(({ at }) => at)).toEqual([...new Set(strums.map(({ at }) => at))].sort((a, b) => a - b));
      for (let half = 0; half < lengthOf(spans); half += BAR / 2) expect(strums.some(({ at }) => at === half), progression.id).toBe(true);
      for (const { at, span } of strums) {
        expect(at).toBeGreaterThanOrEqual(spans[span].start);
        expect(at).toBeLessThan(spans[span].start + spans[span].units);
      }
    }
  });
});

describe('shapes', () => {
  const PLACES: Position[] = ['low', 'middle', 'high'];
  const written = (id: string, home: string, position: Position = 'low') =>
    voicingsFor(get(id), home, position).map((v) => `${writtenAs(home, v)} ${v.shape.frets.map((f) => f ?? 'x').join('')}`);

  it('play exactly the notes of the chord, with the right one in the bass, in every key', () => {
    for (const progression of PROGRESSIONS) {
      for (const { home } of KEYS) {
        const tonic = homeName(progression, home);
        for (const position of PLACES) {
          for (const { numeral, shape } of voicingsFor(progression, tonic, position)) {
            const about = `${progression.id} in ${tonic}, ${position}: ${numeral.text}`;
            const played = shape.frets.flatMap((fret, string) => (fret == null ? [] : [midiAt(string, fret)]));
            const root = pitchOf(noteAt(tonic, numeral.degree));
            const above = { maj: [0, 4, 7], m: [0, 3, 7], '7': [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11] }[numeral.quality];
            const bass = numeral.bass ? pitchOf(noteAt(tonic, numeral.bass)) : root;
            const wanted = new Set([...above.map((n) => (root + n) % 12), bass]);
            expect(new Set(played.map((midi) => midi % 12)), about).toEqual(wanted);
            expect(Math.min(...played) % 12, about).toBe(bass);
            expect(Math.max(...shape.frets.map(Number)), about).toBeLessThanOrEqual(SHAPE_FRETS);
          }
        }
      }
    }
  });

  it('are the ones that everybody plays in the easy keys', () => {
    expect(written('I-V-vi-IV', 'C')).toEqual(['C x32010', 'G 320003', 'Am x02210', 'F 133211']);
    expect(written('I-V-vi-IV', 'G')).toEqual(['G 320003', 'D xx0232', 'Em 022000', 'C x32010']);
    expect(written('12-bar', 'E')).toEqual(['E7 020100', 'A7 x02020', 'B7 x21202']);
    expect(written('i-bVII-bVI-V', 'A')).toEqual(['Am x02210', 'G 320003', 'F 133211', 'E 022100']);
  });

  it('stay close together, near the place asked for', () => {
    for (const progression of PROGRESSIONS) {
      for (const { home } of KEYS) {
        const at = PLACES.map((position) => voicingsFor(progression, homeName(progression, home), position).map(({ shape }) => handAt(shape)));
        for (const hands of at) expect(Math.max(...hands) - Math.min(...hands), `${progression.id} ${home}: ${hands}`).toBeLessThanOrEqual(6);
        const middle = (hands: number[]) => hands.reduce((sum, fret) => sum + fret, 0) / hands.length;
        expect(middle(at[0]), progression.id).toBeLessThanOrEqual(middle(at[1]));
        expect(middle(at[1]), progression.id).toBeLessThanOrEqual(middle(at[2]));
      }
    }
  });

  it('start from a favorite shape when it is near', () => {
    const [c] = voicingsFor(get('I-IV'), 'C', 'low', () => 'maj:A1');
    expect(c.shape.frets.join()).toBe(',3,5,5,5,3');
  });
});

describe('playing', () => {
  it('only takes a tempo that the slider has', () => {
    expect([120, 7, 900, 101.5, 'fast', undefined, null].map(tempoFrom)).toEqual([120, 60, 200, 100, 100, 100, 100]);
  });

  afterEach(() => vi.useRealTimers());

  it('goes round in time, follows the tempo, and stops', () => {
    vi.useFakeTimers();
    const heard: string[] = [];
    const lit: (number | null)[] = [];
    const player = new Player((span) => void heard.push(`${span} at ${Math.round(performance.now() - begin)}`), (span) => lit.push(span), 120);
    const begin = performance.now();
    player.start(spansOf(get('vi-IV-V'))); // a bar each of vi and IV, two bars of V; a bar lasts two seconds
    vi.advanceTimersByTime(8000);
    expect(heard).toEqual(['0 at 0', '0 at 1000', '1 at 2000', '1 at 3000', '2 at 4000', '2 at 5000', '2 at 6000', '2 at 7000', '0 at 8000']);
    player.bpm = 60; // the next wait was already set
    vi.advanceTimersByTime(3000);
    expect(heard.slice(-2)).toEqual(['0 at 9000', '1 at 11000']);
    player.stop();
    expect(player.playing).toBe(false);
    expect(lit.at(-1)).toBeNull();
    vi.advanceTimersByTime(9000);
    expect(heard).toHaveLength(11);
  });

  it('counts from the moment that the first chord sounds, if that has to wait', async () => {
    vi.useFakeTimers();
    const heard: number[] = [];
    let begin = performance.now();
    const player = new Player(async () => {
      if (!heard.length) await new Promise((done) => setTimeout(done, 400));
      heard.push(Math.round(performance.now() - begin));
    }, () => {}, 120);
    player.start(spansOf(get('vi-IV-V')));
    expect(player.playing).toBe(true);
    await vi.advanceTimersByTimeAsync(2500);
    expect(heard).toEqual([400, 1400, 2400]);
    player.stop();
    heard.length = 0;
    begin = performance.now();
    player.start(spansOf(get('vi-IV-V')));
    player.stop(); // before it sounds: nothing follows
    await vi.advanceTimersByTimeAsync(5000);
    expect(heard).toEqual([400]);
  });
});

describe('roots on the neck', () => {
  it('are the right notes, on both sides of home', () => {
    for (const progression of PROGRESSIONS) {
      const roots = rootsOf(progression);
      for (const { string, fret, chord } of roots) {
        expect((midiAt(string, fret) - midiAt(0, 0) + 24) % 12, progression.id).toBe(chord.semitones);
        expect(Math.abs(fret)).toBeLessThanOrEqual(REACH);
      }
      const home = roots.filter(({ chord }) => chord.semitones === 0);
      if (home.length) expect(home.some(({ string, fret }) => string === 0 && fret === 0)).toBe(true);
      expect(roots.some(({ fret }) => fret < 0) && roots.some(({ fret }) => fret > 0), progression.id).toBe(true);
    }
  });
});

describe('keys', () => {
  test.each([
    ['I-V-vi-IV', 0, 'C G Am F'], ['I-V-vi-IV', 7, 'G D Em C'], ['I-V-vi-IV', 1, 'D♭ A♭ B♭m G♭'], ['I-V-vi-IV', 3, 'E♭ B♭ Cm A♭'],
    ['I-V-vi-IV', 6, 'F♯ C♯ D♯m B'], ['bVI-bVII-I', 1, 'A B C♯'], ['bVI-bVII-I', 3, 'C♭ D♭ E♭'], ['i-bVII-bVI-V', 9, 'Am G F E'],
    ['i-bVII-bVI-V', 1, 'C♯m B A G♯'], ['ii-V-I', 10, 'Cm F B♭'], ['I-III-IV-iv', 7, 'G B C Cm'], ['i-bII', 4, 'Em F'],
    ['I-VI7-II7-V7', 0, 'C A7 D7 G7'], ['descending-bass', 0, 'C G/B Am C/G F G'], ['i-V-bVII-IV-bVI-bIII-iv-V', 11, 'Bm F♯ A E G D Em F♯'],
    ['i-bVI-bIII-bVII', 3, 'D♯m B F♯ C♯'], ['descending-bass-minor', 3, 'E♭m B♭/D E♭m/D♭ A♭/C C♭ D♭'], ['descending-bass-minor', 9, 'Am E/G♯ Am/G D/F♯ F G'],
  ])('%s from %i half steps above C is %s', (id, home, chords) => {
    expect(spell(id, home)).toBe(chords);
  });

  it('never needs a double sharp or a double flat', () => {
    for (const progression of PROGRESSIONS) {
      for (const { home, label } of KEYS) {
        const tonic = homeName(progression, home);
        expect(label, progression.id).toContain(tonic);
        const notes = changesOf(progression).flatMap((c: Numeral) => [chordIn(tonic, c).root, bassIn(tonic, c) ?? tonic]);
        expect(notes.filter((root) => root.length > 2 || /𝄫|𝄪/.test(root)), `${progression.id} in ${tonic}`).toEqual([]);
      }
    }
  });
});
