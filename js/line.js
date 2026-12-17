// A player's line: a glass tube of light through every song they have placed,
// coloured by decade. Runs left to right on wide screens, top to bottom on phones.

import { ERAS, UNLIT } from './palette.js';
import { decadeOf } from './engine.js';

const NS = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs = {}) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

/** Smooth curve through points. */
export function curve(pts) {
  let d = `M${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i - 1] ?? pts[i], b = pts[i], c = pts[i + 1], e = pts[i + 2] ?? c;
    const k = 5.2;
    d += `C${(b.x + (c.x - a.x) / k).toFixed(1)} ${(b.y + (c.y - a.y) / k).toFixed(1)} ${(c.x - (e.x - b.x) / k).toFixed(1)} ${(c.y - (e.y - b.y) / k).toFixed(1)} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`;
  }
  return d;
}

// Halo, bright rim, dark glass, coloured fill, white-hot filament.
const LAYERS = [
  ['halo', 58, 0.07], ['halo', 42, 0.1], ['halo', 30, 0.16],
  ['rim', 20, 1], ['glass', 16.5, 1], ['fill', 16.5, 0.42], ['hot', 5, 0.35], ['core', 1.6, 0.95],
];

let uid = 0;

export class Line {
  constructor(root, onPick) {
    this.root = root;
    this.onPick = onPick;
    this.id = `lg${uid++}`;
    this.nodes = new Map();
    this.gaps = [];
    this.calm = matchMedia('(prefers-reduced-motion: reduce)');
    this.inner = el('div', 'line-inner');
    this.svg = svg('svg', { 'aria-hidden': 'true' });
    this.grad = svg('linearGradient', { id: this.id, gradientUnits: 'userSpaceOnUse' });
    const defs = svg('defs'); defs.append(this.grad);
    this.paths = LAYERS.map(([cls, w, op]) => svg('path', { class: cls, 'stroke-width': w, opacity: op, stroke: cls === 'glass' ? '#0b0722' : cls === 'core' || cls === 'hot' ? '#fff' : `url(#${this.id})` }));
    this.svg.append(defs, ...this.paths);
    this.inner.append(this.svg);
    root.replaceChildren(this.inner);
    this.watch = new ResizeObserver(() => { if (this.data) { this.#layout(true); this.draw(0); } });
    this.watch.observe(root);
  }

  destroy() { this.watch.disconnect(); }

  /**
   * songs    the lit songs, oldest first
   * ghost    gap holding the unlit track, or null
   * missed   {gap, song} to show where a lost track belonged
   * fresh    id of the song that was just lit
   * pins     gap -> names of the teammates pointing there
   */
  set(data) {
    this.data = data;
    const items = data.songs.map((s) => ({ key: `s${s.id}`, song: s, kind: 'lit', fresh: s.id === data.fresh }));
    if (data.ghost != null) items.splice(data.ghost, 0, { key: 'ghost', kind: 'ghost' });
    if (data.missed) items.splice(data.missed.gap, 0, { key: 'missed', kind: 'missed', song: data.missed.song });
    this.items = items;

    const keep = new Set(items.map((i) => i.key));
    for (const [k, n] of this.nodes) if (!keep.has(k)) { n.el.remove(); this.nodes.delete(k); }
    for (const it of items) {
      let n = this.nodes.get(it.key);
      if (!n) {
        n = { el: this.#node(it), x: null, y: null };
        this.nodes.set(it.key, n);
        this.inner.append(n.el);
      }
      n.el.classList.toggle('fresh', !!it.fresh);
      if (it.kind === 'ghost') n.el.querySelector('.what').textContent = data.pins?.get(data.ghost) ? `With ${data.pins.get(data.ghost)}` : 'This one goes here';
      it.node = n;
    }
    this.#gapButtons();
    this.#layout(false);
    if (data.focus) this.#scrollTo(data.focus);
  }

  #node({ kind, song }) {
    const n = el('div', `node ${kind}`);
    n.append(el('i', 'bead'));
    const cap = el('div', 'cap');
    if (kind === 'ghost') cap.append(el('b', 'year', '?'), el('span', 'what', 'This one goes here'));
    else {
      n.style.setProperty('--c', ERAS[decadeOf(song.y)].hex);
      const what = el('span', 'what');
      what.append(el('strong', '', song.t), el('em', '', song.a));
      cap.append(el('b', 'year', song.y), what);
    }
    n.append(cap);
    return n;
  }

  #gapButtons() {
    const { songs, ghost, pickable, dimmed = [], pins = new Map() } = this.data;
    const want = pickable || dimmed.length ? songs.length + 1 : 0;
    while (this.gaps.length > want) this.gaps.pop().remove();
    while (this.gaps.length < want) {
      const g = this.gaps.length, b = el('button', 'gap');
      b.type = 'button';
      b.append(el('i'), el('span', 'pin'));
      b.addEventListener('click', () => this.onPick(g));
      this.gaps.push(b);
      this.inner.append(b);
    }
    this.gaps.forEach((b, g) => {
      const a = songs[g - 1]?.y, c = songs[g]?.y;
      const label = a == null ? `Before ${c}` : c == null ? `After ${a}` : a === c ? `In ${a}` : `Between ${a} and ${c}`;
      const out = dimmed.includes(g);
      b.disabled = !pickable || out;
      b.classList.toggle('out', out);
      b.hidden = g === ghost;
      const who = pins.get(g);
      b.lastChild.textContent = who ?? ''; b.lastChild.hidden = !who;
      b.setAttribute('aria-label', [label, out && 'ruled out', who && `picked by ${who}`].filter(Boolean).join(', '));
      b.dataset.tip = label;
    });
  }

  get tall() { return this.root.clientWidth < 720; }

  #layout(jump) {
    const W = this.root.clientWidth, n = this.items.length, tall = this.tall;
    this.root.classList.toggle('tall', tall);
    if (!W) return;
    let w = W, h;
    if (tall) {
      const step = 92, top = 62;
      h = top * 2 + (n - 1) * step;
      this.items.forEach((it, i) => { it.node.tx = 46 + (it.kind === 'ghost' ? 13 : Math.sin(i * 1.7 + 0.6) * 9); it.node.ty = top + i * step; });
    } else {
      const step = Math.max(124, Math.min(208, (W - 190) / Math.max(1, n)));
      h = 232;
      w = Math.max(W, (n - 1) * step + 230);
      const x0 = (w - (n - 1) * step) / 2;
      this.items.forEach((it, i) => { it.node.tx = x0 + i * step; it.node.ty = 112 + (it.kind === 'ghost' ? -20 : Math.sin(i * 1.35 + 0.4) * 15); });
    }
    this.w = w; this.h = h;
    this.inner.style.width = `${w}px`; this.inner.style.height = `${h}px`;
    this.svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    this.svg.setAttribute('width', w); this.svg.setAttribute('height', h);
    for (const it of this.items) {
      const nd = it.node;
      if (nd.x == null || jump || this.calm.matches) { nd.x = nd.tx; nd.y = nd.ty; }
    }
    this.moving = true;
  }

  #stops() {
    const len = this.tall ? this.h : this.w, along = this.tall ? 'y' : 'x';
    const set = (k, v) => this.grad.setAttribute(k, v);
    set('x1', 0); set('y1', 0); set('x2', this.tall ? 0 : len); set('y2', this.tall ? len : 0);
    const colour = (it) => (it.kind === 'lit' ? ERAS[decadeOf(it.song.y)].hex : UNLIT);
    const stops = this.items.map((it) => [it.node[along] / len, colour(it), it.kind === 'missed' ? 0.25 : 1]);
    if (!stops.length) return;
    const first = stops[0], last = stops.at(-1);
    const all = [[0, first[1], 0.75], ...stops, [1, last[1], 0.75]];
    while (this.grad.childNodes.length > all.length) this.grad.lastChild.remove();
    all.forEach(([at, c, op], i) => {
      const s = this.grad.childNodes[i] ?? this.grad.appendChild(svg('stop'));
      s.setAttribute('offset', Math.max(0, Math.min(1, at)).toFixed(4));
      s.setAttribute('stop-color', c); s.setAttribute('stop-opacity', op);
    });
  }

  draw(dt) {
    if (!this.moving || !this.items?.length || !this.w) return;
    const ease = this.calm.matches || !dt ? 1 : 1 - Math.exp(-dt * 11);
    let far = 0;
    for (const { node: n } of this.items) {
      n.x += (n.tx - n.x) * ease; n.y += (n.ty - n.y) * ease;
      far = Math.max(far, Math.abs(n.tx - n.x), Math.abs(n.ty - n.y));
      n.el.style.transform = `translate(${n.x.toFixed(1)}px,${n.y.toFixed(1)}px)`;
    }
    const tall = this.tall, pts = this.items.map((i) => i.node);
    const path = tall
      ? [{ x: 46, y: -10 }, ...pts, { x: 46, y: this.h + 10 }]
      : [{ x: -10, y: 112 }, ...pts, { x: this.w + 10, y: 112 }];
    const d = curve(path);
    for (const p of this.paths) p.setAttribute('d', d);
    this.#stops();

    const lit = this.items.filter((i) => i.kind === 'lit').map((i) => i.node);
    this.gaps.forEach((b, g) => {
      const a = lit[g - 1], c = lit[g];
      const reach = tall ? 46 : Math.min(92, (this.w - (lit.at(-1).x - lit[0].x)) / 4 + 24);
      const at = a && c ? { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 }
        : a ? (tall ? { x: 46, y: a.y + reach } : { x: a.x + reach, y: (a.y + 112) / 2 })
          : (tall ? { x: 46, y: c.y - reach } : { x: c.x - reach, y: (c.y + 112) / 2 });
      b.style.transform = `translate(${tall ? 0 : at.x.toFixed(1)}px,${at.y.toFixed(1)}px)`;
      if (tall) b.style.setProperty('--bx', `${at.x.toFixed(1)}px`);
    });
    if (far < 0.15) this.moving = false;
  }

  #scrollTo(key) {
    const n = this.nodes.get(key);
    if (!n) return;
    const smooth = this.calm.matches ? 'auto' : 'smooth';
    if (!this.tall) this.root.scrollTo({ left: n.tx - this.root.clientWidth / 2, behavior: smooth });
    else {
      const box = this.root.getBoundingClientRect(), y = box.top + n.ty;
      const top = 250, bottom = innerHeight - 190;
      if (y < top || y > bottom) scrollBy({ top: y - (top + bottom) / 2, behavior: smooth });
    }
  }
}
