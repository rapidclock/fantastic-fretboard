/**
 * Well-known progressions, from the site's own list. They see further back than one chord: after G, D and Em, a C
 * completes I–V–vi–IV. Only the chords themselves count here, not their sevenths or how long each one lasts.
 */
import { PROGRESSIONS } from '../../data/progressions';
import type { Chord } from '../harmony/chords';
import type { Key, Mode } from '../harmony/keys';
import { pitchOf } from '../harmony/notes';
import { kindOf } from '../harmony/songs';
import { isMinor, readNumeral, romanName } from '../progressions/roman';

interface Pattern {
  mode: Mode;
  blues: boolean;
  /** Root in half steps above home, and an m for a minor chord. */
  steps: string[];
  /** "I–V–vi–IV", or what it is called. */
  name: string;
}
/** Names that say more than the numerals. */
const NAMES: Record<string, string> = {
  'Fifties progression': 'the fifties progression',
  'Royal road': 'the royal road progression',
  'Pachelbel’s canon': 'the chords of Pachelbel’s canon',
  Ragtime: 'the ragtime progression',
  'Andalusian cadence': 'the Andalusian cadence',
  '12-bar blues': 'the 12-bar blues',
  '8-bar blues': 'the 8-bar blues',
  '12-bar minor blues': 'the 12-bar minor blues',
};

const PATTERNS: Pattern[] = PROGRESSIONS.flatMap((p) => {
  const all = p.bars.flatMap((bar) => bar.split(' ')).map(readNumeral);
  // where the bass is the point of it, the chords alone don't make it
  if (all.some((n) => n.bass)) return [];
  const step = (n: (typeof all)[number]) => `${n.semitones}${isMinor(n) ? 'm' : ''}`;
  const changes = all.filter((n, i) => !i || step(n) !== step(all[i - 1]));
  // three chords are only worth a word when they come home, as ii–V–I does
  if (changes.length < 3 || (changes.length === 3 && changes[2].semitones) || all.some((n, i) => i && step(n) === step(all[i - 1]) && n.text !== all[i - 1].text)) return [];
  return [{ mode: p.mode, blues: !!p.blues, steps: changes.map(step), name: NAMES[p.name ?? ''] ?? changes.map(romanName).join('–') }];
});

const stepOf = (key: Key, c: Chord): string => {
  const kind = kindOf(c);
  const up = (pitchOf(c.root) - pitchOf(key.tonic) + 12) % 12;
  return kind === 'minor' ? `${up}m` : kind === 'major' || kind === 'dominant' ? String(up) : '?';
};

/** What a chord would complete, or start again, as the next one after these. Empty if nothing. */
export function completes(key: Key, before: readonly Chord[], blues: boolean): (next: Chord) => string {
  const line = before.map((c) => stepOf(key, c)).filter((s, i, all) => !i || s !== all[i - 1]);
  const ends = (steps: string[]) => steps.length <= line.length && steps.every((s, i) => s === line[line.length - steps.length + i]);
  const found = new Map<string, { length: number; text: string }>();
  const add = (step: string, length: number, text: string) => {
    if ((found.get(step)?.length ?? 0) < length) found.set(step, { length, text });
  };
  for (const { mode, steps, name, blues: isBlue } of PATTERNS) {
    // in a major key the blues has patterns of its own
    if (mode !== key.mode || (mode === 'major' && isBlue !== blues)) continue;
    const last = steps[steps.length - 1];
    // a long one shows before it is complete
    if (line.length > 3 && steps.length > line.length + 1 && ends(steps.slice(0, line.length))) add(steps[line.length], line.length, `Continues ${name}.`);
    if (ends(steps.slice(0, -1))) add(last, steps.length - 1, `Completes ${name}.`);
    if (steps.length > 3 && last !== steps[0] && ends(steps)) add(steps[0], steps.length, `Starts ${name} again.`);
  }
  return (next) => found.get(stepOf(key, next))?.text ?? '';
}
