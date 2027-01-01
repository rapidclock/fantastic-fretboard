/** Arpeggios: pick one, with or without a key, and see it from a root on each of the three lowest strings. */
import { ARPEGGIOS } from './arpeggio-kinds';
import { mountHeading } from './heading';
import { foldAfterPress, mountPatternView } from './view';
import { keepInAddress } from '../address';
import { $, choose, chosen, write } from '../chord-lookup/parts';
import { openGate } from '../account/gate';
import { Preferences } from '../account/preferences';
import { chord, chordOn, chordType, nameOf, otherSpelling, spokenChord, symbolOf, type ChordType } from '../harmony/chords';
import { patternFromHash, patternHash, patternLink } from '../harmony/links';
import { pitchOf, spoken, type NoteName } from '../harmony/notes';

const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

function start(kept: Preferences): void {
  let type: ChordType = chordType(ARPEGGIOS[0]);
  let key: NoteName | null = null;
  const keys = $('keys');
  const picks = $('arpeggio-picks');
  const view = mountPatternView({ kept, arpeggio: true, fast: 0.26 });
  const fitHeading = mountHeading($('pattern-name'), $('pattern-words').parentElement!);

  function paint() {
    const is = key ? chord(key, type) : null;
    choose(keys, key ? String(pitchOf(key)) : '');
    choose(picks, type.id);
    $('arpeggio-now').textContent = capital(type.name);
    if (is) write($('pattern-name'), symbolOf(is), spokenChord(is));
    else write($('pattern-name'), capital(type.name), spoken(type.name));
    const others = [is || !type.symbol ? '' : type.symbol, ...type.also].filter(Boolean).slice(0, 2);
    $('pattern-words').textContent = is ? nameOf(is) : type.symbol ? `Written ${others.join(' or ')}` : '';
    const other = is && otherSpelling(is);
    const flip = $<HTMLButtonElement>('pattern-respell');
    flip.hidden = !other;
    if (other) flip.textContent = `Write it as ${symbolOf(other)}`;
    $<HTMLAnchorElement>('arpeggio-chord').href = patternLink('chart', key, type.id);
    fitHeading();

    view.show({ formula: type.formula, key });
    keepInAddress(() => patternHash('arpeggio', key, type.id));
  }
  function pick() {
    type = chordType(chosen(picks));
    const pitch = chosen(keys);
    key = pitch ? chordOn(Number(pitch), type).root : null;
    paint();
  }
  function follow() {
    const asked = patternFromHash('arpeggio', location.hash, ARPEGGIOS);
    if (asked) {
      type = chordType(asked.id);
      key = asked.key;
      try {
        if (key) chord(key, type);
      } catch {
        key = chordOn(pitchOf(key!), type).root; // that name would need three flats
      }
    }
    paint();
  }

  keys.addEventListener('change', pick);
  picks.addEventListener('change', pick);
  foldAfterPress(picks, $<HTMLDetailsElement>('arpeggio-fold'));
  $('pattern-respell').addEventListener('click', () => {
    const other = key && otherSpelling(chord(key, type));
    if (other) key = other.root;
    paint();
  });
  addEventListener('hashchange', follow);
  follow();
}

export function openArpeggios(): void {
  openGate({
    async load(account) {
      const kept = await Preferences.of(account);
      return () => start(kept);
    },
  });
}
