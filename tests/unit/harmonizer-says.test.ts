/** Reads what the Harmonizer says about each chord and checks it against the notes, without the code that wrote it. */
import { expect, it } from 'vitest';
import { homesOf } from '../../src/lib/harmonizer/homes';
import { namesIn } from '../../src/lib/harmonizer/names';
import { holding, optionsFor } from '../../src/lib/harmonizer/options';
import { CHORD_TYPES, chordOn, over, symbolOf, type Chord } from '../../src/lib/harmony/chords';
import type { Key } from '../../src/lib/harmony/keys';

const LETTER: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const SIGN: Record<string, number> = { '♭♭': -2, '♭': -1, '': 0, '♯': 1, '𝄪': 2 };
const N = '[A-G](?:♭♭|♭|♯|𝄪)?';
const at = (n: string) => (LETTER[n[0]] + SIGN[n.slice(1)] + 12) % 12;
const FORM: Record<string, number> = { '1': 0, '2': 2, '♭2': 1, '♭3': 3, '3': 4, '4': 5, '♯4': 6, '♭5': 6, '5': 7, '♯5': 8, '6': 9, '♭♭7': 9, '♭7': 10, '7': 11, '♭9': 1, '9': 2, '♯9': 3, '11': 5, '♯11': 6, '13': 9 };
/** `notes` is all that sounds, and `own` leaves out the bass after the slash. */
interface P { root: number; notes: Set<number>; own: Set<number>; symbol: string }
function parse(symbol: string): P {
  const m = new RegExp(`^(${N})(.*?)(?:/(${N}))?$`).exec(symbol)!;
  const t = CHORD_TYPES.find((k) => k.symbol === m[2]);
  if (!t) throw new Error(`no kind: ${symbol}`);
  const own = t.formula.map((d) => (at(m[1]) + FORM[d]) % 12);
  return { symbol, root: at(m[1]), notes: new Set([...own, ...(m[3] ? [at(m[3])] : [])]), own: new Set(own) };
}
const has = (p: P, s: number) => p.own.has((p.root + s) % 12);
const up = (a: number, b: number) => (b - a + 12) % 12;
const common = (a: P, b: P) => [...a.notes].filter((n) => b.notes.has(n)).length;
const isMajor = (p: P) => has(p, 4) && !has(p, 8), isMinor = (p: P) => has(p, 3) && !has(p, 4) && !(has(p, 6) && !has(p, 7)), isDim = (p: P) => has(p, 3) && has(p, 6) && !has(p, 7);
const isSeven = (p: P) => has(p, 4) && has(p, 10);
const MAJOR = [0, 2, 4, 5, 7, 9, 11], MINOR = [0, 2, 3, 5, 7, 8, 10];
const scaleOf = (k: Key, mode = k.mode) => new Set((mode === 'major' ? MAJOR : MINOR).map((s) => (at(k.tonic) + s) % 12));
const inside = (p: P, s: Set<number>) => [...p.notes].every((n) => s.has(n));
const COUNT: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5 };
/** F♯7 pulls to B, and G♭7 is the wrong name for it. Only a root like E♯ gets its easier name: F7 before A♯m. */
const isNamedFor = (from: string, to: string) => ('CDEFGAB'.indexOf(to[0]) - 'CDEFGAB'.indexOf(from[0]) + 7) % 7 === 3 || /^([AEB]♯|F♭)/.test(to);
/** C and C7 are the same chord here: the same root, and the same third. */
const like = (a: P, b: P) => a.root === b.root && (has(a, 4) ? has(b, 4) : has(a, 3) && has(b, 3) && isDim(a) === isDim(b));

const problems = new Map<string, string>();
const seen = new Set<string>();

