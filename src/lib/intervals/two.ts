/** "Name any two notes" on the Intervals page: pick them by letter and sign, and see what the interval is called and why. */
import { levelOf } from './facts';
import { hear, hush, pairFrom, type Pair } from './hear';
import { NAMES, nameCard } from './names';
import { $, choose, chosen } from '../chord-lookup/parts';
import { betweenNotes, halfSteps, noteAbove, tintOf } from '../harmony/intervals';
import type { NoteName } from '../harmony/notes';

export interface TwoNotes {
  show(from: NoteName, to: NoteName): void;
  from(): NoteName;
  to(): NoteName;
}

/** `onChange` hears of every new pair. `seeAll` leads to the same interval among all the others. */
export function mountTwoNotes(onChange: () => void, seeAll: (from: NoteName, semis: number) => void): TwoNotes {
  const pickers = ['from-letter', 'from-sign', 'to-letter', 'to-sign'].map((id) => $(id));
  const [fromLetter, fromSign, toLetter, toSign] = pickers;
  const from = () => chosen(fromLetter) + chosen(fromSign);
  const to = () => chosen(toLetter) + chosen(toSign);
  const now = () => betweenNotes(from(), to());
  const pair = (): Pair => pairFrom(from(), now().semis);

  function paint(): void {
    const [low, high, n] = [from(), to(), now()];
    $('pair-name').textContent = n.name;
    $('pair-name').classList.toggle('long', n.name.length > 15);
    toLetter.className = `letter-row ${tintOf(n)}`;
    $('pair-says').textContent = n.semis ? `${high} is ${halfSteps(n.semis)} above the root, ${low}.` : low === high ? `The root, ${low}, and the same note again.` : `${high} sounds the same as the root, ${low}.`;
    $('pair-feel').textContent = levelOf(n.semis).name;
    // a unison has no low and no high note
    $('pair-up').textContent = n.semis ? 'Low to high' : 'One by one';
    $('pair-down').hidden = !n.semis;
    // beside it, the other name of the same sound that is met most often
    const step = n.semis > 12 ? n.semis - 12 : n.semis;
    const beside = NAMES[n.semis > 12 ? 1 : 0][step].filter((m) => m.short !== n.short).map((m) => ({ m, note: noteAbove(low, m) })).find(({ note }) => note);
    $('pair-cards').innerHTML = nameCard(n, low, high) + (beside ? nameCard(beside.m, low, beside.note!) : '');
  }
  function show(low: NoteName, high: NoteName): void {
    choose(fromLetter, low[0]);
    choose(fromSign, low.slice(1));
    choose(toLetter, high[0]);
    choose(toSign, high.slice(1));
    paint();
  }

  for (const picker of pickers)
    picker.addEventListener('change', () => {
      hush();
      paint();
      onChange();
    });
  $('pair-up').addEventListener('click', () => hear(pair(), 0.55));
  $('pair-down').addEventListener('click', () => hear([...pair()].reverse(), 0.55));
  $('pair-both').addEventListener('click', () => hear(pair(), 0));
  $('pair-swap').addEventListener('click', () => {
    show(to(), from());
    onChange();
    hear(pair(), 0.55);
  });
  $('pair-all').addEventListener('click', () => seeAll(from(), now().semis));
  return { show, from, to };
}
