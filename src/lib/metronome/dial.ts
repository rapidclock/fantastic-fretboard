/**
 * The round tempo dial: a neck bent into a ring, with a fret for every beat a
 * minute. One turn is 60 of them, like the seconds of a clock, so 60, 120 and
 * 180 are all at the nut. It turns by a finger, the mouse or its wheel.
 */
import { TEMPO } from './meter';

/** Beats a minute in one turn. */
export const TURN = 60;
/** A finger on a trackpad moves this far for one beat a minute, in pixels. */
const PIXELS = 20;
/** A wheel that rests for this long has stopped, in milliseconds. */
const REST = 220;
/** A trackpad sends one event after the other. With this much between them, in milliseconds, they are clicks of a wheel. */
const APART = 60;

export const degreesOf = (bpm: number): number => ((bpm % TURN) / TURN) * 360;
/** The short way from one angle to another, in degrees. */
export const between = (from: number, to: number): number => ((((to - from + 180) % 360) + 360) % 360) - 180;

const n2 = (v: number) => Math.round(v * 100) / 100;
export function drawDial(): string {
  let frets = '';
  for (let i = 0; i < TURN; i++) {
    const [sin, cos] = [Math.sin((i / TURN) * 2 * Math.PI), Math.cos((i / TURN) * 2 * Math.PI)];
    const line = (from: number, to: number) => `M${n2(160 + from * sin)} ${n2(160 - from * cos)}L${n2(160 + to * sin)} ${n2(160 - to * cos)}`;
    if (i) frets += `<path class="dl-fret${i % 5 ? '' : ' is-fifth'}" d="${i % 5 ? line(143, 153) : line(115, 154)}"/>`;
  }
  return `<svg viewBox="0 0 320 320" aria-hidden="true"><circle class="dl-wood" cx="160" cy="160" r="134.5"/><circle class="dl-rim" cx="160" cy="160" r="156"/><circle class="dl-rim" cx="160" cy="160" r="113"/>${frets}<path class="dl-nut" d="M160 5V48"/><circle class="dl-string" cx="160" cy="160" r="134.5"/><g class="dl-hand"><circle class="dl-dot" cx="160" cy="25.5" r="15"/></g></svg>`;
}

/**
 * Beats a minute for each event of a wheel. The first one after a rest always
 * counts. Windows sends 100 pixels or more for each click of a mouse wheel. A
 * Mac sends as few as 4 for a slow click, and more for quick ones, so those are
 * told from a trackpad by the time between them.
 */
export class Wheel {
  private last = -Infinity;
  private left = 0;
  /** Whether small events have come since the last rest. Large ones then are a quick finger. */
  private smooth = false;
  /** `up` is in pixels, and positive for faster. */
  steps(up: number, at: number): number {
    const apart = at - this.last;
    this.last = at;
    if (!up) return 0;
    const far = Math.abs(up);
    if (apart > REST) this.smooth = false;
    if (far < 50) this.smooth = true;
    if (!this.smooth) return Math.sign(up) * Math.max(1, Math.round(far / 120));
    if (apart > REST || (apart > APART && far >= 4)) {
      this.left = 0;
      return Math.sign(up) * Math.max(1, Math.trunc(far / PIXELS));
    }
    if (Math.sign(up) !== Math.sign(this.left)) this.left = 0;
    this.left += up;
    const steps = Math.trunc(this.left / PIXELS);
    this.left -= steps * PIXELS;
    return steps;
  }
}

/** Makes the ring turn. `box` is what the wheel works on, the numbers in the middle included. */
export function turnable(box: HTMLElement, ring: HTMLElement, now: () => number, set: (bpm: number) => void): void {
  let turning: { id: number; angle: number; bpm: number } | null = null;
  const at = (e: PointerEvent) => {
    const { left, top, width, height } = ring.getBoundingClientRect();
    const [x, y] = [e.clientX - left - width / 2, e.clientY - top - height / 2];
    return { angle: (Math.atan2(x, -y) * 180) / Math.PI, far: Math.hypot(x, y) / (width / 2) };
  };
  ring.addEventListener('pointerdown', (e) => {
    if (e.button || turning) return;
    turning = { id: e.pointerId, angle: at(e).angle, bpm: now() };
    ring.setPointerCapture(e.pointerId);
    ring.classList.add('is-turning');
  });
  ring.addEventListener('pointermove', (e) => {
    if (turning?.id !== e.pointerId) return;
    const { angle, far } = at(e);
    const by = between(turning.angle, angle);
    turning.angle = angle;
    if (far < 0.25 || !by) return; // so close to the middle, a small move is a big turn
    if (Math.round(turning.bpm) !== now()) turning.bpm = now(); // it went up by itself meanwhile
    // it stops at both ends, and comes back from there at once
    turning.bpm = Math.min(TEMPO.most, Math.max(TEMPO.least, turning.bpm + (by / 360) * TURN));
    set(turning.bpm);
  });
  for (const how of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    ring.addEventListener(how, (e) => {
      if (turning?.id !== e.pointerId) return;
      turning = null;
      ring.classList.remove('is-turning');
    });

  /** A turn of the wheel belongs to what it began on, up to the next rest: a page that is being scrolled doesn't stop because the dial comes by, and one that began sideways is not for the dial. */
  let ours = false;
  let last = -Infinity;
  const wheel = new Wheel();
  document.addEventListener(
    'wheel',
    (e) => {
      if (e.timeStamp - last > REST) ours = box.contains(e.target as Node) && !e.ctrlKey && Math.abs(e.deltaY) >= Math.abs(e.deltaX);
      last = e.timeStamp;
    },
    { capture: true, passive: true },
  );
  box.addEventListener(
    'wheel',
    (e) => {
      ours &&= e.cancelable && !e.ctrlKey; // or the page is scrolling already
      if (!ours) return;
      e.preventDefault();
      // Safari says when the system has turned the wheel's direction around. Up is always faster.
      const { webkitDirectionInvertedFromDevice: turned } = e as WheelEvent & { webkitDirectionInvertedFromDevice?: boolean };
      const steps = wheel.steps(e.deltaY * (e.deltaMode ? 33 : 1) * (turned ? 1 : -1), e.timeStamp);
      if (steps) set(now() + steps);
    },
    { passive: false },
  );
}