/** One sentence about the chord y, between x and z. */
function check(line: string, x: P | null, y: P, z: P | null, others: P[], homes: Key[], isStart: boolean, sentence: string) {
  const [home] = homes;
  const T = at(home.tonic);
  const clear = homes.length === 1;
  const homeOf = (k: Key) => (p: P) => p.root === at(k.tonic) && (k.mode === 'major' ? has(p, 4) : has(p, 3) && !has(p, 4));
  const isHome = (p: P) => homes.some((k) => homeOf(k)(p));
  const isX = (s: string) => !!x && s === x.symbol;
  const isZ = (s: string) => !!z && s === z.symbol;
  const five = (a: P, b: P) => up(a.root, b.root) === 5 && has(a, 4) && !has(a, 11);
  const C = '(\\S+?)';
  const rules: [string, RegExp, (m: string[]) => boolean][] = [
    ['home', /^Home$/, () => clear && homeOf(home)(y)],
    ['bright', /^Bright$/, () => !clear && homes.some((k) => k.mode === 'major' && homeOf(k)(y)) && !others.some((o) => o.notes.has((y.root + 10) % 12))],
    ['bluesy', /^Bluesy$/, () => !clear && homes.some((k) => k.mode === 'major' && homeOf(k)(y)) && others.some((o) => o.notes.has((y.root + 10) % 12))],
    ['dark', /^Dark$/, () => !clear && homes.some((k) => k.mode === 'minor' && homeOf(k)(y))],
    ['almost home', /^Almost home$/, () => inside(y, scaleOf(home)) && common(y, parse(home.tonic + (home.mode === 'major' ? '' : 'm'))) === 2 && y.root !== T],
    ['pulls here', new RegExp(`^${C} pulls here$`), ([, s]) => isX(s) && five(x!, y) && (isSeven(x!) || isHome(y))],
    ['pulls up here', new RegExp(`^${C} pulls up here$`), ([, s]) => isX(s) && isDim(x!) && up(x!.root, y.root) === 1],
    ['lands', new RegExp(`^${C} lands here softly$`), ([, s]) => isX(s) && up(y.root, x!.root) === 5 && isHome(y)],
    ['settles', new RegExp(`^${C} settles here$`), ([, s]) => isX(s) && x!.root === y.root && !has(x!, 3) && !has(x!, 4) && (has(x!, 5) || has(x!, 2)) && (has(y, 3) || has(y, 4))],
    ['fifth down', /^A strong move, a fifth down$/, () => !!x && up(x.root, y.root) === 5],
    ['shares', new RegExp(`^Shares (\\S+) notes? with ${C}$`), ([, n, s]) => isX(s) && common(x!, y) === COUNT[n]],
    ['shares on', new RegExp(`^Shares (\\S+) notes? with your ${C}$`), ([, n, s]) => isZ(s) && common(y, z!) === COUNT[n]],
    ['shares both', /^Shares (\S+) notes? with both$/, ([, n]) => !!x && !!z && common(x, y) === COUNT[n] && common(y, z) === COUNT[n]],
    ['fifth up', new RegExp(`^A fifth up from ${C}$`), ([, s]) => isX(s) && up(x!.root, y.root) === 7],
    ['step', new RegExp(`^(A half|One) step (up|down) from ${C}$`), ([, h, w, s]) => isX(s) && up(x!.root, y.root) === (w === 'up' ? (h === 'One' ? 2 : 1) : h === 'One' ? 10 : 11)],
    ['far', new RegExp(`^Far away from ${C}$`), ([, s]) => isX(s) && common(x!, y) === 0],
    ['same root', new RegExp(`^The same root as (your )?${C}$`), ([, your, s]) => (your ? isZ(s) && z!.root === y.root : isX(s) && x!.root === y.root)],
    ['your turned', new RegExp(`^Your ${C} turned (dark|bright)$`), ([, s, w]) => isZ(s) && z!.root === y.root && (w === 'dark' ? has(z!, 4) && has(y, 3) && !has(y, 4) : has(z!, 3) && has(y, 4))],
    ['turned', new RegExp(`^${C} turned (dark|bright)$`), ([, s, w]) => { const p = parse(s); return (isX(s) || inside(p, scaleOf(home))) && p.root === y.root && (w === 'dark' ? has(p, 4) && has(y, 3) && !has(y, 4) : has(p, 3) && !has(p, 4) && has(y, 4)); }],
    ['pulls to your', new RegExp(`^Pulls to your ${C}$`), ([, s]) => isZ(s) && five(y, z!) && isNamedFor(y.symbol, s)],
    ['pulls up to your', new RegExp(`^Pulls up to your ${C}$`), ([, s]) => isZ(s) && isDim(y) && up(y.root, z!.root) === 1],
    ['climbs', new RegExp(`^Climbs by half steps to your ${C}$`), ([, s]) => isZ(s) && isDim(y) && up(y.root, z!.root) === 1 && up(x!.root, y.root) === 1],
    ['falls half', new RegExp(`^Falls a half step to your ${C}$`), ([, s]) => isZ(s) && isSeven(y) && up(y.root, z!.root) === 11],
    ['softly to your', new RegExp(`^Leads softly to your ${C}$`), ([, s]) => isZ(s) && up(z!.root, y.root) === 5 && isHome(z!)],
    ['softly home', new RegExp(`^Leads softly (?:home|to ${C})$`), ([, s]) => up(T, y.root) === 5 && home.mode === 'major' && isMinor(y) && (s ? !clear && at(s.replace(/7$/, '')) === T : clear)],
    ['falls a fifth', new RegExp(`^Falls a fifth to your ${C}$`), ([, s]) => isZ(s) && up(y.root, z!.root) === 5],
    ['fifth below', new RegExp(`^A fifth below your ${C}$`), ([, s]) => isZ(s) && up(y.root, z!.root) === 7],
    ['step on', new RegExp(`^(A half|One) step (below|above) your ${C}$`), ([, h, w, s]) => isZ(s) && up(y.root, z!.root) === (w === 'below' ? (h === 'One' ? 2 : 1) : h === 'One' ? 10 : 11)],
    ['start', /^Back to the start$/, () => !isStart && like(others[0], y)],
    ['leads here', new RegExp(`^Your ${C} leads here$`), ([, s]) => others.some((o) => o.symbol === s && five(o, y)) && isHome(y)],
    ['pulls home', /^Pulls home$/, () => clear && up(y.root, T) === 5 && y.notes.has((T + 11) % 12)],
    ['pulls back', new RegExp(`^Pulls back to ${C}$`), ([, s]) => isX(s) && five(y, x!)],
    ['pulls to', new RegExp(`^Pulls to ${C}$`), ([, s]) => { const t = parse(s); return five(y, t) && (isSeven(y) || isHome(t)) && (homes.some((k) => inside(t, scaleOf(k))) || (home.mode === 'minor' && up(T, t.root) === 7) || isHome(t)); }],
    ['borrowed', new RegExp(`^Borrowed from (${N}) (major|minor)$`), ([, t, m]) => at(t) === T && m !== home.mode && inside(y, scaleOf(home, m as 'major')) && !inside(y, scaleOf(home))],
    ['above', new RegExp(`^A half step above (?:home|${C})$`), ([, s]) => up(T, y.root) === 1 && (s ? at(s.replace(/m?7?$/, '')) === T : clear)],
    ['part of', new RegExp(`^Part of (${N}) (major|minor)$`), ([, t, m]) => homes.some((k) => k.tonic === t && k.mode === m) && inside(y, scaleOf(homes.find((k) => k.tonic === t && k.mode === m)!))],
  ];
  for (const [name, form, holds] of rules) {
    const m = form.exec(sentence);
    if (m && holds([...m])) return void seen.add(name);
  }
  problems.set(sentence, `${line} → ${y.symbol}`);
}

