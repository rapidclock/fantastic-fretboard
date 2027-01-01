/** Small helpers for the parts of the Jam Mode page. */

export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
export const calm = matchMedia('(prefers-reduced-motion: reduce)');
export const PENCIL = '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M3 15l.9-3.6L12 3.3a1.6 1.6 0 0 1 2.3 0l.4.4a1.6 1.6 0 0 1 0 2.3L6.6 14.1z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>';

export const radio = (name: string, value: string | number, text: string, on: boolean, label = ''): string =>
  `<label><input type="radio" name="${name}" value="${value}"${label && ` aria-label="${label}"`}${on ? ' checked' : ''} /><span${label && ' aria-hidden="true"'}>${text}</span></label>`;

/** Draws a part of the page again. Whoever was at one of its buttons is at the same one after that, or else at the one that `other` finds. */
export function redraw(box: HTMLElement, html: string, other: () => HTMLElement | null = () => null): void {
  const had = box.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.key : undefined;
  const at = had !== undefined || box.contains(document.activeElement);
  box.innerHTML = html;
  if (at) ((had && box.querySelector<HTMLElement>(`[data-key="${CSS.escape(had)}"]`)) || other())?.focus({ preventScroll: true });
}
