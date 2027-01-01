/** Chord Lookup: the chart, the reverse lookup, and the address that remembers where you are. */
import { mountChart } from './chart';
import { $, choose, chosen } from './parts';
import { mountReverse } from './reverse';
import { keepInAddress } from '../address';
import { openGate } from '../account/gate';
import { Preferences } from '../account/preferences';
import { chordFromHash, notesFromHash } from '../harmony/links';
import { SHAPE_FRETS } from '../harmony/shapes';
import { hush } from '../intervals/hear';

type Mode = 'chart' | 'reverse';

function start(kept: Preferences): void {
  let mode: Mode = 'chart';
  let ready = false;
  /** The address follows what is on the page, so that it can be shared, bookmarked and reloaded. */
  const remember = () => ready && keepInAddress(() => (mode === 'chart' ? chart.hash() : reverse.hash()));
  const chart = mountChart(kept, remember);
  const reverse = mountReverse(kept, remember, (c) => {
    chart.open(c);
    show('chart');
    scrollTo({ top: 0 });
    $('lookup-title').focus({ preventScroll: true });
  });

  function show(next: Mode) {
    if (next !== mode) hush();
    mode = next;
    choose($('modes'), mode);
    $('chart').hidden = mode !== 'chart';
    $('reverse').hidden = mode !== 'reverse';
    remember();
  }
  function follow() {
    const c = chordFromHash(location.hash);
    const frets = notesFromHash(location.hash, SHAPE_FRETS);
    if (c) chart.open(c);
    if (frets) reverse.open(frets);
    show(frets || location.hash === '#notes' ? 'reverse' : 'chart');
  }
  follow();
  ready = true;
  remember();
  $('modes').addEventListener('change', () => show(chosen($('modes')) as Mode));
  addEventListener('hashchange', follow);
}

export function openChordLookup(): void {
  openGate({
    async load(account) {
      const kept = await Preferences.of(account);
      return () => start(kept);
    },
  });
}
