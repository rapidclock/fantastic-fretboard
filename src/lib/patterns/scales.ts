/** Scales: pick one, with or without a key, and see its pattern, its formula and its chords. */
import { mountScaleChords } from './scale-chords';
import { mountGroups } from './groups';
import { mountHeading } from './heading';
import { mountSteps } from './steps';
import { foldAfterPress, mountPatternView } from './view';
import { keepInAddress } from '../address';
import { $, choose, chosen, write } from '../chord-lookup/parts';
import { openGate } from '../account/gate';
import { Preferences } from '../account/preferences';
import { patternFromHash, patternHash } from '../harmony/links';
import { bestRoot, noteAt, notesOf, pitchOf, rootNames, spoken, type NoteName } from '../harmony/notes';
import { basicChords, blueNoteOf, changesOf, chordIn, inText, nameInText, relativeOf, SCALES, scaleOf, unitOf, type Scale } from '../harmony/scales';

const capital = (text: string) => text[0].toUpperCase() + text.slice(1);
const list = (words: readonly string[]) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}` : words[0]);

/** How the scales without a better known one next to them are made. */
const STEPS: Record<string, string> = { 'whole-tone': 'whole steps all the way', 'half-whole-diminished': 'half steps and whole steps in turn', 'whole-half-diminished': 'whole steps and half steps in turn' };
/** What someone may have learned about a scale that doesn't show here. */
const NOTES: Record<string, string> = { 'melodic-minor': ' (in classical music only on the way up)' };
/** What a scale is, next to one that is better known: "Minor with a raised 6". */
function about(s: Scale): string {
  const also = s.also && `also ${/^(Altered|Acoustic)$/.test(s.also) ? `the ${s.also.toLowerCase()} scale` : inText(s.also)}`;
  const changes = changesOf(s);
  let how = STEPS[s.id];
  // "Mixolydian ♭2 ♭5" already says how it is made
  if (changes && !(s.also?.startsWith(changes.from.name) && /\d/.test(s.also))) {
    const { from, how: way, degrees } = changes;
    const which =
      way === 'added' ? `plus the ${degrees[0]}`
      : way === 'left out' ? `without the ${list(degrees)}`
      // what is lowered was often lowered before: only the degree itself tells how far
      : degrees.some((d) => d.startsWith('♭♭')) ? `with ${degrees.length > 1 ? '' : 'a '}${list(degrees)}`
      : `with ${degrees.length > 1 ? '' : 'a '}${way} ${list(degrees.map((d) => d.replace(/[♭♯]/g, '')))}`;
    how = `${nameInText(from)} ${which}`;
  }
  return capital([also, how].filter(Boolean).join(', ')) + (NOTES[s.id] ?? '');
}

/** Whether a scale and all its chords can be written from a root without three flats or sharps in front of a note. */
export function canWrite(s: Scale, root: NoteName): boolean {
  try {
    notesOf(root, s.formula);
    const { triads, sevenths } = basicChords(s);
    for (const c of [...triads, ...sevenths]) chordIn(root, s, c);
    return true;
  } catch {
    return false;
  }
}
/** The key's other name: C♯ minor for D♭ minor. */
const otherName = (s: Scale, key: NoteName): NoteName | undefined => rootNames(pitchOf(key)).find((name) => name !== key && canWrite(s, name));
/** The scale with the same notes in this key: C♭ major for A♭ minor. A root with two signs is written the easy way instead, and the other notes too, so the scale only sounds the same: D melodic minor rather than E♭♭. */
export function relativeIn(s: Scale, key: NoteName): { scale: Scale; key: NoteName; same: boolean } | null {
  const relative = relativeOf(s);
  if (!relative) return null;
  const root = noteAt(key, relative.degree);
  // a symmetrical scale has no letter for each note to keep
  const same = !unitOf(s) && root.length < 3 && canWrite(relative.scale, root);
  return { scale: relative.scale, key: same ? root : bestRoot(pitchOf(root), relative.scale.formula), same };
}

function start(kept: Preferences): void {
  let scale = scaleOf('major');
  let key: NoteName | null = null;
  const keys = $('keys');
  const picks = $('scale-picks');
  const groups = mountGroups(picks);
  const view = mountPatternView({ kept, fast: 0.24, steps: mountSteps });
  const fitHeading = mountHeading($('pattern-name'), $('pattern-words').parentElement!);
  const chords = mountScaleChords(kept, view.stop);

  const nameOf = (s: Scale, k: NoteName | null) => (k ? `${k} ${nameInText(s)}` : s.name);

  function paint() {
    choose(keys, key ? String(pitchOf(key)) : '');
    groups.choose(scale.id);
    $('scale-now').textContent = scale.name;
    write($('pattern-name'), nameOf(scale, key), spoken(nameOf(scale, key)));
    write($('pattern-words'), about(scale), spoken(about(scale)));

    const relative = key && relativeIn(scale, key);
    const same = $<HTMLButtonElement>('pattern-relative');
    same.hidden = !relative;
    if (relative) same.textContent = `${relative.same ? 'Same notes as' : 'Sounds like'} ${nameOf(relative.scale, relative.key)}`;
    const other = key && otherName(scale, key);
    const flip = $<HTMLButtonElement>('pattern-respell');
    flip.hidden = !other;
    if (other) flip.textContent = `Write it as ${nameOf(scale, other)}`;
    fitHeading();

    view.show({ formula: scale.formula, key, blue: blueNoteOf(scale) });
    chords.show(scale, key);
    keepInAddress(() => patternHash('scale', key, scale.id));
  }
  function pick() {
    scale = scaleOf(chosen(picks));
    const pitch = chosen(keys);
    key = pitch ? bestRoot(Number(pitch), scale.formula) : null;
    paint();
  }
  function follow() {
    const asked = patternFromHash('scale', location.hash, SCALES.map((s) => s.id));
    if (asked) {
      scale = scaleOf(asked.id);
      key = asked.key && (canWrite(scale, asked.key) ? asked.key : bestRoot(pitchOf(asked.key), scale.formula));
    }
    paint();
  }

  keys.addEventListener('change', pick);
  picks.addEventListener('change', pick);
  foldAfterPress(picks, $<HTMLDetailsElement>('scale-fold'));
  $('pattern-relative').addEventListener('click', () => {
    const relative = key && relativeIn(scale, key);
    if (!relative) return;
    ({ scale, key } = relative);
    paint();
  });
  $('pattern-respell').addEventListener('click', () => {
    key = (key && otherName(scale, key)) || key;
    paint();
  });
  addEventListener('hashchange', follow);
  follow();
}

export function openScales(): void {
  openGate({
    async load(account) {
      const kept = await Preferences.of(account);
      return () => start(kept);
    },
  });
}