function read(made: Chord[], open: number, tune: number[]) {
  const homes = homesOf(made.map((c, i) => ({ chord: i === open ? null : c, tune: i === open ? tune : [] })));
  const places = namesIn(homes[0], made.map((c, i) => (i === open ? null : c)));
  const others = places.filter((c): c is Chord => !!c);
  const line = `${places.map((c) => (c ? symbolOf(c) : '?')).join(' ')} in ${homes.map((h) => h.tonic + (h.mode === 'minor' ? 'm' : '')).join('/')} with ${tune}`;
  const columns = optionsFor({ before: places[open - 1] ?? null, after: places[open + 1] ?? null, others, lead: places.slice(0, open) as Chord[], isStart: !open, homes, tune });
  const [x, z] = [places[open - 1], places[open + 1]].map((c) => (c ? parse(symbolOf(c)) : null));
  const names = new Set<string>();
  const own = scaleOf(homes[0]);
  const wrong = (what: string, where = line) => problems.set(what, where);
  if (columns.length !== 4) wrong('not four columns');
  columns.forEach(({ options }, k) => {
    let last = 99;
    if (k < 3 && !options.length) wrong(`nothing in column ${k + 1}`);
    for (const o of options) {
      const y = parse(symbolOf(o.chord));
      const where = `${line} → ${y.symbol}`;
      if (names.has(y.symbol)) wrong(`twice: ${y.symbol}`);
      names.add(y.symbol);
      if (y.symbol === x?.symbol || y.symbol === z?.symbol) wrong('a neighbor again', where);
      const sentences = o.says.match(/.+?\.(?= |$)/g)?.map((s) => s.trim().slice(0, -1)) ?? [];
      if (!sentences.length || sentences.length > 2 || new Set(sentences).size < sentences.length) wrong(`text: "${o.says}"`, where);
      for (const s of sentences) if (!/^(Completes|Continues|Starts) /.test(s)) check(line, x, y, z, others.map((c) => parse(symbolOf(c))), homes, !open, s);
      // the notes of the tune that it has, and those with more of them come first
      if (o.held.join() !== tune.filter((t) => y.notes.has(t)).join()) wrong('holds', where);
      if (o.held.length > last) wrong('order by the tune', where);
      last = o.held.length;
      // what its column promises: home, onward, tension, surprise
      const isNearHome = homes.some((h) => y.root === at(h.tonic)) || (inside(y, own) && common(y, parse(homes[0].tonic + (homes[0].mode === 'major' ? '' : 'm'))) === 2);
      const pulls = homes.some((h) => up(y.root, at(h.tonic)) === 5 && has(y, 4));
      const promise = [isNearHome, !pulls && homes.some((h) => inside(y, scaleOf(h)) || (isSeven(y) && up(at(h.tonic), y.root) === 5)), isSeven(y) || isDim(y) || pulls, !inside(y, own)][k];
      if (!promise) wrong(`column ${k + 1}`, where);
    }
  });
}

