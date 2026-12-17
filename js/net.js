// Online rooms without a server of our own. One player's browser hosts the game
// and the others connect straight to it over WebRTC. The free PeerJS broker is
// only used to introduce them.

import { Table } from './session.js';
import { cleanName, MAX_PLAYERS } from './engine.js';

const PROTOCOL = 1;
const PREFIX = 'tracklight-v1-';
const PUBLIC_ROOMS = 6;
const PUBLIC_SEATS = 6;
const ALPHABET = 'BCDFGHJKLMNPQRSTVWXZ23456789';
const SILENCE = 15000;

const LIB = {
  src: 'https://cdn.jsdelivr.net/npm/peerjs@1.5.5/dist/peerjs.min.js',
  integrity: 'sha384-x0YgkOr/3UOZP2CRDxGW9e0Q+2Qjyr3uJrm4xU32Y7ZCNAo7Cc7bjhrZMi/dwczu',
};

const random = (n, from = ALPHABET) => Array.from(crypto.getRandomValues(new Uint32Array(n)), (x) => from[x % from.length]).join('');
export const cleanCode = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
const roomId = (code) => PREFIX + code.toLowerCase();
const publicId = (n) => `${PREFIX}public-${n}`;

export class RoomError extends Error {
  constructor(kind) { super(kind); this.kind = kind; }
}

const PIECE = 12000, MAX_PIECES = 40;

/** Send a message, cutting it up if it is too big for one data-channel packet. */
function ship(conn, msg) {
  if (!conn?.open) return;
  const text = msg.t === 'photo' ? JSON.stringify(msg) : null;
  if (!text || text.length <= PIECE) { conn.send(msg); return; }
  const n = Math.ceil(text.length / PIECE), id = random(6);
  for (let i = 0; i < n; i++) conn.send({ t: 'piece', id, i, n, s: text.slice(i * PIECE, (i + 1) * PIECE) });
}

/** Puts pieces back together; whole messages pass straight through. */
function receiver(handle) {
  let id = null, parts = [];
  return (msg) => {
    if (msg?.t !== 'piece') return handle(msg);
    if (!(msg.n > 0 && msg.n <= MAX_PIECES) || typeof msg.s !== 'string' || msg.s.length > PIECE) return undefined;
    if (msg.id !== id) { id = msg.id; parts = []; }
    if (msg.i !== parts.length) return undefined;
    parts.push(msg.s);
    if (parts.length < msg.n) return undefined;
    const text = parts.join('');
    id = null; parts = [];
    try { return handle(JSON.parse(text)); } catch { return undefined; }
  };
}

let lib;
function library() {
  lib ??= new Promise((ok, fail) => {
    const s = document.createElement('script');
    Object.assign(s, { src: LIB.src, integrity: LIB.integrity, crossOrigin: 'anonymous', onload: ok });
    s.onerror = () => { lib = null; s.remove(); fail(new RoomError('offline')); };
    document.head.append(s);
  });
  return lib;
}

async function openPeer(id) {
  await library();
  return new Promise((ok, fail) => {
    const peer = id ? new window.Peer(id) : new window.Peer();
    const t = setTimeout(() => { peer.destroy(); fail(new RoomError('offline')); }, 12000);
    peer.once('open', () => { clearTimeout(t); ok(peer); });
    peer.on('error', (e) => {
      if (peer.open) return;
      clearTimeout(t); peer.destroy();
      fail(new RoomError(e.type === 'unavailable-id' ? 'taken' : 'offline'));
    });
  });
}

/** Remembers who you are in this tab, so a reload gets your seat back. */
function seatKey() {
  let k = sessionStorage.getItem('tl-seat');
  if (!k) sessionStorage.setItem('tl-seat', (k = random(20)));
  return k;
}

/** Open a channel, say hello, and wait for the host's answer. */
function knock(peer, target, hello, ms = 9000) {
  return new Promise((ok, fail) => {
    const conn = peer.connect(target, { reliable: true, serialization: 'json' });
    const done = (fn, v) => { clearTimeout(t); peer.off('error', onError); fn(v); };
    const t = setTimeout(() => { conn.close(); done(fail, new RoomError('silent')); }, ms);
    const onError = (e) => { if (e.type === 'peer-unavailable' && String(e.message).includes(target)) done(fail, new RoomError('missing')); };
    peer.on('error', onError);
    conn.on('open', () => conn.send(hello));
    conn.once('data', (reply) => done(ok, { conn, reply }));
    conn.on('close', () => done(fail, new RoomError('silent')));
  });
}

