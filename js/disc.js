// The mystery track: a compact disc that turns while the song plays. Spikes of
// all eight colours jump with the music, so they give nothing away, and the
// white rim runs down with the clock.
import { ERAS, INK, LEMON } from './palette.js';
import { density, disc } from './print.js';

const TAU = Math.PI * 2, SPIKES = 32;

export class Disc {
  constructor(canvas) {
    this.c = canvas; this.g = canvas.getContext('2d');
    this.turn = 0; this.speed = 0; this.beat = 0; this.phase = 0;
    this.calm = matchMedia('(prefers-reduced-motion: reduce)');
    this.push = new Float32Array(SPIKES);
  }

  draw(dt, levels, left, busy, spinning) {
    const c = this.c, g = this.g, size = c.clientWidth, d = density();
    if (!size) return;
    if (c.width !== Math.round(size * d)) { c.width = c.height = Math.round(size * d); this.cd = disc(size * 0.64 * d); }
    this.phase += dt;
    const still = this.calm.matches, bass = still ? 0 : levels[0];
    this.speed += ((spinning ? 0.75 + bass * 1.1 : 0) - this.speed) * Math.min(1, dt * 3);
    if (!still) this.turn += dt * this.speed;
    this.beat += (bass - this.beat) * Math.min(1, dt * 14);

    g.setTransform(d, 0, 0, d, 0, 0);
    g.clearRect(0, 0, size, size);
    g.translate(size / 2, size / 2);
    const R = size * 0.32 * (1 + this.beat * 0.045), rim = size * 0.026;

    // spikes: four rounds of the eight decades
    const base = R + rim * 1.1, slice = TAU / SPIKES;
    g.save(); g.rotate(-this.turn * 0.35);
    for (let i = 0; i < SPIKES; i++) {
      const to = still ? 0.3 : 0.12 + levels[(i * 3) % 8] * 0.95;
      this.push[i] += (to - this.push[i]) * Math.min(1, dt * 16);
      const tip = base + size * 0.135 * Math.min(1, this.push[i]), a = i * slice;
      g.beginPath();
      g.moveTo(Math.cos(a - slice * 0.5) * base * 0.94, Math.sin(a - slice * 0.5) * base * 0.94);
      g.lineTo(Math.cos(a) * tip, Math.sin(a) * tip);
      g.lineTo(Math.cos(a + slice * 0.5) * base * 0.94, Math.sin(a + slice * 0.5) * base * 0.94);
      g.closePath(); g.fillStyle = ERAS[i % 8].hex; g.fill();
    }
    g.restore();

    const arc = (from, to, w, style) => { g.beginPath(); g.arc(0, 0, R + rim * 0.5, from - TAU / 4, to - TAU / 4); g.lineWidth = w; g.strokeStyle = style; g.stroke(); };
    g.beginPath(); g.arc(0, 0, R + rim * 1.5, 0, TAU); g.fillStyle = INK; g.fill();
    if (busy) { const s = this.phase * 4; arc(s, s + 1.4, rim, '#ffffff'); } else if (left > 0.002) arc(0, TAU * left, rim, left < 0.2 ? LEMON : '#ffffff');

    g.save(); g.rotate(this.turn - 0.5);
    g.drawImage(this.cd, -R, -R, R * 2, R * 2);
    g.restore();
    // a glint that stays put while the disc turns under it
    g.save(); g.beginPath(); g.arc(0, 0, R, 0, TAU); g.arc(0, 0, R * 0.28, 0, TAU, true); g.clip();
    g.globalAlpha = 0.3; g.fillStyle = '#ffffff';
    for (const [a, w] of [[-2.2, 0.16], [-1.94, 0.06], [0.94, 0.16], [1.2, 0.06]]) { g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, R, a, a + w); g.closePath(); g.fill(); }
    g.restore();
    // and a sparkle on the rim that flares on the beat
    const flare = size * (0.07 + this.beat * 0.07), x = -R * 0.62, y = -R * 0.72;
    g.save(); g.translate(x, y); g.scale(flare / 50, flare / 50); g.fillStyle = '#ffffff'; g.fill(SPARKLE); g.restore();
  }
}
const SPARKLE = new Path2D('M0 -50C2.500 -8 8 -2.500 50 0C8 2.500 2.500 8 0 50C-2.500 8 -8 2.500 -50 0C-8 -2.500 -2.500 -8 0 -50Z');
