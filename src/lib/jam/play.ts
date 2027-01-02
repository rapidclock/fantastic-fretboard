/**
 * What the band plays, one bar at a time. Nothing here makes sound: it only
 * says which note or drum comes when, in beats from the start of the bar.
 * Every style is played in its plainest form. Where that was learned stands
 * with the drums, the bass and the guitar.
 */
import { bass, type BassHand } from './bass';
import { drums } from './drums';
import { guitar } from './guitar';
import type { BarToPlay, Note } from './parts';
import type { Style } from './styles';

export const play = (style: Style, bar: BarToPlay, hand: BassHand): Note[] => [...drums(style, bar), ...bass(style, bar, hand), ...guitar(style, bar)];
