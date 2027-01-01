/** Six open strings in perspective. */
import { PULLING, scored, shaper, type Pluck } from './motion';

const POINTS = 141;

/** Thickness in inches of a light bronze set, low E to high E. Only their proportions are used. */
export const GAUGES = [0.053, 0.042, 0.032, 0.024, 0.016, 0.012];
const WOUND = 4;

type V3 = [number, number, number];
interface View { eye: V3; at: V3; up: V3; fov: number }
/** The player's own view: low E nearest, the nut off to the left, the bridge away to the right. */
const WIDE: View = { eye: [-0.7, 1.4, 2.6], at: [0.3, 0, 0.42], up: [0.33, 1, 0], fov: 56 };
const TALL: View = { eye: [-0.7, 1.9, 2.6], at: [0.35, 0, 0.55], up: [0.95, 1, 0], fov: 70 };
const LENGTH = 6.6;
/** Space between two strings at the bridge, and how much closer they stand at the nut. */
const GAP = 0.5;
const NUT_TO_BRIDGE = 0.67;
/**
 * Which way a string swings, and how far for a pull of one. Low strings swing wider than high ones, and what is
 * played here never makes two of them touch.
 */
export const swingOf = (string: number): V3 => { const far = [0.14, 0.14, 0.13, 0.12, 0.11, 0.11][string]; return [0, far, far * 0.4]; };
/** Turns those gauges into sizes in the scene. */
export const THICK = 0.75;

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const minus = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V3): V3 => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };

/** Upright screens turn the strings steeper. */
export function viewFor(aspect: number): View {
  const k = Math.min(1, Math.max(0, (aspect - 0.5) / 0.9));
  const blend = (a: V3, b: V3): V3 => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
  return { eye: blend(TALL.eye, WIDE.eye), at: blend(TALL.at, WIDE.at), up: blend(TALL.up, WIDE.up), fov: mix(TALL.fov, WIDE.fov, k) };
}

/** Column-major matrix from the scene to the screen. */
export function lensFor(v: View, aspect: number) {
  const f = unit(minus(v.at, v.eye));
  const s = unit(cross(f, v.up));
  const u = cross(s, f);
  const t = 1 / Math.tan((v.fov * Math.PI) / 360);
  const n = 0.05;
  const far = 50;
  const k = (far + n) / (far - n);
  const rows = [
    [...s.map((a) => (a * t) / aspect), (-dot(s, v.eye) * t) / aspect],
    [...u.map((a) => a * t), -dot(u, v.eye) * t],
    [...f.map((a) => a * k), -dot(f, v.eye) * k - (2 * far * n) / (far - n)],
    [...f, -dot(f, v.eye)],
  ];
  return new Float32Array(16).map((_, i) => rows[i % 4][i >> 2]);
}

/** Where a place in the scene lands: x and y still to be divided by the third number, its distance. */
export const through = (m: Float32Array, p: V3): V3 => [0, 1, 3].map((r) => m[r] * p[0] + m[r + 4] * p[1] + m[r + 8] * p[2] + m[r + 12]) as V3;

/** Where the resting string is, from the nut (x = 0) to the bridge. The strings stand closer together at the nut. */
export const restAt = (string: number, x: number): V3 => [(x - 0.5) * LENGTH, 0, (2.5 - string) * GAP * mix(NUT_TO_BRIDGE, 1, x)];

const STRING = `#version 300 es
precision highp float;
// place along the string, which edge, and how far it is swung out when the shutter opens and when it closes
layout(location=0) in vec4 spot;
layout(location=1) in float slope;
uniform mat4 lens;
uniform vec3 swing;
uniform vec2 screen;
uniform float string, gauge;
out float vOff, vMoved, vPx, vAlong, vHaze;
void main() {
  float x = spot.x;
  // the same place as restAt
  vec3 rest = vec3((x - .5) * ${LENGTH}, 0., (2.5 - string) * ${GAP} * mix(${NUT_TO_BRIDGE}, 1., x));
  vec3 run = vec3(${LENGTH}, 0., (2.5 - string) * ${GAP} * (1. - ${NUT_TO_BRIDGE}));
  vec3 p = rest + swing * (spot.z + spot.w) * .5;
  vec4 here = lens * vec4(p, 1.);
  vec4 next = lens * vec4(p + (run + swing * slope) * .002, 1.);
  vec4 open = lens * vec4(rest + swing * spot.z, 1.);
  vec4 shut = lens * vec4(rest + swing * spot.w, 1.);
  vec2 way = normalize((next.xy / next.w - here.xy / here.w) * screen);
  vec2 side = vec2(-way.y, way.x);
  vPx = max(gauge * screen.y / here.w, .75);
  // pixels crossed while the shutter is open. At least one, which gives a still string its soft edge
  vMoved = max(abs(dot((shut.xy / shut.w - open.xy / open.w) * screen * .5, side)), 1.);
  vOff = spot.y * (vPx + vMoved * .5);
  here.xy += side * vOff * 2. / screen * here.w;
  gl_Position = here;
  vAlong = x * ${LENGTH};
  // the bridge end melts into the distance
  vHaze = 1. - smoothstep(.8, 1., x);
}`;

