/** A phone held upright gets the tall neck. On its side, even a small one has the width for the wide neck. */
const upright = '(max-width: 760px) and (orientation: portrait), (max-width: 760px) and (min-height: 501px)';
export const isTall = (): boolean => matchMedia(upright).matches;
export const isShort = (): boolean => innerHeight <= 500;
