// A Table runs one game and is the only place the rules are applied. It lives in
// the host's browser; everyone else (and the host's own screen) sends it moves
// and gets back what they are allowed to see.

import { Game, fits, SHOOT_SECONDS, VOTE_SECONDS } from './engine.js';

const GRACE = 1300;          // lets last-second locks arrive from slow connections
const REVEAL = 9000;
const AWARD = 12000;
const POUR = 6000;           // extra time after a song to hand out sips
const PUBLIC_START = 15000;
const BOT_NAMES = ['Dial', 'Woofer', 'Static', 'Reverb', 'Fader', 'Needle', 'Hiss', 'Treble'];

export class Table {
  constructor({ songs, mode, settings, code = null, isPublic = false }) {
    this.game = new Game({ songs, mode, settings });
    this.code = code;
    this.isPublic = isPublic;
    this.hostId = null;
    this.seats = new Map();   // player id -> function that delivers a message
    this.timers = new Set();
    this.startAt = 0;
    this.nextAt = 0;
    this.held = false;        // the host is playing a whole song; nothing moves on by itself
  }

  sit(id, name, deliver) {
    let p = this.game.player(id);
    if (p) this.game.setOnline(id, true);
    else p = this.game.add({ id, name });
    if (!p) return null;
    this.hostId ??= id;
    this.seats.set(id, deliver);
    if (this.game.phase === 'vote' || this.game.phase === 'award') this.#photosTo(deliver);
    this.push();
    return p;
  }

  stand(id, { forget = false } = {}) {
    this.seats.delete(id);
    if (forget || this.game.phase === 'lobby') this.game.remove(id);
    else this.game.setOnline(id, false);
    this.push();
  }

