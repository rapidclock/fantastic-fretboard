/**
 * Chords to press, the same on the Circle of Fifths and the Harmonizer. Pointing at one, or going to
 * it with the Tab key, shows it for as long as that lasts. Pressing it keeps it,
 * so that it is still there on the way to its shapes.
 */
export function watchTiles(host: HTMLElement, on: { show(tile: HTMLElement | null): void; keep(tile: HTMLElement): void }): void {
  const tileOf = (e: Event) => (e.target as Element).closest<HTMLElement>('.tile');
  let over: HTMLElement | null = null;
  /** The one that the keyboard is on. */
  let at: HTMLElement | null = null;
  host.addEventListener('pointerover', (e) => {
    const tile = tileOf(e);
    // between two chords the last one stays, so that nothing flickers
    if (!tile || tile === over || e.pointerType === 'touch') return;
    over = tile;
    on.show(tile);
  });
  host.addEventListener('pointerleave', () => {
    if (over) on.show(at);
    over = null;
  });
  host.addEventListener('focusin', (e) => {
    const tile = tileOf(e);
    if (!tile?.matches(':focus-visible')) return;
    at = tile;
    over = null;
    on.show(tile);
  });
  host.addEventListener('focusout', (e) => {
    if (!at || host.contains(e.relatedTarget as Node | null)) return;
    at = null;
    on.show(over);
  });
  host.addEventListener('click', (e) => {
    const tile = tileOf(e);
    if (tile) on.keep(tile);
  });
}
/** Marks the tile that is kept. */
export function mark(tile: HTMLElement | null): void {
  for (const b of document.querySelectorAll('.tile[aria-pressed="true"]')) b.setAttribute('aria-pressed', 'false');
  tile?.setAttribute('aria-pressed', 'true');
}
