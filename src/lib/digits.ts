/**
 * Shows a number that changes while one looks at it (and has it once more in one piece for screen readers), with all digits equally wide, so that nothing beside it trembles.
 * The font's own digits of one width are another drawing, with a slashed zero, and look like another font beside the rest.
 */
export function showSteady(box: HTMLElement, text: string): void {
  if (box.lastElementChild?.textContent === text) return;
  const [seen, said] = [document.createElement('span'), document.createElement('span')];
  seen.setAttribute('aria-hidden', 'true');
  said.className = 'sr-only';
  said.textContent = text;
  seen.append(
    ...text.split(/(\d)/).map((part) => {
      if (!/^\d$/.test(part)) return part;
      const digit = document.createElement('i');
      digit.className = 'digit';
      digit.textContent = part;
      return digit;
    }),
  );
  box.replaceChildren(seen, said);
}
