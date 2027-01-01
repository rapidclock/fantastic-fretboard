/** Chord Lookup: the chart, the inversions, the reverse lookup, and the address that remembers where you are. */
import { mountChart, type View } from './chart';
import { $, choose, chosen } from './parts';
import { mountReverse } from './reverse';
import { openGate } from '../account/gate';
import { Preferences } from '../account/preferences';
import { chordFromHash, notesFromHash } from '../harmony/links';
import { SHAPE_FRETS } from '../harmony/shapes';
import { hush } from '../intervals/hear';

type Mode = View | 'reverse';

function start(kept: Preferences): void {
  let mode: Mode = 'chart';
  let ready = false;
  /** The address follows what is on the page, so that it can be shared, bookmarked and reloaded. */
  let later: ReturnType<typeof setTimeout>;
  function remember() {
    clearTimeout(later);
    const hash = mode === 'reverse' ? reverse.hash() : chart.hash();
    if (!ready || hash === location.hash) return;
    try {
      history.replaceState(null, '', hash);
    } catch {
      // Safari takes no more than 100 new addresses in 10 seconds, which a key that is held down can exceed
      later = setTimeout(remember, 2000);
    }
  }
  const chart = mountChart(kept, remember);
  const reverse = mountReverse(kept, remember, (c) => {
    chart.open(c, 'chart');
    show('chart');
    scrollTo({ top: 0 });
    $('lookup-title').focus({ preventScroll: true });
  });

  function show(next: Mode) {
    if (next !== mode) hush();
    mode = next;
    choose($('modes'), mode);
    $('chart').hidden = mode === 'reverse';
    $('reverse').hidden = mode !== 'reverse';
    if (mode === 'reverse') chart.quiet();
    else chart.view(mode);
    remember();
  }
  function follow() {
    const turned = chordFromHash(location.hash, 'inversions');
    const c = turned ?? chordFromHash(location.hash);
    const frets = notesFromHash(location.hash, SHAPE_FRETS);
    if (c) chart.open(c, turned ? 'inversions' : 'chart');
    if (frets) reverse.open(frets);
    show(frets || location.hash === '#notes' ? 'reverse' : turned ? 'inversions' : 'chart');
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
