import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { GENRES, Game, MAX_SPARKS, fits, pool } from '../js/engine.js';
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
  assert.deepEqual(g.guess('a', { title: g.song.a, artist: g.song.t }), { title: false, artist: false }, 'each field only counts for itself');
  assert.deepEqual(g.guess('a', { title: g.song.t }), { title: true, artist: false });
  assert.deepEqual(g.guess('a', { title: g.song.t, artist: 'nobody at all' }), { title: false, artist: false });
  assert.deepEqual(g.guess('b', { title: g.song.t, artist: g.song.a }), { title: true, artist: true });
  assert.deepEqual(g.guess('b', null), { title: false, artist: false });
  g.guess('a', { artist: g.song.a });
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

const kinds = songs.map((s, i) => ({ ...s, g: ['rock', 'pop', 'jazz'][i % 3], ...(i % 2 && { party: 1 }) }));
const picky = (mode, settings, list = kinds) => { const g = new Game({ songs: list, mode, settings, rng: seeded() }); g.add({ id: 'a', name: 'a' }); g.add({ id: 'b', name: 'b' }); return g; };

test('only the chosen genres are dealt, and nothing chosen means everything', () => {
  const g = picky('together', { genres: ['rock', 'jazz', 'polka'] });
  assert.deepEqual(g.settings.genres, ['rock', 'jazz']);
  g.start();
  for (let i = 0; i < 30; i++) { assert.notEqual(g.song.g, 'pop'); g.lock('a', 0); g.lock('b', 0); g.last = false; g.next(); }
  g.phase = 'lobby';
  g.configure({ genres: [] });
  assert.equal(pool(kinds, g.settings).length, kinds.length);
});

test('a choice that leaves too few songs is refused', () => {
  const few = kinds.map((s, i) => (i < 5 ? { ...s, g: 'latin' } : s));
  const g = picky('together', { genres: ['pop'] }, few);
  g.configure({ genres: ['latin'], goal: 5 });
  assert.deepEqual(g.settings.genres, ['pop']);
  assert.equal(g.settings.goal, 5);
});

test('when a small genre runs out the other songs join in', () => {
  const few = kinds.map((s, i) => ({ ...s, g: i < 16 ? 'latin' : 'pop' }));
  const g = picky('turns', { genres: ['latin'], goal: 15 }, few);
  g.start();
  const seen = [];
  while (g.phase === 'play') { seen.push(g.song.g); g.lock(g.sides[g.turn].id, rightGap(g, g.sides[g.turn].id)); if (g.last) g.finish(); else g.next(); }
  assert.equal(g.phase, 'over');
  assert.ok(g.sides.some((p) => p.line.length >= 15));
  assert.deepEqual(new Set(seen.slice(0, 14)), new Set(['latin']));
  assert.ok(seen.includes('pop'));
});

test('a decade with a single song does not open every game', () => {
  const lone = kinds.map((s) => ({ ...s, y: s.y >= 2020 && s.id !== 71 ? 2010 : s.y }));
  let early = 0;
  for (let n = 1; n <= 40; n++) {
    let x = n; const g = new Game({ songs: lone, mode: 'solo', rng: () => ((x = (x * 16807) % 2147483647) / 2147483647) });
    g.add({ id: 'a', name: 'a' }); g.start();
    const first = [...g.player('a').line, g.song]; for (let i = 0; i < 6; i++) { g.lock('a', 0); g.last = false; g.next(); first.push(g.song); }
    if (first.some((s) => s.id === 71)) early++;
  }
  assert.ok(early < 20, `${early} of 40`);
});

