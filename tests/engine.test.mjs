import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, fits, MAX_SPARKS } from '../js/engine.js';
import { judge } from '../js/match.js';

const songs = Array.from({ length: 160 }, (_, i) => ({ id: i + 1, t: `Song ${i}`, a: `Artist ${i}`, y: 1950 + (i % 76) }));
const seeded = (n = 7) => () => ((n = (n * 16807) % 2147483647) / 2147483647);
const make = (mode, names, settings, now) => {
  const g = new Game({ songs, mode, settings, rng: seeded(), now });
  names.forEach((n) => g.add({ id: n, name: n }));
  return g;
};
const rightGap = (g, id) => { const l = g.player(id).line; let i = 0; while (!fits(l, i, g.song.y)) i++; return i; };
const wrongGap = (g, id) => { const l = g.player(id).line; for (let i = 0; i <= l.length; i++) if (!fits(l, i, g.song.y)) return i; return null; };

test('fits accepts ties on either side', () => {
  const line = [{ y: 1970 }, { y: 1980 }];
  assert.ok(fits(line, 0, 1970) && fits(line, 1, 1970) && fits(line, 1, 1980) && fits(line, 2, 1980));
  assert.ok(!fits(line, 0, 1975) && !fits(line, 2, 1975));
});

test('together: everyone gets the same track and the round ends when all lock', () => {
  const g = make('together', ['a', 'b']);
  g.start();
  assert.equal(g.player('a').line.length, 1);
  g.lock('a', rightGap(g, 'a'));
  assert.equal(g.phase, 'play');
  const bad = wrongGap(g, 'b');
  g.lock('b', bad ?? 0);
  assert.equal(g.phase, 'reveal');
  assert.equal(g.player('a').line.length, 2);
  if (bad !== null) {
    assert.equal(g.player('b').line.length, 1);
    assert.equal(g.player('a').result.solo, true);
    assert.equal(g.player('a').sparks, 1);
  }
});

test('the answer stays hidden until the reveal', () => {
  const g = make('together', ['a', 'b']);
  g.start();
  g.lock('a', 0);
  const v = g.view('b');
  assert.equal(v.players[0].locked, true);
  assert.equal(v.players[0].result, null);
  assert.ok(!('gap' in v.players[0]));
});

test('lines stay sorted through a full game, and it ends at the goal', () => {
  const g = make('together', ['a', 'b', 'c'], { goal: 5 });
  g.start();
  for (let i = 0; i < 60 && g.phase !== 'over'; i++) {
    g.lock('a', rightGap(g, 'a')); g.lock('b', 0); g.lock('c', g.player('c').line.length);
    for (const p of g.players) assert.deepEqual(p.line.map((s) => s.y), p.line.map((s) => s.y).toSorted((x, y) => x - y));
    if (!g.finish()) g.next();
  }
  assert.equal(g.phase, 'over');
  assert.ok(g.winners.includes('a'));
  assert.equal(g.player('a').line.length, 5);
});

test('turns: one player at a time, and the lap is completed before anyone wins', () => {
  const g = make('turns', ['a', 'b'], { goal: 5 });
  g.start();
  assert.equal(g.lock('b', 0), false);
  while (g.phase !== 'over') {
    const id = g.players[g.turn].id;
    g.lock(id, rightGap(g, id));
    if (!g.finish()) g.next();
  }
  assert.equal(g.player('a').line.length, 5);
  assert.equal(g.player('b').line.length, 5);
  assert.equal(g.winners.length, 2);
});

test('solo: three misses end the run', () => {
  const g = make('solo', ['a']);
  g.start();
  let misses = 0;
  for (let i = 0; i < 200 && g.phase !== 'over'; i++) {
    const bad = wrongGap(g, 'a');
    if (bad !== null) misses++;
    g.lock('a', bad ?? 0);
    if (!g.finish()) g.next();
  }
  assert.equal(g.phase, 'over');
  assert.equal(misses, 3);
});

test('running out of time counts as a miss for whoever has not locked', () => {
  let t = 0;
  const g = make('together', ['a', 'b'], { seconds: 20 }, () => t);
  g.start();
  assert.equal(g.view('a').left, 20000);
  t = 20000; g.reveal();
  assert.equal(g.player('a').result.ok, false);
  assert.equal(g.player('a').line.length, 1);
});

test('sparks: named once each, capped, and spent on hints', () => {
  const g = make('together', ['a', 'b']);
  g.start();
  assert.deepEqual(g.guess('a', g.song.t), { title: true, artist: false });
  assert.deepEqual(g.guess('a', g.song.t), { title: false, artist: false });
  g.guess('a', g.song.a);
  assert.equal(g.player('a').sparks, 2);
  assert.equal(g.auto('a'), false);
  g.player('a').line = [1951, 1961, 1971, 1981, 1991, 2001, 2011].map((y, i) => ({ id: 900 + i, y }));
  assert.equal(g.dim('a'), true);
  assert.ok(!g.player('a').dimmed.some((x) => fits(g.player('a').line, x, g.song.y)));
  assert.equal(g.dim('a'), false);
  g.player('a').sparks = MAX_SPARKS;
  assert.equal(g.auto('a'), true);
  g.lock('b', 0);
  assert.equal(g.player('a').result.ok, true);
});

