// The backdrop, printed in spray grain. Two places share one horizon: a dream of
// coloured sky, cloud and a setting record for the first and last screens, and a
// black stage with a glow on the floor while a game is on. On the reveal the
// glow and the sky take the colour of the song's decade.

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
vec3 spray(vec3 a, vec3 b, float t){ t = clamp(t,0.,1.); return mix(a, b, mix(t, step(gate,t), .8)); }

vec3 dream(float i){ i = mod(i,6.);
  return i<1. ? vec3(.06,.70,.66) : i<2. ? vec3(1.,.48,.10) : i<3. ? vec3(1.,.30,.45) : i<4. ? vec3(1.,.68,.10) : i<5. ? vec3(.78,.27,.90) : vec3(.40,.14,.88); }
vec3 tone(float i){ i = mod(i,3.); return i<1. ? uEra : i<2. ? uEraLo : uEraHi; }

vec3 bands(vec2 p){
  vec2 q = p + .24*vec2(noise(p*1.5+vec2(uTime*.03,2.)), noise(p*1.3+vec2(7.,-uTime*.024)));
  float s = q.y*3.6 - q.x*.75 + .42*sin(q.x*3.1+uTime*.05) + .8*noise(q*1.7+3.);
  float i = floor(s), f = fract(s);
  vec3 a = spray(mix(dream(i),tone(i),uEraMix), mix(dream(i+2.),tone(i+1.),uEraMix), pow(f,1.5));
  vec3 b = mix(dream(i+1.),tone(i+1.),uEraMix);
  return mix(a, b, smoothstep(1.-fwidth(s)*1.2, 1., f));
}

// How deep inside the cloud bank a point is; negative is open sky.
float cloud(vec2 p, float w, float seed, float lift){
  float id = floor(p.x/w), m = -1.;
  for(int k=-1;k<=1;k++){
    float n = id+float(k), h = hash(vec2(n,seed)), x = (n+.2+.6*hash(vec2(seed,n)))*w;
    float side = smoothstep(.18,.95,abs(x)/(uRes.x/uRes.y*.5));
    float r = w*(.55+.5*h);
    m = max(m, r - length((p-vec2(x, lift*side-.4*r))*vec2(1.,1.05)));
  }
  return m;
}

float blob(vec2 p, vec2 c, float r){ return length(p-c)-r; }
float blend(float a, float b, float k){ float h = clamp(.5+.5*(b-a)/k,0.,1.); return mix(b,a,h)-k*h*(1.-h); }