test('every genre in the song list can fill a game, with a year and a preview for each song', async () => {
  const real = JSON.parse(await readFile(new URL('../data/songs.json', import.meta.url), 'utf8'));
  for (const [key, label] of GENRES) assert.ok(real.filter((s) => s.g === key).length >= 30, label);
  assert.equal(new Set(real.map((s) => s.id)).size, real.length, 'no song twice');
  for (const s of real) { assert.ok(GENRES.some(([k]) => k === s.g), s.t); assert.ok(s.y >= 1950 && s.y <= 2026, s.t); assert.match(s.p, /^https:\/\/audio-ssl\.itunes\.apple\.com\//); }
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
  assert.equal(g.bonus.sides.length, 2);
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

// ---- teams

const teamGame = (mode, seating, settings = {}, all = songs) => {
  const g = new Game({ songs: all, mode, settings: { teams: 2, ...settings }, rng: seeded(23) });
  Object.entries(seating).forEach(([id, team]) => g.add({ id, name: id, team }));
  g.start();
  return g;
};
const gapFor = (side, g) => { let i = 0; while (!fits(side.line, i, g.song.y)) i++; return i; };
const missFor = (side, g) => { for (let i = 0; i <= side.line.length; i++) if (!fits(side.line, i, g.song.y)) return i; return null; };

test('teams: players are spread evenly, can be moved, and are kept when the count changes', () => {
  const g = new Game({ songs, settings: { teams: 2 }, rng: seeded() });
  ['a', 'b', 'c', 'd'].forEach((id) => g.add({ id, name: id }));
  assert.deepEqual(g.players.map((p) => p.team), [0, 1, 0, 1]);
  assert.ok(g.setTeam('a', 1));
  assert.equal(g.setTeam('a', 5), false);
  g.configure({ teams: 3 });
  assert.deepEqual(g.players.map((p) => p.team), [1, 1, 0, 1]);
  g.setTeam('d', 2);
  g.configure({ teams: 2 });
  assert.ok(g.players.every((p) => p.team < 2));
  g.shuffleTeams();
  assert.equal(g.members(g.teams[0]).length, 2);
  g.configure({ teams: 0 });
  assert.equal(g.sides, g.players);
  assert.ok(g.players.every((p) => p.team === null));
});

test('teams: a game needs two teams with people in them, and leaves empty ones out', () => {
  const g = new Game({ songs, settings: { teams: 4 }, rng: seeded() });
  ['a', 'b'].forEach((id) => g.add({ id, name: id, team: 1 }));
  assert.equal(g.start(), false);
  assert.equal(g.phase, 'lobby');
  g.setTeam('b', 3);
  assert.ok(g.start());
  assert.deepEqual(g.teams.map((t) => t.k), [1, 3]);
  g.toLobby();
  assert.equal(g.teams.length, 4);
});

test('teams: one shared line, only the captain locks, and the captaincy goes round', () => {
  const g = teamGame('together', { a: 0, b: 0, c: 1 });
  const [one, two] = g.teams;
  const captains = [];
  for (let i = 0; i < 4; i++) {
    const lead = one.captain, mate = lead === 'a' ? 'b' : 'a';
    captains.push(lead);
    assert.equal(g.lock(mate, 0), false, 'a teammate cannot lock');
    assert.equal(g.point(mate, 0), true);
    assert.ok(g.lock(lead, gapFor(one, g)));
    g.lock('c', 0);
    assert.equal(g.phase, 'reveal');
    assert.equal(one.result.ok, true);
    g.next();
  }
  assert.deepEqual(captains, ['a', 'b', 'a', 'b']);
  assert.equal(one.line.length, 5);
  assert.ok(two.line.length >= 1);
});

test('teams: anyone can name the song for the team, and only teammates see the pointing', () => {
  const g = teamGame('together', { a: 0, b: 0, c: 1 });
  assert.equal(g.guess('b', { title: g.song.t }).title, true);
  assert.equal(g.guess('a', { title: g.song.t }).title, false, 'the team has already been paid for the title');
  assert.equal(g.teams[0].sparks, 1);
  assert.equal(g.teams[1].sparks, 0);
  g.point('b', 1);
  assert.deepEqual(g.view('a').mine.points, [{ id: 'b', gap: 1 }]);
  assert.deepEqual(g.view('c').mine.points, []);
  assert.ok(!JSON.stringify(g.view('c')).includes('"point"'));
});

test('teams: when time runs out the captain’s pick counts, or else the team’s favourite', () => {
  const g = teamGame('together', { a: 0, b: 0, c: 0, d: 1 });
  const right = gapFor(g.teams[0], g);
  g.point('b', right); g.point('c', right);
  g.reveal();
  assert.equal(g.teams[0].result.ok, true);
  assert.equal(g.teams[1].result.ok, false, 'nobody pointed, so it is a miss');
  g.next();
  const lead = g.teams[0].captain, bad = missFor(g.teams[0], g);
  if (bad !== null) {
    g.members(g.teams[0]).forEach((p) => g.point(p.id, p.id === lead ? bad : gapFor(g.teams[0], g)));
    g.reveal();
    assert.equal(g.teams[0].result.gap, bad);
  }
});

test('teams: a captain who drops out is replaced, and an empty team does not hold up the round', () => {
  const g = teamGame('together', { a: 0, b: 0, c: 1 });
  const lead = g.teams[0].captain, mate = lead === 'a' ? 'b' : 'a';
  g.setOnline(lead, false);
  assert.equal(g.teams[0].captain, mate);
  g.lock(mate, 0);
  assert.equal(g.phase, 'play');
  g.remove('c');
  assert.equal(g.phase, 'reveal');
  g.next();
  g.lock(g.teams[0].captain, 0);
  assert.equal(g.phase, 'reveal');
});

test('teams: someone joining late plays at once, on the smaller team', () => {
  const g = teamGame('together', { a: 0, b: 0, c: 1 });
  const late = g.add({ id: 'late', name: 'late' });
  assert.equal(late.team, 1);
  assert.equal(g.view('late').mine.waiting, false);
  assert.ok(g.point('late', 0));
});

test('teams on one device: the turn goes team by team, and so does the captaincy within each', () => {
  const g = teamGame('turns', { a: 0, b: 0, c: 1, d: 1 }, { goal: 5 });
  const order = [];
  for (let i = 0; i < 6; i++) { order.push(g.holder()); g.lock(g.holder(), 0); g.next(); }
  assert.deepEqual(order, ['a', 'c', 'b', 'd', 'a', 'c']);
});

test('teams: a full game ends with a winning team', () => {
  for (const mode of ['together', 'turns']) {
    const g = teamGame(mode, { a: 0, b: 0, c: 1 }, { goal: 5 });
    for (let i = 0; i < 80 && g.phase !== 'over'; i++) {
      for (const t of g.active()) g.lock(t.captain, t.k === 0 ? gapFor(t, g) : missFor(t, g) ?? 0);
      if (!g.finish()) g.next();
    }
    assert.equal(g.phase, 'over');
    assert.deepEqual(g.winners, ['t0']);
  }
});

test('teams: a cover wins the song for the whole team, and two winners from one team are no tie', () => {
  const start = () => {
    const g = teamGame('together', { a: 0, b: 0, c: 1, d: 1 }, { party: true }, partySongs);
    while (g.phase !== 'shoot') { if (g.phase === 'play') g.teams.forEach((t) => g.lock(t.captain, 0)); else g.next(); }
    ['a', 'b', 'c', 'd'].forEach((id) => g.photo(id, JPEG));
    return g;
  };
  const g = start(), slot = (x) => g.bonus.order.indexOf(x), before = g.teams[0].line.length;
  g.vote('c', slot('a')); g.vote('d', slot('b')); g.vote('a', slot('b')); g.vote('b', slot('a'));
  assert.deepEqual([...g.bonus.winners].sort(), ['a', 'b']);
  assert.deepEqual(g.bonus.sides, ['t0']);
  assert.equal(g.teams[0].line.length, before + 1);
  const t = teamGame('turns', { a: 0, b: 1 }, { party: true }, partySongs);
  while (t.phase !== 'shoot') { if (t.phase === 'play') t.lock(t.holder(), 0); else t.next(); }
  assert.ok(t.photo('t0', JPEG));
  assert.equal(t.photo('a', JPEG), false);
  t.photo('t1', JPEG);
  assert.equal(t.phase, 'vote');
});

// ---- sips

const bar = (mode, names, extra = {}) => {
  const g = new Game({ songs: partySongs, mode, settings: { party: true, sips: true, goal: 15, ...extra }, rng: seeded(5) });
  names.forEach((n) => g.add({ id: n, name: n, bot: n.startsWith('bot') }));
  g.start();
  return g;
};
/** Play rounds until everyone can miss, then answer as told. */
const answer = (g, right) => {
  for (let i = 0; i < 60; i++) {
    if (g.phase === 'shoot') g.endShoot();
    if (g.phase === 'award') g.next();
    if (g.active().every((s) => missFor(s, g) !== null)) break;
    g.skip();
  }
  for (const s of g.active()) { const id = s.captain ?? s.id; g.lock(id, right.includes(s.id) ? gapFor(s, g) : missFor(s, g)); }
};

test('sips: a miss costs one, being right hands one out, being the only one hands out two', () => {
  const g = bar('together', ['a', 'b', 'c']);
  answer(g, ['a', 'b']);
  assert.deepEqual(g.view('c').sips.got, [['c', 1]]);
  assert.equal(g.view('a').sips.owed, 1);
  assert.equal(g.give('c', 'a'), false, 'whoever missed has nothing to hand out');
  assert.equal(g.give('a', 'a'), false, 'not to yourself');
  assert.ok(g.give('a', 'b'));
  assert.equal(g.give('a', 'c'), false, 'only the one');
  assert.equal(g.player('b').drunk, 1);
  g.next();
  assert.equal(g.sips, null);
  answer(g, ['c']);
  assert.equal(g.view('c').sips.owed, 2);
});

test('sips: nobody can be handed more than three in a round, and robots stay out of it', () => {
  const g = bar('together', ['a', 'b', 'c', 'd', 'e', 'bot']);
  answer(g, ['a', 'b', 'c', 'd', 'bot']);
  assert.ok(g.give('a', 'e') && g.give('b', 'e') && g.give('c', 'e'));
  assert.equal(g.give('d', 'e'), false);
  assert.equal(g.give('d', 'bot'), false);
  assert.ok(!g.view('d').sips.can.includes('e'));
  assert.equal(g.player('e').drunk, 4, 'one for the miss and three handed over');
  assert.equal(g.sips.owed.has('bot'), false);
});

test('sips: only in party mode, and off unless asked for', () => {
  const g = make('together', ['a', 'b'], { sips: true });
  g.start(); g.lock('a', 0); g.lock('b', 0);
  assert.equal(g.view('a').sips, null);
  const h = partyGame('together', ['a', 'b']);
  h.lock('a', 0); h.lock('b', 0);
  assert.equal(h.view('a').sips, null);
});

test('sips on one device: whoever had the turn hands them out, and a cover winner gets two', () => {
  const g = bar('turns', ['a', 'b', 'c']);
  const who = g.holder();
  g.lock(who, gapFor(g.player(who), g));
  assert.equal(g.view(who).sips.giver, who);
  assert.ok(g.give(who, 'b'));
  while (g.phase !== 'shoot') { if (g.phase === 'play') g.lock(g.holder(), 0); else g.next(); }
  ['a', 'b', 'c'].forEach((id) => g.photo(id, JPEG));
  g.vote('a', g.bonus.order.indexOf('c'));
  assert.deepEqual([g.view('a').sips.giver, g.view('a').sips.owed], ['c', 2]);
  assert.ok(g.give('a', 'a') && g.give('a', 'b'));
});

test('sips in teams: they go to a whole team, and any teammate may hand them out', () => {
  const g = new Game({ songs: partySongs, settings: { party: true, sips: true, teams: 2, goal: 15 }, rng: seeded(9) });
  Object.entries({ a: 0, b: 0, c: 1 }).forEach(([id, team]) => g.add({ id, name: id, team }));
  g.start();
  answer(g, ['t0']);
  assert.ok(g.give('a', 't1') && g.give('b', 't1'));
  assert.equal(g.teams[1].drunk, 3);
});
