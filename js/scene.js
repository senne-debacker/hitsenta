// The room: one sheet of grid that hangs flat as a wall, curves down and runs
// towards you as a floor. The disc throws its colours on it, so the lines near
// the disc light up, and every bass hit sends a ripple through them. On the
// reveal the light takes the colour of the song's decade.

import { ERAS, rgb } from './palette.js';

const VERT = `#version 300 es
in vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }`;

// The room in eye heights: how far the floor runs, the radius of the curve, the lens.
const FLOOR = 5.5, BEND = 2, LENS = 1.2, RINGS = 4;

const FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes, uFrom; uniform float uHorizon, uEye, uScroll, uLines, uLight, uSize, uTurn, uEraMix;
uniform vec3 uEra; uniform vec2 uRing[${RINGS}];
out vec4 o;
const float Z = ${FLOOR.toFixed(2)}, R = ${BEND.toFixed(2)}, F = ${LENS.toFixed(2)};

// Integer hash: no visible pattern, however large the screen.
float speck(uvec2 q){ q = q*1664525u+1013904223u; q.x += q.y*1664525u; q.y += q.x*1664525u; q ^= q>>16u; q.x += q.y*1664525u; q.y += q.x*1664525u; q ^= q>>16u; return float(q.x>>8u)/16777216.; }

// Where a line of sight meets the sheet: (across, along, distance).
vec3 sheet(vec2 p){
  float t = p.y<0. ? -1./p.y : 1e6;
  if(F*t<Z) return vec3(p.x*t, F*t, t);
  float cy = R-1., A = dot(vec2(p.y,F),vec2(p.y,F)), B = p.y*cy+F*Z, D = B*B-A*(cy*cy+Z*Z-R*R);
  if(D>=0.){ t = (B+sqrt(D))/A; float y = p.y*t; if(y<=cy) return vec3(p.x*t, Z+R*atan(F*t-Z, cy-y), t); }
  t = (Z+R)/F; return vec3(p.x*t, Z+R*1.5708+p.y*t-cy, t);
}

