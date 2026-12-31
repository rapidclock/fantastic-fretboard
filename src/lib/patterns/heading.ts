/**
 * The name of a scale and the words beside it. Together they are as high for
 * every scale, so that the formula and the neck stay in their place from one to
 * the next: a name that is too long for its line gets smaller letters, and so do
 * words that would need too many lines. Where the browser's text is set larger,
 * long words may still need more room. Gives what to call after a change.
 */
const SMALLER = ['1rem', '0.9375rem', '0.875rem', '0.8125rem'];

export function mountHeading(name: HTMLElement, words: HTMLElement): () => void {
  const head = name.parentElement!;
  function fit(): void {
    name.style.fontSize = words.style.fontSize = words.style.lineHeight = '';
    const wide = name.lastElementChild?.getBoundingClientRect().width ?? 0;
    if (wide > name.clientWidth) name.style.fontSize = `${(parseFloat(getComputedStyle(name).fontSize) * name.clientWidth) / wide}px`;
    const high = parseFloat(getComputedStyle(head).minHeight);
    const isTooHigh = () => head.offsetHeight > high + 0.5;
    for (const size of SMALLER) if (isTooHigh()) words.style.fontSize = size;
    if (isTooHigh()) words.style.lineHeight = '1.3';
  }
  let width = 0;
  new ResizeObserver(() => {
    if (head.clientWidth === width) return;
    width = head.clientWidth;
    fit();
  }).observe(head);
  document.fonts.addEventListener('loadingdone', fit); // the first ♯ or ♭ on a page brings a font of its own
  return fit;
}
