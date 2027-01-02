/** A major scale as Ear Training shows it, for the list of tools: the higher a note, the taller its block. Runs at build time. */
import { semitonesOf } from '../harmony/notes';
import { scaleOf } from '../harmony/scales';
import { tintOfDegree } from './items';

export function stillStairs(width = 400, height = 174): string {
  const steps = [...scaleOf('major').formula.map((label) => ({ label, at: semitonesOf(label), tint: tintOfDegree(label) })), { label: '8', at: 12, tint: 'i1' }];
  const [side, gap, low] = [18, 6, 40];
  const wide = (width - 2 * side - gap * (steps.length - 1)) / steps.length;
  const blocks = steps.map(({ label, at, tint }, i) => {
    const tall = low + (at * (height - 32 - low)) / 12;
    const [x, y] = [side + i * (wide + gap), height - 14 - tall];
    const rim = tint === 'i1' ? ' stroke="var(--rim)" stroke-width="3"' : '';
    return `<g class="${tint}"><rect x="${(x + 1.5).toFixed(1)}" y="${(y + 1.5).toFixed(1)}" width="${(wide - 3).toFixed(1)}" height="${(tall - 3).toFixed(1)}" rx="6" fill="var(--c)"${rim}/><text x="${(x + wide / 2).toFixed(1)}" y="${(y + 27).toFixed(1)}" text-anchor="middle" font-size="19" font-weight="800" fill="var(--on-c)">${label}</text></g>`;
  });
  return `<svg class="neck" viewBox="0 0 ${width} ${height}"><rect width="${width}" height="${height}" fill="var(--page-2)"/>${blocks.join('')}</svg>`;
}
