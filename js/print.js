// The artwork, drawn in code: the compact disc, and ink for the big year.

import { ERAS, INKS } from './palette.js';

const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const NOISE = (() => { const n = new Float32Array(1 << 16); let s = 20127; for (let i = 0; i < n.length; i++) { s = (s * 16807) % 2147483647; n[i] = s / 2147483647; } return n; })();
const sheet = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

/** A four-pointed sparkle, 100 units wide around 0,0. */
export const STAR = 'M0 -50C2.500 -8 8 -2.500 50 0C8 2.500 2.500 8 0 50C-2.500 8 -8 2.500 -50 0C-8 -2.500 -2.500 -8 0 -50Z';

// Light split into wedges: angle in turns, colour. Two at one angle make a hard edge.
const WEDGES = [[0, '#fdeaff'], [0.055, '#ffffff'], [0.055, '#ff9a4a'], [0.1, '#ffb45e'], [0.118, '#fff21f'], [0.135, '#fff21f'], [0.135, '#ff2f62'], [0.152, '#ff2f62'], [0.152, '#06262b'], [0.205, '#0a3d3c'],
  [0.205, '#8a6cf0'], [0.232, '#9b84f5'], [0.237, '#18f0a0'], [0.247, '#8a6cf0'], [0.262, '#fff4ff'], [0.285, '#fff4ff'], [0.285, '#0a3038'], [0.318, '#06262b'], [0.318, '#8f74ee'], [0.37, '#7f66ea'], [0.378, '#18a0ff'], [0.39, '#4a4af0'], [0.402, '#ff6a1c'], [0.41, '#7a6af0'],
  [0.45, '#a08cf8'], [0.45, '#06201f'], [0.505, '#0c3a2c'], [0.53, '#ff2f3c'], [0.548, '#c40f2c'], [0.548, '#5a6cff'], [0.585, '#7a86ff'], [0.585, '#1244ff'], [0.64, '#0f3cf0'], [0.652, '#e6dcff'], [0.664, '#2a1ad0'], [0.67, '#06262b'],
  [0.705, '#0a3d3c'], [0.705, '#ff2fb0'], [0.74, '#ff4fc0'], [0.744, '#fff21f'], [0.768, '#fff21f'], [0.772, '#fff4ff'], [0.82, '#d8f4ff'], [0.845, '#3fe4ff'], [0.872, '#b8ecff'], [0.9, '#e2d2ff'], [0.94, '#c8b4ff'], [0.952, '#3fe4ff'], [0.96, '#c8b4ff'], [1, '#fdeaff']].map(([t, h]) => ({ t, c: hex(h) }));

/** The disc, seen straight on. The fades are sprayed, the colours carry a fine halftone. */
export function disc(size) {
  const S = Math.round(size), c = sheet(S, S), g = c.getContext('2d'), img = g.createImageData(S, S), px = img.data;
  // Look the colours up once per angle; a disc has over a million pixels.
  const N = 4096, from = new Float32Array(N * 3), step = new Float32Array(N * 3), part = new Float32Array(N);
  for (let i = 0, k = 0; i < N; i++) {
    const t = (i + 0.5) / N;
    while (k < WEDGES.length - 2 && t >= WEDGES[k + 1].t) k++;
    const a = WEDGES[k], b = WEDGES[k + 1];
    part[i] = Math.max(0, Math.min(1, (t - a.t) / Math.max(1e-6, b.t - a.t)));
    for (let j = 0; j < 3; j++) { from[i * 3 + j] = a.c[j]; step[i * 3 + j] = b.c[j] - a.c[j]; }
  }
  const dots = Float32Array.from({ length: S * 2 }, (_, i) => Math.cos(i * 1.15) * 6.5);   // cos is even, so it serves x-y too
  const R = S / 2;
  for (let y = 0, o = 0; y < S; y++) for (let x = 0; x < S; x++, o += 4) {
    const dx = x + 0.5 - R, dy = y + 0.5 - R;
    if (dx * dx + dy * dy > R * R) continue;
    const n = NOISE[(y * 7919 + x * 104729 + ((x * y) << 3)) & 65535];
    const i = Math.floor((Math.atan2(dy, dx) / (Math.PI * 2) + 0.5 + (n - 0.5) * 0.004) * N + N) % N;
    const v = part[i] * 0.35 + (part[i] > n ? 0.65 : 0);
    const shade = dots[x + y] + dots[Math.abs(x - y)] + (NOISE[(x * 31 + y * 1777) & 65535] - 0.5) * 34;
    for (let j = 0; j < 3; j++) px[o + j] = from[i * 3 + j] + step[i * 3 + j] * v + shade;
    px[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  // Trim the edge cleanly, with the two colours of a slightly misregistered print.
  const trim = (r, op, style, w) => { g.beginPath(); g.arc(R, R, r, 0, 7); g.globalCompositeOperation = op; if (w) { g.lineWidth = w; g.strokeStyle = style; g.stroke(); } else { g.fillStyle = style; g.fill(); } g.globalCompositeOperation = 'source-over'; };
  trim(R - 1, 'destination-in', '#000');
  trim(R - S * 0.006, 'source-over', '#1a6cff', S * 0.01); trim(R - S * 0.0155, 'source-over', '#ffd9f6', S * 0.009);
  trim(S * 0.135, 'source-over', '#0a3038', S * 0.01); trim(S * 0.12, 'source-over', '#d9cfe6', S * 0.026); trim(S * 0.108, 'source-over', '#8f86a3');
  trim(S * 0.066, 'destination-out', '#000');
  return c;
}

/** Ink for the big year on the reveal: the colours of its decade, sprayed into each other. */
export function yearInk(era) {
  const W = 560, H = 190, c = sheet(W, H), g = c.getContext('2d'), img = g.createImageData(W, H), px = img.data;
  const tones = [INKS[era][0], ERAS[era].hex, INKS[era][1]].map(hex);
  for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o += 4) {
    const t = Math.max(0, Math.min(1, (y / H) * 0.85 + (x / W) * 0.15)), up = t < 0.45, u = up ? t / 0.45 : (t - 0.45) / 0.55;
    const a = tones[up ? 0 : 1], b = tones[up ? 1 : 2], v = u * 0.6 + (u > NOISE[(y * 7919 + x * 104729 + ((x * y) << 3)) & 65535] ? 0.4 : 0);
    for (let j = 0; j < 3; j++) px[o + j] = a[j] + (b[j] - a[j]) * v;
    px[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c.toDataURL();
}
