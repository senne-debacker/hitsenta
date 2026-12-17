import test from 'node:test';
import assert from 'node:assert/strict';
import { Table, LocalSession } from '../js/session.js';

const songs = Array.from({ length: 160 }, (_, i) => ({ id: i + 1, t: `Song ${i}`, a: `Artist ${i}`, y: 1950 + (i % 76), party: 1 }));
const JPEG = 'data:image/jpeg;base64,/9j/4AAQ';

function seat(table, id) {
  const s = { view: null, photos: [], guesses: [], msgs: [] };
  table.sit(id, id, (m) => {
    s.msgs.push(m.t);
    if (m.t === 'view') s.view = m.view;
    if (m.t === 'photo') s.photos[m.index] = m.data;
    if (m.t === 'guess') s.guesses.push(m);
  });
  return s;
}
const clock = (t) => t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });

test('a round ends on the clock, reveals, then moves on by itself', (t) => {
  clock(t);
  const table = new Table({ songs, mode: 'together', settings: { seconds: 20 } });
  const a = seat(table, 'a'); seat(table, 'b');
  table.handle('b', { t: 'start' });
  assert.equal(a.view.phase, 'lobby', 'only the host can start');
  table.handle('a', { t: 'start' });
  assert.equal(a.view.phase, 'play');
  t.mock.timers.tick(21500);
  assert.equal(a.view.phase, 'reveal');
  t.mock.timers.tick(9100);
  assert.equal(a.view.phase, 'play');
  assert.equal(a.view.round, 2);
  table.close();
});

test('robots answer in time, so a person and a robot can finish a game', (t) => {
  clock(t);
  const table = new Table({ songs, mode: 'together', settings: { seconds: 20, goal: 5 } });
  const a = seat(table, 'a');
  table.handle('a', { t: 'bot' });
  table.handle('a', { t: 'start' });
  for (let i = 0; i < 400 && a.view.phase !== 'over'; i++) {
    if (a.view.phase === 'play') table.handle('a', { t: 'lock', gap: 0 });
    t.mock.timers.tick(4000);
  }
  assert.equal(a.view.phase, 'over');
  table.handle('a', { t: 'again' });
  assert.equal(a.view.phase, 'lobby');
  table.close();
});

test('public rooms start by themselves with two people, and never allow photo rounds', (t) => {
  clock(t);
  const table = new Table({ songs, mode: 'together', settings: {}, isPublic: true });
  const a = seat(table, 'a');
  t.mock.timers.tick(60000);
  assert.equal(a.view.phase, 'lobby');
  table.handle('a', { t: 'settings', settings: { party: true } });
  assert.equal(a.view.settings.party, false);
  seat(table, 'b');
  assert.ok(a.view.startIn > 0);
  t.mock.timers.tick(15100);
  assert.equal(a.view.phase, 'play');
  table.close();
});

test('cover shoot: photos reach everyone for the vote, and the clock keeps it moving', (t) => {
  clock(t);
  const table = new Table({ songs, mode: 'together', settings: { party: true, goal: 15 } });
  const s = { a: seat(table, 'a'), b: seat(table, 'b'), c: seat(table, 'c') };
  table.handle('a', { t: 'start' });
  for (let i = 0; i < 20 && s.a.view.phase !== 'shoot'; i++) {
    if (s.a.view.phase === 'play') for (const id of ['a', 'b', 'c']) table.handle(id, { t: 'lock', gap: 0 });
    else table.handle('a', { t: 'next' });
  }
  assert.equal(s.b.view.phase, 'shoot');
  table.handle('a', { t: 'photo', data: JPEG });
  table.handle('b', { t: 'photo', by: 'c', data: JPEG });
  assert.deepEqual(s.a.view.bonus.sent, ['a', 'b'], 'nobody can send a photo as someone else');
  t.mock.timers.tick(80000);
  assert.equal(s.c.view.phase, 'vote');
  assert.equal(s.c.photos.length, 2);
  assert.equal(s.c.view.bonus.by, null);
  const back = seat(table, 'c');
  assert.equal(back.photos.length, 2, 'a reload during the vote gets the photos again');
  t.mock.timers.tick(32000);
  assert.equal(s.a.view.phase, 'award');
  t.mock.timers.tick(12100);
  assert.equal(s.a.view.phase, 'play');
  table.close();
});

test('someone dropping out ends the wait, and joining late works', (t) => {
  clock(t);
  const table = new Table({ songs, mode: 'together', settings: { seconds: 60 } });
  const a = seat(table, 'a'); seat(table, 'b');
  table.handle('a', { t: 'start' });
  const late = seat(table, 'late');
  assert.equal(late.view.mine.waiting, true);
  table.handle('a', { t: 'lock', gap: 0 });
  assert.equal(a.view.phase, 'play');
  table.stand('b');
  assert.equal(a.view.phase, 'reveal');
  t.mock.timers.tick(9100);
  assert.equal(late.view.mine.waiting, false);
  table.close();
});

