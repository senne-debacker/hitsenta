// Plays 30-second previews and measures them for the visuals. Previews are
// decoded through Web Audio, so after one tap on the page a track can start at
// any time, including on iPhones.

const BANDS = [40, 90, 180, 350, 700, 1500, 3200, 7000, 15000];

export class Deck extends EventTarget {
  constructor() {
    super();
    this.volume = Number(localStorage.getItem('tl-volume') ?? 0.8);
    this.muted = false;
    this.cache = new Map();
    this.levels = new Float32Array(8);
    this.state = 'idle'; // idle | loading | playing | paused | failed
    this.ticket = 0;
  }

  /** Must be called from a tap or key press. */
  unlock() {
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      this.ctx = new Ctx();
      this.out = this.ctx.createGain();
      this.out.connect(this.ctx.destination);
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 1024;
      this.analyser.smoothingTimeConstant = 0.6;
      this.bins = new Uint8Array(this.analyser.frequencyBinCount);
      this.track = this.ctx.createGain();
      this.track.connect(this.analyser);
      this.analyser.connect(this.out);
      this.setVolume(this.volume);
    }
    if (this.ctx.state !== 'running') this.ctx.resume();
  }

  setVolume(v) {
    this.volume = v;
    localStorage.setItem('tl-volume', String(v));
    if (this.out) this.out.gain.value = v * v;
  }

  #set(state) { this.state = state; this.dispatchEvent(new Event('state')); }

  async #buffer(song) {
    if (this.cache.has(song.id)) return this.cache.get(song.id);
    const grab = async (url) => {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`preview ${r.status}`);
      return this.ctx.decodeAudioData(await r.arrayBuffer());
    };
    let buffer;
    try {
      buffer = await grab(song.p);
    } catch {
      // Stored address went stale: ask the store for the current one.
      const r = await fetch(`https://itunes.apple.com/lookup?id=${song.id}&country=${song.c ?? 'US'}`);
      const url = (await r.json()).results?.[0]?.previewUrl;
      if (!url?.startsWith('https://')) throw new Error('no preview');
      buffer = await grab(url);
    }
    this.cache.set(song.id, buffer);
    if (this.cache.size > 4) this.cache.delete(this.cache.keys().next().value);
    return buffer;
  }

  async play(song) {
    this.stop();
    const ticket = ++this.ticket;
    this.#set('loading');
    try {
      this.unlock();
      const buffer = await this.#buffer(song);
      if (ticket !== this.ticket) return;
      this.buffer = buffer;
      this.offset = 0;
      this.#run();
    } catch (err) {
      if (ticket === this.ticket) { console.warn('Preview failed', song.id, err); this.#set('failed'); }
    }
  }

  #run() {
    const src = this.ctx.createBufferSource();
    src.buffer = this.buffer;
    src.loop = true;
    src.connect(this.track);
    const t = this.ctx.currentTime;
    this.track.gain.cancelScheduledValues(t);
    this.track.gain.setValueAtTime(0.0001, t);
    this.track.gain.linearRampToValueAtTime(this.muted ? 0 : 1, t + 0.25);
    src.start(0, this.offset % this.buffer.duration);
    this.src = src;
    this.began = t;
    this.#set('playing');
  }

  #halt() {
    if (!this.src) return;
    this.offset += this.ctx.currentTime - this.began;
    try { this.src.stop(); } catch {}
    this.src.disconnect();
    this.src = null;
  }

  toggle() {
    if (this.state === 'playing') { this.#halt(); this.#set('paused'); }
    else if (this.state === 'paused') { this.unlock(); this.#run(); }
  }

  stop() { this.ticket++; this.#halt(); this.buffer = null; if (this.state !== 'idle') this.#set('idle'); }

  /** Loudness of eight frequency bands, 0 to 1, eased for drawing. */
  measure() {
    const live = this.analyser && this.state === 'playing' && !this.muted;
    if (live) this.analyser.getByteFrequencyData(this.bins);
    const hz = live ? this.ctx.sampleRate / this.analyser.fftSize : 1;
    for (let b = 0; b < 8; b++) {
      let v = 0;
      if (live) {
        const lo = Math.max(1, Math.floor(BANDS[b] / hz)), hi = Math.max(lo + 1, Math.ceil(BANDS[b + 1] / hz));
        for (let i = lo; i < hi; i++) v += this.bins[i];
        v = Math.pow(v / (hi - lo) / 255, 1.6) * (1 + b * 0.09);
      }
      this.levels[b] += (Math.min(1, v) - this.levels[b]) * (v > this.levels[b] ? 0.45 : 0.1);
    }
    return this.levels;
  }

  /** Short synthesised interface sounds. */
  fx(name) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const tone = (freq, at, len, type = 'sine', gain = 0.12, to = freq) => {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t + at);
      o.frequency.exponentialRampToValueAtTime(to, t + at + len);
      g.gain.setValueAtTime(0.0001, t + at);
      g.gain.exponentialRampToValueAtTime(gain, t + at + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + at + len);
      o.connect(g).connect(this.out);
      o.start(t + at); o.stop(t + at + len + 0.02);
    };
    if (name === 'pick') tone(620, 0, 0.07, 'triangle', 0.08, 760);
    if (name === 'lock') { tone(190, 0, 0.16, 'triangle', 0.2, 120); tone(1200, 0.02, 0.05, 'sine', 0.05); }
    if (name === 'spark') [1320, 1760, 2640].forEach((f, i) => tone(f, i * 0.05, 0.22, 'sine', 0.07));
    if (name === 'lit') [392, 494, 587, 784].forEach((f, i) => tone(f, i * 0.06, 0.7, 'triangle', 0.1));
    if (name === 'miss') { tone(150, 0, 0.32, 'sawtooth', 0.07, 70); tone(156, 0.02, 0.3, 'sawtooth', 0.05, 66); }
    if (name === 'nope') tone(220, 0, 0.1, 'triangle', 0.08, 180);
    if (name === 'tick') tone(980, 0, 0.04, 'sine', 0.05);
  }
}