void main(){
  vec2 uv = gl_FragCoord.xy/uRes; float asp = uRes.x/uRes.y, px = 1./uRes.y;
  gate = speck(uvec2(gl_FragCoord.xy/uCell));
  vec2 p = vec2((uv.x-.5)*asp, uv.y-uHorizon);
  float up = max(p.y,0.), down = max(-p.y,0.), slim = min(1.,asp*.9);
  vec3 night = vec3(.020,.008,.034), col = night;

  if(p.y>=0.){
    // small flat confetti in the dark
    vec2 gr = p*5.2, c = floor(gr); float r = hash(c+9.);
    float d = length(fract(gr)-.5-(vec2(hash(c),hash(c+3.))-.5)*.7);
    vec3 fleck = r>.95 ? vec3(.97,.98,.10) : r>.9 ? vec3(1.) : r>.86 ? vec3(1.,.26,.7) : vec3(.06,.82,.8);
    if(r>.82) col = mix(col, fleck, smoothstep(.018+.02*hash(c+5.), .010, d));

    float top = uRise*(.82+.36*noise(vec2(p.x*1.9+4.,uTime*.04)));
    if(uRise>.01) col = spray(col, bands(p), smoothstep(top, top*.42, p.y));
    float glow = exp(-dot(p*vec2(.95/max(asp,.8)*1.5,2.9-uBass*.7),p*vec2(.95/max(asp,.8)*1.5,2.9-uBass*.7))*3.2)*uGlow;
    col = spray(col, mix(vec3(.86,.25,.66), uEra, uEraMix), glow);

    // the setting record
    float R = .165*slim; vec2 sp = p - vec2(0., -(1.-uDream)*R*1.2);
    float q = length(sp);
    col = spray(col, vec3(1.,.95,.98), exp(-max(q-R,0.)*13./slim)*.75*uDream*step(R,q));
    vec3 sun = spray(vec3(1.,.28,.62), vec3(1.,.74,.10), smoothstep(.15,1.,sp.y/R));
    float groove = smoothstep(.06,.0,abs(fract(q*62./slim)-.5)-.06)*step(R*.34,q);
    sun = mix(sun, sun*vec3(.86,.5,.72), groove*.55);
    sun = mix(sun, vec3(1.,.97,.72), smoothstep(px,-px,q-R*.34));
    sun = mix(sun, vec3(.20,.04,.42), smoothstep(px,-px,q-R*.11));
    col = mix(col, sun, smoothstep(px*1.2,-px*1.2,q-R)*step(.002,uDream));

    if(uDream>.01){
      float a = cloud(p-vec2(uTime*.002,0.), .17, 3., .20*uDream), b = cloud(p+vec2(uTime*.003,0.), .115, 11., .075*uDream);
      col = mix(col, spray(vec3(1.), vec3(1.,.62,.60), smoothstep(.02,.17,a+.03*p.x)), smoothstep(0.,px*2.,a)*uDream);
      col = mix(col, spray(vec3(1.,.99,.94), vec3(1.,.78,.22), smoothstep(.01,.12,b)), smoothstep(0.,px*2.,b)*uDream);
    }
  } else {
    float z = .17/(down+.0016), row = z*1.5+uScroll, f = fract(row), fw = fwidth(row);
    vec3 violet = mix(vec3(.36,.08,.90), uEraLo*.8+uEra*.1, uEraMix*.7);
    vec3 step_ = spray(violet, night*.6, smoothstep(.08,.9,f));
    col = mix(step_, violet*.62, smoothstep(.25,.7,fw));
    float x = p.x*z*1.35, xw = fwidth(x), l = abs(fract(x-.5)-.5)/xw;
    float line = (1.-smoothstep(.5,1.5,l)) + exp(-l*.28)*.28;
    col = mix(col, vec3(1.,.93,1.), line*(.85-.5*smoothstep(.2,.7,xw)));
    col *= uFloor*(1.-.55*smoothstep(.08,.55,down));
    col = spray(col, bands(vec2(p.x,down*1.4)), exp(-down*26.)*.55*uDream);
    float glow = exp(-dot(p*vec2(.9/max(asp,.8)*1.5,4.2),p*vec2(.9/max(asp,.8)*1.5,4.2))*3.)*uGlow*.55;
    col = spray(col, mix(vec3(.86,.25,.66), uEra, uEraMix), glow);
  }
  col = mix(col, vec3(1.,.95,1.), exp(-abs(p.y)*uRes.y*.42)*(.35+.65*uDream));

  // dark hills in the corners, lit along the edge
  if(uDream>.01){
    vec2 h = vec2(asp*.5-abs(p.x), uv.y); float s = step(0.,p.x)*.06, k = slim;
    float m = blend(blob(h,vec2(-.02,.05),(.22+s)*k), blob(h,vec2(.15,-.07),.17*k), .09);
    m = blend(m, blob(h,vec2(-.07,.30+s),.15*k), .08) + (1.-uDream)*.4;
    vec3 lit = spray(vec3(.46,.12,.95), vec3(.05,.72,.68), noise(h*7.+s*40.)*1.3-.15);
    vec3 hill = spray(lit, night*.5, smoothstep(.0,.085*k,-m));
    col = spray(col, vec3(.93,.85,1.), exp(-max(m,0.)*44.)*.5*step(0.,m));
    col = mix(col, hill, smoothstep(px,-px,m));
  }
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
      dream: { dream: 1, rise: 0.46, glow: 0, eraMix: 0, floor: 1 },
      stage: { dream: 0, rise: 0, glow: 0.95, eraMix: 0, floor: 0.62 },
      secret: { dream: 0, rise: 0, glow: 0.8, eraMix: 0, floor: 0.5 },
    }[mode];
    Object.assign(this.to, look, horizon && { horizon });
  }

  /** The decade floods in; less of it if you missed. */
  reveal(era, strong) {
    this.era = era;
    Object.assign(this.to, { dream: 0, rise: strong ? 0.2 : 0.07, glow: strong ? 1 : 0.7, eraMix: 1, floor: 0.55 });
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
