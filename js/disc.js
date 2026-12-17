// The star of the show: a big compact disc, tilted towards you. It turns while a
// song plays, swells on the beat, and its white rim runs down with the clock.
// There is one disc; it moves from screen to screen.

import { h } from './dom.js';
import { STAR, disc } from './print.js';

const svg = (cls, box, inner) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('class', cls); s.setAttribute('viewBox', box); s.innerHTML = inner; return s; };
const glint = (cls) => { const s = svg(`glint ${cls}`, '-50 -50 100 100', `<path d="${STAR}"/>`); s.setAttribute('preserveAspectRatio', 'none'); return s; };

export class Disc {
  constructor() {
    this.face = h('canvas', { class: 'face' });
    this.rim = svg('rim', '-50 -50 100 100', '<circle r="51.800" pathLength="100" transform="rotate(-90)"/>');
    this.arc = this.rim.firstChild;
    this.el = h('div', { class: 'cd', 'aria-hidden': 'true' }, h('i', { class: 'edge' }), h('div', { class: 'tilt' }, this.face, h('i', { class: 'shine' }), this.rim), glint('one'), glint('two'));
    this.turn = 0; this.speed = 0; this.beat = 0; this.spin = 0;
    this.calm = matchMedia('(prefers-reduced-motion: reduce)');
    this.rest();
  }

  /** Out of a game: turning slowly, with no clock. */
  rest() { Object.assign(this, { left: null, busy: false, playing: false, idle: 0.1 }); }

  /** Paint it once, at a size that suits the screen. */
  paint() {
    if (this.art) return;
    this.art = disc(innerWidth < 720 ? 720 : 1200);
    this.#fit();
    this.el.classList.add('ready');
  }

  /** Redraw the face at the size it is shown, or the fine grain would flicker as it turns. */
  #fit() {
    const want = Math.min(this.art.width, Math.round(this.el.clientWidth * Math.min(2, devicePixelRatio || 1)));
    if (!want || Math.abs(this.face.width - want) < 8) return;
    this.face.width = this.face.height = want;
    const g = this.face.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(this.art, 0, 0, want, want);
  }

  /** A loose copy, for behind an album cover. */
  copy(size) {
    this.paint();
    const c = h('canvas', { 'aria-hidden': 'true' }), g = c.getContext('2d');
    c.width = c.height = size; g.imageSmoothingQuality = 'high';
    g.drawImage(this.art, 0, 0, size, size);
    return c;
  }

  draw(dt, levels) {
    if (!this.el.isConnected || !this.art) return;
    this.#fit();
    const still = this.calm.matches, bass = still ? 0 : levels[0];
    this.speed += ((this.playing ? 0.55 + bass * 0.9 : this.idle) - this.speed) * Math.min(1, dt * 3);
    if (!still) this.turn = (this.turn + dt * this.speed) % (Math.PI * 200);
    this.beat += (bass - this.beat) * Math.min(1, dt * 14);
    this.face.style.transform = `rotate(${this.turn.toFixed(4)}rad)`;
    this.el.style.setProperty('--beat', this.beat.toFixed(3));

    const state = this.busy ? 'busy' : this.left == null ? '' : 'clock';
    if (this.rim.dataset.state !== state) this.rim.dataset.state = state;
    if (state === 'clock') this.arc.setAttribute('stroke-dasharray', `${(this.left * 100).toFixed(2)} 100`);
    if (state === 'busy') { this.spin += dt * 220; this.arc.setAttribute('stroke-dasharray', '22 100'); }
    this.arc.setAttribute('transform', `rotate(${(state === 'busy' ? this.spin % 360 : 0) - 90})`);
  }
}