const STRING_INK = `#version 300 es
precision highp float;
in float vOff, vMoved, vPx, vAlong, vHaze;
uniform vec3 metal, shade, shine;
uniform float gauge, wound;
out vec4 color;
void main() {
  // the part of the swing during which the string covers this pixel, as on a photograph
  float from = max(-vMoved * .5, vOff - vPx), to = min(vMoved * .5, vOff + vPx);
  float cover = clamp((to - from) / vMoved, 0., 1.) * vHaze;
  float side = clamp((vOff - (from + to) * .5) / vPx, -1., 1.);
  float round_ = sqrt(1. - side * side);
  vec3 c = mix(shade, metal, clamp(round_ * (.6 + .5 * side), 0., 1.));
  c = mix(c, shine, pow(max(0., 1. - abs(side - .42) * 2.4), 2.) * .75);
  // a string that crosses more than its own width shows every side of itself at once: the average of the above
  c = mix(c, mix(mix(shade, metal, .47), shine, .1), smoothstep(.5, 1.5, vMoved * .5 / vPx));
  if (wound > .5) {
    // the wrap wire: about a third as thick as the whole string
    float u = vAlong / (gauge * .68) + side * .3;
    float w = abs(fract(u) - .5) * 2.;
    float turn = .5 + .62 * sqrt(max(0., 1. - w * w));
    c *= mix(1., turn, clamp(1.3 - fwidth(u) * 2., 0., 1.));
  }
  color = vec4(c * cover, cover);
}`;

export type Rgb = [number, number, number];
export interface Colors { wound: Rgb; plain: Rgb; shade: Rgb; shine: Rgb }

/** For browsers without WebGL 2: one still picture, in flat colors. */
export function drawStill(canvas: HTMLCanvasElement, width: number, height: number, ratio: number, time: number, c: Colors) {
  const g = canvas.getContext('2d');
  if (!g) return;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  g.scale(ratio, ratio);
  const lens = lensFor(viewFor(width / height), width / height);
  const shape = shaper(POINTS);
  const now = new Float32Array(POINTS * 2);
  for (let s = 5; s >= 0; s--) {
    shape.fill(s, scored(s, time), time, now, 0);
    const swing = swingOf(s);
    const spots = Array.from({ length: POINTS }, (_, i) => {
      const [a, b, far] = through(lens, restAt(s, i / (POINTS - 1)).map((v, k) => v + swing[k] * now[i * 2]) as V3);
      return { x: (a / far / 2 + 0.5) * width, y: (0.5 - b / far / 2) * height, half: Math.max(0.75, (GAUGES[s] * THICK * height) / far) };
    });
    const end = spots[POINTS - 1];
    const fade = spots[Math.round((POINTS - 1) * 0.8)];
    const ink = (s < WOUND ? c.wound : c.plain).map((n) => Math.round(n * 255)).join(' ');
    const paint = g.createLinearGradient(fade.x, fade.y, end.x, end.y);
    paint.addColorStop(0, `rgb(${ink})`);
    paint.addColorStop(1, `rgb(${ink} / 0)`);
    g.fillStyle = paint;
    g.beginPath();
    // up one edge of the string and back down the other
    for (const side of [1, -1])
      for (let k = 0; k < POINTS; k++) {
        const i = side > 0 ? k : POINTS - 1 - k;
        const [p, q, r] = [spots[i], spots[Math.max(0, i - 1)], spots[Math.min(POINTS - 1, i + 1)]];
        const long = Math.hypot(r.x - q.x, r.y - q.y);
        g.lineTo(p.x - ((r.y - q.y) / long) * p.half * side, p.y + ((r.x - q.x) / long) * p.half * side);
      }
    g.fill();
  }
}

export class StringScene {
  private gl: WebGL2RenderingContext;
  private program;
  private shape = shaper(POINTS);
  private open = new Float32Array(POINTS * 2);
  private shut = new Float32Array(POINTS * 2);
  /** Two corners for every point of every string: place, edge, swing when the shutter opens and closes, slope. */
  private corners = new Float32Array(6 * POINTS * 2 * 5);
  private extra: Pluck[][] = [[], [], [], [], [], []];
  private aspect = 1;
  private view = WIDE;
  private lens = new Float32Array(16);

  /** Null when this browser can't draw it. */
  static on(canvas: HTMLCanvasElement): StringScene | null {
    try {
      const gl = canvas.getContext('webgl2', { depth: false, antialias: false }); // the strings have soft edges of their own
      return gl && new StringScene(canvas, gl);
    } catch {
      return null;
    }
  }

