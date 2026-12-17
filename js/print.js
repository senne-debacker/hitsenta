// The print shop: flat shapes filled with ink that fades in spray grain or in
// halftone dots. Everything is drawn once and then moved about as a picture.

import { ERAS, INK, INKS, LEMON } from './palette.js';

const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const NOISE = (() => { const n = new Float32Array(1 << 16); let s = 20127; for (let i = 0; i < n.length; i++) { s = (s * 16807) % 2147483647; n[i] = s / 2147483647; } return n; })();
const sheet = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.ceil(w)), height: Math.max(1, Math.ceil(h)) });
export const density = () => Math.min(2, Math.max(1.5, devicePixelRatio || 1));

/**
 * A rectangle of ink.
 *   stops   colours, or [position, colour] pairs
 *   angle   direction of the fade in degrees (90 runs downwards)
 *   from    [x, y, radius] as fractions, for a round fade instead
 *   grain   0 is a smooth fade, 1 is pure spray
 *   dots    halftone dot size in pixels; leave out for grain
 */
export function ink(w, h, { stops, angle = 90, from = null, grain = 0.8, dots = 0 }) {
  const c = sheet(w, h), g = c.getContext('2d'), W = c.width, H = c.height;
  const img = g.createImageData(W, H), px = img.data;
  const list = stops.map((s, i) => (Array.isArray(s) ? { t: s[0], c: hex(s[1]) } : { t: i / Math.max(1, stops.length - 1), c: hex(s) }));
  const rad = (angle * Math.PI) / 180, dx = Math.cos(rad), dy = Math.sin(rad), L = Math.abs(dx) * W + Math.abs(dy) * H;
  for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o += 4) {
    const t = from ? Math.hypot(x - from[0] * W, y - from[1] * H) / (from[2] * Math.max(W, H)) : ((x - W / 2) * dx + (y - H / 2) * dy) / L + 0.5;
    let k = 0;
    while (k < list.length - 2 && t > list[k + 1].t) k++;
    const a = list[k], b = list[Math.min(k + 1, list.length - 1)];
    const u = Math.max(0, Math.min(1, (t - a.t) / Math.max(1e-6, b.t - a.t)));
    const gate = dots
      ? 0.5 + 0.25 * (Math.cos(((x + y) * 4.443) / dots) + Math.cos(((x - y) * 4.443) / dots))
      : NOISE[(y * 7919 + x * 104729 + ((x * y) << 3)) & 65535];
    const v = u * (1 - grain) + (u > gate ? grain : 0);
    for (let i = 0; i < 3; i++) px[o + i] = a.c[i] + (b.c[i] - a.c[i]) * v;
    px[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}

/** Draws in its own units; `size` is the width on the page in pixels. */
export class Pen {
  constructor(w, h, size) {
    this.w = w; this.h = h;
    this.k = (size / w) * density();
    this.page = size / w;
    this.canvas = sheet(w * this.k, h * this.k);
    this.g = this.canvas.getContext('2d');
    this.g.scale(this.k, this.k);
  }

  /** Fill a path (or stroke it, with `width`) with ink spread over `box`. */
  fill(path, style, { box = [0, 0, this.w, this.h], width = 0, rule = 'nonzero' } = {}) {
    const p = typeof path === 'string' ? new Path2D(path) : path, { g } = this;
    const shape = (ctx) => { if (width) { ctx.lineWidth = width; ctx.lineJoin = 'round'; ctx.stroke(p); } else ctx.fill(p, rule); };
    if (typeof style === 'string') { g.fillStyle = g.strokeStyle = style; shape(g); return this; }
    const [x, y, w, h] = box, tone = ink(w * this.page * 1.15, h * this.page * 1.15, style);
    if (!width) { g.save(); g.clip(p, rule); g.drawImage(tone, x, y, w, h); g.restore(); return this; }
    const t = sheet(this.canvas.width, this.canvas.height), q = t.getContext('2d');
    q.setTransform(g.getTransform()); q.strokeStyle = '#000'; shape(q);
    q.globalCompositeOperation = 'source-in'; q.drawImage(tone, x, y, w, h);
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(t, 0, 0); g.restore();
    return this;
  }

  /** Draw something at an offset, turned and scaled. */
  at(x, y, scale, turn, draw) {
    const { g } = this, page = this.page;
    g.save(); g.translate(x, y); g.rotate((turn * Math.PI) / 180); g.scale(...(Array.isArray(scale) ? scale : [scale, scale]));
    this.page *= Math.abs(Array.isArray(scale) ? scale[0] : scale);
    draw(this);
    this.page = page; g.restore();
    return this;
  }

  cut(path) { const { g } = this; g.save(); g.globalCompositeOperation = 'destination-out'; g.fill(typeof path === 'string' ? new Path2D(path) : path); g.restore(); return this; }
}

export const circle = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0Z`;
const ring = (x, y, r, hole) => circle(x, y, r) + circle(x, y, hole);

// ---------------------------------------------------------------- things
// Each is drawn around 0,0 so it can be placed anywhere.

export const record = (p, { a, b, label = ['#ffffff', LEMON], dots = 3.4, angle = 60, hole = '' } = {}) => {
  p.fill(circle(0, 0, 50), a);
  p.fill(circle(0, 0, 43), { stops: [[0.22, a], [0.78, b]], angle, dots, grain: 0.9 }, { box: [-43, -43, 86, 86] });
  p.g.strokeStyle = 'rgb(11 4 24 / .22)'; p.g.lineWidth = 0.7;
  for (const r of [39, 35, 31, 27]) p.g.stroke(new Path2D(circle(0, 0, r)));
  p.fill(circle(0, 0, 20), { stops: label, angle: 30, grain: 0.35 }, { box: [-20, -20, 40, 40] });
  if (hole) p.fill(circle(0, 0, 9), hole); else p.cut(circle(0, 0, 9));
};

const ZIG = 'M-50 12L-40 -2L-37 14L-25 -6L-23 8L-20 4V60L-46 52Z';
export const cabinet = (p) => {
  p.fill('M-52 -46L-20 -60V62L-46 52Z', { stops: ['#ff43b4', '#ff3d4f'], grain: 0.3 }, { box: [-52, -60, 34, 122] });
  p.fill(ZIG, { stops: ['#0fd0cb', '#3b1fd0'], grain: 0.75 }, { box: [-52, -8, 34, 70] });
  p.fill('M-20 -60L40 -48L46 50L-20 62Z', { stops: [LEMON, LEMON, '#ff7a1c'], grain: 0.6, angle: 70 }, { box: [-20, -60, 66, 122] });
};
export const tweeter = (p) => p.fill(ring(0, 0, 50, 28), { stops: ['#ff3d4f', '#ff43b4'], grain: 0.5 }, { box: [-50, -50, 100, 100], rule: 'evenodd' }).fill(circle(0, 0, 28), INK);
export const woofer = (p) => p.fill(ring(0, 0, 50, 33), { stops: ['#0fa8e8', '#5a1fd0'], grain: 0.7 }, { box: [-50, -50, 100, 100], rule: 'evenodd' }).fill(circle(0, 0, 33), INK);
export const speaker = (p) => { cabinet(p); p.at(11, -28, 0.25, 0, tweeter); p.at(12, 22, 0.42, 0, woofer); };

export const note = (p, a, b) => {
  p.fill('M-9 -42L28 -52V-34L-9 -24Z', { stops: [a, b], angle: 0, grain: 0.7 }, { box: [-9, -52, 37, 28] });
  p.fill('M-9 -42h3.600v74h-3.600zM24.400 -50h3.600v70h-3.600z', { stops: [a, b], grain: 0.6 }, { box: [-10, -50, 40, 84] });
  p.fill(circle(-18, 32, 13) + circle(16, 21, 13), { stops: [b, a], angle: 20, grain: 0.75 }, { box: [-31, 8, 60, 38] });
};
export const quaver = (p, a, b) => {
  p.fill('M4 -46h30v15H8v66H4z', { stops: [a, b], grain: 0.5 }, { box: [0, -46, 36, 82] });
  p.fill(circle(-6, 34, 14.5), { stops: [a, b], angle: 120, grain: 0.75 }, { box: [-21, 19, 30, 30] });
};
export const STAR = 'M0 -50C4 -13 13 -4 50 0C13 4 4 13 0 50C-4 13 -13 4 -50 0C-13 -4 -4 -13 0 -50Z';
export const star = (p, a = '#ffffff', b = a) => p.fill(STAR, a === b ? a : { stops: [a, b], grain: 0.5 }, { box: [-50, -50, 100, 100] });

export function spikes(n, inner, wobble = 0.16, seed = 1) {
  let d = '';
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? inner : 50 * (1 - wobble * NOISE[(i * 911 + seed * 77) & 65535]), a = (i / (n * 2)) * Math.PI * 2 + 0.1;
    d += `${i ? 'L' : 'M'}${(Math.cos(a) * r).toFixed(2)} ${(Math.sin(a) * r).toFixed(2)}`;
  }
  return `${d}Z`;
}
export const burst = (p, stops, n = 11, inner = 27, seed = 1) => p.fill(spikes(n, inner, 0.2, seed), { stops, from: [0.42, 0.45, 0.56], grain: 0.8 }, { box: [-50, -50, 100, 100] });

export const cube = (p, a = '#ff43b4', b = '#0fd0cb') => {
  p.fill('M-40 -30L-8 -42L-18 34L-48 26Z', '#ffffff');
  p.fill('M-8 -42L42 -22L32 44L-18 34Z', { stops: [a, b], angle: 60, grain: 0.75 }, { box: [-18, -42, 60, 86] });
  p.fill('M-48 26L-18 34L32 44L4 36Z', '#2a12a0');
};
export const arrow = (p, face, side) => { p.fill('M-34 -32L34 6L-34 44V30L12 6L-34 -18Z', side).fill('M-34 -40L34 -2L-34 36Z', face); };

/** A soap bubble: thin, see-through, with a glint. */
export const bubble = (p) => {
  p.fill(circle(0, 0, 46), 'rgb(255 255 255 / .16)');
  p.fill(circle(0, 0, 45), { stops: ['#0fd0cb', '#ff8fd0', '#ffffff', '#a45cff'], angle: 35, grain: 0.5 }, { box: [-50, -50, 100, 100], width: 4 });
  p.fill('M-33 8A34 34 0 0 1 -8 -33', { stops: ['#ffffff', '#ff8fd0'], grain: 0.4 }, { box: [-50, -50, 100, 100], width: 5 });
  p.at(20, 20, 0.3, 0, (q) => star(q));
};

/** A pit with notes flying out of it. */
export const pit = (p) => {
  p.fill('M-50 22a50 23 0 1 0 100 0a50 23 0 1 0 -100 0Z', { stops: ['#ff3d4f', LEMON, '#ff3d4f'], angle: 0, dots: 3, grain: 0.85 }, { box: [-50, -2, 100, 48] });
  p.fill('M-49 26C-38 8 38 8 49 26C42 50 -42 50 -49 26Z', INK);
  p.at(-20, -8, 0.62, -20, (q) => note(q, '#c4ff5a', '#0fa8e8'));
  p.at(8, 2, 0.6, 10, (q) => quaver(q, '#ff43b4', '#ff8fd0'));
  p.at(30, 8, 0.56, 0, (q) => quaver(q, LEMON, LEMON));
};

/** A compact disc, light split into wedges. Painted pixel by pixel. */
export function disc(size) {
  const S = Math.round(size), c = sheet(S, S), g = c.getContext('2d'), img = g.createImageData(S, S), px = img.data;
  // angle (turns), colour; two entries at one angle make a hard edge
  const W = [[0, '#fdeaff'], [0.055, '#ffffff'], [0.055, '#ff9a4a'], [0.1, '#ffb45e'], [0.118, '#fff21f'], [0.135, '#fff21f'], [0.135, '#ff2f62'], [0.152, '#ff2f62'], [0.152, '#06262b'], [0.205, '#0a3d3c'],
    [0.205, '#8a6cf0'], [0.232, '#9b84f5'], [0.237, '#18f0a0'], [0.247, '#8a6cf0'], [0.262, '#fff4ff'], [0.285, '#fff4ff'], [0.285, '#0a3038'], [0.318, '#06262b'], [0.318, '#8f74ee'], [0.37, '#7f66ea'], [0.378, '#18a0ff'], [0.39, '#4a4af0'], [0.402, '#ff6a1c'], [0.41, '#7a6af0'],
    [0.45, '#a08cf8'], [0.45, '#06201f'], [0.505, '#0c3a2c'], [0.53, '#ff2f3c'], [0.548, '#c40f2c'], [0.548, '#5a6cff'], [0.585, '#7a86ff'], [0.585, '#1244ff'], [0.64, '#0f3cf0'], [0.652, '#e6dcff'], [0.664, '#2a1ad0'], [0.67, '#06262b'],
    [0.705, '#0a3d3c'], [0.705, '#ff2fb0'], [0.74, '#ff4fc0'], [0.744, '#fff21f'], [0.768, '#fff21f'], [0.772, '#fff4ff'], [0.82, '#d8f4ff'], [0.845, '#3fe4ff'], [0.872, '#b8ecff'], [0.9, '#e2d2ff'], [0.94, '#c8b4ff'], [0.952, '#3fe4ff'], [0.96, '#c8b4ff'], [1, '#fdeaff']].map(([t, h]) => ({ t, c: hex(h) }));
  for (let y = 0, o = 0; y < S; y++) for (let x = 0; x < S; x++, o += 4) {
    const dx = (x + 0.5) / S - 0.5, dy = (y + 0.5) / S - 0.5, r = Math.hypot(dx, dy) * 2;
    if (r > 1.01) continue;
    const n = NOISE[(y * 7919 + x * 104729 + ((x * y) << 3)) & 65535];
    let t = Math.atan2(dy, dx) / (Math.PI * 2) + 0.5 + (n - 0.5) * 0.004; t -= Math.floor(t);
    let k = 0;
    while (k < W.length - 2 && t >= W[k + 1].t) k++;
    const a = W[k], b = W[k + 1], u = Math.max(0, Math.min(1, (t - a.t) / Math.max(1e-6, b.t - a.t)));
    const v = u * 0.35 + (u > n ? 0.65 : 0);
    const dot = 0.5 + 0.25 * (Math.cos((x + y) * 1.15) + Math.cos((x - y) * 1.15));
    const shade = (dot - 0.5) * 26 + (NOISE[(x * 31 + y * 1777) & 65535] - 0.5) * 34;
    for (let i = 0; i < 3; i++) px[o + i] = a.c[i] + (b.c[i] - a.c[i]) * v + shade;
    px[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  // Trim the edge cleanly, with the two colours of a slightly misregistered print.
  const R = S / 2, trim = (r, op, style, w) => { g.beginPath(); g.arc(R, R, r, 0, 7); g.globalCompositeOperation = op; if (w) { g.lineWidth = w; g.strokeStyle = style; g.stroke(); } else { g.fillStyle = style; g.fill(); } g.globalCompositeOperation = 'source-over'; };
  trim(R - 1, 'destination-in', '#000');
  trim(R - S * 0.008, 'source-over', '#1a6cff', S * 0.012); trim(R - S * 0.02, 'source-over', '#ffd9f6', S * 0.01);
  trim(S * 0.135, 'source-over', '#0a3038', S * 0.012); trim(S * 0.12, 'source-over', '#d9cfe6', S * 0.026); trim(S * 0.108, 'source-over', '#8f86a3');
  trim(S * 0.066, 'destination-out', '#000');
  return c;
}

// ---------------------------------------------------------------- pictures

/** A drawing on its own canvas: 100 units wide, centred. */
export function picture(size, draw, room = 104, tall = room) {
  const p = new Pen(room, tall, size);
  p.g.translate(room / 2, tall / 2);
  draw(p);
  p.canvas.setAttribute('aria-hidden', 'true');
  return p.canvas;
}

export const eraRecord = (i, size, hole = '') => picture(size, (p) => record(p, { a: ERAS[i].hex, b: INKS[i][1], label: ['#ffffff', INKS[i][0]], dots: Math.max(2.6, size / 34), hole }));

/** The art on the four sleeves on the first screen. */
export const SLEEVES = {
  quick: (p) => {
    p.fill('M-80 -60H80V60H-80Z', { stops: [LEMON, '#ffb400', '#ff7a1c'], angle: 75, grain: 0.75 }, { box: [-80, -60, 160, 120] });
    p.at(-58, 2, 0.62, 0, (q) => arrow(q, '#ffffff', '#ff43b4')); p.at(-34, 2, 0.62, 0, (q) => arrow(q, '#2f5bff', INK));
    p.at(58, 2, [-0.62, 0.62], 0, (q) => arrow(q, '#0fd0cb', '#5a1fd0')); p.at(34, 2, [-0.62, 0.62], 0, (q) => arrow(q, '#ff3d4f', INK));
    p.at(0, 0, 0.34, 0, (q) => star(q)); p.at(62, 44, 0.14, 0, (q) => star(q)); p.at(-62, 42, 0.1, 0, (q) => star(q));
  },
  friends: (p) => {
    p.fill('M-80 -60H80V60H-80Z', { stops: ['#1a2fd8', '#0fa8e8', '#0fd0cb'], angle: 80, grain: 0.8 }, { box: [-80, -60, 160, 120] });
    p.at(0, 12, 1.16, 0, pit);
    p.at(58, -34, 0.24, 0, (q) => star(q)); p.fill(circle(-58, -36, 5), LEMON).fill(circle(-64, 4, 2.6), '#ffffff').fill(circle(62, 2, 3), '#ff43b4');
  },
  teams: (p) => {
    p.fill('M-80 -60H80V60H-80Z', { stops: ['#a45cff', '#5a1fd0', '#1c0a66'], angle: 100, grain: 0.8 }, { box: [-80, -60, 160, 120] });
    p.at(-44, 6, [-0.86, 0.86], 8, speaker); p.at(44, 6, 0.86, -8, speaker);
    p.at(0, 0, 0.36, 0, (q) => burst(q, ['#ffffff', LEMON, '#ff43b4'], 9, 22, 4));
  },
  party: (p) => {
    p.fill('M-80 -60H80V60H-80Z', { stops: ['#ff43b4', '#ff3d4f', '#ff7a1c'], angle: 110, dots: 5, grain: 0.6 }, { box: [-80, -60, 160, 120] });
    p.at(0, 4, 1.12, 8, (q) => burst(q, ['#ffffff', LEMON, '#0fd0cb'], 12, 29, 2));
    p.at(0, 4, 0.5, -14, (q) => record(q, { a: '#1a2fd8', b: '#0fd0cb', dots: 3, hole: INK }));
    p.at(-60, -36, 0.3, 14, cube); p.at(60, 36, 0.28, 0, (q) => star(q)); p.fill(circle(58, -40, 4), '#ffffff').fill(circle(-62, 38, 5), LEMON);
  },
};

/** Put the small repeating pictures where the stylesheet can use them. */
export function stock() {
  const set = (name, canvas) => canvas.toBlob((b) => { if (b) document.documentElement.style.setProperty(name, `url(${URL.createObjectURL(b)})`); });
  ERAS.forEach((_, i) => set(`--lp${i}`, eraRecord(i, 64, INK)));
  set('--cd', disc(200));
  const dots = sheet(8, 8), g = dots.getContext('2d'); g.fillStyle = INK; for (const [x, y] of [[2, 2], [6, 6]]) { g.beginPath(); g.arc(x, y, 1.25, 0, 7); g.fill(); }
  set('--dots', dots);
  set('--spray', ink(640, 128, { stops: [LEMON, LEMON, '#ffb400'], angle: 62, grain: 0.75 }));
}

/** Ink for the big year on the reveal. */
export const yearInk = (i) => ink(560, 190, { stops: [[0, INKS[i][0]], [0.45, ERAS[i].hex], [1, INKS[i][1]]], angle: 76, dots: i % 2 ? 5 : 0, grain: 0.85 }).toDataURL();
