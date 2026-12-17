// The rules of Tracklight. No DOM and no network, so it runs the same in the
// host's browser and in the tests.
//
// together  everyone hears the same track and places it on their own line
// turns     one device is passed around; each player gets a track of their own
// solo      one player, three fuses, no finish line

import { judge } from './match.js';

export const MAX_SPARKS = 5;
export const DIM_COST = 1;
export const AUTO_COST = 3;
export const FUSES = 3;
export const MAX_PLAYERS = 8;
export const SHOOT_EVERY = 3;        // party mode: a cover shoot after every third round
export const SHOOT_SECONDS = 75;
export const VOTE_SECONDS = 30;
const PHOTO = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/;
export const PHOTO_LIMIT = 300000;
export const DECADES = [1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020];

export const decadeOf = (year) => Math.max(0, Math.min(7, Math.floor((year - 1950) / 10)));

/** Can a song from `year` sit in gap `gap` of a line already sorted by year? */
export function fits(line, gap, year) {
  return (gap === 0 || line[gap - 1].y <= year) && (gap === line.length || year <= line[gap].y);
}

export const cleanName = (name) =>
  String(name ?? '').replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, 16) || 'Player';

export class Game {
  constructor({ songs, mode = 'together', settings = {}, rng = Math.random, now = Date.now }) {
    this.songs = songs;
    this.mode = mode;
    this.rng = rng;
    this.now = now;
    this.settings = { goal: 10, seconds: mode === 'together' ? 30 : 0, sound: 'all', party: false, decades: DECADES.map((_, i) => i) };
    this.configure(settings);
    this.players = [];
    this.phase = 'lobby';
    this.round = 0;
    this.song = null;
    this.deadline = 0;
    this.turn = -1;
    this.deck = [];
    this.winners = [];
    this.bonus = null;
    this.bonusAt = 0;
  }

  configure(next) {
    const s = this.settings;
    if ([5, 7, 10, 15].includes(next.goal)) s.goal = next.goal;
    if ([0, 20, 30, 45, 60].includes(next.seconds) && !(this.mode === 'together' && !next.seconds)) s.seconds = next.seconds;
    if (['all', 'host'].includes(next.sound)) s.sound = next.sound;
    if (typeof next.party === 'boolean' && this.mode !== 'solo') s.party = next.party;
    if (Array.isArray(next.decades)) {
      const picked = DECADES.map((_, i) => i).filter((i) => next.decades.includes(i));
      if (picked.length >= 2) s.decades = picked;
    }
  }

  player(id) { return this.players.find((p) => p.id === id); }

  add({ id, name, bot = false }) {
    if (this.players.length >= MAX_PLAYERS) return null;
    const base = cleanName(name);
    let unique = base;
    for (let n = 2; this.players.some((p) => p.name === unique); n++) unique = `${base.slice(0, 14)} ${n}`;
    const p = { id, name: unique, bot, online: true, line: [], sparks: 0, fuses: FUSES, ...this.#blank() };
    this.players.push(p);
    // Someone arriving mid-game starts level with whoever is in last place.
    if (this.phase === 'play' || this.phase === 'reveal') {
      const behind = Math.min(...this.players.filter((q) => q !== p).map((q) => q.line.length), this.settings.goal - 1);
      this.#deal(p, Math.max(1, behind));
      p.waiting = this.phase === 'play';
    }
    return p;
  }

  remove(id) {
    const at = this.players.findIndex((p) => p.id === id);
    if (at < 0) return;
    this.players.splice(at, 1);
    if (this.mode === 'turns' && at <= this.turn) this.turn--;
    this.#maybeReveal();
  }

  setOnline(id, online) {
    const p = this.player(id);
    if (p) { p.online = online; this.#maybeReveal(); }
  }

  #blank() {
    return { locked: false, gap: null, auto: false, dimmed: [], named: { title: false, artist: false }, result: null, waiting: false };
  }

  #shuffle(list) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  /** Draw a track, spreading decades evenly so one busy era can't dominate. */
  #draw() {
    if (!this.deck.length) {
      const used = new Set(this.players.flatMap((p) => p.line.map((s) => s.id)));
      if (this.song) used.add(this.song.id);
      const open = new Set(this.settings.decades);
      const piles = new Map();
      for (const s of this.#shuffle(this.songs.filter((x) => open.has(decadeOf(x.y)) && !used.has(x.id) && (!this.settings.party || x.party)))) {
        const d = decadeOf(s.y);
        piles.set(d, [...(piles.get(d) ?? []), s]);
      }
      const order = [];
      while (piles.size) {
        for (const d of this.#shuffle([...piles.keys()])) {
          order.push(piles.get(d).pop());
          if (!piles.get(d).length) piles.delete(d);
        }
      }
      this.deck = order.reverse();
    }
    return this.deck.pop();
  }