test('someone dropping out does not stall the round', () => {
  const g = make('together', ['a', 'b']);
  g.start();
  g.lock('a', 0);
  g.setOnline('b', false);
  assert.equal(g.phase, 'reveal');
});

test('late arrivals start level with last place and join next round', () => {
  const g = make('together', ['a', 'b']);
  g.start();
  g.add({ id: 'c', name: 'a' });
  assert.equal(g.player('c').name, 'a 2');
  assert.equal(g.player('c').line.length, 1);
  assert.equal(g.lock('c', 0), false);
  g.lock('a', 0); g.lock('b', 0);
  assert.equal(g.player('c').result, null);
  g.next();
  assert.equal(g.lock('c', 0), true);
});

test('only the chosen decades are dealt', () => {
  const g = make('together', ['a'], { decades: [3, 4] });
  g.start();
  for (let i = 0; i < 15; i++) { assert.ok(g.song.y >= 1980 && g.song.y < 2000); g.lock('a', 0); g.last = false; g.next(); }
});

test('guesses forgive typos, brackets, accents and "the"', () => {
  const s = (t, a) => ({ t, a });
  assert.ok(judge('satisfaction', s("(I Can't Get No) Satisfaction", 'The Rolling Stones')).title);
  assert.ok(judge('rolling stones', s('x', 'The Rolling Stones')).artist);
  assert.ok(judge('beyonce', s('x', 'Beyoncé')).artist);
  assert.ok(judge('bohemian rapsody', s('Bohemian Rhapsody', 'Queen')).title);
  assert.ok(judge('garfunkel', s('x', 'Simon & Garfunkel')).artist);
  assert.deepEqual(judge('toto - africa', s('Africa', 'TOTO')), { title: true, artist: true });
  assert.deepEqual(judge('one', s('Africa', 'TOTO')), { title: false, artist: false });
  assert.ok(!judge('', s('Africa', 'TOTO')).title);
});

const partySongs = songs.map((s, i) => (i % 2 ? { ...s, party: 1 } : s));
const partyGame = (mode, names) => {
  const g = new Game({ songs: partySongs, mode, settings: { party: true, goal: 10 }, rng: seeded(11) });
  names.forEach((n) => g.add({ id: n, name: n }));
  g.start();
  return g;
};
const JPEG = 'data:image/jpeg;base64,/9j/4AAQ';
const toShoot = (g) => { while (g.phase !== 'shoot') { if (g.phase === 'play') g.active().forEach((p) => g.lock(p.id, 0)); else g.next(); } };

test('party: only party songs, and a cover shoot after every third round', () => {
  const g = partyGame('together', ['a', 'b', 'c']);
  assert.ok(g.song.party);
  toShoot(g);
  assert.equal(g.round, 3);
  assert.ok(g.song.party);
});

test('cover shoot: photos stay anonymous, you cannot vote for yourself, the winner gets the song', () => {
  const g = partyGame('together', ['a', 'b', 'c']);
  toShoot(g);
  assert.equal(g.photo('a', 'data:text/html;base64,AAAA'), false);
  assert.equal(g.photo('a', 'javascript:alert(1)'), false);
  ['a', 'b', 'c'].forEach((id) => assert.ok(g.photo(id, JPEG)));
  assert.equal(g.phase, 'vote');
  assert.equal(g.view('a').bonus.by, null);
  const slot = (id) => g.bonus.order.indexOf(id);
  assert.equal(g.vote('a', slot('a')), false);
  const before = g.player('b').line.length;
  g.vote('a', slot('b')); g.vote('c', slot('b')); g.vote('b', slot('a'));
  assert.equal(g.phase, 'award');
  assert.deepEqual(g.bonus.winners, ['b']);
  assert.equal(g.player('b').line.length, before + 1);
  assert.ok(g.player('b').line.some((s) => s.id === g.song.id));
  g.next();
  assert.equal(g.phase, 'play');
  assert.equal(g.round, 4);
});

test('cover shoot: a tie pays sparks instead, and no photos at all moves on', () => {
  const g = partyGame('together', ['a', 'b']);
  toShoot(g);
  g.players.forEach((p) => { p.sparks = 0; });
  g.photo('a', JPEG); g.photo('b', JPEG);
  g.vote('a', g.bonus.order.indexOf('b')); g.vote('b', g.bonus.order.indexOf('a'));
  assert.equal(g.bonus.tied, true);
  assert.deepEqual(g.players.map((p) => p.sparks), [2, 2]);
  const h = partyGame('together', ['a', 'b']);
  toShoot(h);
  h.endShoot();
  assert.equal(h.phase, 'award');
  assert.deepEqual(h.bonus.winners, []);
});

test('cover shoot on one device: after two laps, and the table picks together', () => {
  const g = partyGame('turns', ['a', 'b', 'c']);
  toShoot(g);
  assert.equal(g.round, 6);
  ['a', 'b', 'c'].forEach((id) => g.photo(id, JPEG));
  g.vote('a', 1);
  assert.equal(g.phase, 'award');
  assert.equal(g.bonus.winners.length, 1);
});

test('cover shoot: someone leaving does not hold up the room', () => {
  const g = partyGame('together', ['a', 'b', 'c']);
  toShoot(g);
  g.photo('a', JPEG); g.photo('b', JPEG);
  g.setOnline('c', false);
  assert.equal(g.phase, 'vote');
});