export class HostSession {
  constructor({ songs, name, settings, isPublic = false, slot = null }) {
    this.isPublic = isPublic;
    this.slot = slot;
    this.name = name;
    this.songs = songs;
    this.settings = settings;
    this.me = `h-${random(6)}`;
    this.links = new Map();
    this.ids = new Map();   // seat key -> player id
  }

  async open(onMessage) {
    for (let tries = 0; !this.peer; tries++) {
      this.code = this.isPublic ? null : random(4);
      try { this.peer = await openPeer(this.isPublic ? publicId(this.slot) : roomId(this.code)); }
      catch (e) { if (e.kind !== 'taken' || this.isPublic || tries > 4) throw e; }
    }
    this.table = new Table({ songs: this.songs, mode: 'together', settings: this.settings, code: this.code, isPublic: this.isPublic });
    this.table.sit(this.me, this.name, onMessage);
    this.peer.on('connection', (c) => this.#greet(c));
    this.peer.on('disconnected', () => { if (!this.closed) setTimeout(() => !this.peer.destroyed && this.peer.reconnect(), 2000); });
    this.peer.on('error', (e) => console.warn('Room:', e.type));
    this.pulse = setInterval(() => this.#beat(), 4000);
    this.bye = () => this.leave();
    addEventListener('pagehide', this.bye);
    return this;
  }

  get room() {
    const g = this.table.game;
    const limit = this.isPublic ? PUBLIC_SEATS : MAX_PLAYERS;
    return { t: 'room', open: g.players.length < limit && g.phase !== 'over', count: this.table.humans.length };
  }

  #greet(conn) {
    let id = null, budget = 60;
    conn.heard = Date.now();
    const refill = setInterval(() => { budget = 60; }, 1000);
    const take = receiver((msg) => {
      if (typeof msg !== 'object' || !msg) return;
      if (id) { if (msg.t !== 'pong') this.table.handle(id, msg); return; }
      if (msg.t === 'probe') { conn.send(this.room); return; }
      if (msg.t !== 'hello') return;
      if (msg.v !== PROTOCOL) { conn.send({ t: 'refused', why: 'version' }); return; }
      const key = String(msg.key ?? '').slice(0, 40);
      const known = this.ids.get(key);
      const returning = known && this.table.game.player(known);
      if (!returning && !this.room.open) { conn.send({ t: 'refused', why: 'full' }); return; }
      id = returning ? known : `g-${random(6)}`;
      this.ids.set(key, id);
      this.links.get(id)?.close();
      this.links.set(id, conn);
      conn.send({ t: 'welcome', id });
      this.table.sit(id, cleanName(msg.name), (m) => ship(conn, m));
    });
    conn.on('data', (raw) => { conn.heard = Date.now(); if (--budget >= 0) take(raw); });
    conn.on('close', () => { clearInterval(refill); this.#gone(id, conn); });
  }

  #gone(id, conn) {
    if (!id || this.links.get(id) !== conn || this.closed) return;
    this.links.delete(id);
    this.table.stand(id);
    setTimeout(() => {
      if (!this.closed && !this.links.has(id) && this.table.game.player(id)) this.table.stand(id, { forget: true });
    }, 45000);
  }

  #beat() {
    for (const [id, conn] of this.links) {
      if (Date.now() - conn.heard > SILENCE) { conn.close(); this.#gone(id, conn); }
      else if (conn.open) conn.send({ t: 'ping' });
    }
  }

  send(msg) {
    this.table.handle(this.me, msg);
    if (msg.t === 'kick') { const c = this.links.get(msg.id); this.links.delete(msg.id); setTimeout(() => c?.close(), 300); }
  }

  /** While alone in a public room, look for someone else who is also waiting. */
  get lonely() { return this.isPublic && this.table.game.phase === 'lobby' && this.table.game.players.length === 1; }

  leave() {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.pulse);
    removeEventListener('pagehide', this.bye);
    for (const c of this.links.values()) if (c.open) c.send({ t: 'closed' });
    this.table?.close();
    setTimeout(() => this.peer?.destroy(), 250);
  }
}

export class GuestSession {
  constructor({ target, code = null, name }) {
    Object.assign(this, { target, code, name });
  }

