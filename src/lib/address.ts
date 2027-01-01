/**
 * Keeps what a page shows in its address, for a reload or a link to it. Safari
 * refuses more than 100 changes in 10 seconds, or in 30 when it is older, and
 * stops the script. A held arrow key makes more than that. So after some in a
 * row, the address waits until nothing has changed for a moment. `state` is
 * what the browser's history knows beside it.
 */
const AT_ONCE = 30;
const SPAN = 30_000;
const REST = 500;

export function keepInAddress(address: () => string, state: () => unknown = () => history.state): void {
  addEventListener('pagehide', write); // before one leaves by a link. Once, however often this is called
  waiting = () => history.replaceState(state(), '', address());
  clearTimeout(timer);
  const now = performance.now();
  written = written.filter((at) => now - at < SPAN);
  if (written.length < AT_ONCE) write();
  else timer = setTimeout(write, REST);
}

let waiting: (() => void) | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let written: number[] = [];

function write(): void {
  if (!waiting) return;
  waiting();
  waiting = null;
  written.push(performance.now());
}
