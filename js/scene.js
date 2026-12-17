// The room everything happens in: a rail of eight lights, one per decade,
// throwing beams up through haze over a glowing floor. While a track is secret
// the beams follow the music in plain white-violet; on the reveal, the right
// decade's lamp flares in its own colour.

import { ERAS, rgb } from './palette.js';

const VERT = `#version 300 es
in vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }`;

const FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes; uniform float uTime, uHorizon, uScroll, uTint, uFlash;
uniform float uLevel[8]; uniform vec3 uCol[8]; uniform vec3 uFlashCol;
out vec4 o;

float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }

vec3 era(float u){ float x = clamp(u,0.,1.)*7.; int i = int(min(floor(x),6.)); return mix(uCol[i], uCol[i+1], smoothstep(0.,1.,x-float(i))); }

vec3 beams(vec2 p, float asp, float soft){
  vec3 sum = vec3(0.);
  float spread = min(asp, 2.2)*.43, size = min(1., asp*.85);
  float haze = .62 + .55*noise(p*3.2+vec2(uTime*.05,-uTime*.11)) ;
  for(int i=0;i<8;i++){
    float k = (float(i)-3.5)/3.5;
    float lean = k*.34 + sin(uTime*.23+float(i)*1.9)*.075;
    vec2 dir = vec2(sin(lean),cos(lean)), rel = p-vec2(k*spread,0.);
    float t = dot(rel,dir), d = abs(rel.x*dir.y-rel.y*dir.x);
    float w = (.007+max(t,0.)*.105)*size*soft;
    float cone = exp(-d*d/(w*w)) + .35*exp(-d*d/(w*w*.12));
    float fall = exp(-max(t,0.)*(3.1-uLevel[i]*1.5)) * smoothstep(-.004,.02,t);
    vec3 c = mix(vec3(.66,.58,1.), uCol[i], uTint);
    sum += c*cone*fall*uLevel[i]*haze;
    float lamp = length(rel*vec2(1.,1.9));
    sum += mix(c,vec3(1.),.55)*exp(-lamp*lamp/(.00012*size))*(.35+uLevel[i]*1.5);
    sum += c*exp(-lamp*26./size)*(.1+uLevel[i]*.45);
  }
  return sum;
}

