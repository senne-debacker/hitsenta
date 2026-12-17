// The backdrop. Two places share one horizon: a quiet dusk with a setting record
// for the first and last screens, and a dark stage with a glow while a game is
// on. On the reveal the glow takes the colour of the song's decade. Below the
// horizon it stays plain and dark, because that is where the controls go.

import { ERAS, INKS, rgb } from './palette.js';

const VERT = `#version 300 es
in vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }`;

const FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes; uniform float uTime, uHorizon, uScroll, uDream, uRise, uGlow, uBass, uEraMix, uCell, uFloor;
uniform vec3 uEra, uEraHi, uEraLo;
out vec4 o;

float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }

// Integer hash: no visible pattern, however large the screen.
float speck(uvec2 q){ q = q*1664525u+1013904223u; q.x += q.y*1664525u; q.y += q.x*1664525u; q ^= q>>16u; q.x += q.y*1664525u; q.y += q.x*1664525u; q ^= q>>16u; return float(q.x>>8u)/16777216.; }
float gate;                       // this pixel's speck of grain
vec3 spray(vec3 a, vec3 b, float t){ t = clamp(t,0.,1.); return mix(a, b, mix(t, step(gate,t), .16)); }

// The sky from the horizon (0) up to the night (1), or the same in a decade's inks.
vec3 sky(float t){
  vec3 a = mix(vec3(1.,.60,.30), uEra, uEraMix), b = mix(vec3(.93,.30,.53), mix(uEra,uEraLo,.6), uEraMix);
  vec3 c = mix(vec3(.36,.12,.56), uEraLo*.55, uEraMix), d = vec3(.027,.016,.059);
  t = clamp(t,0.,1.);
  return t<.3 ? mix(a,b,t/.3) : t<.62 ? mix(b,c,(t-.3)/.32) : mix(c,d,(t-.62)/.38);
}
// Broad, slow waves: each step is a flat tone, only a shade from the next.
vec3 waves(vec2 p, float height){
  float v = p.y/height + .16*(noise(vec2(p.x*1.1+uTime*.012,p.y*1.6+3.))-.5) + .05*sin(p.x*1.7+1.);
  float s = v*6., i = floor(s), f = fract(s);
  return mix(sky(v), sky((i+smoothstep(.0,1.,f))/6.), .85);
}

// How deep inside the cloud bank a point is; negative is open sky.
float cloud(vec2 p, float w){
  float id = floor(p.x/w), m = -1.;
  for(int k=-1;k<=1;k++){
    float n = id+float(k), h = hash(vec2(n,3.)), x = (n+.2+.6*hash(vec2(3.,n)))*w;
    float side = smoothstep(.3,1.,abs(x)/(uRes.x/uRes.y*.5)), r = w*(.5+.4*h);
    m = max(m, r - length((p-vec2(x, .13*side-.55*r))*vec2(1.,1.1)));
  }
  return m;
}