  #deal(p, count) {
    for (let i = 0; i < count; i++) {
      const s = this.#draw();
      if (s) p.line.push(s);
    }
    p.line.sort((a, b) => a.y - b.y);
  }

  start() {
    if (!this.players.length) return false;
    this.deck = [];
    this.song = null;
    this.round = 0;
    this.turn = -1;
    this.winners = [];
    this.phase = 'lobby';
    this.last = false;
    this.bonus = null;
    this.bonusAt = 0;
    for (const p of this.players) Object.assign(p, { line: [], sparks: this.mode === 'solo' ? 1 : 0, fuses: FUSES }, this.#blank());
    for (const p of this.players) this.#deal(p, 1);
    return this.next();
  }

  /** Who is placing a track this round. */
  active() {
    if (this.mode === 'turns') return [this.players[this.turn]].filter(Boolean);
    return this.players.filter((p) => !p.waiting);
  }

  next() {
    if (!['lobby', 'reveal', 'award'].includes(this.phase)) return false;
    this.song = this.#draw();
    if (!this.song) { this.#finish(); return false; }
    if (this.#shootDue()) return this.#shoot();
    this.bonus = null;
    this.round++;
    if (this.mode === 'turns') this.turn = (this.turn + 1) % this.players.length;
    for (const p of this.players) Object.assign(p, this.#blank());
    this.phase = 'play';
    this.deadline = this.settings.seconds ? this.now() + this.settings.seconds * 1000 : 0;
    return true;
  }

  // ---- Cover shoot (party mode) -------------------------------------------
  // A song plays, everyone photographs an album cover for it, the room votes,
  // and the winner gets that song lit on their line.

  #shootDue() {
    if (!this.settings.party || !this.round || this.bonusAt === this.round) return false;
    if (this.players.filter((p) => !p.bot).length < 2) return false;
    if (this.mode !== 'turns') return this.round % SHOOT_EVERY === 0;
    return this.turn === this.players.length - 1 && Math.round(this.round / this.players.length) % 2 === 0;
  }

  #shoot() {
    this.bonusAt = this.round;
    this.bonus = { photos: new Map(), votes: new Map(), order: [], winners: [], tied: false };
    for (const p of this.players) Object.assign(p, this.#blank());
    this.phase = 'shoot';
    this.deadline = this.mode === 'together' ? this.now() + SHOOT_SECONDS * 1000 : 0;
    return true;
  }

  #crowd() { return this.players.filter((p) => !p.bot && p.online); }

  photo(id, data) {
    const p = this.player(id);
    if (this.phase !== 'shoot' || !p || p.bot || typeof data !== 'string' || data.length > PHOTO_LIMIT || !PHOTO.test(data)) return false;
    this.bonus.photos.set(id, data);
    this.#maybeVote();
    return true;
  }

  #maybeVote() {
    if (this.phase === 'shoot' && this.#crowd().every((p) => this.bonus.photos.has(p.id))) this.endShoot();
  }

  endShoot() {
    if (this.phase !== 'shoot') return false;
    this.bonus.order = this.#shuffle([...this.bonus.photos.keys()]);
    this.phase = 'vote';
    this.deadline = this.mode === 'together' ? this.now() + VOTE_SECONDS * 1000 : 0;
    if (this.bonus.order.length < 2) this.endVote();
    return true;
  }

  /** Votes name a photo by its position, so nobody is told whose it is. */
  vote(id, index) {
    const choice = this.bonus?.order[index];
    if (this.phase !== 'vote' || !choice || !this.player(id) || this.player(id).bot) return false;
    if (this.mode === 'turns') { this.bonus.votes.set('table', choice); this.endVote(); return true; }
    if (choice === id) return false;
    this.bonus.votes.set(id, choice);
    this.#maybeAward();
    return true;
  }

  #maybeAward() {
    if (this.phase === 'vote' && this.#crowd().every((p) => this.bonus.votes.has(p.id))) this.endVote();
  }

  tally(id) { return [...this.bonus.votes.values()].filter((v) => v === id).length; }

  endVote() {
    if (this.phase !== 'vote') return false;
    const { order } = this.bonus;
    const top = Math.max(0, ...order.map((id) => this.tally(id)));
    const best = order.length === 1 ? order : top ? order.filter((id) => this.tally(id) === top) : [];
    const there = best.map((id) => this.player(id)).filter(Boolean);
    this.bonus.winners = there.map((p) => p.id);
    this.bonus.tied = there.length > 1;
    if (there.length === 1) {
      const line = there[0].line;
      let gap = 0;
      while (!fits(line, gap, this.song.y)) gap++;
      line.splice(gap, 0, this.song);
    } else for (const p of there) p.sparks = Math.min(MAX_SPARKS, p.sparks + 2);
    this.phase = 'award';
    this.deadline = 0;
    this.last = this.players.some((p) => p.line.length >= this.settings.goal);
    return true;
  }

  /** Swap out a track whose preview won't load. Nobody is penalised. */
  skip() {
    const shooting = this.phase === 'shoot';
    if (this.phase !== 'play' && !shooting) return false;
    const song = this.#draw();
    if (!song) return false;
    this.song = song;
    if (shooting) return true;
    for (const p of this.players) { const { waiting } = p; Object.assign(p, this.#blank(), { waiting }); }
    this.deadline = this.settings.seconds ? this.now() + this.settings.seconds * 1000 : 0;
    return true;
  }

  #playing(id) {
    const p = this.player(id);
    return this.phase === 'play' && p && this.active().includes(p) ? p : null;
  }

  lock(id, gap) {
    const p = this.#playing(id);
    if (!p || p.locked || !Number.isInteger(gap) || gap < 0 || gap > p.line.length) return false;
    p.gap = gap;
    p.locked = true;
    this.#maybeReveal();
    return true;
  }

  /** A typed guess. Each half of the answer pays one spark, once. */
  guess(id, text) {
    const p = this.#playing(id);
    if (!p) return null;
    const hit = judge(String(text).slice(0, 80), this.song);
    const fresh = { title: hit.title && !p.named.title, artist: hit.artist && !p.named.artist };
    for (const part of ['title', 'artist']) {
      if (fresh[part]) { p.named[part] = true; p.sparks = Math.min(MAX_SPARKS, p.sparks + 1); }
    }
    return fresh;
  }

  /** Spend a spark to rule out half of the wrong gaps. */
  dim(id) {
    const p = this.#playing(id);
    if (!p || p.locked || p.dimmed.length || p.sparks < DIM_COST) return false;
    const wrong = [];
    for (let g = 0; g <= p.line.length; g++) if (!fits(p.line, g, this.song.y)) wrong.push(g);
    if (!wrong.length) return false;
    p.sparks -= DIM_COST;
    p.dimmed = this.#shuffle(wrong).slice(0, Math.ceil(wrong.length / 2)).sort((a, b) => a - b);
    return true;
  }

  /** Spend three sparks and the track finds its own place. */
  auto(id) {
    const p = this.#playing(id);
    if (!p || p.locked || p.sparks < AUTO_COST) return false;
    p.sparks -= AUTO_COST;
    p.auto = true;
    let gap = 0;
    while (!fits(p.line, gap, this.song.y)) gap++;
    return this.lock(id, gap);
  }

  #maybeReveal() {
    if (this.#crowd().length) { this.#maybeVote(); this.#maybeAward(); }
    if (this.phase !== 'play') return;
    const live = this.active().filter((p) => p.online);
    if (live.length && live.every((p) => p.locked)) this.reveal();
  }

  /** Time is up, or everyone has locked in. */
  reveal() {
    if (this.phase !== 'play') return false;
    const playing = this.active();
    for (const p of playing) {
      const ok = p.locked && fits(p.line, p.gap, this.song.y);
      let right = 0;
      while (!fits(p.line, right, this.song.y)) right++;
      p.result = { ok, gap: p.gap, right, before: p.line[right - 1]?.y ?? null, after: p.line[right]?.y ?? null, solo: false };
      if (ok) p.line.splice(p.gap, 0, this.song);
      else p.fuses--;
    }
    const hits = playing.filter((p) => p.result.ok);
    if (this.mode === 'together' && playing.length > 1 && hits.length === 1) {
      hits[0].result.solo = true;
      hits[0].sparks = Math.min(MAX_SPARKS, hits[0].sparks + 1);
    }
    this.phase = 'reveal';
    this.deadline = 0;

    const full = this.players.some((p) => p.line.length >= this.settings.goal);
    const lapDone = this.mode !== 'turns' || this.turn === this.players.length - 1;
    this.last = this.mode === 'solo' ? this.players[0].fuses <= 0 : full && lapDone;
    return true;
  }

  /** Called after the reveal when `last` is set. */
  finish() { if ((this.phase === 'reveal' || this.phase === 'award') && this.last) { this.#finish(); return true; } return false; }

  #finish() {
    this.phase = 'over';
    const rank = [...this.players].sort((a, b) => b.line.length - a.line.length || b.sparks - a.sparks);
    const top = rank[0];
    this.winners = rank.filter((p) => top && p.line.length === top.line.length && p.sparks === top.sparks).map((p) => p.id);
  }

  toLobby() {
    this.phase = 'lobby';
    this.round = 0;
    this.song = null;
    for (const p of this.players) Object.assign(p, { line: [], sparks: 0, fuses: FUSES }, this.#blank());
  }

  /** What one player is allowed to see. Songs travel as ids only. */
  view(id) {
    const shown = this.phase === 'reveal' || this.phase === 'over';
    const me = this.player(id);
    return {
      mode: this.mode,
      phase: this.phase,
      round: this.round,
      last: !!this.last && (this.phase === 'reveal' || this.phase === 'award'),
      settings: { ...this.settings },
      track: this.song?.id ?? null,
      left: this.deadline ? Math.max(0, this.deadline - this.now()) : null,
      turn: this.mode === 'turns' ? this.players[this.turn]?.id ?? null : null,
      winners: this.winners,
      bonus: this.bonus && this.#bonusView(id),
      you: id,
      mine: me && { gap: me.gap, locked: me.locked, dimmed: me.dimmed, named: me.named, waiting: me.waiting, auto: me.auto },
      players: this.players.map((p) => ({
        id: p.id, name: p.name, bot: p.bot, online: p.online, sparks: p.sparks, fuses: p.fuses,
        line: p.line.map((s) => s.id), locked: p.locked, waiting: p.waiting,
        result: shown ? p.result : null,
      })),
    };
  }

  #bonusView(id) {
    const b = this.bonus, done = this.phase === 'award';
    return {
      count: b.order.length,
      own: b.order.indexOf(id),
      sent: [...b.photos.keys()],
      voted: [...b.votes.keys()],
      vote: b.order.indexOf(b.votes.get(id)),
      by: done ? b.order : null,
      votes: done ? b.order.map((x) => this.tally(x)) : null,
      winners: b.winners,
      tied: b.tied,
    };
  }
}
