// The unlit track: a loop of tube that wobbles with the music and runs down
// with the clock.
export class Ring {
  constructor(canvas) { this.c = canvas; this.g = canvas.getContext('2d'); this.phase = 0; }

  draw(dt, levels, left, tint, busy) {
    const c = this.c, g = this.g, size = c.clientWidth, dpr = Math.min(2, devicePixelRatio || 1);
    if (!size) return;
    if (c.width !== Math.round(size * dpr)) { c.width = c.height = Math.round(size * dpr); }
    this.phase += dt;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, size, size);
    g.translate(size / 2, size / 2);
    const R = size * 0.335, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const at = (a) => {
      let r = R;
      if (!calm) for (let k = 0; k < 6; k++) r += Math.sin(a * (k + 2) + this.phase * (0.7 + k * 0.33) * (k % 2 ? 1 : -1)) * levels[k + 1] * size * 0.024;
      return r;
    };
    const trace = (from, to) => {
      g.beginPath();
      for (let i = 0; i <= 120; i++) {
        const a = from + (to - from) * (i / 120), r = at(a);
        g.lineTo(Math.sin(a) * r, -Math.cos(a) * r);
      }
    };
    g.lineCap = g.lineJoin = 'round';
    const tube = (from, to, lit) => {
      trace(from, to);
      const w = size * 0.062;
      const hue = lit ? tint : '#6f63b8';
      const pass = (width, colour, alpha) => { g.lineWidth = width; g.strokeStyle = colour; g.globalAlpha = alpha; g.stroke(); };
      if (lit) { pass(w * 3.4, hue, 0.07); pass(w * 2.4, hue, 0.11); pass(w * 1.6, hue, 0.18); }
      pass(w, hue, lit ? 1 : 0.5); pass(w * 0.8, '#0b0722', 1);
      pass(w * 0.8, hue, lit ? 0.4 : 0.1);
      if (lit) { pass(w * 0.26, '#fff', 0.4); pass(w * 0.09, '#fff', 1); }
      g.globalAlpha = 1;
    };
    if (busy) { const s = this.phase * 3; tube(0, Math.PI * 2, false); tube(s, s + 1.3, true); return; }
    tube(0, Math.PI * 2, false);
    if (left > 0.004) tube(0, Math.PI * 2 * left, true);
  }
}