  async open(onMessage) {
    this.onMessage = onMessage;
    await this.#connect();
    this.watch = setInterval(() => { if (Date.now() - this.heard > SILENCE) this.#dropped(); }, 3000);
    this.bye = () => this.conn?.close();
    addEventListener('pagehide', this.bye);
    return this;
  }

  async #connect() {
    if (!this.peer || this.peer.destroyed || this.peer.disconnected) { this.peer?.destroy(); this.peer = await openPeer(); }
    const { conn, reply } = await knock(this.peer, this.target, { t: 'hello', v: PROTOCOL, key: seatKey(), name: this.name });
    if (reply.t !== 'welcome') { conn.close(); throw new RoomError(reply.why ?? 'silent'); }
    this.conn = conn;
    this.me = String(reply.id);
    this.heard = Date.now();
    const take = receiver((msg) => {
      if (msg?.t === 'ping') conn.send({ t: 'pong' });
      else if (msg?.t === 'closed' || msg?.t === 'kicked') { this.leave(); this.onMessage({ t: 'lost', why: msg.t }); }
      else this.onMessage(msg);
    });
    conn.on('data', (raw) => { this.heard = Date.now(); take(raw); });
    conn.on('close', () => { if (conn === this.conn) this.#dropped(); });
  }

  async #dropped() {
    if (this.closed || this.retrying) return;
    this.retrying = true;
    this.onMessage({ t: 'retrying' });
    for (let i = 0; i < 4 && !this.closed; i++) {
      try { await this.#connect(); this.retrying = false; this.onMessage({ t: 'back' }); return; }
      catch (e) { if (e.kind === 'full' || e.kind === 'missing') break; await new Promise((r) => setTimeout(r, 1500 * (i + 1))); }
    }
    if (!this.closed) { this.leave(); this.onMessage({ t: 'lost', why: 'gone' }); }
  }

  send(msg) { ship(this.conn, msg); }

  leave() {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.watch);
    removeEventListener('pagehide', this.bye);
    this.conn?.close();
    setTimeout(() => this.peer?.destroy(), 250);
  }
}

export const joinByCode = (code, name) => new GuestSession({ target: roomId(code), code, name });

/** Ask every public room at once; return the fullest one with space, and the free slots. */
async function survey(slots) {
  const peer = await openPeer();
  const answers = [];
  const all = Promise.all(slots.map((n) =>
    knock(peer, publicId(n), { t: 'probe' }, 5000)
      .then(({ conn, reply }) => { conn.close(); return { n, open: !!reply.open, count: reply.count | 0 }; })
      .catch((e) => ({ n, free: e.kind === 'missing' }))
      .then((a) => { answers.push(a); if (a.open) found(); })));
  // Once a room with space has answered, give the rest only a moment longer.
  let found;
  const enough = new Promise((ok) => { found = () => setTimeout(ok, 700); });
  await Promise.race([all, enough]);
  peer.destroy();
  return {
    best: answers.filter((a) => a.open).sort((a, b) => b.count - a.count || a.n - b.n)[0],
    free: answers.filter((a) => a.free).map((a) => a.n),
  };
}

const ALL = Array.from({ length: PUBLIC_ROOMS }, (_, i) => i + 1);

/** Join a public game if there is one, otherwise open one and wait in it. */
export async function quickMatch({ songs, name }, onMessage) {
  for (let tries = 0; tries < 4; tries++) {
    const { best, free } = await survey(ALL);
    try {
      if (best) return await new GuestSession({ target: publicId(best.n), name }).open(onMessage);
      if (!free.length) throw new RoomError('busy');
      return await new HostSession({ songs, name, isPublic: true, slot: free[0], settings: { goal: 7 } }).open(onMessage);
    } catch (e) {
      if (!['taken', 'full', 'missing', 'silent'].includes(e.kind)) throw e;
    }
  }
  throw new RoomError('busy');
}

/** Two people can open rooms at the same moment. The later slot gives way. */
export async function betterRoom(slot) {
  if (slot <= 1) return false;
  const { best } = await survey(ALL.filter((n) => n < slot));
  return !!best;
}