  #later(ms, fn) {
    const round = this.game.round, phase = this.game.phase;
    const h = setTimeout(() => {
      this.timers.delete(h);
      if (this.game.round === round && this.game.phase === phase) fn();
    }, ms);
    this.timers.add(h);
  }

  #clear() { this.timers.forEach(clearTimeout); this.timers.clear(); this.nextAt = 0; this.held = false; }

  get humans() { return this.game.players.filter((p) => !p.bot && p.online); }

  /** Public rooms start by themselves once two people are here. */
  #publicClock() {
    if (!this.isPublic || this.game.phase !== 'lobby') return;
    const ready = this.humans.length >= 2;
    if (ready && !this.startAt) {
      this.startAt = Date.now() + PUBLIC_START;
      this.startTimer = setTimeout(() => { this.startAt = 0; this.handle(this.hostId, { t: 'start' }); }, PUBLIC_START);
    } else if (!ready && this.startAt) {
      clearTimeout(this.startTimer);
      this.startAt = 0;
    }
  }

  handle(id, msg) {
    const g = this.game, host = id === this.hostId;
    if (g.mode === 'turns' && (g.phase === 'play' || g.phase === 'reveal')) id = g.holder() ?? id;
    const before = g.phase;
    switch (msg?.t) {
      case 'lock': g.lock(id, msg.gap); break;
      case 'point': g.point(id, msg.gap); break;
      case 'give': g.give(id, msg.to); break;
      case 'dim': g.dim(id); break;
      case 'auto': g.auto(id); break;
      case 'guess': {
        const hit = g.guess(id, msg.text);
        if (hit) this.seats.get(g.mode === 'turns' ? this.hostId : id)?.({ t: 'guess', ...hit });
        break;
      }
      // On a shared device the photographer is named; online it is always you.
      case 'photo': g.photo(g.mode === 'turns' ? msg.by : id, msg.data); break;
      case 'vote': g.vote(id, msg.index); break;
      case 'hurry': if (host) { if (g.phase === 'shoot') g.endShoot(); else if (g.phase === 'vote') g.endVote(); } break;
      case 'settings': if (host && g.phase === 'lobby') g.configure({ ...msg.settings, ...(this.isPublic && { party: false, teams: 0 }) }); break;
      case 'team': if (host || (msg.id ?? id) === id) g.setTeam(msg.id ?? id, msg.team); break;
      case 'shuffle': if (host) g.shuffleTeams(); break;
      case 'hold': if (host && (g.phase === 'reveal' || g.phase === 'award')) { this.#clear(); this.held = true; } break;
      case 'bot': if (host && g.phase === 'lobby') this.#addBot(); break;
      case 'kick': if (host && msg.id !== id) { this.seats.get(msg.id)?.({ t: 'kicked' }); this.stand(msg.id, { forget: true }); } break;
      case 'start':
        if (!host || g.phase !== 'lobby') break;
        clearTimeout(this.startTimer); this.startAt = 0;
        g.players.filter((p) => !p.online).forEach((p) => g.remove(p.id));
        this.#clear();
        if (g.start()) this.#roundBegan();
        break;
      case 'next': if (host) this.#advance(); break;
      case 'skip': if (host && g.skip()) { this.#clear(); this.#roundBegan(); } break;
      case 'again': if (host && g.phase === 'over') { this.#clear(); g.toLobby(); } break;
      default: return;
    }
    if (before !== g.phase) this.#entered(g.phase, before);
    this.push();
  }

  /** Set the clock for a phase that a player's move has just brought about. */
  #entered(phase, before) {
    if (phase === 'reveal' && before === 'play') this.#revealed();
    if (phase === 'vote') { this.#clear(); this.#voting(); }
    if (phase === 'award') {
      this.#clear();
      if (before === 'shoot') this.seats.forEach((deliver) => this.#photosTo(deliver));
      this.#awarded();
    }
  }

  #photosTo(deliver) {
    this.game.bonus.order.forEach((id, index) => deliver({ t: 'photo', index, round: this.game.round, data: this.game.bonus.photos.get(id) }));
  }

  #voting() {
    this.seats.forEach((deliver) => this.#photosTo(deliver));
    if (this.game.mode === 'together') this.#later(VOTE_SECONDS * 1000 + GRACE, () => this.#shift('endVote'));
  }

  #awarded() {
    if (this.game.mode !== 'together') return;
    const pause = AWARD + (this.game.sipping ? POUR : 0);
    this.nextAt = Date.now() + pause;
    this.#later(pause, () => { this.#advance(); this.push(); });
  }

  #shift(how) {
    const before = this.game.phase;
    this.game[how]();
    this.#entered(this.game.phase, before);
    this.push();
  }

  #roundBegan() {
    if (this.game.phase === 'shoot') {
      if (this.game.mode === 'together') this.#later(SHOOT_SECONDS * 1000 + GRACE * 2, () => this.#shift('endShoot'));
      return;
    }
    const g = this.game;
    if (g.settings.seconds) this.#later(g.settings.seconds * 1000 + GRACE, () => { g.reveal(); this.#revealed(); this.push(); });
    for (const bot of g.players.filter((p) => p.bot)) {
      const span = (g.settings.seconds || 30) * 1000;
      this.#later(4000 + Math.random() * span * 0.5, () => {
        const side = g.sideOf(bot.id);
        if (!side) return;
        let gap = Math.floor(Math.random() * (side.line.length + 1));
        if (Math.random() < 0.6) { gap = 0; while (!fits(side.line, gap, g.song.y)) gap++; }
        this.handle(bot.id, { t: g.settings.teams && side.captain !== bot.id ? 'point' : 'lock', gap });
      });
    }
  }

  #revealed() {
    this.#clear();
    if (this.game.mode !== 'together') return;
    const pause = REVEAL + (this.game.sipping ? POUR : 0);
    this.nextAt = Date.now() + pause;
    this.#later(pause, () => { this.#advance(); this.push(); });
  }

  #advance() {
    const g = this.game;
    if (g.phase !== 'reveal' && g.phase !== 'award') return;
    this.#clear();
    if (!g.finish() && g.next()) this.#roundBegan();
  }

  #addBot() {
    const free = BOT_NAMES.filter((n) => !this.game.players.some((p) => p.name === n));
    this.game.add({ id: `bot-${Math.random().toString(36).slice(2, 8)}`, name: free[Math.floor(Math.random() * free.length)] ?? 'Robot', bot: true });
  }

  push() {
    this.#publicClock();
    // A disconnect can end the round without anyone making a move.
    const g = this.game;
    if (g.mode === 'together' && !this.nextAt && !this.held) {
      if (g.phase === 'reveal') this.#revealed();
      if (g.phase === 'award') this.#entered('award');
    }
    for (const [id, deliver] of this.seats) {
      const eyes = g.mode === 'turns' && (g.phase === 'play' || g.phase === 'reveal') ? g.holder() ?? id : id;
      deliver({
        t: 'view',
        view: {
          ...g.view(eyes), code: this.code, isPublic: this.isPublic, host: this.hostId, held: this.held,
          startIn: this.startAt ? this.startAt - Date.now() : null,
          nextIn: this.nextAt ? this.nextAt - Date.now() : null,
        },
      });
    }
  }

  close() { this.#clear(); clearTimeout(this.startTimer); this.seats.clear(); }
}

/** A game on this device only: solo, or passed around the table. */
export class LocalSession {
  /** names: plain names, or { name, team } when playing in teams */
  constructor({ songs, mode, names, settings }) {
    this.table = new Table({ songs, mode, settings });
    this.me = 'p0';
    this.names = names;
  }
  open(onMessage) {
    this.names.forEach((n, i) => this.table.game.add({ id: `p${i}`, name: n.name ?? n, team: n.team }));
    this.table.sit('p0', '', onMessage);
  }
  send(msg) { this.table.handle('p0', msg); }
  leave() { this.table.close(); }
}
