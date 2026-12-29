/** A message to show once the page has loaded again. */
const KEY = 'fantastic-fretboard.farewell';

export function leaveFarewell(words: string | null): void {
  try {
    if (words) sessionStorage.setItem(KEY, words);
    else sessionStorage.removeItem(KEY);
  } catch {}
}
export function takeFarewell(): string {
  try {
    const words = sessionStorage.getItem(KEY) ?? '';
    leaveFarewell(null);
    return words;
  } catch {
    return '';
  }
}