test('a local game hands the line to whoever is next', () => {
  const s = new LocalSession({ songs, mode: 'turns', names: ['Ann', 'Bo'], settings: {} });
  let v;
  s.open((m) => { if (m.t === 'view') v = m.view; });
  s.send({ t: 'start' });
  assert.equal(v.players[0].name, 'Ann');
  assert.equal(v.you, 'p0');
  s.send({ t: 'lock', gap: 0 });
  assert.equal(v.phase, 'reveal');
  s.send({ t: 'next' });
  assert.equal(v.you, 'p1');
  s.leave();
});

test('playing a whole song stops the clock until the host moves on', (t) => {
  clock(t);
  const table = new Table({ songs, mode: 'together', settings: { seconds: 20 } });
  const a = seat(table, 'a'), b = seat(table, 'b');
  table.handle('a', { t: 'start' });
  table.handle('a', { t: 'hold' });
  assert.equal(a.view.held, false, 'not while the song is still a secret');
  table.handle('a', { t: 'lock', gap: 0 }); table.handle('b', { t: 'lock', gap: 0 });
  table.handle('b', { t: 'hold' });
  assert.equal(b.view.held, false, 'only the host can hold');
  table.handle('a', { t: 'hold' });
  assert.equal(b.view.held, true);
  assert.equal(b.view.nextIn, null);
  t.mock.timers.tick(600000);
  assert.equal(b.view.phase, 'reveal');
  table.stand('b'); seat(table, 'b');
  assert.equal(a.view.held, true, 'someone reconnecting does not restart the clock');
  table.handle('a', { t: 'next' });
  assert.equal(a.view.phase, 'play');
  assert.equal(a.view.held, false);
  table.close();
});

test('teams online: you pick your own team, the host can move anyone, and public rooms have none', (t) => {
  clock(t);
  const table = new Table({ songs, mode: 'together', settings: { teams: 2 } });
  const a = seat(table, 'a'), b = seat(table, 'b'); seat(table, 'c');
  table.handle('b', { t: 'team', team: 0 });
  table.handle('b', { t: 'team', id: 'c', team: 1 });
  assert.deepEqual(a.view.players.map((p) => p.team), [0, 0, 0], 'a guest cannot move someone else');
  table.handle('a', { t: 'start' });
  assert.equal(a.view.phase, 'lobby', 'everyone is on one team');
  table.handle('a', { t: 'team', id: 'c', team: 1 });
  table.handle('a', { t: 'start' });
  assert.equal(b.view.phase, 'play');
  assert.deepEqual(b.view.teams.map((x) => x.members), [['a', 'b'], ['c']]);
  table.handle('b', { t: 'point', gap: 1 });
  assert.equal(a.view.mine.points.length, 1);
  table.close();
  const open = new Table({ songs, mode: 'together', settings: {}, isPublic: true });
  const x = seat(open, 'x');
  open.handle('x', { t: 'settings', settings: { teams: 2, party: true, sips: true } });
  assert.equal(x.view.teams, null);
  assert.equal(x.view.settings.party, false);
  open.close();
});

test('teams: robots help out and a full game finishes', (t) => {
  clock(t);
  const table = new Table({ songs, mode: 'together', settings: { seconds: 20, goal: 5, teams: 2, party: true, sips: true } });
  const a = seat(table, 'a');
  for (let i = 0; i < 3; i++) table.handle('a', { t: 'bot' });
  table.handle('a', { t: 'start' });
  let hints = 0;
  for (let i = 0; i < 900 && a.view.phase !== 'over'; i++) {
    if (a.view.phase === 'play') { assert.equal(a.view.teams[0].captain, 'a'); hints += a.view.mine.points.length; }
    t.mock.timers.tick(2000);
  }
  assert.equal(a.view.phase, 'over');
  assert.ok(hints > 0, 'a robot teammate points at gaps');
  table.close();
});

test('a shared device in teams hands over to the next team’s captain', () => {
  const s = new LocalSession({ songs, mode: 'turns', names: [{ name: 'Ann', team: 0 }, { name: 'Bo', team: 0 }, { name: 'Cas', team: 1 }], settings: { teams: 2 } });
  let v;
  s.open((m) => { if (m.t === 'view') v = m.view; });
  s.send({ t: 'start' });
  assert.equal(v.you, 'p0');
  s.send({ t: 'lock', gap: 0 }); s.send({ t: 'next' });
  assert.equal(v.you, 'p2');
  s.send({ t: 'lock', gap: 0 }); s.send({ t: 'next' });
  assert.equal(v.you, 'p1');
  s.leave();
});
