import { describe, expect, it } from 'vitest';
import { drawNeck, geometry, noteMarks } from '../../src/lib/neck';
import { flatName, frequencyOf, fullName, isNatural, midiAt, pitchClassAt, placeName, spokenName } from '../../src/lib/theory';
import { hints } from '../../src/lib/trainer/hints';

// Written out by hand from a standard-tuning chart, so the code is checked against something it didn't compute.
const CHART = [
  'E  F  F♯ G  G♯ A  A♯ B  C  C♯ D  D♯ E',
  'A  A♯ B  C  C♯ D  D♯ E  F  F♯ G  G♯ A',
  'D  D♯ E  F  F♯ G  G♯ A  A♯ B  C  C♯ D',
  'G  G♯ A  A♯ B  C  C♯ D  D♯ E  F  F♯ G',
  'B  C  C♯ D  D♯ E  F  F♯ G  G♯ A  A♯ B',
  'E  F  F♯ G  G♯ A  A♯ B  C  C♯ D  D♯ E',
].map((row) => row.split(/\s+/));
const everySpot = CHART.flatMap((row, s) => row.map((name, f) => ({ s, f, name })));

describe('notes', () => {
  it('names all 78 spots as a standard-tuning chart does', () => {
    for (const { s, f, name } of everySpot) expect(fullName(pitchClassAt(s, f)).split(' / ')[0], `${s}-${f}`).toBe(name);
  });

  it('pairs each sharp with the right flat', () => {
    const pairs = [1, 3, 6, 8, 10].map(fullName);
    expect(pairs).toEqual(['C♯ / D♭', 'D♯ / E♭', 'F♯ / G♭', 'G♯ / A♭', 'A♯ / B♭']);
    expect(flatName(0)).toBe('C');
  });

  it('puts the open strings at their standard frequencies', () => {
    const hz = [0, 1, 2, 3, 4, 5].map((s) => +frequencyOf(midiAt(s, 0)).toFixed(2));
    expect(hz).toEqual([82.41, 110, 146.83, 196, 246.94, 329.63]);
  });

  it('says names and places in words', () => {
    expect(spokenName(1)).toBe('C sharp or D flat');
    expect(placeName(0, 0)).toBe('open low E string');
    expect(placeName(4, 8)).toBe('B string, fret 8');
  });
});

describe('the notes shown on the neck', () => {
  it('shows only the 48 natural notes by default', () => {
    const marks = noteMarks(false, false);
    expect(marks).toHaveLength(48);
    expect(new Set(marks.map((m) => m.label))).toEqual(new Set(['A', 'B', 'C', 'D', 'E', 'F', 'G']));
  });

  it.each([
    [true, false, 'C♯'],
    [false, true, 'D♭'],
    [true, true, ['C♯', 'D♭']],
  ])('adds the other 30 with sharps %s and flats %s', (sharps, flats, label) => {
    const marks = noteMarks(sharps, flats);
    expect(marks).toHaveLength(78);
    expect(marks.filter((m) => m.kind === 'accidental')).toHaveLength(30);
    expect(marks.find((m) => m.string === 1 && m.fret === 4)?.label).toEqual(label);
  });
});

describe('the drawing', () => {
  it('spaces the frets as on a real neck: each is 2^(-1/12) the size of the last', () => {
    const { edges } = geometry({ id: 'a', width: 1200 });
    const widths = edges.slice(2).map((e, i) => e - edges[i + 1]);
    expect(widths).toHaveLength(12);
    for (let i = 1; i < 12; i++) expect(widths[i] / widths[i - 1]).toBeCloseTo(2 ** (-1 / 12), 5);
  });

  it('puts the low E at the bottom when wide and on the left when tall, and flips for left-handers', () => {
    const at = (o: object) => {
      const g = geometry({ id: 'a', width: 1200, ...o });
      return { low: g.toPoint(g.cellCenter(1), g.strings[0]), high: g.toPoint(g.cellCenter(1), g.strings[5]), later: g.toPoint(g.cellCenter(12), g.strings[0]) };
    };
    const wide = at({});
    expect(wide.low[1]).toBeGreaterThan(wide.high[1]);
    expect(wide.later[0]).toBeGreaterThan(wide.low[0]);
    const wideLeft = at({ lefty: true });
    expect(wideLeft.later[0]).toBeLessThan(wideLeft.low[0]);
    const tall = at({ tall: true, width: 340 });
    expect(tall.low[0]).toBeLessThan(tall.high[0]);
    expect(tall.later[1]).toBeGreaterThan(tall.low[1]);
    const tallLeft = at({ tall: true, width: 340, lefty: true });
    expect(tallLeft.low[0]).toBeGreaterThan(tallLeft.high[0]);
  });

  it('gives every pressable spot a name', () => {
    const { inner } = drawNeck({ id: 'a', width: 1200, press: 'spots' });
    expect(inner.match(/aria-label="/g)).toHaveLength(78);
    expect(inner).toContain('aria-label="C, A string, fret 3"');
  });
});

describe('hints', () => {
  it('are true of the spot they describe', () => {
    const chartName = (s: number, f: number) => fullName(pitchClassAt(s, f));
    for (const { s, f } of everySpot) {
      const [text, more = ''] = hints(s, f);
      const name = chartName(s, f);
      const above = text.match(/^One fret above (.+?)(?: and one below (.+?), so|\.)/);
      if (above) {
        expect(above[1]).toBe(chartName(s, f - 1));
        if (above[2]) {
          expect(above[2]).toBe(chartName(s, f + 1));
          expect(isNatural(pitchClassAt(s, f))).toBe(false);
        }
      }
      const two = text.match(/^Two frets above (.+?)\./);
      if (two) expect(two[1]).toBe(CHART[s][(f + 10) % 12]);
      const open = text.match(/^Same pitch as the open (.+?) string/);
      if (open) expect(midiAt(s, f)).toBe(midiAt(['low E', 'A', 'D', 'G', 'B', 'high E'].indexOf(open[1]), 0));
      const octave = more.match(/^Octave shape: (.+) on the (.+?) string, (two|three) frets back\.$/);
      if (octave) {
        const other = ['low E', 'A', 'D', 'G', 'B', 'high E'].indexOf(octave[2]);
        expect(midiAt(s, f) - midiAt(other, f - (octave[3] === 'two' ? 2 : 3))).toBe(12);
        expect(octave[1]).toBe(name);
      }
      expect(more === '' || octave || (s === 5 && more === 'Same names as the low E string.'), `${s}-${f}: ${more}`).toBeTruthy();
      expect(above || two || open || f === 0, `${s}-${f}: ${text}`).toBeTruthy();
    }
  });
});
