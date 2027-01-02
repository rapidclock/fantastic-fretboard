/** What someone chose in Jam Mode. It is kept in their account and follows them to other devices. */
import { PROGRESSIONS } from '../../data/progressions';
import type { Preferences } from '../account/preferences';
import { byId } from '../progressions/related';
import type { Position } from '../progressions/voicings';
import { jamOf, sameBars, type Around, type Jam } from './jam';
import { fitted } from './lengths';
import type { SavedJams } from './saved';
import { MEMBERS, type Member } from './styles';
import { tuneFrom, tuneText, type Tune } from './text';
import { TIMES, type Time } from './times';

export type Role = 'lead' | 'rhythm';
export type LeadPlace = Position | 'whole';
export type LeadSays = 'notes' | 'degrees';
export type RhythmSays = 'fingers' | LeadSays;
export interface Settings extends Tune {
  on: Record<Member, boolean>;
  /** The length that they picked for every chord, in bars. The next progression gets it too. 0 as long as they haven't. */
  each: number;
  /** The same chords as they were before another time signature divided them differently. */
  written?: Jam;
  role: Role;
  /** Where on the neck. A phone held upright has no room for all of it, so it has a place of its own. */
  lead: { tall: Position; wide: LeadPlace };
  rhythm: Position;
  leadSays: LeadSays;
  rhythmSays: RhythmSays;
  around: Around;
  /** They picked the band themselves, so a progression doesn't change it any more. */
  styled: boolean;
  /** They set the tempo themselves, so another time signature keeps it. */
  paced: boolean;
}

const PLACES: readonly Position[] = ['low', 'middle', 'high'];
const LENGTHS = [0, 0.25, 0.5, 1, 2, 4];

/** Where a jam comes from: "p:I-V-vi-IV" is one of the site's progressions and "s:k3f9" a saved one. A star says that its chords have been changed since. */
const originOf = ({ from, own, edited }: Jam) => `${from ? `p:${from}` : own ? `s:${own}` : ''}${edited ? '*' : ''}` || '-';
function jamFrom(text: string, saved: SavedJams): Tune | null {
  const [, origin, rest] = /^(\S+) (.+)$/s.exec(text) ?? [];
  const tune = rest ? tuneFrom(rest) : null;
  if (!tune) return null;
  const [, kind, id, star] = /^(?:([ps]):(.+?))?(\*?)$/.exec(origin) ?? [];
  const progression = kind === 'p' ? byId(id) : undefined;
  const own = kind === 's' ? saved.find(id) : undefined;
  return { ...tune, jam: { ...tune.jam, name: progression?.name ?? own?.name, ...(progression ? { from: id } : {}), ...(own ? { own: id } : {}), ...(star || (kind === 's' && !own) ? { edited: true } : {}) } };
}

export function readSettings(kept: Pick<Preferences, 'get'>, saved: SavedJams): Settings {
  const first: Tune = { jam: jamOf(byId('I-V-vi-IV') ?? PROGRESSIONS[0]), home: 'G', time: '4/4', bpm: 80, style: 'rock' };
  const now = jamFrom(kept.get('jam.now', ''), saved) ?? first;
  const before = jamFrom(kept.get('jam.written', ''), saved)?.jam;
  // another tab can have kept it, with another jam
  const written = before && originOf(before) === originOf(now.jam) && before.mode === now.jam.mode && sameBars(fitted(before, now.jam.per).bars, now.jam.bars) ? before : undefined;
  const silent = kept.get('jam.silent', '').split(' ');
  return {
    ...now,
    on: Object.fromEntries(MEMBERS.map(({ id }) => [id, !silent.includes(id)])) as Record<Member, boolean>,
    each: kept.get('jam.each', 0, LENGTHS),
    ...(written ? { written } : {}),
    role: kept.get<Role>('jam.role', 'lead', ['lead', 'rhythm']),
    lead: { tall: kept.get<Position>('jam.lead.phone', 'low', PLACES), wide: kept.get<LeadPlace>('jam.lead', 'whole', [...PLACES, 'whole']) },
    rhythm: kept.get<Position>('jam.rhythm', 'low', PLACES),
    leadSays: kept.get<LeadSays>('jam.lead-says', 'notes', ['notes', 'degrees']),
    rhythmSays: kept.get<RhythmSays>('jam.rhythm-says', 'fingers', ['fingers', 'notes', 'degrees']),
    around: kept.get<Around>('jam.around', 'scale', ['scale', 'pentatonic', 'none']),
    styled: kept.get('jam.styled', false),
    paced: kept.get('jam.paced', false),
  };
}
/** `jam` is the one on the page as it looks when nobody is changing it. What nobody has chosen yet takes up no room. */
export function keepSettings(kept: Pick<Preferences, 'get' | 'set'>, s: Settings, jam: Jam): void {
  const keep = <T extends string | number | boolean>(key: string, value: T, usual: T) => {
    if (kept.get(key, usual) !== value) kept.set(key, value);
  };
  /** The name is known from the list. */
  const text = (one: Jam, time: Time) => `${originOf(one)} ${tuneText({ ...s, time, jam: { ...one, name: undefined } })}`;
  keep('jam.now', text(jam, s.time), '');
  keep('jam.written', s.written ? text(s.written, TIMES.find(({ beats }) => beats === s.written!.per)!.id) : '', '');
  keep('jam.silent', MEMBERS.flatMap(({ id }) => (s.on[id] ? [] : id)).join(' '), '');
  keep('jam.each', s.each, 0);
  keep('jam.role', s.role, 'lead');
  keep('jam.lead.phone', s.lead.tall, 'low');
  keep('jam.lead', s.lead.wide, 'whole');
  keep('jam.rhythm', s.rhythm, 'low');
  keep('jam.lead-says', s.leadSays, 'notes');
  keep('jam.rhythm-says', s.rhythmSays, 'fingers');
  keep('jam.around', s.around, 'scale');
  keep('jam.styled', s.styled, false);
  keep('jam.paced', s.paced, false);
}
