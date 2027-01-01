/** What someone can set in a card: the time signature and the length of the chords, the key, the band, and what the neck says. */
import { keyName } from '../harmony/keys';
import { pitchOf, spoken } from '../harmony/notes';
import { KEYS } from '../progressions/keys';
import { $, radio } from './dom';
import { MOST_BARS, keyOf, type Around } from './jam';
import { canLast, evenLength } from './lengths';
import type { JamPage } from './page';
import type { Session } from './session';
import type { LeadSays, RhythmSays } from './settings';
import { MEMBERS, styleOf, stylesIn, type Member, type Style } from './styles';
import { TIMES, lasting, type Time } from './times';

const group = (legend: string, inside: string, look = ''): string => `<fieldset${look && ` class="${look}"`}><legend>${legend}</legend>${inside}</fieldset>`;
const modes = (name: string, all: readonly (readonly [value: string | number, text: string])[], now: string | number): string => `<div class="modes">${all.map(([value, text]) => radio(name, value, text, value === now)).join('')}</div>`;

/* Time signature, and how long the chords last */

function lengthsOf({ written: jam }: Session): string {
  const even = evenLength(jam);
  const { times = 1, per } = jam;
  if (even === null) {
    // they differ, so all of them last longer together
    const all = ([[1, 'As written'], [2, '2× as long'], [4, '4× as long']] as const).filter(([n]) => n <= times || n * jam.bars.length <= MOST_BARS);
    return modes('each', all, times);
  }
  const all = [...new Set([0.25, 0.5, 1, 2, 4, even])].sort((a, b) => a - b).filter((n) => n === even || canLast(jam, n));
  return modes('each', all.map((n) => [n, lasting(n * per, per)] as const), even);
}
function timeCard(jam: Session): string {
  const signs = TIMES.map(({ id }) => {
    const [top, bottom] = id.split('/');
    return radio('time', id, `<b>${top}</b><b>${bottom}</b>`, id === jam.s.time, `${top} ${bottom}`);
  });
  return group('Time signature', `<div>${signs.join('')}</div>`, 'signs') + (jam.tiles.length ? group('Each chord lasts', lengthsOf(jam)) : '');
}
/** How long the chords last, in a few letters. */
function lengthNow({ written: jam }: Session): string {
  const even = evenLength(jam);
  if (even !== null) return `${lasting(even * jam.per, jam.per)} each`;
  return (jam.times ?? 1) > 1 ? `${jam.times}× as long` : '';
}

/* Key, band and neck */

function keyCard(jam: Session): string {
  const { s, key } = jam;
  const minor = s.jam.mode === 'minor';
  const now = pitchOf(key.tonic);
  const all = KEYS.map(({ home }) => {
    const { tonic } = home === now ? key : keyOf(s.jam, home);
    return radio('key', home, `<b>${tonic}${minor ? 'm' : ''}</b>`, home === now, `${spoken(tonic)} ${s.jam.mode}`);
  });
  const homes = jam.homes().map((k) => [`${pitchOf(k.tonic)} ${k.mode}`, keyName(k)] as const);
  // the site's progressions say themselves which chord is home
  return group('Key', `<div>${all.join('')}</div>`, 'keys') + (s.jam.from || jam.isEmpty ? '' : group('Home chord', modes('home', homes, `${now} ${key.mode}`)));
}
function bandCard({ s }: Session): string {
  const styles = stylesIn(s.time).map(({ id, name }) => radio('style', id, name, id === s.style));
  const who = MEMBERS.map(({ id, name }) => `<label class="toggle"><input type="checkbox" role="switch" name="${id}"${s.on[id] ? ' checked' : ''} /><span class="track" aria-hidden="true"></span>${name}</label>`);
  return group('Style', `<div>${styles.join('')}</div>`, 'styles') + group('Who plays', `<div>${who.join('')}</div>`, 'who');
}
function neckCard({ s }: Session): string {
  const names = [['notes', 'Notes'], ['degrees', 'Degrees']] as const;
  if (s.role === 'rhythm') return group('On the notes', modes('says', [['fingers', 'Fingers'], ...names], s.rhythmSays));
  return group('On the notes', modes('says', names, s.leadSays)) + group('Small dots', modes('around', [['scale', 'Scale'], ['pentatonic', 'Pentatonic'], ['none', 'None']], s.around));
}

export class Choices {
  private readonly pop = $('pop');
  private readonly timing = $('timing');

  constructor(private readonly page: JamPage) {
    const { jam } = page;
    const cards = [['time', this.timing, '', timeCard], ['key', this.pop, 'Key', keyCard], ['band', this.pop, 'Band', bandCard], ['more', this.pop, 'What the notes say', neckCard]] as const;
    for (const [id, card, name, html] of cards)
      $(id).addEventListener('click', (e) => {
        page.arrive();
        if (name) card.setAttribute('aria-label', name);
        card.innerHTML = html(jam);
        page.cards.open(card, $(id), { focus: e.detail === 0 });
      });
    this.timing.addEventListener('change', (e) => {
      const { name, value } = e.target as HTMLInputElement;
      page.arrive();
      if (name === 'time') jam.setTime(value as Time);
      else jam.setLength(Number(value));
      page.changed({ over: true });
      this.again(this.timing, timeCard, name);
    });
    this.pop.addEventListener('change', (e) => this.choose(e.target as HTMLInputElement));
  }

  private choose({ name, value, type, checked }: HTMLInputElement): void {
    const { page } = this;
    const { jam, s, band } = page;
    page.arrive();
    if (type === 'checkbox') {
      s.on[name as Member] = checked;
      band.seat(s.on);
      return page.keepSoon();
    }
    if (name === 'says') {
      if (s.role === 'rhythm') s.rhythmSays = value as RhythmSays;
      else s.leadSays = value as LeadSays;
      return page.refresh();
    }
    if (name === 'around') {
      s.around = value as Around;
      return page.refresh();
    }
    if (name === 'key') jam.setKey(Number(value));
    else if (name === 'home') jam.setHome(jam.homes().find((k) => `${pitchOf(k.tonic)} ${k.mode}` === value)!);
    else if (name === 'style') {
      s.style = value as Style;
      s.styled = true;
    }
    page.changed();
    if (name !== 'style') this.again(this.pop, keyCard, name);
  }
  /** What can be chosen depends on what was chosen. */
  private again(card: HTMLElement, html: (jam: Session) => string, name: string): void {
    card.innerHTML = html(this.page.jam);
    card.querySelector<HTMLElement>(`[name="${name}"]:checked`)?.focus({ preventScroll: true });
  }

  /** What is chosen, on the buttons. */
  show(): void {
    const { jam } = this.page;
    const { s, key } = jam;
    const on = (id: string, html: string) => ($(id).querySelector('span')!.innerHTML = html);
    on('key', `<b>${key.tonic}${key.mode === 'minor' ? '<span class="short">m</span>' : ''}</b><span class="long"> ${key.mode}</span>`);
    const { name, short } = styleOf(s.style);
    on('band', name.startsWith(short) ? `<b>${short}</b>${name === short ? '' : `<span class="long">${name.slice(short.length)}</span>`}` : `<b class="long">${name}</b><b class="short">${short}</b>`);
    const each = lengthNow(jam);
    on('time', `<b>${s.time}</b>${each && `<span class="long"> ${each}</span>`}`);
  }
}
