/** Scales: pick one, with or without a key, and see its pattern, its formula and its chords. */
import { mountScaleChords } from './scale-chords';
import { foldAfterPress, mountPatternView } from './view';
import { $, choose, chosen, write } from '../chord-lookup/parts';
import { openGate } from '../account/gate';
import { Preferences } from '../account/preferences';
import { chord } from '../harmony/chords';
import { patternFromHash, patternHash } from '../harmony/links';
import { bestRoot, noteAt, notesOf, pitchOf, rootNames, spoken, type NoteName } from '../harmony/notes';
import { basicChords, blueNoteOf, changesOf, nameInText, relativeOf, SCALES, scaleOf, type Scale } from '../harmony/scales';

const capital = (text: string) => text[0].toUpperCase() + text.slice(1);
const list = (words: readonly string[]) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}` : words[0]);

/** What a scale is, next to one that is better known: "Minor with a raised 6". */
function about(s: Scale): string {
  const changes = changesOf(s);
  if (!changes) return s.also ? `Also ${s.also}` : '';
  const { from, how, degrees } = changes;
  const which = how === 'added' ? `plus the ${degrees[0]}` : how === 'left out' ? `without the ${list(degrees)}` : `with ${degrees.length > 1 ? '' : 'a '}${how} ${list(degrees.map((d) => d.replace(/[♭♯]/g, '')))}`;
  return capital([s.also && `also ${s.also}`, `${nameInText(from)} ${which}`].filter(Boolean).join(', '));
}

/** Whether a scale and all its chords can be written from a root without three flats or sharps in front of a note. */
function canWrite(s: Scale, root: NoteName): boolean {
  try {
    notesOf(root, s.formula);
    const { triads, sevenths } = basicChords(s);
    for (const c of [...triads, ...sevenths]) chord(noteAt(root, c.degree), c.type);
    return true;
  } catch {
    return false;
  }
}
/** The key's other name: C♯ minor for D♭ minor. */
const otherName = (s: Scale, key: NoteName): NoteName | undefined => rootNames(pitchOf(key)).find((name) => name !== key && canWrite(s, name));

function start(kept: Preferences): void {
  let scale = scaleOf('major');
  let key: NoteName | null = null;
  const keys = $('keys');
  const picks = $('scale-picks');
  const view = mountPatternView({ kept, fast: 0.24 });
  const chords = mountScaleChords(kept, view.stop);

  const nameOf = (s: Scale, k: NoteName | null) => (k ? `${k} ${nameInText(s)}` : s.name);

  function paint() {
    choose(keys, key ? String(pitchOf(key)) : '');
    choose(picks, scale.id);
    $('scale-now').textContent = scale.name;
    write($('pattern-name'), nameOf(scale, key), spoken(nameOf(scale, key)));
    $('pattern-words').textContent = about(scale);

    const relative = relativeOf(scale);
    const same = $<HTMLButtonElement>('pattern-relative');
    same.hidden = !relative || !key;
    if (relative && key) same.textContent = `Same notes as ${noteAt(key, relative.degree)} ${nameInText(relative.scale)}`;
    const other = key && otherName(scale, key);
    const flip = $<HTMLButtonElement>('pattern-respell');
    flip.hidden = !other;
    if (other) flip.textContent = `Write it as ${nameOf(scale, other)}`;

    view.show({ formula: scale.formula, key, blue: blueNoteOf(scale) });
    chords.show(scale, key);
    history.replaceState(null, '', patternHash('scale', key, scale.id));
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
    const relative = relativeOf(scale);
    if (!relative || !key) return;
    [scale, key] = [relative.scale, noteAt(key, relative.degree)];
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
