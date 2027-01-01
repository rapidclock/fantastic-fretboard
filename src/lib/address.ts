/**
 * Keeps what a page shows in its address, for a reload or a link to it. Safari
 * refuses more than 100 changes in 10 seconds, or in 30 when it is older, and
 * stops the script. A held arrow key makes more than that. So after some in a
 * row, the address waits until nothing has changed for a moment.
 */
const AT_ONCE = 30;
const SPAN = 30_000;
const REST = 500;

export function keepInAddress(address: () => string): void {
  addEventListener('pagehide', write); // before one leaves by a link. Once, however often this is called
  waiting = address;
  clearTimeout(timer);
  const now = performance.now();
  written = written.filter((at) => now - at < SPAN);
  if (written.length < AT_ONCE) write();
  else timer = setTimeout(write, REST);
}

let waiting: (() => string) | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let written: number[] = [];

function write(): void {
  if (!waiting) return;
  history.replaceState(history.state, '', waiting());
  waiting = null;
  written.push(performance.now());
}
