/** Runs the string scene on a page: its size, its colors, when it moves and when it holds still. */
import { drawStill, StringScene, type Colors, type Rgb } from './scene';

/** The moment shown when nothing moves: the opening strum, still ringing. */
const STILL = 3.2;
/** Enough detail for any screen, without asking a large one to fill more than a graphics chip can. */
const MOST_PIXELS = 5_000_000;

function colorsOf(box: HTMLElement): Colors {
  const probe = box.appendChild(document.createElement('i'));
  const read = (name: string): Rgb => {
    probe.style.color = `var(--${name})`;
    const [r, g, b] = getComputedStyle(probe).color.match(/[\d.]+/g)!.map(Number);
    return [r / 255, g / 255, b / 255];
  };
  // trails add light to a dark page, and lie on a light one like ink
  const dark = read('page')[1] < 0.5;
  const colors = {
    wound: read('string-wound'), plain: read('string-plain'), hot: read('accent'),
    dim: read('trail-dim'), lit: read('trail-lit'), shade: read('string-shade'), shine: read('string-shine'),
    fill: dark ? 0.45 : 0.5, ink: 0.85, glow: dark ? 0.55 : 1,
  };
  probe.remove();
  return colors;
}

export function mountStrings(box: HTMLElement, button: HTMLButtonElement) {
  let canvas = box.querySelector('canvas')!;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const night = matchMedia('(prefers-color-scheme: dark)');
  let scene = StringScene.on(canvas);
  let colors = colorsOf(box);
  let playing = !!scene && !calm.matches;
  let time = playing ? 0 : STILL;
  let seen = true;
  let next = 0;
  let before = 0;
  let detail = 1;

  const draw = () => scene?.draw(time, colors);
  const fit = () => {
    const { width, height } = box.getBoundingClientRect();
    if (!width || !height) return;
    // drawn a little finer than a plain screen, which smooths the thinnest lines
    const ratio = Math.min(Math.max(devicePixelRatio, 1.5), 2, Math.sqrt(MOST_PIXELS / (width * height)));
    if (!scene) return drawStill(canvas, width, height, ratio, STILL, colors);
    scene.resize(width, height, Math.max(Math.min(1, ratio), ratio * detail));
    draw();
  };

  // a slow graphics chip gets fewer pixels. Screens that refresh only 30 times a second are not slow, and one hitch is not either
  let frames = 0;
  let slow = 0;
  let spent = 0;
  const pace = (ms: number) => {
    frames++;
    spent += ms;
    if (ms > 40) slow++;
    if (spent < 1500) return;
    if (slow > frames / 2 && detail > 0.5) {
      detail -= 0.25;
      fit();
    }
    frames = slow = spent = 0;
  };

  const frame = (now: number) => {
    // the first frame after a pause carries on from the same moment, and a hidden tab costs no more than one slow frame
    if (before) {
      time += Math.min(now - before, 100) / 1000;
      pace(Math.min(now - before, 1000));
    }
    before = now;
    draw();
    next = requestAnimationFrame(frame);
  };
  const run = () => {
    cancelAnimationFrame(next);
    before = 0;
    if (playing && seen && scene) next = requestAnimationFrame(frame);
  };
  const set = (on: boolean) => {
    playing = on;
    button.setAttribute('aria-label', on ? 'Pause the animation' : 'Play the animation');
    button.classList.toggle('is-paused', !on);
    run();
  };

  new ResizeObserver(fit).observe(box);
  new IntersectionObserver(([e]) => {
    seen = e.isIntersecting;
    run();
  }).observe(box);
  const repaint = () => {
    colors = colorsOf(box);
    fit();
  };
  night.addEventListener('change', repaint);
  new MutationObserver(repaint).observe(document.documentElement, { attributeFilter: ['data-theme'] });
  // a canvas that was used for WebGL can't take plain lines, so the still picture gets a new one
  const settle = () => {
    const fresh = canvas.cloneNode() as HTMLCanvasElement;
    canvas.replaceWith(fresh);
    canvas = fresh;
    scene = null;
    button.hidden = true;
    fit();
  };
  if (!scene) return settle();

  let waiting = 0;
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    scene = null;
    cancelAnimationFrame(next);
    waiting = window.setTimeout(settle, 3000);
  });
  canvas.addEventListener('webglcontextrestored', () => {
    clearTimeout(waiting);
    scene = StringScene.on(canvas);
    if (!scene) return settle();
    fit();
    run();
  });
  button.hidden = false;
  button.addEventListener('click', () => set(!playing));
  calm.addEventListener('change', () => calm.matches && set(false));

  // run the pointer over the strings and they answer
  let last: [number, number] | null = null;
  addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    const here: [number, number] = [((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2];
    if (last && playing) scene?.brush(last, here, time);
    last = here;
  }, { passive: true });
  for (const end of ['pointerup', 'pointercancel', 'pointerleave'] as const)
    document.addEventListener(end, (e) => { if (e.pointerType !== 'mouse' || end === 'pointerleave') last = null; });

  set(playing);
}
