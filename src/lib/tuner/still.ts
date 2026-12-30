/** A piece of the strobe as a drawing that stands still, for the list of tools. Runs at build time. */
import { STRIPES } from './strobe';

const RAD = Math.PI / 180;
export function stillStrobe(width = 400, height = 174): string {
  const [x, y, radius] = [width / 2, height * 1.95, height * 1.87];
  const at = (r: number, degrees: number) => `${(x + r * Math.sin(degrees * RAD)).toFixed(1)} ${(y - r * Math.cos(degrees * RAD)).toFixed(1)}`;
  const depth = height * 0.215;
  const rings = STRIPES.map((step, i) => {
    const inner = radius - (STRIPES.length - i) * depth;
    const outer = inner + depth - 3;
    const count = Math.ceil(42 / step);
    return Array.from({ length: 2 * count + 1 }, (_, k) => {
      const [from, to] = [(k - count - 0.25) * step, (k - count + 0.25) * step];
      return `M${at(outer, from)}A${outer} ${outer} 0 0 1 ${at(outer, to)}L${at(inner, to)}A${inner} ${inner} 0 0 0 ${at(inner, from)}Z`;
    }).join('');
  }).join('');
  return `<svg class="neck" viewBox="0 0 ${width} ${height}"><defs><linearGradient id="strobe-shade"><stop stop-color="#071210"/><stop offset=".4" stop-color="#071210" stop-opacity="0"/><stop offset=".6" stop-color="#071210" stop-opacity="0"/><stop offset="1" stop-color="#071210"/></linearGradient></defs><rect width="${width}" height="${height}" fill="#071210"/><circle cx="${x}" cy="${y}" r="${radius}" fill="#181911"/><path d="${rings}" fill="#ffb84a"/><rect width="${width}" height="${height}" fill="url(#strobe-shade)" opacity=".85"/><path d="M${x} 0V${height}" stroke="#fff" stroke-opacity=".55" stroke-width="1.5"/></svg>`;
}