  private constructor(private canvas: HTMLCanvasElement, gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.program = this.build(STRING, STRING_INK);
    gl.useProgram(this.program.p);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, this.corners.byteLength, gl.STREAM_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 20, 16);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  private build(vertex: string, fragment: string) {
    const gl = this.gl;
    const p = gl.createProgram();
    for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const s = gl.createShader(kind)!;
      gl.shaderSource(s, source);
      gl.compileShader(s);
      gl.attachShader(p, s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
    const at: Record<string, WebGLUniformLocation | null> = {};
    return { p, at: (name: string) => (at[name] ??= gl.getUniformLocation(p, name)) };
  }

  resize(width: number, height: number, ratio: number) {
    this.canvas.width = Math.round(width * ratio);
    this.canvas.height = Math.round(height * ratio);
    this.aspect = width / height;
    this.view = viewFor(this.aspect);
  }

  /** Plucks every string that a pointer moving from one spot to another passes over. Both are in -1 to 1. */
  brush(from: [number, number], to: [number, number], time: number) {
    // the line through both spots, as a plane through the eye: strings meet it at one place each
    const l: V3 = [from[1] - to[1], to[0] - from[0], from[0] * to[1] - from[1] * to[0]];
    const side = (string: number, x: number) => { const c = through(this.lens, restAt(string, x)); return { v: l[0] * c[0] + l[1] * c[1] + l[2] * c[2], c }; };
    for (let s = 0; s < 6; s++) {
      const start = side(s, 0).v;
      const place = start / (start - side(s, 1).v);
      if (!(place > 0.04 && place < 0.96)) continue;
      const { c } = side(s, place);
      if (c[2] <= 0) continue;
      const k = Math.abs(l[1]) > Math.abs(l[0]) ? (c[0] / c[2] - from[0]) / (to[0] - from[0]) : (c[1] / c[2] - from[1]) / (to[1] - from[1]);
      const mine = this.extra[s];
      if (k < 0 || k >= 1 || time < (mine.at(-1)?.at ?? -1)) continue;
      // right at an end a string is too stiff to pull this far
      mine.push({ at: time + PULLING, place: Math.min(0.88, Math.max(0.12, place)), pull: to[1] > from[1] ? 0.8 : -0.8 });
      if (mine.length > 3) mine.shift();
    }
  }

  private plucks(string: number, time: number) {
    const own = this.extra[string].filter((p) => p.at - PULLING <= time);
    const all = scored(string, time);
    return own.length ? [...all, ...own].sort((a, b) => a.at - b.at).slice(-3) : all;
  }

  /** Bends one string into the shape it has at a moment, seen through a shutter that closes then. */
  private bend(string: number, time: number, shutter: number) {
    const { open, shut, corners } = this;
    this.shape.fill(string, this.plucks(string, time - shutter), time - shutter, open, 0);
    this.shape.fill(string, this.plucks(string, time), time, shut, 0);
    for (let k = 0; k < POINTS * 2; k++) {
      const i = k >> 1;
      const to = (string * POINTS * 2 + k) * 5;
      corners[to] = i / (POINTS - 1);
      corners[to + 1] = k % 2 ? 1 : -1;
      corners[to + 2] = open[i * 2];
      corners[to + 3] = shut[i * 2];
      corners[to + 4] = (open[i * 2 + 1] + shut[i * 2 + 1]) / 2;
    }
  }

  /** `shutter`: the seconds one picture takes in. As long as it is on screen, fast swings blur from one into the next. */
  draw(time: number, shutter: number, c: Colors) {
    const { gl, canvas } = this;
    const { at } = this.program;
    // the eye wanders a little, which shows the depth
    const { eye, ...rest } = this.view;
    this.lens = lensFor({ ...rest, eye: [eye[0] + 0.1 * Math.sin(time * 0.17), eye[1] + 0.07 * Math.sin(time * 0.13), eye[2]] }, this.aspect);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniformMatrix4fv(at('lens'), false, this.lens);
    gl.uniform2f(at('screen'), canvas.width, canvas.height);
    gl.uniform3fv(at('shade'), c.shade);
    gl.uniform3fv(at('shine'), c.shine);
    for (let s = 0; s < 6; s++) this.bend(s, time, shutter);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.corners);
    // far to near, so the low E lies on top
    for (let s = 5; s >= 0; s--) {
      gl.uniform1f(at('string'), s);
      gl.uniform3fv(at('swing'), swingOf(s));
      gl.uniform3fv(at('metal'), s < WOUND ? c.wound : c.plain);
      gl.uniform1f(at('gauge'), GAUGES[s] * THICK);
      gl.uniform1f(at('wound'), s < WOUND ? 1 : 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, s * POINTS * 2, POINTS * 2);
    }
  }
}
