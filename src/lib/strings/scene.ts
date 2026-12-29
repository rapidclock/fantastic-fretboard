/** Six open strings in perspective, each trailing the shapes it has just been through. */
import { PULLING, scored, shaper, type Pluck } from './motion';

const POINTS = 141;
/** Past shapes kept for each string, and the seconds between them. */
const PAST = 92;
const STEP = 1 / 30;
const SPAN = PAST * STEP;

/** Thickness in inches of a light bronze set, low E to high E. Only their proportions are used. */
const GAUGES = [0.053, 0.042, 0.032, 0.024, 0.016, 0.012];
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
/** Which way a string swings, and which way its past shapes drift. */
const SWING: V3 = [0, 0.3, 0.12];
const DRIFT: V3 = [0, 0.15, 0];
const THICK = 0.55;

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

const PLACE = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
layout(location=0) in vec2 spot;
uniform sampler2D shapes;
uniform mat4 lens;
uniform vec3 swing, drift;
uniform float string, step_, shift, span;
uniform int newest;
const int PAST = ${PAST};
vec4 shapeOf(int i, int back) {
  int row = back == 0 ? int(string) : 6 + ((newest - back + 1 + PAST) % PAST) * 6 + int(string);
  return texelFetch(shapes, ivec2(i, row), 0);
}
float ageOf(int back) { return back == 0 ? 0. : float(back - 1) * step_ + shift; }
// pinned at both ends like the string itself
float loose(float x) { return 4. * x * (1. - x); }
vec3 placeOf(float x, float y, float age) {
  // the strings stand closer together at the nut (x = 0) than at the bridge
  float across = (2.5 - string) * ${GAP} * mix(${NUT_TO_BRIDGE}, 1., x);
  return vec3((x - .5) * ${LENGTH}, 0., across) + swing * y + drift * (age / span) * loose(x);
}
// the bridge end melts into the distance
float hazeAt(float x) { return 1. - smoothstep(.8, 1., x); }
// the way the resting string runs
vec3 runOf() { return vec3(${LENGTH}, 0., (2.5 - string) * ${GAP} * (1. - ${NUT_TO_BRIDGE})); }
`;

/** The same place as placeOf in the shaders, for the resting string. */
export const restAt = (string: number, x: number): V3 => [(x - 0.5) * LENGTH, 0, (2.5 - string) * GAP * mix(NUT_TO_BRIDGE, 1, x)];

const RIBBON = PLACE + `
uniform vec3 eye;
out float vAge, vHaze, vEnergy;
out vec3 vNormal, vLook;
void main() {
  int i = int(spot.x), back = int(spot.y);
  vec4 s = shapeOf(i, back);
  float x = spot.x / ${POINTS - 1}.;
  float age = ageOf(back);
  vec3 p = placeOf(x, s.x, age);
  vec3 along = runOf() + swing * s.y + drift * (age / span) * (4. - 8. * x);
  vec3 later = drift * loose(x) - swing * s.z * 9.;
  vNormal = cross(along, later);
  vLook = eye - p;
  vAge = age;
  vEnergy = clamp(abs(s.x) * .25 + abs(s.y) * .28 + abs(s.z) * .5, 0., 1.);
  gl_Position = lens * vec4(p, 1.);
  vHaze = hazeAt(x);
}`;

const RIBBON_INK = `#version 300 es
precision highp float;
in float vAge, vHaze, vEnergy;
in vec3 vNormal, vLook;
uniform vec3 metal, hot, dim, lit;
uniform float phase, gapT, span, fill, ink, glow;
out vec4 color;
void main() {
  float u = phase - vAge / gapT;
  float w = fwidth(u);
  float line = 1. - smoothstep(.3, 1.2, abs(fract(u + .5) - .5) / w);
  // where lines crowd closer than a pixel, an even tone instead of a moire
  line = mix(.45, line, clamp(.5 / w, 0., 1.));
  float left = pow(1. - vAge / span, 1.4) * vHaze;
  vec3 n = normalize(vNormal), look = normalize(vLook);
  if (dot(n, look) < 0.) n = -n;
  const vec3 sun = vec3(-.303, .808, .505);
  float sheen = pow(max(0., dot(reflect(-sun, n), look)), 8.);
  vec3 cloth = mix(dim, lit, .5 + .5 * dot(n, sun)) + lit * sheen * .4;
  float busy = smoothstep(.02, .3, vEnergy);
  float af = fill * busy * left;
  float al = line * ink * left * mix(.12, 1., busy);
  color = vec4(cloth * af * (1. - al) + mix(metal, hot, vEnergy) * al, (af + al - af * al) * glow);
}`;

const STRING = PLACE + `
uniform vec2 screen;
uniform float gauge;
out float vSide, vAlong, vHaze, vPx;
void main() {
  int i = int(spot.x);
  vec4 s = shapeOf(i, 0);
  float x = spot.x / ${POINTS - 1}.;
  vec3 p = placeOf(x, s.x, 0.);
  vec4 here = lens * vec4(p, 1.);
  vec4 next = lens * vec4(p + (runOf() + swing * s.y) * .002, 1.);
  vec2 way = normalize((next.xy / next.w - here.xy / here.w) * screen);
  float px = max(gauge * screen.y / here.w, .75);
  // half a pixel extra on each side for a soft edge
  float reach = px + .5;
  here.xy += vec2(-way.y, way.x) * spot.y * reach * 2. / screen * here.w;
  gl_Position = here;
  vSide = spot.y * reach / px; vPx = px; vAlong = x * ${LENGTH};
  vHaze = hazeAt(x);
}`;

const STRING_INK = `#version 300 es
precision highp float;
in float vSide, vAlong, vHaze, vPx;
uniform vec3 metal, shade, shine;
uniform float gauge, wound;
out vec4 color;
void main() {
  float r = min(abs(vSide), 1.);
  float cover = clamp((1. - abs(vSide)) * vPx + .5, 0., 1.) * vHaze;
  float round_ = sqrt(1. - r * r);
  vec3 c = mix(shade, metal, clamp(round_ * (.6 + .5 * vSide), 0., 1.));
  c = mix(c, shine, pow(max(0., 1. - abs(vSide - .42) * 2.4), 2.) * .75);
  if (wound > .5) {
    // the wrap wire: about a third as thick as the whole string
    float u = vAlong / (gauge * .68) + vSide * .3;
    float w = abs(fract(u) - .5) * 2.;
    float turn = .5 + .62 * sqrt(max(0., 1. - w * w));
    c *= mix(1., turn, clamp(1.3 - fwidth(u) * 2., 0., 1.));
  }
  color = vec4(c * cover, cover);
}`;

export type Rgb = [number, number, number];
export interface Colors { wound: Rgb; plain: Rgb; hot: Rgb; dim: Rgb; lit: Rgb; shade: Rgb; shine: Rgb; fill: number; ink: number; glow: number }

/** For browsers without WebGL 2: one still picture, drawn with plain lines. */
export function drawStill(canvas: HTMLCanvasElement, width: number, height: number, ratio: number, time: number, c: Colors) {
  const g = canvas.getContext('2d');
  if (!g) return;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  g.scale(ratio, ratio);
  const lens = lensFor(viewFor(width / height), width / height);
  const shape = shaper(POINTS);
  const now = new Float32Array(POINTS * 4);
  const ink = (v: Rgb) => `rgb(${v.map((n) => Math.round(n * 255)).join(' ')})`;
  for (let s = 5; s >= 0; s--)
    for (let back = PAST - 2; back >= 0; back -= 2) {
      const at = time - back * STEP;
      shape.fill(s, scored(s, at), at, now, 0);
      g.beginPath();
      let wide = 1;
      for (let i = 0; i < POINTS; i++) {
        const x = i / (POINTS - 1);
        const p = restAt(s, x).map((v, k) => v + SWING[k] * now[i * 4] + (DRIFT[k] * back * 4 * x * (1 - x)) / PAST) as V3;
        const [a, b, d] = through(lens, p);
        if (d < 0.05) continue;
        g.lineTo((a / d / 2 + 0.5) * width, (0.5 - b / d / 2) * height);
        wide = (GAUGES[s] * THICK * height) / d;
      }
      g.lineWidth = back ? 1 : Math.max(1.2, wide);
      g.globalAlpha = back ? 0.7 * (1 - back / PAST) ** 1.4 : 1;
      g.strokeStyle = ink(back && back < PAST / 2 ? c.hot : s < WOUND ? c.wound : c.plain);
      g.stroke();
    }
}

export class StringScene {
  private gl: WebGL2RenderingContext;
  private ribbon; private string;
  private shape = shaper(POINTS);
  private live = new Float32Array(POINTS * 6 * 4);
  private row = new Float32Array(POINTS * 6 * 4);
  private last = -1;
  private extra: Pluck[][] = [[], [], [], [], [], []];
  private aspect = 1;
  private view = WIDE;
  private lens = new Float32Array(16);
  private buffers;

  /** Null when this browser can't draw it. */
  static on(canvas: HTMLCanvasElement): StringScene | null {
    try {
      const gl = canvas.getContext('webgl2', { depth: false });
      return gl && new StringScene(canvas, gl);
    } catch {
      return null;
    }
  }

  private constructor(private canvas: HTMLCanvasElement, gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.ribbon = this.program(RIBBON, RIBBON_INK);
    this.string = this.program(STRING, STRING_INK);
    const grid: number[] = [];
    for (let j = 0; j <= PAST; j++) for (let i = 0; i < POINTS; i++) grid.push(i, j);
    const faces: number[] = [];
    // oldest first, so newer shapes cover older ones
    for (let j = PAST - 1; j >= 0; j--)
      for (let i = 0; i < POINTS - 1; i++) {
        const a = j * POINTS + i;
        const b = a + POINTS;
        faces.push(a, a + 1, b, b, a + 1, b + 1);
      }
    const strip: number[] = [];
    for (let i = 0; i < POINTS; i++) strip.push(i, -1, i, 1);
    const make = (kind: number, data: BufferSource) => { const b = gl.createBuffer(); gl.bindBuffer(kind, b); gl.bufferData(kind, data, gl.STATIC_DRAW); return b; };
    this.buffers = { grid: make(gl.ARRAY_BUFFER, new Float32Array(grid)), strip: make(gl.ARRAY_BUFFER, new Float32Array(strip)), count: faces.length };
    make(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(faces));
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, POINTS, 6 * (PAST + 1));
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.enableVertexAttribArray(0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  private program(vertex: string, fragment: string) {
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
      mine.push({ at: time + PULLING, place, pull: to[1] > from[1] ? 0.8 : -0.8 });
      if (mine.length > 3) mine.shift();
    }
  }

  private plucks(string: number, time: number) {
    const own = this.extra[string].filter((p) => p.at - PULLING <= time);
    const all = scored(string, time);
    return own.length ? [...all, ...own].sort((a, b) => a.at - b.at).slice(-3) : all;
  }

  private shapes(time: number, out: Float32Array) {
    for (let s = 0; s < 6; s++) this.shape.fill(s, this.plucks(s, time), time, out, s * POINTS * 4);
  }

  draw(time: number, c: Colors) {
    const { gl, canvas } = this;
    // the eye wanders a little, which shows the depth
    const { eye, ...rest } = this.view;
    const here: V3 = [eye[0] + 0.1 * Math.sin(time * 0.17), eye[1] + 0.07 * Math.sin(time * 0.13), eye[2]];
    this.lens = lensFor({ ...rest, eye: here }, this.aspect);
    const now = Math.floor(time / STEP);
    // shapes never change once they are in the past, so only the new ones are worked out
    for (let k = Math.max(this.last + 1, now - PAST + 1); k <= now; k++) {
      this.shapes(k * STEP, this.row);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 6 + (((k % PAST) + PAST) % PAST) * 6, POINTS, 6, gl.RGBA, gl.FLOAT, this.row);
    }
    this.last = now;
    this.shapes(time, this.live);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, POINTS, 6, gl.RGBA, gl.FLOAT, this.live);

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    for (const pr of [this.ribbon, this.string]) {
      gl.useProgram(pr.p);
      gl.uniformMatrix4fv(pr.at('lens'), false, this.lens);
      gl.uniform3fv(pr.at('swing'), SWING);
      gl.uniform3fv(pr.at('drift'), DRIFT);
      gl.uniform1f(pr.at('step_'), STEP);
      gl.uniform1f(pr.at('shift'), time - now * STEP);
      gl.uniform1f(pr.at('span'), SPAN);
      gl.uniform1i(pr.at('newest'), now % PAST);
    }
    const r = this.ribbon;
    const t = this.string;
    gl.useProgram(r.p);
    gl.uniform3fv(r.at('eye'), here);
    gl.uniform1f(r.at('gapT'), STEP * 2);
    gl.uniform1f(r.at('phase'), (time / (STEP * 2)) % 1);
    gl.uniform1f(r.at('fill'), c.fill);
    gl.uniform1f(r.at('ink'), c.ink);
    gl.uniform1f(r.at('glow'), c.glow);
    gl.uniform3fv(r.at('hot'), c.hot);
    gl.uniform3fv(r.at('dim'), c.dim);
    gl.uniform3fv(r.at('lit'), c.lit);
    gl.useProgram(t.p);
    gl.uniform2f(t.at('screen'), canvas.width, canvas.height);
    gl.uniform3fv(t.at('shade'), c.shade);
    gl.uniform3fv(t.at('shine'), c.shine);
    // far to near, so the low E lies on top
    for (let s = 5; s >= 0; s--) {
      const metal = s < WOUND ? c.wound : c.plain;
      gl.useProgram(r.p);
      gl.uniform1f(r.at('string'), s);
      gl.uniform3fv(r.at('metal'), metal);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.grid);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.drawElements(gl.TRIANGLES, this.buffers.count, gl.UNSIGNED_SHORT, 0);
      gl.useProgram(t.p);
      gl.uniform1f(t.at('string'), s);
      gl.uniform3fv(t.at('metal'), metal);
      gl.uniform1f(t.at('gauge'), GAUGES[s] * THICK);
      gl.uniform1f(t.at('wound'), s < WOUND ? 1 : 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.strip);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, POINTS * 2);
    }
  }
}
