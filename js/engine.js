// The rules of HITSENTA. No DOM and no network, so it runs the same in the
// host's browser and in the tests.
//
// together  everyone hears the same track and places it on their own line
// turns     one device is passed around; each player gets a track of their own
// solo      one player, three fuses, no finish line
//
// A "side" is whatever owns a line and a purse of sparks: each player, or each
// team when teams are on. In a team everyone can guess and point at a gap, and
// one captain per round, taken in turn, locks it in.

import { judge } from './match.js';

export const MAX_SPARKS = 5;
export const DIM_COST = 1;
export const AUTO_COST = 3;
export const FUSES = 3;
export const MAX_PLAYERS = 8;
export const SHOOT_EVERY = 3;        // party mode: a cover shoot after every third round
export const SHOOT_SECONDS = 75;
export const VOTE_SECONDS = 30;
export const SIP_CAP = 3;            // most sips one side can be handed in a round
export const TEAMS = ['Vinyl', 'Cassette', 'Radio', 'Jukebox'];
const PHOTO = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/;
export const PHOTO_LIMIT = 300000;
export const DECADES = [1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020];

// Each song has one of these. No genre picked means all of them.
export const GENRES = [['pop', 'Pop'], ['rock', 'Rock'], ['metal', 'Metal'], ['indie', 'Indie'], ['soul', 'Soul'], ['disco', 'Disco'], ['dance', 'Dance'], ['hiphop', 'Hip-hop'], ['latin', 'Latin'], ['country', 'Country'], ['jazz', 'Jazz']];
export const FEWEST = 15;            // songs a choice must leave to play with

export const decadeOf = (year) => Math.max(0, Math.min(7, Math.floor((year - 1950) / 10)));