void main(){
  vec2 uv = gl_FragCoord.xy/uRes, p = vec2((uv.x-.5)*uRes.x/uRes.y, uv.y-uHorizon);
  vec3 s = sheet(p); vec2 at = s.xy + vec2(uEye,0.);

  vec2 q = at-uFrom; float r = length(q)+1e-4, lift = 0.;
  vec2 push = vec2(0.);
  for(int i=0;i<${RINGS};i++){ float d = (r-uRing[i].x)/.55, k = uRing[i].y*exp(-d*d); push += q/r*k*.17; lift += k; }

  vec2 g = (at-push+vec2(0.,uScroll))*2., w = fwidth(g), l = abs(fract(g-.5)-.5)/w;
  vec2 thin = (1.-smoothstep(vec2(.35),vec2(1.25),l))*(1.-smoothstep(.12,.5,w));
  float line = max(thin.x,thin.y);

  // the disc's light: streaks of colour that fade with the distance
  float a = atan(q.y,q.x), n = r/uSize;
  vec3 iris = .55+.45*cos(a*2.+uTurn*2.+n*2.4+vec3(0.,2.1,4.2));
  iris *= .62+.38*sin(a*5.-uTurn+1.);
  iris = mix(iris, uEra, uEraMix);
  float glow = uLight*exp(-max(n-.42,0.)*2.6);

  float near = smoothstep(1.6,3.4,s.y);                    // the floor under the controls stays quiet
  vec3 col = vec3(.078,.078,.087)*(.84+.3*smoothstep(0.,1.,1.-length((uv-vec2(.5,.56))*vec2(1.1,1.3))));
  col += iris*glow*.085*near;
  vec3 ink = mix(vec3(.80,.80,.88), iris*1.35, clamp(glow*1.5,0.,1.));
  col = mix(col, ink, line*min(1.,uLines*(.5+.5*near)+glow*.42*near+lift*.22));
  o = vec4(col+(speck(uvec2(gl_FragCoord.xy))-.5)*.014, 1.);
}`;

/** The same trace as in the shader, to find where on the sheet a spot of the screen is. */
function sheet(x, y) {
  let t = y < 0 ? -1 / y : 1e6;
  if (LENS * t < FLOOR) return [x * t, LENS * t, t];
  const cy = BEND - 1, A = y * y + LENS * LENS, B = y * cy + LENS * FLOOR, D = B * B - A * (cy * cy + FLOOR * FLOOR - BEND * BEND);
  if (D >= 0) { t = (B + Math.sqrt(D)) / A; if (y * t <= cy) return [x * t, FLOOR + BEND * Math.atan2(LENS * t - FLOOR, cy - y * t), t]; }
  t = (FLOOR + BEND) / LENS;
  return [x * t, FLOOR + BEND * 1.5708 + y * t - cy, t];
}

const LOOKS = {
  home: { lines: 0.21, light: 1, eraMix: 0 },      // first and last screens
  stage: { lines: 0.19, light: 0.4, eraMix: 0 },     // rooms and setup
  secret: { lines: 0.22, light: 1, eraMix: 0 },    // a song is playing
};
const UNIFORMS = ['uRes', 'uFrom', 'uHorizon', 'uEye', 'uScroll', 'uLines', 'uLight', 'uSize', 'uTurn', 'uEraMix', 'uEra', 'uRing'];

export class Scene {
  constructor(canvas) {
    this.canvas = canvas;
    this.still = matchMedia('(prefers-reduced-motion: reduce)');
    this.now = { ...LOOKS.home, horizon: 0.6, x: 0.5, y: 0.5, size: 0.5, eye: 0 };
    this.to = { ...this.now };
    this.era = 3; this.scroll = 0; this.scale = 1;
    this.rings = Array.from({ length: RINGS }, () => ({ r: 0, k: 0 })); this.slow = 0; this.rest = 0;
    this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!this.gl || !this.#build()) { this.gl = null; canvas.classList.add('flat'); return; }
    addEventListener('resize', () => this.#size());
    // Looking around a little shows that the room is deep.
    if (matchMedia('(pointer: fine)').matches) addEventListener('pointermove', (e) => { this.to.eye = this.still.matches ? 0 : (e.clientX / innerWidth - 0.5) * 0.5; }, { passive: true });
    this.#size();
  }

  #build() {
    const gl = this.gl, prog = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(s)); return false; }
      gl.attachShader(prog, s);
    }
    gl.bindAttribLocation(prog, 0, 'a');
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.u = Object.fromEntries(UNIFORMS.map((n) => [n, gl.getUniformLocation(prog, n)]));
    return true;
  }

  #size() {
    // Thin lines need the pixels; past 3.2 million they only cost battery.
    const d = Math.min(devicePixelRatio || 1, 2, Math.sqrt(3.2e6 / (innerWidth * innerHeight))) * this.scale;
    this.canvas.width = Math.round(innerWidth * d);
    this.canvas.height = Math.round(innerHeight * d);
  }

  set(look, horizon) { Object.assign(this.to, LOOKS[look], horizon && { horizon }); }

  /** The light takes the colour of the decade; less of it if you missed. */
  reveal(era, strong) {
    this.era = era;
    Object.assign(this.to, { lines: 0.2, light: strong ? 1.6 : 0.6, eraMix: 1 });
  }

  /** lamp: where the disc is on the page, as {x, y, size} in pixels; null leaves the light where it was. */
  draw(dt, levels, lamp, turn) {
    const calm = this.still.matches, now = this.now, to = this.to, bass = calm ? 0 : levels[0];
    if (lamp) Object.assign(to, { x: lamp.x / innerWidth, y: 1 - lamp.y / innerHeight, size: lamp.size / innerHeight });
    if (lamp && !this.placed) { this.placed = true; now.x = to.x; now.y = to.y; now.size = to.size; }
    const ease = calm ? 1 : 1 - Math.exp(-dt * 4);
    for (const k in now) now[k] += (to[k] - now[k]) * ease;
    if (!calm) this.scroll = (this.scroll + dt * (0.03 + bass * 0.12)) % 1000;

    // A hit is bass that jumps well above what it has been doing.
    this.slow += (bass - this.slow) * Math.min(1, dt * 2.5); this.rest -= dt;
    if (bass > 0.22 && bass > this.slow * 1.25 && this.rest < 0) { const old = this.rings.reduce((a, b) => (a.k < b.k ? a : b)); old.r = now.size * 1.5; old.k = Math.min(1, bass * 1.2); this.rest = 0.3; }
    for (const ring of this.rings) { ring.r += dt * 5.5; ring.k *= Math.exp(-dt * 1.5); }
    if (!this.gl) return;
    this.#adapt(dt);

    const gl = this.gl, u = this.u, one = (n, v) => gl.uniform1f(u[n], v);
    const [x, y, far] = sheet((now.x - 0.5) * innerWidth / innerHeight, now.y - now.horizon);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.uniform2f(u.uRes, this.canvas.width, this.canvas.height);
    gl.uniform2f(u.uFrom, x + now.eye, y);
    one('uHorizon', now.horizon); one('uEye', now.eye); one('uScroll', this.scroll); one('uLines', now.lines);
    one('uLight', now.light); one('uSize', Math.max(0.1, now.size * far)); one('uTurn', turn); one('uEraMix', now.eraMix);
    gl.uniform3fv(u.uEra, rgb(ERAS[this.era].hex));
    gl.uniform2fv(u.uRing, this.rings.flatMap((g) => [g.r, g.k]));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /**
   * Trade sharpness for smoothness on slower machines. Some browsers cap every
   * page at 30 frames a second; there it would gain nothing, so a step that
   * doesn't help is taken back and that's the end of it.
   */
  #adapt(dt) {
    if (this.settled || dt > 0.09) return;
    this.sum = (this.sum ?? 0) + dt; this.n = (this.n ?? 0) + 1;
    if (this.n < 45) return;
    const mean = this.sum / this.n;
    this.sum = this.n = 0;
    if (this.before && mean > this.before * 0.85) { this.scale = this.was; this.settled = true; this.#size(); return; }
    this.before = 0;
    if (mean > 0.024 && this.scale > 0.4) { this.before = mean; this.was = this.scale; this.scale *= 0.7; this.#size(); }
  }
}
