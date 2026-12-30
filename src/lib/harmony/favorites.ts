/**
 * The shape that someone likes best. A moveable shape counts for every chord of
 * its kind, whatever the root. An open one exists in one place only, so it counts
 * for that chord alone and comes before the moveable one. So does any shape over
 * another bass.
 */
import type { Chord, ChordType } from './chords';
import { pitchOf } from './notes';
import type { Shape } from './shapes';
import type { Preferences } from '../account/preferences';

const everyRoot = ({ type }: Pick<Chord, 'type'>) => `shape.${type.like ?? type.id}`;
const thisRoot = (c: Chord) => `${everyRoot(c)}.${pitchOf(c.root)}${c.bass ? `/${pitchOf(c.bass.note)}` : ''}`;
/** Whether a shape can be moved along the neck to other roots. */
export const isMoveable = (shape: Shape): boolean => !shape.id.includes(':open');
/** Whether a favorite counts for other roots as well. */
export const isForEveryRoot = (c: Chord, shape: Shape): boolean => !c.bass && isMoveable(shape);

export const favoriteOf = (kept: Preferences, c: Chord): string => kept.get(thisRoot(c), '') || (c.bass ? '' : kept.get(everyRoot(c), ''));
export function setFavorite(kept: Preferences, c: Chord, shape: Shape): void {
  if (!isForEveryRoot(c, shape)) return kept.set(thisRoot(c), shape.id);
  if (kept.get(thisRoot(c), '')) kept.set(thisRoot(c), '');
  kept.set(everyRoot(c), shape.id);
}
export function clearFavorite(kept: Preferences, c: Chord): void {
  kept.set(kept.get(thisRoot(c), '') ? thisRoot(c) : everyRoot(c), '');
}

/** Where to start in a chord's list of shapes: at the favorite if there is one, or else at the first. */
export const favoriteIndex = (kept: Preferences, c: Chord, shapes: readonly Shape[]): number => Math.max(0, shapes.findIndex((s) => s.id === favoriteOf(kept, c)));
/** The same in a list of moveable shapes, which belong to no root. */
export const favoritePattern = (kept: Preferences, type: ChordType, shapes: readonly Pick<Shape, 'id'>[]): number => Math.max(0, shapes.findIndex((s) => s.id === kept.get(everyRoot({ type }), '')));