void main(){
  vec2 uv = gl_FragCoord.xy/uRes; float asp = uRes.x/uRes.y, px = 1./uRes.y;
  gate = speck(uvec2(gl_FragCoord.xy/uCell));
  vec2 p = vec2((uv.x-.5)*asp, uv.y-uHorizon);
  float down = max(-p.y,0.), slim = min(1.,asp*.9);
  vec3 night = vec3(.027,.016,.059), col = night;
  vec3 haze = mix(vec3(.42,.16,.62), uEra*.75, uEraMix);
  vec2 g = p*vec2(1.5/max(asp,.8),1.);

  if(p.y>=0.){
    vec2 gr = p*6.; vec2 c = floor(gr); float r = hash(c+9.);
    float star = r>.9 ? smoothstep(.014,.006,length(fract(gr)-.5-(vec2(hash(c),hash(c+3.))-.5)*.7)) : 0.;
    if(uRise>.01) col = spray(col, waves(p,uRise), smoothstep(uRise*1.05, uRise*.6, p.y));
    col = mix(col, vec3(.8,.76,.95), star*.6*smoothstep(uRise*.6,uRise*1.1,p.y+.02));
    col = spray(col, haze, exp(-dot(g*vec2(1.,2.4-uBass*.4),g*vec2(1.,2.4-uBass*.4))*4.)*uGlow);

    // the setting record
    float R = .165*slim; vec2 sp = p - vec2(0., -(1.-uDream)*R*1.2);
    float q = length(sp);
    col = mix(col, vec3(1.,.84,.66), exp(-max(q-R,0.)*11./slim)*.4*uDream*step(R,q));
    vec3 sun = mix(vec3(1.,.42,.50), vec3(1.,.83,.38), smoothstep(.0,1.,sp.y/R));
    sun *= 1.-.09*smoothstep(.12,.0,abs(fract(q*48./slim)-.5)-.04)*step(R*.36,q);
    sun = mix(sun, vec3(1.,.95,.80), smoothstep(px,-px,q-R*.36));
    sun = mix(sun, vec3(.45,.13,.42), smoothstep(px,-px,q-R*.10));
    col = mix(col, sun, smoothstep(px*1.2,-px*1.2,q-R)*step(.002,uDream));

    if(uDream>.01){
      float k = min(1.,asp*.72), a = cloud(p/k-vec2(uTime*.0016,0.), .2)*k;
      vec3 puff = spray(vec3(1.,.72,.66), vec3(.80,.30,.55), smoothstep(-.01,.12,a));
      col = mix(col, mix(puff, vec3(.62,.22,.58), smoothstep(.10,.0,p.y)*.6), smoothstep(0.,px*2.,a)*uDream);
    }
  } else {
    float z = .17/(down+.0016);
    vec2 f = vec2(p.x*z*1.1, z*1.2+uScroll), fw = fwidth(f), l = abs(fract(f-.5)-.5)/fw;
    vec2 thin = (1.-smoothstep(vec2(.4),vec2(1.4),l))*(1.-smoothstep(.15,.6,fw));
    vec3 tone = mix(vec3(.46,.30,.86), uEra*.8+.1, uEraMix*.8);
    col = spray(col, mix(vec3(.50,.17,.50),haze,max(uEraMix,1.-uDream)), exp(-down*(10.+uDream*12.))*(.55*uDream+.42*uGlow)*exp(-g.x*g.x*(1.6-uDream)));
    col = mix(col, tone, max(thin.x,thin.y)*uFloor*exp(-down*6.));
  }
  col = mix(col, mix(vec3(1.,.86,.80),haze+.25,max(uEraMix,1.-uDream)), exp(-abs(p.y)*uRes.y*.5)*(.25+.5*uDream));
  o = vec4(col,1.);
}`;

export class Scene {
  constructor(canvas) {
    this.canvas = canvas;
    this.still = matchMedia('(prefers-reduced-motion: reduce)');
    this.now = { dream: 1, rise: 0.5, glow: 0, eraMix: 0, floor: 1, horizon: 0.5 };
    this.to = { ...this.now };
    this.era = 3; this.bass = 0;
    this.scroll = 0; this.time = 20; this.scale = 1;
    this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!this.gl || !this.#build()) { this.gl = null; canvas.classList.add('flat'); return; }
    addEventListener('resize', () => this.#size());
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
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.bindAttribLocation(prog, 0, 'a');
    gl.vertexAttribPointer(gl.getAttribLocation(prog, 'a'), 2, gl.FLOAT, false, 0, 0);
    this.u = Object.fromEntries(['uRes', 'uTime', 'uHorizon', 'uScroll', 'uDream', 'uRise', 'uGlow', 'uBass', 'uEraMix', 'uCell', 'uFloor', 'uEra', 'uEraHi', 'uEraLo'].map((n) => [n, gl.getUniformLocation(prog, n)]));
    return true;
  }

  #size() {
    // Grain hides a lot: more than 1.4 million pixels only costs battery.
    const d = (this.d = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(1.4e6 / (innerWidth * innerHeight))) * this.scale);
    this.canvas.width = Math.round(innerWidth * d);
    this.canvas.height = Math.round(innerHeight * d);
  }

  /** dream: first and last screens. stage: rooms and setup. secret: a song is playing. */
  set(mode, horizon) {
    const look = {
      dream: { dream: 1, rise: 0.5, glow: 0, eraMix: 0, floor: 0.4 },
      stage: { dream: 0, rise: 0, glow: 0.35, eraMix: 0, floor: 0.22 },
      secret: { dream: 0, rise: 0, glow: 0.75, eraMix: 0, floor: 0.45 },
    }[mode];
    Object.assign(this.to, look, horizon && { horizon });
  }

  /** Keep the horizon exactly on a spot of the page, also while it scrolls. */
  pin(horizon) { this.to.horizon = this.now.horizon = horizon; }

  /** The decade floods in; less of it if you missed. */
  reveal(era, strong) {
    this.era = era;
    Object.assign(this.to, { dream: 0, rise: 0, glow: strong ? 1.1 : 0.45, eraMix: 1, floor: 0.4 });
  }

  draw(dt, levels) {
    const calm = this.still.matches, now = this.now;
    if (!calm) this.time += dt;
    const ease = calm ? 1 : 1 - Math.exp(-dt * 3.4);
    for (const k in now) now[k] += (this.to[k] - now[k]) * ease;
    this.bass += ((calm ? 0 : levels[0]) - this.bass) * Math.min(1, dt * 12);
    let sum = 0;
    for (let i = 0; i < 8; i++) sum += levels[i];
    if (!calm) this.scroll += dt * (0.1 + sum * 0.1);
    if (!this.gl) return;
    this.#adapt(dt);
    const gl = this.gl, u = this.u, one = (n, v) => gl.uniform1f(u[n], v);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.uniform2f(u.uRes, this.canvas.width, this.canvas.height);
    one('uTime', this.time); one('uHorizon', now.horizon); one('uScroll', this.scroll % 1000);
    one('uDream', now.dream); one('uRise', now.rise); one('uGlow', now.glow); one('uBass', this.bass);
    one('uEraMix', now.eraMix); one('uFloor', now.floor); one('uCell', Math.max(1, this.d * 1.1));
    gl.uniform3fv(u.uEra, rgb(ERAS[this.era].hex)); gl.uniform3fv(u.uEraHi, rgb(INKS[this.era][0])); gl.uniform3fv(u.uEraLo, rgb(INKS[this.era][1]));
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