const KINDS = ['maj', 'm', '7', 'maj7', 'm7', 'dim', 'sus4', '5', 'aug'];

it('says nothing about a chord that its notes don’t bear out', () => {
  let n = 0;
  for (const p of [0, 1, 6, 9])
    for (const a of KINDS) {
      const first = chordOn(p, a);
      read([first, first], 1, []);
      for (let q = 0; q < 12; q++)
        for (const b of KINDS) {
          if (++n % 11) continue;
          const second = chordOn(q, b);
          const tune = n % 3 ? [] : [...new Set([(n * 7) % 12, (n * 5 + 2) % 12, (n * 11 + 1) % 12])];
          const [third, fourth] = [chordOn((n * 5) % 12, KINDS[n % 9]), chordOn((n * 7 + 4) % 12, KINDS[(n * 4) % 9])];
          read([first, second, second], 2, tune); // at the end
          read([first, second, second], 1, tune); // in the middle
          read([first, first, second], 0, tune); // at the start
          read([first, second, third, fourth, fourth], n % 8 ? 4 : 3, tune);
          // over another bass note, in the chord or not
          const [under, next] = [over(first, (p + 4 + (n % 5)) % 12), over(second, (q + 2 + (n % 7)) % 12)];
          read([under, second, next], n % 3, tune);
        }
    }
  expect([...problems]).toEqual([]);
  expect(seen.size).toBeGreaterThan(30); // the kinds of sentences that were read
});

it('says which part of a chord each note of the tune is', () => {
  const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
  const wrong: string[] = [];
  for (let t = 1; t < 4096; t += 7) {
    const tune = NAMES.flatMap((_, i) => (t & (1 << i) ? [i] : []));
    if (tune.length > 6) continue;
    for (const { options, title } of holding(tune, homesOf([{ chord: null, tune }])))
      for (const { chord, held, says } of options) {
        const y = parse(symbolOf(chord));
        const isKind = { Bright: isMajor(y), Dark: isMinor(y), Tense: isSeven(y) || isDim(y), Soft: y.notes.size > 2 }[title];
        const parts = [...says.matchAll(new RegExp(`(${N}) (?:is )?its (root|[♭♯]*\\d+)`, 'g'))];
        const isRight = held.length > 3 ? says === `Holds ${['four', 'five'][held.length - 4]} of them.` : parts.length === held.length && parts.every(([, note, part]) => up(y.root, at(note)) === (part === 'root' ? 0 : FORM[part]));
        if (!isKind || !isRight || !held.length || held.join() !== tune.filter((x) => y.notes.has(x)).join()) wrong.push(`${tune.map((p) => NAMES[p])} ${title} ${y.symbol}: ${says}`);
      }
  }
  expect(wrong).toEqual([]);
});