/** The songs that fit the chosen genres, decades and mode. */
export const pool = (songs, { genres = [], decades, party }) =>
  songs.filter((s) => decades.includes(decadeOf(s.y)) && (!genres.length || genres.includes(s.g)) && (!party || s.party));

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
    this.settings = { goal: 10, seconds: mode === 'together' ? 30 : 0, sound: 'all', party: false, sips: false, teams: 0, genres: [], decades: DECADES.map((_, i) => i) };
    this.players = [];
    this.teams = [];
    this.phase = 'lobby';
    this.configure(settings);
    this.round = 0;
    this.song = null;
    this.deadline = 0;
    this.turn = -1;
    this.deck = [];
    this.winners = [];
    this.bonus = null;
    this.bonusAt = 0;
    this.sips = null;
  }

  configure(next) {
    const s = this.settings;
    if ([5, 7, 10, 15].includes(next.goal)) s.goal = next.goal;
    if ([0, 20, 30, 45, 60].includes(next.seconds) && !(this.mode === 'together' && !next.seconds)) s.seconds = next.seconds;
    if (['all', 'host'].includes(next.sound)) s.sound = next.sound;
    if (typeof next.sips === 'boolean') s.sips = next.sips;
    if ([0, 2, 3, 4].includes(next.teams) && this.mode !== 'solo' && this.phase === 'lobby') { s.teams = next.teams; this.#muster(); }
    // What to play. A choice that leaves too few songs is refused as a whole.
    const want = { party: s.party, genres: s.genres, decades: s.decades };
    if (typeof next.party === 'boolean' && this.mode !== 'solo') want.party = next.party;
    if (Array.isArray(next.genres)) want.genres = GENRES.map(([k]) => k).filter((k) => next.genres.includes(k));
    if (Array.isArray(next.decades)) {
      const picked = DECADES.map((_, i) => i).filter((i) => next.decades.includes(i));
      if (picked.length >= 2) want.decades = picked;
    }
    if (pool(this.songs, want).length >= FEWEST) Object.assign(s, want);
  }

  player(id) { return this.players.find((p) => p.id === id); }

  // ---- Sides --------------------------------------------------------------

  get sides() { return this.settings.teams ? this.teams : this.players; }
  get sipping() { return this.settings.party && this.settings.sips; }

  /** The side a player (or a team's own id) belongs to. */
  sideOf(id) {
    if (!this.settings.teams) return this.player(id);
    const p = this.player(id);
    return this.teams.find((t) => (p ? t.k === p.team : t.id === id));
  }

  members(side) { return this.settings.teams ? this.players.filter((p) => p.team === side.k) : [side]; }
  #here(side) { return this.members(side).some((p) => p.online); }
  #drinks(side) { return this.members(side).some((p) => !p.bot); }

  /** Make the teams the settings ask for, and find a seat for anyone without one. */
  #muster() {
    const n = this.settings.teams;
    this.teams = Array.from({ length: n }, (_, k) => this.teams.find((t) => t.k === k)
      ?? { id: `t${k}`, k, name: `Team ${TEAMS[k]}`, captain: null, at: -1, line: [], sparks: 0, fuses: FUSES, drunk: 0, ...this.#blank() });
    for (const p of this.players) if (!(Number.isInteger(p.team) && p.team < n)) p.team = null;
    if (n) for (const p of this.players) p.team ??= this.#smallest();
  }

  #smallest() {
    return [...this.teams].sort((a, b) => this.members(a).length - this.members(b).length || a.k - b.k)[0].k;
  }

  setTeam(id, k) {
    const p = this.player(id);
    if (this.phase !== 'lobby' || !p || !this.teams.some((t) => t.k === k)) return false;
    p.team = k;
    return true;
  }

  shuffleTeams() {
    if (this.phase !== 'lobby' || !this.settings.teams) return false;
    const order = this.#shuffle([...this.players.filter((p) => !p.bot)]).concat(this.players.filter((p) => p.bot));
    order.forEach((p, i) => { p.team = i % this.settings.teams; });
    return true;
  }

  /** The captaincy goes round the people in a team; robots only lead a team of robots. */
  #appoint(team, next) {
    const here = this.members(team).filter((p) => p.online), people = here.filter((p) => !p.bot);
    const able = people.length ? people : here;
    if (next) team.at++;
    else if (able.some((p) => p.id === team.captain)) return;
    team.captain = able.length ? able[Math.max(0, team.at) % able.length].id : null;
  }

  /** Who holds the device when one is shared. */
  holder() { const s = this.sides[this.turn]; return this.settings.teams ? s?.captain : s?.id; }

  add({ id, name, bot = false, team = null }) {
    if (this.players.length >= MAX_PLAYERS) return null;
    const base = cleanName(name);
    let unique = base;
    for (let n = 2; this.players.some((p) => p.name === unique); n++) unique = `${base.slice(0, 14)} ${n}`;
    const p = { id, name: unique, bot, online: true, team: null, point: null, line: [], sparks: 0, fuses: FUSES, drunk: 0, ...this.#blank() };
    this.players.push(p);
    if (this.settings.teams) {
      p.team = this.teams.some((t) => t.k === team) ? team : this.#smallest();
      return p;
    }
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
    if (this.mode === 'turns' && !this.settings.teams && at <= this.turn) this.turn--;
    this.#relieve();
    this.#maybeReveal();
  }

  setOnline(id, online) {
    const p = this.player(id);
    if (p) { p.online = online; this.#relieve(); this.#maybeReveal(); }
  }

  /** Replace a captain who has dropped out. */
  #relieve() { if (this.settings.teams && this.phase === 'play') for (const t of this.active()) this.#appoint(t, false); }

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
      const used = new Set(this.sides.flatMap((p) => p.line.map((s) => s.id)));
      if (this.song) used.add(this.song.id);
      const fresh = (wish) => pool(this.songs, wish).filter((x) => !used.has(x.id));
      const s = this.settings;
      // A long game can use up a small choice. Then drop the genres, rather than stop.
      let left = fresh(s);
      if (!left.length) left = fresh({ ...s, genres: [] });
      const piles = new Map();
      for (const x of this.#shuffle(left)) piles.set(decadeOf(x.y), [...(piles.get(decadeOf(x.y)) ?? []), x]);
      // One from every decade per lap. A decade with only a song or two skips laps,
      // or the same song would open every game.
      this.deck = [...piles.values()]
        .flatMap((pile) => pile.map((x, i) => [x, (i + this.rng()) * Math.max(1, 8 / pile.length)]))
        .sort((a, b) => b[1] - a[1]).map(([x]) => x);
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
    if (this.settings.teams) {
      const crewed = this.teams.filter((t) => this.members(t).length);
      if (crewed.length < 2) return false;
      this.teams = crewed;
      for (const t of this.teams) t.at = -1;
    }
    this.deck = [];
    this.song = null;
    this.round = 0;
    this.turn = -1;
    this.winners = [];
    this.phase = 'lobby';
    this.last = false;
    this.bonus = null;
    this.bonusAt = 0;
    this.sips = null;
    for (const p of this.sides) Object.assign(p, { line: [], sparks: this.mode === 'solo' ? 1 : 0, fuses: FUSES, drunk: 0 }, this.#blank());
    for (const p of this.sides) this.#deal(p, 1);
    return this.next();
  }

  /** The sides placing a track this round. */
  active() {
    if (this.mode === 'turns') return [this.sides[this.turn]].filter(Boolean);
    return this.sides.filter((s) => !s.waiting && this.members(s).length);
  }

  next() {
    if (!['lobby', 'reveal', 'award'].includes(this.phase)) return false;
    this.song = this.#draw();
    if (!this.song) { this.#finish(); return false; }
    if (this.#shootDue()) return this.#shoot();
    this.bonus = null;
    this.sips = null;
    this.round++;
    if (this.mode === 'turns') this.turn = (this.turn + 1) % this.sides.length;
    this.#wipe();
    this.phase = 'play';
    if (this.settings.teams) for (const t of this.active()) this.#appoint(t, true);
    this.deadline = this.settings.seconds ? this.now() + this.settings.seconds * 1000 : 0;
    return true;
  }

  #wipe() {
    for (const s of this.sides) { const { waiting } = s; Object.assign(s, this.#blank()); if (this.phase === 'play') s.waiting = waiting; }
    for (const p of this.players) p.point = null;
  }

  // ---- Cover shoot (party mode) -------------------------------------------
  // A song plays, everyone photographs an album cover for it, the room votes,
  // and the winner gets that song lit on their line.

  #shootDue() {
    if (!this.settings.party || !this.round || this.bonusAt === this.round) return false;
    if (this.mode !== 'turns') return this.round % SHOOT_EVERY === 0 && this.players.filter((p) => !p.bot).length >= 2;
    const n = this.sides.length;
    return n >= 2 && this.turn === n - 1 && Math.round(this.round / n) % 2 === 0;
  }

  /** Online everyone makes a cover of their own. On a shared device each side makes one. */
  #artists() { return this.mode === 'turns' ? this.sides : this.#crowd(); }

  #shoot() {
    this.bonusAt = this.round;
    this.bonus = { photos: new Map(), votes: new Map(), order: [], winners: [], sides: [] };
    this.sips = null;
    this.#wipe();
    this.phase = 'shoot';
    this.deadline = this.mode === 'together' ? this.now() + SHOOT_SECONDS * 1000 : 0;
    return true;
  }

  #crowd() { return this.players.filter((p) => !p.bot && p.online); }

  photo(id, data) {
    const able = this.mode === 'turns' ? this.sides.some((s) => s.id === id) : this.player(id) && !this.player(id).bot;
    if (this.phase !== 'shoot' || !able || typeof data !== 'string' || data.length > PHOTO_LIMIT || !PHOTO.test(data)) return false;
    this.bonus.photos.set(id, data);
    this.#maybeVote();
    return true;
  }

  #maybeVote() {
    if (this.phase === 'shoot' && this.#artists().every((p) => this.bonus.photos.has(p.id))) this.endShoot();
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
    // Two winners from the same team are not a tie: the team takes the song.
    this.bonus.winners = best.filter((id) => this.sideOf(id));
    const won = [...new Set(this.bonus.winners.map((id) => this.sideOf(id)))];
    this.bonus.sides = won.map((x) => x.id);
    if (won.length === 1) {
      const line = won[0].line;
      let gap = 0;
      while (!fits(line, gap, this.song.y)) gap++;
      line.splice(gap, 0, this.song);
    } else for (const p of won) p.sparks = Math.min(MAX_SPARKS, p.sparks + 2);
    this.phase = 'award';
    this.deadline = 0;
    this.#openBar();
    if (won.length === 1) this.#owe(won[0], 2);
    this.last = this.sides.some((p) => p.line.length >= this.settings.goal);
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
    this.#wipe();
    this.deadline = this.settings.seconds ? this.now() + this.settings.seconds * 1000 : 0;
    return true;
  }

  #playing(id) {
    const s = this.phase === 'play' && this.sideOf(id);
    return s && this.active().includes(s) ? s : null;
  }

  /** In a team only the captain locks in and spends sparks. */
  #leading(id) {
    const s = this.#playing(id);
    return s && (!this.settings.teams || s.captain === id) ? s : null;
  }

  lock(id, gap) {
    const p = this.#leading(id);
    if (!p || p.locked || !Number.isInteger(gap) || gap < 0 || gap > p.line.length) return false;
    p.gap = gap;
    p.locked = true;
    this.#maybeReveal();
    return true;
  }

  /** Show your team where you think the song goes. */
  point(id, gap) {
    const s = this.settings.teams && this.#playing(id);
    if (!s || s.locked || !Number.isInteger(gap) || gap < 0 || gap > s.line.length) return false;
    this.player(id).point = gap;
    return true;
  }

  /** If time runs out, the captain's last pick counts, or else the team's favourite. */
  #fallback(team) {
    const points = this.members(team).filter((p) => p.point != null);
    const lead = points.find((p) => p.id === team.captain);
    if (lead) return lead.point;
    const votes = new Map();
    for (const p of points) votes.set(p.point, (votes.get(p.point) ?? 0) + 1);
    return [...votes].sort((x, y) => y[1] - x[1])[0]?.[0] ?? null;
  }

  /** What was typed for the title and for the artist. Each right one pays a spark, once. */
  guess(id, said) {
    const p = this.#playing(id);
    if (!p) return null;
    const fresh = {};
    for (const part of ['title', 'artist']) {
      fresh[part] = !p.named[part] && judge(String(said?.[part] ?? '').slice(0, 80), this.song)[part];
      if (fresh[part]) { p.named[part] = true; p.sparks = Math.min(MAX_SPARKS, p.sparks + 1); }
    }
    return fresh;
  }

  /** Spend a spark to rule out half of the wrong gaps. */
  dim(id) {
    const p = this.#leading(id);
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
    const p = this.#leading(id);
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
    const live = this.active().filter((s) => this.#here(s));
    if (live.length && live.every((p) => p.locked)) this.reveal();
  }

  /** Time is up, or everyone has locked in. */
  reveal() {
    if (this.phase !== 'play') return false;
    const playing = this.active();
    if (this.settings.teams) for (const t of playing) if (!t.locked && (t.gap = this.#fallback(t)) != null) t.locked = true;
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
    this.#openBar();
    for (const p of playing) if (p.result.ok) this.#owe(p, p.result.solo ? 2 : 1); else this.#sip(p);

    const full = this.sides.some((p) => p.line.length >= this.settings.goal);
    const lapDone = this.mode !== 'turns' || this.turn === this.sides.length - 1;
    this.last = this.mode === 'solo' ? this.players[0].fuses <= 0 : full && lapDone;
    return true;
  }

  // ---- Sips (party mode) ----------------------------------------------------
  // Miss and your side takes one. Get it right and you hand one out.

  #openBar() { this.sips = this.sipping ? { owed: new Map(), got: new Map(), gifts: [], giver: null } : null; }

  #sip(side) {
    if (!this.sips || !this.#drinks(side)) return;
    this.sips.got.set(side.id, (this.sips.got.get(side.id) ?? 0) + 1);
    side.drunk++;
  }

  #owe(side, n) {
    if (!this.sips || !this.#drinks(side)) return;
    this.sips.owed.set(side.id, n);
    this.sips.giver ??= side.id;
  }

  /** Sides that `from` may still hand a sip to. */
  #thirsty(from) {
    return this.sides.filter((s) => s !== from && this.members(s).length && this.#drinks(s)
      && this.sips.gifts.filter((g) => g[1] === s.id).length < SIP_CAP);
  }

  /** Anyone in a side that was right may hand out its sips. */
  give(id, to) {
    if (!this.sips) return false;
    const from = this.sideOf(this.mode === 'turns' ? this.sips.giver : id);
    const left = from && this.sips.owed.get(from.id);
    const target = left && this.#thirsty(from).find((s) => s.id === to);
    if (!target) return false;
    this.sips.owed.set(from.id, left - 1);
    this.sips.gifts.push([from.id, target.id]);
    this.#sip(target);
    return true;
  }

  /** Called after the reveal when `last` is set. */
  finish() { if ((this.phase === 'reveal' || this.phase === 'award') && this.last) { this.#finish(); return true; } return false; }

  #finish() {
    this.phase = 'over';
    const rank = [...this.sides].sort((a, b) => b.line.length - a.line.length || b.sparks - a.sparks);
    const top = rank[0];
    this.winners = rank.filter((p) => top && p.line.length === top.line.length && p.sparks === top.sparks).map((p) => p.id);
  }

  toLobby() {
    this.phase = 'lobby';
    this.round = 0;
    this.song = null;
    this.bonus = null;
    this.sips = null;
    this.#muster();
    for (const p of [...this.players, ...this.teams]) Object.assign(p, { line: [], sparks: 0, fuses: FUSES, drunk: 0 }, this.#blank());
  }

  /** What one player is allowed to see. Songs travel as ids only. */
  view(id) {
    const shown = this.phase === 'reveal' || this.phase === 'over';
    const me = this.sideOf(id), teams = !!this.settings.teams;
    const open = (s) => ({
      id: s.id, name: s.name, sparks: s.sparks, fuses: s.fuses, drunk: s.drunk, line: s.line.map((x) => x.id),
      locked: s.locked, waiting: s.waiting, result: shown ? s.result : null,
    });
    return {
      mode: this.mode,
      phase: this.phase,
      round: this.round,
      last: !!this.last && (this.phase === 'reveal' || this.phase === 'award'),
      settings: { ...this.settings },
      track: this.song?.id ?? null,
      left: this.deadline ? Math.max(0, this.deadline - this.now()) : null,
      turn: this.mode === 'turns' ? this.sides[this.turn]?.id ?? null : null,
      winners: this.winners,
      bonus: this.bonus && this.#bonusView(id),
      sips: this.sips && this.#sipsView(me),
      you: id,
      mine: me && {
        gap: me.gap, locked: me.locked, dimmed: me.dimmed, named: me.named, waiting: me.waiting, auto: me.auto,
        // Only teammates get to see where the others are pointing.
        points: teams ? this.members(me).filter((p) => p.point != null).map((p) => ({ id: p.id, gap: p.point })) : [],
      },
      players: this.players.map((p) => ({ ...open(p), bot: p.bot, online: p.online, team: p.team })),
      teams: teams ? this.teams.map((t) => ({ ...open(t), k: t.k, captain: t.captain, online: this.#here(t), members: this.members(t).map((p) => p.id) })) : null,
    };
  }

  #sipsView(me) {
    const giver = this.mode === 'turns' ? this.sideOf(this.sips.giver) : me;
    const can = giver ? this.#thirsty(giver).map((s) => s.id) : [];
    return { giver: giver?.id ?? null, owed: can.length ? this.sips.owed.get(giver?.id) ?? 0 : 0, can, got: [...this.sips.got], gifts: this.sips.gifts };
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
      sides: b.sides,
    };
  }
}