void main(){
  vec2 uv = gl_FragCoord.xy/uRes; float asp = uRes.x/uRes.y;
  vec2 p = vec2((uv.x-.5)*asp, uv.y-uHorizon);
  vec3 rail = mix(vec3(.6,.52,1.), era(uv.x), max(uTint,.35));
  float up = max(p.y,0.), down = max(-p.y,0.);
  vec3 col = vec3(.018,.014,.052);
  col += vec3(.17,.10,.44)*exp(-up*4.6)*step(0.,p.y) + vec3(.10,.06,.30)*exp(-down*9.)*step(p.y,0.);
  col += uFlashCol*uFlash*.30*exp(-abs(p.y)*3.);

  if(p.y>=0.){
    col += beams(p,asp,1.)*.85;
    vec2 g = p*vec2(52.); vec2 c = floor(g); float r = hash(c);
    col += step(.986,r)*exp(-dot(fract(g)-.5,fract(g)-.5)*60.)*vec3(.6,.6,.9)*smoothstep(.12,.5,p.y)*(.35+.35*sin(uTime*.8+r*90.));
  } else {
    float ripple = (noise(vec2(p.x*9.,down*60.-uTime*.6))-.5)*.018;
    col += beams(vec2(p.x+ripple*(down*8.),down*1.45),asp,1.9)*.26;
    float z = .20/(down+.0015);
    vec2 f = vec2(p.x*z*2.6, z*1.25+uScroll);
    vec2 fw = fwidth(f), l = abs(fract(f-.5)-.5);
    vec2 thin = 1.-smoothstep(vec2(0.),fw*1.25,l);
    vec2 wide = exp(-l*l/(fw*fw*30.+.0006));
    float fade = exp(-z*.085)*smoothstep(0.,.05,down);
    vec3 gc = mix(vec3(.42,.36,.92), era(.5+p.x*z*.16/max(asp,.6)), .72);
    col += gc*(max(thin.x,thin.y)*.40 + max(wide.x,wide.y)*.11)*fade;
  }
  col += rail*(exp(-abs(p.y)*uRes.y*.55)*.9 + exp(-abs(p.y)*95.)*.22);
  col *= 1.-.32*pow(abs(uv.x-.5)*2.,3.);
  col = 1.-exp(-col*1.35);
  col += (hash(gl_FragCoord.xy+fract(uTime)*61.)-.5)/160.;
  o = vec4(col,1.);
}`;

export class Scene {
  constructor(canvas) {
    this.canvas = canvas;
    this.still = matchMedia('(prefers-reduced-motion: reduce)');
    this.level = new Float32Array(8).fill(0.4);
    this.tint = 1; this.tintTo = 1;
    this.flash = 0; this.flashEra = 0; this.focus = -1;
    this.horizon = 0.5; this.horizonTo = 0.5;
    this.scroll = 0; this.time = 20; this.scale = 0.8;
    this.mode = 'idle';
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
    this.u = Object.fromEntries(['uRes', 'uTime', 'uHorizon', 'uScroll', 'uTint', 'uFlash', 'uFlashCol', 'uLevel', 'uCol'].map((n) => [n, gl.getUniformLocation(prog, n)]));
    gl.uniform3fv(this.u.uCol, ERAS.flatMap((e) => rgb(e.hex)));
    return true;
  }

  #size() {
    const d = Math.min(devicePixelRatio || 1, 2) * this.scale;
    this.canvas.width = Math.round(innerWidth * d);
    this.canvas.height = Math.round(innerHeight * d);
  }

  /** idle: coloured lamps breathing. secret: white, driven by the music. */
  set(mode, horizon) { this.mode = mode; this.tintTo = mode === 'secret' ? 0 : 1; if (horizon) this.horizonTo = horizon; if (mode !== 'reveal') this.focus = -1; }

  reveal(era, strong) { this.set('reveal'); this.focus = era; this.flashEra = era; this.flash = strong ? 1 : 0.45; }

  draw(dt, levels) {
    const calm = this.still.matches;
    if (!calm) this.time += dt;
    const ease = calm ? 1 : 1 - Math.exp(-dt * 3.2);
    this.tint += (this.tintTo - this.tint) * ease;
    this.horizon += (this.horizonTo - this.horizon) * ease;
    this.flash *= Math.exp(-dt * 1.1);
    let sum = 0;
    for (let i = 0; i < 8; i++) {
      sum += levels[i];
      const breathe = 0.56 + 0.17 * Math.sin(this.time * 0.7 + i * 0.9);
      let to = breathe;
      if (this.mode === 'secret') to = 0.1 + (calm ? 0.15 : levels[i] * 1.15);
      if (this.mode === 'reveal') to = i === this.focus ? 1.2 + levels[2] * 0.3 : 0.03;
      this.level[i] += (to - this.level[i]) * (this.mode === 'secret' ? 0.5 : ease);
    }
    if (!calm) this.scroll += dt * (0.18 + sum * 0.09);
    if (!this.gl) return;
    this.#adapt(dt);
    const gl = this.gl, u = this.u;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.uniform2f(u.uRes, this.canvas.width, this.canvas.height);
    gl.uniform1f(u.uTime, this.time); gl.uniform1f(u.uHorizon, this.horizon);
    gl.uniform1f(u.uScroll, this.scroll % 1000); gl.uniform1f(u.uTint, this.tint);
    gl.uniform1f(u.uFlash, this.flash); gl.uniform3fv(u.uFlashCol, rgb(ERAS[this.flashEra].hex));
    gl.uniform1fv(u.uLevel, this.level);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** Trade sharpness for smoothness on slower machines. */
  #adapt(dt) {
    if (dt > 0.09) return; // the browser is throttling us, not the graphics card
    this.slow = (this.slow ?? 0) * 0.97 + (dt > 0.026 ? 1 : 0);
    if (this.slow > 22 && this.scale > 0.35) { this.scale *= 0.75; this.slow = 0; this.#size(); }
  }
}
