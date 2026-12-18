import { h, icon } from './dom.js';
import { Deck } from './audio.js';
import { Scene } from './scene.js';
import { Line } from './line.js';
import { Disc } from './disc.js';
import { STAR, yearInk } from './print.js';
import { Camera } from './camera.js';
import { CONFETTI, ERAS, INKS } from './palette.js';
import { AUTO_COST, DIM_COST, FEWEST, FUSES, GENRES, Game, MAX_PLAYERS, SHOOT_SECONDS, TEAMS, VOTE_SECONDS, cleanName, decadeOf, pool } from './engine.js';
import { LocalSession } from './session.js';
import { HostSession, betterRoom, cleanCode, joinByCode, quickMatch } from './net.js';

const root = document.getElementById('app');
const deck = new Deck();
const scene = new Scene(document.getElementById('scene'));
const cd = new Disc();
const sparksCanvas = document.getElementById('sparks');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const MARKS = ['vinyl', 'cassette', 'radio', 'jukebox'];   // one per team; colour already means decade
const list = (names) => new Intl.ListFormat('en').format(names);

let songs = [], byId = new Map();
let session = null, view = null, screen = null;
let pick = null, deadline = 0, nextAt = 0, startAt = 0, track = null, lastTick = 0;
const photos = new Map();

const store = {
  get name() { return localStorage.getItem('tl-name') ?? ''; },
  set name(v) { localStorage.setItem('tl-name', v); },
  get best() { return Number(localStorage.getItem('tl-best') ?? 0); },
  set best(v) { localStorage.setItem('tl-best', String(v)); },
  /** What was picked for the last solo run. */
  get solo() { try { return JSON.parse(localStorage.getItem('tl-solo')) ?? {}; } catch { return {}; } },
  set solo({ genres, decades }) { localStorage.setItem('tl-solo', JSON.stringify({ genres, decades })); },
};

const ERRORS = {
  missing: 'There’s no room with that code. Check it with whoever sent it.',
  full: 'That room is full.',
  version: 'This page is out of date. Reload it and try again.',
  silent: 'The room didn’t answer. Check your connection and try again.',
  offline: 'Couldn’t connect. Check your internet connection and try again.',
  busy: 'Every public room is full. Try again in a minute, or start a solo run.',
  closed: 'The host closed the room.',
  kicked: 'The host removed you from the room.',
  gone: 'Lost the connection to the host.',
};

// ---------------------------------------------------------------- screens

function show(name, node, look, horizon) {
  screen?.close?.();
  screen = { name };
  cd.rest();
  document.body.dataset.screen = name;
  root.replaceChildren(node);
  scrollTo(0, 0);
  scene.set(look, horizon);
}

function toast(text) {
  const t = h('div', { class: 'toast', role: 'status' }, text);
  document.body.append(t);
  setTimeout(() => t.remove(), 4200);
}

const soundControl = () => {
  const b = h('button', { class: 'iconbtn', type: 'button', 'aria-label': 'Mute' }, icon(deck.volume ? 'sound' : 'mute'));
  const r = h('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(deck.volume), 'aria-label': 'Volume' });
  const paint = () => { b.replaceChildren(icon(deck.volume ? 'sound' : 'mute')); b.setAttribute('aria-label', deck.volume ? 'Mute' : 'Unmute'); r.value = String(deck.volume); r.style.setProperty('--v', `${deck.volume * 100}%`); };
  let before = deck.volume || 0.8;
  b.onclick = () => { if (deck.volume) { before = deck.volume; deck.setVolume(0); } else deck.setVolume(before); paint(); };
  r.oninput = () => { deck.setVolume(Number(r.value)); paint(); };
  paint();
  return h('div', { class: 'sound' }, b, r);
};

/** A field with its picture and its name inside. */
const labelled = (input, name, text) => h('div', { class: 'say' }, input, h('label', { for: input.id }, text), icon(name), icon('check'));

function home(message) {
  leave();
  const invited = cleanCode(new URLSearchParams(location.search).get('room'));
  // Every field shows its own problem, right where it happened.
  const problem = (input, id) => {
    const p = h('p', { class: 'error', id, role: 'alert' });
    input.setAttribute('aria-describedby', id);
    const say = (text) => { p.textContent = text; input.toggleAttribute('aria-invalid', !!text); if (text) { input.setAttribute('aria-invalid', 'true'); input.focus(); } };
    input.addEventListener('input', () => { if (p.textContent) say(''); });
    return [p, say];
  };
  const name = h('input', { id: 'name', maxlength: '16', autocomplete: 'nickname', placeholder: ' ', value: store.name, spellcheck: 'false' });
  const [nameError, badName] = problem(name, 'name-error');
  const go = (fn) => (e) => {
    e?.preventDefault();
    deck.unlock();
    if (!name.value.trim()) { badName('Type a name first, so the others know who you are.'); return; }
    store.name = cleanName(name.value);
    fn();
  };
  const code = h('input', { id: 'code', class: 'code-in', maxlength: '4', placeholder: ' ', autocapitalize: 'characters', autocomplete: 'off', spellcheck: 'false' });
  const [codeError, badCode] = problem(code, 'code-error');
  code.addEventListener('input', () => { code.value = cleanCode(code.value); });
  const join = go(() => { if (code.value.length < 4) badCode('A room code has four characters.'); else joinRoom(code.value); });

  const mode = (name, text, hint, act, extra) => h('button', { class: 'mode', type: 'button', title: hint, onclick: go(act) }, icon(name), text, extra);
  const friends = mode('friends', 'Friends', 'Open a room and send the link', () => hostRoom());
  friends.classList.toggle('hot', !invited);
  show('home', h('main', { class: 'home' },
    h('div', { class: 'hero' }, cd.el),
    h('header', { class: 'corner' }, h('button', { class: 'btn slim', type: 'button', onclick: help }, icon('help'), 'How to play'), soundControl()),
    h('div', { class: 'desk' },
      h('div', {}, h('h1', {}, 'HITSENTA'), h('p', { class: 'tag' }, 'Hear a song. Find its place in time.')),
      message && h('p', { class: 'note', role: 'alert' }, message),
      h('div', { class: 'field' }, labelled(name, 'solo', 'Your name'), nameError),
      invited && h('button', { class: 'btn hot big', type: 'button', onclick: go(() => joinRoom(invited)) }, icon('key'), `Join room ${invited}`),
      h('div', { class: 'modes' }, friends,
        mode('bolt', 'Quick match', 'Play whoever’s online', online),
        mode('shirt', 'Teams', 'Two to four teams, one line each', () => hostRoom({ teams: 2 })),
        mode('party', 'Party', 'Dance songs, and photos you take yourselves', () => hostRoom({ party: true, goal: 10, seconds: 45 })),
        mode('phone', 'One device', 'Pass it around the table', passSetup),
        mode('headphones', 'Solo', 'Three misses and you’re out', soloSetup, store.best > 0 && h('small', { 'aria-label': `Your best is ${store.best}` }, icon('trophy'), store.best))),
      !invited && h('form', { class: 'field', onsubmit: join, novalidate: true },
        h('div', { class: 'joined' }, labelled(code, 'key', 'Room code'), h('button', { class: 'btn', type: 'submit' }, icon('arrow'), 'Join')), codeError))), 'home', 0.6);
}

for (const e of document.querySelectorAll('[data-icon]')) e.prepend(icon(e.dataset.icon));
function help() {
  const d = document.getElementById('help');
  d.showModal();
}

function busy(text) {
  show('busy', h('main', { class: 'wait' }, h('div', { class: 'hero' }, cd.el), h('p', { role: 'status' }, text), h('button', { class: 'btn', type: 'button', onclick: () => home() }, icon('cross'), 'Cancel')), 'home', 0.6);
  Object.assign(cd, { busy: true, idle: 0.6 });
}

async function connect(text, make) {
  busy(text);
  const attempt = (connect.n = (connect.n ?? 0) + 1);
  try {
    const s = await make((m) => { if (attempt === connect.n) receive(m); });
    if (attempt !== connect.n || (session && session !== s)) { s.leave(); return; }
    session = s;
    if (view) route(view);
  } catch (e) {
    if (attempt !== connect.n) return;
    console.warn(e);
    home(ERRORS[e.kind] ?? ERRORS.offline);
  }
}

const online = () => connect('Looking for players…', (on) => quickMatch({ songs, name: store.name }, on));
const hostRoom = (settings = {}) => connect('Opening your room…', (on) => new HostSession({ songs, name: store.name, settings }).open(on));
const joinRoom = (code) => connect(`Joining room ${code}…`, (on) => joinByCode(code, store.name).open(on));

function local(mode, names, settings) {
  connect.n = (connect.n ?? 0) + 1;
  session = new LocalSession({ songs, mode, names, settings });
  session.open(receive);
  session.send({ t: 'start' });
}

function soloSetup() {
  const { settings } = new Game({ songs, mode: 'solo', settings: store.solo });
  const panel = h('div', { class: 'settings' });
  const paint = () => panel.replaceChildren(...settingRows(settings, true, (patch) => { Object.assign(settings, patch); paint(); }, 'solo'));
  paint();
  show('setup', h('main', { class: 'lobby' },
    topbar(),
    h('section', { class: 'lobby-a' }, h('h2', {}, 'Solo'),
      h('ul', { class: 'rules' },
        h('li', {}, icon('fuse'), 'Three misses and you’re out'),
        store.best > 0 && h('li', {}, icon('trophy'), `Your best is ${store.best}`))),
    h('section', { class: 'lobby-b' }, panel,
      h('div', { class: 'lobby-go' }, h('button', { class: 'btn hot wide', type: 'button', onclick: () => { deck.unlock(); store.solo = settings; local('solo', [store.name], settings); } }, icon('play'), 'Start playing')))), 'stage', 0.6);
}

const teamMark = (k) => [icon(MARKS[k]), TEAMS[k]];

function passSetup() {
  const settings = { goal: 7, seconds: 0, party: false, sips: false, teams: 0, genres: [], decades: ERAS.map((_, i) => i) };
  const names = h('ol', { class: 'names' });
  const seat = new Map();   // row -> team
  const badge = (row) => {
    const b = row.querySelector('.team');
    b.hidden = !settings.teams;
    if (!settings.teams) return;
    if (!(seat.get(row) < settings.teams)) seat.set(row, [...names.children].indexOf(row) % settings.teams);
    b.replaceChildren(...teamMark(seat.get(row)));
    b.setAttribute('aria-label', `On Team ${TEAMS[seat.get(row)]}. Change team`);
  };
  const field = (value = '') => {
    const row = h('li', {}, h('input', { maxlength: '16', placeholder: `Player ${names.children.length + 1}`, value, 'aria-label': 'Player name' }),
      h('button', { class: 'team', type: 'button', onclick: () => { seat.set(row, (seat.get(row) + 1) % settings.teams); badge(row); } }),
      h('button', { class: 'iconbtn', type: 'button', 'aria-label': 'Remove player', onclick: () => { if (names.children.length > 2) row.remove(); } }, icon('cross')));
    names.append(row);
    badge(row);
    return row;
  };
  field(store.name); field();
  const panel = h('div', { class: 'settings' });
  const paint = () => { panel.replaceChildren(...settingRows(settings, true, (patch) => { Object.assign(settings, patch); paint(); }, 'turns')); [...names.children].forEach(badge); };
  paint();
  show('setup', h('main', { class: 'lobby' },
    topbar(),
    h('section', { class: 'lobby-a' }, h('h2', {}, 'Who’s playing?'), names,
      h('button', { class: 'btn', type: 'button', onclick: () => { if (names.children.length < MAX_PLAYERS) field().querySelector('input').focus(); } }, icon('plus'), 'Add a player')),
    h('section', { class: 'lobby-b' }, panel,
      h('div', { class: 'lobby-go' }, h('button', { class: 'btn hot wide', type: 'button', onclick: () => {
        const rows = [...names.children].map((row, n) => ({ name: row.querySelector('input').value.trim() || `Player ${n + 1}`, team: seat.get(row) }));
        if (settings.teams && new Set(rows.map((r) => r.team)).size < 2) { toast('Put someone on a second team first.'); return; }
        deck.unlock();
        local('turns', rows, settings);
      } }, icon('play'), 'Start playing')))), 'stage', 0.6);
}

const topbar = (...extra) => h('header', { class: 'bar' },
  h('button', { class: 'btn slim leave', type: 'button', onclick: () => home() }, icon('exit'), h('span', {}, 'Leave')), ...extra, soundControl());

// ---------------------------------------------------------------- settings and lobby

function settingRows(s, editable, apply, mode) {
  const found = (patch) => pool(songs, { ...s, ...patch }).length;
  const change = (patch) => { const n = found(patch); if (n < FEWEST) toast(`Only ${n} songs fit that. Add a genre or a decade.`); else apply(patch); };
  // With nothing picked every genre plays, so one tap is enough to hear only that one.
  const genre = (key, label, on, next) => h('button', { type: 'button', 'aria-pressed': String(on), onclick: () => change({ genres: next }) }, icon(key), label);
  const whatToPlay = [
    h('fieldset', { disabled: !editable }, h('legend', {}, icon('headphones'), 'Genre', h('small', {}, `${found({})} songs`)),
      h('div', { class: 'genres' }, genre('all', 'All', !s.genres.length, []),
        GENRES.map(([key, label]) => { const on = s.genres.includes(key); return genre(key, label, on, on ? s.genres.filter((g) => g !== key) : [...s.genres, key]); }))),
    h('fieldset', { disabled: !editable }, h('legend', {}, icon('calendar'), 'Decades'),
      h('div', { class: 'eras' }, ERAS.map((e, i) => {
        const on = s.decades.includes(i);
        return h('button', { type: 'button', style: { '--c': e.hex }, 'aria-pressed': String(on), onclick: () => {
          const next = on ? s.decades.filter((d) => d !== i) : [...s.decades, i].sort((a, b) => a - b);
          if (next.length < 2) toast('Keep at least two decades on.'); else change({ decades: next });
        } }, e.label);
      }))),
  ];
  if (mode === 'solo') return whatToPlay;
  const choice = (name, label, key, options, hint) => h('fieldset', { disabled: !editable }, h('legend', {}, icon(name), label),
    h('div', { class: 'seg' }, options.map(([v, text, pic]) => h('button', { type: 'button', 'aria-pressed': String(s[key] === v), onclick: () => change({ [key]: v }) }, pic && icon(pic), text))),
    hint && h('p', {}, hint));
  return [
    !view?.isPublic && choice('note', 'Game', 'party', [[false, 'Classic', 'vinyl'], [true, 'Party', 'party']],
      s.party ? `Party songs only, plus a cover shoot every ${mode === 'turns' ? 'two laps' : 'third round'}: ${mode === 'turns' && s.teams ? 'each team' : 'everyone'} photographs an album cover for the song, and the best one wins it.` : null),
    !view?.isPublic && s.party && choice('sip', 'Sips', 'sips', [[false, 'Off'], [true, 'On']],
      s.sips ? `Miss and ${s.teams ? 'your team takes' : 'you take'} a sip. Get it right and you hand one out${mode === 'turns' ? '' : ', or two if nobody else did'}. Any drink counts.` : null),
    ...whatToPlay,
    !view?.isPublic && choice('shirt', 'Teams', 'teams', [[0, 'Off'], [2, '2'], [3, '3'], [4, '4']],
      s.teams ? (mode === 'turns' ? 'Each team shares one line and takes turns with the device.' : 'Each team shares one line. Everyone can guess and point, and a new captain locks in each round.') : null),
    choice('trophy', 'Songs to win', 'goal', [[5, '5'], [7, '7'], [10, '10'], [15, '15']]),
    choice('timer', 'Time per song', 'seconds', [...(mode === 'turns' ? [[0, 'No limit']] : []), [20, '20s'], [30, '30s'], [45, '45s'], [60, '60s']]),
    mode !== 'turns' && choice('sound', 'Music plays on', 'sound', [['all', 'Every device', 'phone'], ['host', 'Host only', 'speaker']]),
  ].filter(Boolean);
}

function lobby() {
  const title = h('div', { class: 'room-title' });
  const people = h('ul', { class: 'people' });
  const panel = h('div', { class: 'settings' });
  const actions = h('div', { class: 'lobby-go' });
  show('lobby', h('main', { class: 'lobby' }, topbar(),
    h('section', { class: 'lobby-a' }, title, people),
    h('section', { class: 'lobby-b' }, panel, actions)), 'stage', 0.6);

  const link = () => `${location.origin}${location.pathname}?room=${view.code}`;
  const share = async () => {
    const data = { title: 'HITSENTA', text: `Join my HITSENTA room: ${view.code}`, url: link() };
    if (navigator.share && matchMedia('(pointer: coarse)').matches) { try { await navigator.share(data); } catch {} return; }
    try { await navigator.clipboard.writeText(link()); toast('Invite link copied.'); }
    catch { prompt('Copy this link:', link()); }
  };

  screen.update = () => {
    const host = view.host === session?.me, n = view.players.length;
    title.replaceChildren(...(view.isPublic
      ? [h('h2', {}, 'Quick match'), h('p', { class: 'starting' }, n < 2 ? 'Waiting for another player. The first one to show up starts the clock.' : `Starting in ${Math.max(0, Math.ceil((startAt - performance.now()) / 1000))}`)]
      : [h('p', { class: 'kicker' }, 'Room code'), h('h2', { class: 'code' }, view.code),
        h('button', { class: 'btn slim', type: 'button', onclick: share }, icon('link'), 'Copy invite link')]));
    const person = (p) => h('li', { class: p.online ? '' : 'away' },
      h('span', { class: 'nm' }, p.name), p.bot && icon('robot'),
      h('small', {}, [p.id === view.host && 'host', p.id === session?.me && 'you'].filter(Boolean).join(', ')),
      host && view.teams && h('button', { class: 'iconbtn', type: 'button', 'aria-label': `Move ${p.name} to Team ${TEAMS[(p.team + 1) % view.teams.length]}`, onclick: () => session.send({ t: 'team', id: p.id, team: (p.team + 1) % view.teams.length }) }, icon('swap')),
      host && p.id !== session.me && h('button', { class: 'iconbtn', type: 'button', 'aria-label': `Remove ${p.name}`, onclick: () => session.send({ t: 'kick', id: p.id }) }, icon('cross')));
    const mine = view.players.find((p) => p.id === session?.me)?.team;
    people.replaceChildren(...(view.teams
      ? view.teams.flatMap((t) => [
        h('li', { class: 'team-head' }, h('b', {}, ...teamMark(t.k)), t.k !== mine && h('button', { class: 'btn slim', type: 'button', onclick: () => session.send({ t: 'team', team: t.k }) }, icon('arrow'), 'Join')),
        ...(t.members.length ? view.players.filter((p) => p.team === t.k).map(person) : [h('li', { class: 'empty' }, 'Nobody yet')])])
      : view.players.map(person)),
    host ? h('li', { class: 'add' },
      n < MAX_PLAYERS && h('button', { class: 'btn slim', type: 'button', onclick: () => session.send({ t: 'bot' }) }, icon('robot'), 'Add a robot'),
      view.teams && n > 2 && h('button', { class: 'btn slim', type: 'button', onclick: () => session.send({ t: 'shuffle' }) }, icon('swap'), 'Shuffle the teams')) : '');
    panel.replaceChildren(...settingRows(view.settings, host, (settings) => session.send({ t: 'settings', settings }), 'together'));
    const humans = view.players.filter((p) => !p.bot).length;
    const crews = view.teams ? view.teams.filter((t) => t.members.length).length : n;
    actions.replaceChildren(...(host
      ? [h('button', { class: 'btn hot wide', type: 'button', disabled: crews < 2, onclick: () => session.send({ t: 'start' }) }, icon('play'), 'Start the game'),
        h('p', {}, n < 2 ? 'You need at least two players. Robots count.' : crews < 2 ? 'Put someone on a second team to start.' : view.settings.party && humans < 3 ? 'Cover shoots are best with three or more people, so there’s a vote to win.' : '')]
      : [h('p', { class: 'starting' }, view.isPublic ? '' : 'Waiting for the host to start.')]));
  };
  screen.frame = () => {
    if (!view.isPublic || !startAt) return;
    const s = Math.max(0, Math.ceil((startAt - performance.now()) / 1000));
    root.querySelectorAll('.starting').forEach((e) => { e.textContent = `Starting in ${s}`; });
  };
  if (view.isPublic && session?.slot) {
    const slot = session.slot, mine = session;
    const seek = setInterval(async () => {
      if (session !== mine || !mine.lonely) return;
      if (await betterRoom(slot).catch(() => false)) if (session === mine && mine.lonely) { leave(); online(); }
    }, 14000);
    screen.close = () => clearInterval(seek);
  }
  screen.update();
}

// ---------------------------------------------------------------- the game

const song = () => byId.get(view.track);
// Whatever owns a line: every player, or every team when teams are on.
const sides = () => view.teams ?? view.players;
const sideOf = (id) => (view.teams ? view.teams.find((t) => t.id === id || t.members.includes(id)) : view.players.find((p) => p.id === id));
const nameOf = (id) => (view.players.find((p) => p.id === id) ?? sideOf(id))?.name ?? 'Someone';
const meNow = () => sideOf(view.you);
const captain = () => nameOf(meNow().captain);
const leading = () => !view.teams || meNow().captain === view.you;
const isBoss = () => view.mode !== 'together' || view.host === session?.me;
const listening = () => view.settings.sound === 'all' || view.mode !== 'together' || view.host === session?.me;

function game() {
  const ui = {
    round: h('p', { class: 'round' }),
    strip: h('ul', { class: 'strip' }),
    stage: h('section', { class: 'stage', 'aria-live': 'polite' }),
    ringBox: h('div', { class: 'ring' }),
    play: h('button', { class: 'playbtn', type: 'button', onclick: () => deck.toggle() }),
    clock: h('p', { class: 'clock' }),
    trouble: h('div', { class: 'trouble' }),
    line: h('section', { class: 'line', 'aria-label': 'Your line' }),
    foot: h('footer', { class: 'controls' }),
  };
  ui.ringBox.append(cd.el, ui.play);
  show('game', h('main', { class: 'game' }, topbar(ui.round), ui.strip, ui.stage, ui.line, ui.foot), 'secret', innerWidth < 720 ? 0.5 : 0.6);
  const line = new Line(ui.line, choose);

  // A field for each spark. Once it is right it shows the full answer and a tick.
  const said = {};
  for (const [part, label] of [['title', 'Song'], ['artist', 'Artist']]) {
    const input = h('input', { id: `say-${part}`, placeholder: ' ', maxlength: '80', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'send', 'aria-describedby': 'heard',
      oninput: () => { input.removeAttribute('aria-invalid'); if (miss) { miss = ''; paintHeard(); } } });
    said[part] = { input, box: labelled(input, part === 'title' ? 'note' : 'mic', label) };
  }
  const open = () => Object.keys(said).filter((part) => !view.mine.named[part]);
  const guessBtn = h('button', { class: 'btn', type: 'submit' }, icon('arrow'), h('span', {}, 'Guess'));
  const guessForm = h('form', { class: 'guess', onsubmit: sayIt }, said.title.box, said.artist.box, guessBtn);
  const heard = h('p', { class: 'heard', id: 'heard', role: 'status' });
  let asked = [], miss = '';
  const dim = h('button', { class: 'power', type: 'button', onclick: () => session.send({ t: 'dim' }) }, icon('half'), h('span', { class: 'cost' }, icon('spark'), DIM_COST), h('span', { class: 'does' }, 'Rule out half'));
  const auto = h('button', { class: 'power', type: 'button', onclick: () => session.send({ t: 'auto' }) }, icon('wand'), h('span', { class: 'cost' }, icon('spark'), AUTO_COST), h('span', { class: 'does' }, 'Place it for me'));
  const purse = h('p', { class: 'purse' });
  const lockBtn = h('button', { class: 'btn hot lock', type: 'button', onclick: lockIn }, 'Lock it in');
  const pour = h('div', { class: 'pour' }), whole = h('div', { class: 'whole' });
  let camera = null, key = '', playing = null;

  function choose(g) { if (view.phase !== 'play' || view.mine?.locked || view.mine?.waiting) return; pick = g; deck.fx('pick'); if (view.teams && view.mode === 'together') session.send({ t: 'point', gap: g }); paintLine('ghost'); paintFoot(); }
  function lockIn() { if (pick == null || view.phase !== 'play' || view.mine.locked || !leading()) return; deck.fx('lock'); session.send({ t: 'lock', gap: pick }); }

  function sayIt(e) {
    e.preventDefault();
    asked = open().filter((part) => said[part].input.value.trim());
    if (asked.length) session.send({ t: 'guess', ...Object.fromEntries(asked.map((part) => [part, said[part].input.value])) });
    else said[open()[0]]?.input.focus();
  }
  function paintHeard() {
    const { title, artist } = view.mine.named, who = view.teams ? 'Your team' : 'You';
    heard.textContent = miss || (title && artist ? `${who} named the song and the artist.`
      : title ? `${who} got the song. The artist is worth another spark.`
        : artist ? `${who} got the artist. The song is worth another spark.`
          : 'Each one you get right earns a spark.');
  }

  function paintLine(focus) {
    const me = meNow(), lit = me.line.map((id) => byId.get(id)).filter(Boolean);
    const hidden = ['shoot', 'vote', 'award'].includes(view.phase);
    ui.line.hidden = hidden;
    if (hidden) return;
    const r = view.phase === 'reveal' ? me.result : null, locked = view.mine?.locked;
    const pins = new Map();
    if (view.phase === 'play' && !locked) for (const p of view.mine.points) if (p.id !== view.you) pins.set(p.gap, [pins.get(p.gap), nameOf(p.id)].filter(Boolean).join(', '));
    line.set({
      songs: lit,
      ghost: view.phase === 'play' && !view.mine.waiting ? (locked ? view.mine.gap : pick) : null,
      pickable: view.phase === 'play' && !locked && !view.mine.waiting,
      dimmed: view.phase === 'play' ? view.mine.dimmed : [],
      missed: r && !r.ok ? { gap: r.right, song: song() } : null,
      fresh: r?.ok ? view.track : null,
      focus,
      pins,
    });
  }

  function paintStrip() {
    const solo = view.mode === 'solo';
    ui.strip.classList.toggle('solo', solo);
    ui.round.textContent = view.mode === 'turns' && view.phase !== 'shoot' && view.phase !== 'vote' && view.phase !== 'award'
      ? (view.teams ? `${nameOf(view.you)} for ${nameOf(view.turn)}` : `${nameOf(view.turn)}’s turn`)
      : ['shoot', 'vote', 'award'].includes(view.phase) ? 'Cover shoot' : `Round ${view.round}`;
    if (solo) {
      const p = view.players[0];
      ui.strip.replaceChildren(h('li', {}, h('span', { class: 'fuses', role: 'img', 'aria-label': `${p.fuses} fuses left` }, Array.from({ length: FUSES }, (_, i) => h('i', { class: i < p.fuses ? 'ok' : 'blown' }, icon('fuse')))),
        h('span', { class: 'tally', role: 'img', 'aria-label': `${p.line.length} on your line` }, icon('note'), p.line.length),
        store.best > 0 && h('span', { class: 'tally off', role: 'img', 'aria-label': `Your best is ${store.best}` }, icon('trophy'), store.best)));
      return;
    }
    const sent = view.phase === 'shoot' ? view.bonus.sent : view.phase === 'vote' ? view.bonus.voted : null;
    const poured = new Map(view.sips?.got);
    ui.strip.classList.toggle('pouring', !!view.sips);
    ui.strip.replaceChildren(...sides().map((p) => {
      const crew = view.teams && view.mode === 'together' ? view.players.filter((x) => p.members.includes(x.id) && !x.bot && x.online) : [p];
      const done = sent ? crew.length > 0 && crew.every((x) => sent.includes(x.id)) : p.locked;
      const st = view.phase === 'reveal' && p.result ? (p.result.ok ? 'hit' : 'out') : done ? 'done' : '';
      const turn = view.turn === p.id && (view.phase === 'play' || view.phase === 'reveal');
      return h('li', { class: [st, !p.online && 'away', p === meNow() && 'me', turn && 'turn'].filter(Boolean).join(' ') },
        h('span', { class: 'nm' }, ...(view.teams ? teamMark(p.k) : [p.name])),
        h('span', { class: 'state', 'aria-label': { hit: 'got it', out: 'missed', done: 'ready' }[st] ?? null }, st === 'hit' || st === 'done' ? icon('check') : st === 'out' ? icon('cross') : null),
        h('span', { class: 'pips', role: 'img', 'aria-label': `${p.line.length} of ${view.settings.goal}` }, Array.from({ length: view.settings.goal }, (_, i) => {
          const s = byId.get(p.line[i]);
          return h('i', s ? { class: 'on', style: { '--c': ERAS[decadeOf(s.y)].hex } } : {});
        })),
        h('span', { class: 'sp' }, icon('spark'), p.sparks),
        poured.has(p.id) && h('span', { class: 'sips', role: 'img', 'aria-label': poured.get(p.id) === 1 ? '1 sip' : `${poured.get(p.id)} sips` }, icon('sip'), poured.get(p.id)));
    }));
  }

  function paintFoot() {
    const me = meNow(), m = view.mine, playing = view.phase === 'play' && !m?.waiting;
    ui.foot.hidden = !playing;
    if (!playing) return;
    for (const [part, { input, box }] of Object.entries(said)) {
      const got = m.named[part];
      box.classList.toggle('done', got);
      input.readOnly = got;
      if (got) { input.value = part === 'title' ? song().t : song().a; input.removeAttribute('aria-invalid'); }
    }
    guessBtn.hidden = m.named.title && m.named.artist;
    purse.replaceChildren(h('b', {}, icon('spark'), me.sparks), h('span', { class: 'does' }, me.sparks === 1 ? 'spark' : 'sparks'));
    dim.disabled = m.locked || m.dimmed.length > 0 || me.sparks < DIM_COST || me.line.length < 2;
    auto.disabled = m.locked || me.sparks < AUTO_COST;
    dim.hidden = auto.hidden = !leading();
    const left = sides().filter((p) => p.online && !p.waiting && !p.locked).length;
    const online = view.teams && view.mode === 'together';
    lockBtn.disabled = m.locked || pick == null || !leading();
    lockBtn.replaceChildren(icon(m.locked ? 'check' : pick == null || !leading() ? 'tap' : 'lock'), m.locked ? (left ? `Locked. Waiting for ${left} more` : 'Locked')
      : !leading() ? (pick == null ? `Tap a gap to show ${captain()}` : `${captain()} locks it in`)
        : pick == null ? (online ? 'You’re captain. Tap a gap' : 'Tap a gap on your line') : online ? 'Lock it in for your team' : 'Lock it in');
    paintHeard();
    if (!ui.foot.children.length) ui.foot.append(h('div', { class: 'naming' }, guessForm, heard), h('div', { class: 'powers' }, purse, dim, auto), lockBtn);
  }

  function paintStage() {
    const s = song(), k = `${view.phase}:${view.round}:${view.track}`;
    if (view.phase === 'shoot') return paintShoot(k !== key && (key = k));
    if (k !== key) { camera?.stop(); camera = null; playing = null; whole.replaceChildren(); }
    if (view.phase === 'vote') { key = k; return paintVote(); }
    if (view.phase === 'award') { if (k !== key) { key = k; paintAward(); } paintAfter(); return undefined; }
    if (k === key) { if (view.phase === 'reveal') paintAfter(); return paintTrouble(); }
    key = k;
    if (view.phase === 'play') {
      miss = '';
      for (const { input } of Object.values(said)) { input.value = ''; input.removeAttribute('aria-invalid'); }
      ui.stage.className = 'stage listening';
      ui.stage.replaceChildren(ui.ringBox, ui.clock, ui.trouble);
      paintTrouble();
    } else { paintReveal(s); paintAfter(); }
    return undefined;
  }

  function paintTrouble() {
    if (view?.phase !== 'play' && view?.phase !== 'shoot') return;
    ui.play.replaceChildren(icon(deck.state === 'playing' || deck.state === 'loading' ? 'pause' : 'play'));
    ui.play.setAttribute('aria-label', deck.state === 'playing' ? 'Pause the music' : 'Play the music');
    ui.play.hidden = !listening() || deck.state === 'failed' || deck.state === 'loading';
    const host = view.players.find((p) => p.id === view.host)?.name;
    ui.trouble.replaceChildren(...[
      view.mine?.waiting && view.phase === 'play' && h('p', {}, 'You’re in from the next song.'),
      !listening() && h('p', {}, `Music is playing on ${host}’s device.`),
      deck.state === 'failed' && h('p', {}, 'This song won’t load.'),
      deck.state === 'failed' && isBoss() && h('button', { class: 'btn slim', type: 'button', onclick: () => session.send({ t: 'skip' }) }, icon('skip'), 'Skip it'),
    ].filter(Boolean));
  }

  const nextLabel = () => {
    if (view.last) return 'See the result';
    if (view.mode === 'turns' && view.phase === 'reveal') {
      const all = sides(), i = all.findIndex((p) => p.id === view.turn);
      return `Pass to ${all[(i + 1) % all.length].name}`;
    }
    return 'Next song';
  };
  const nextButton = () => (isBoss()
    ? h('button', { class: 'btn hot', type: 'button', onclick: () => session.send({ t: 'next' }) }, icon(view.last ? 'trophy' : 'skip'), nextLabel(), h('span', { class: 'count' }))
    : h('p', { class: 'soon' }, view.last ? 'Final result' : 'Next song', h('span', { class: 'count' })));

  // ---- after the answer: sips, and the whole song

  const sipCount = (n) => (n === 1 ? 'a sip' : `${n} sips`);

  function paintPour() {
    const b = view.sips;
    if (!b) { pour.replaceChildren(); return; }
    const shared = view.mode === 'turns', me = meNow(), got = new Map(b.got);
    const from = [...new Set(b.gifts.filter((g) => g[1] === me.id).map((g) => nameOf(g[0])))];
    const lines = shared
      ? [...got].map(([id, n]) => `${nameOf(id)} takes ${sipCount(n)}.`)
      : got.has(me.id) ? [`${view.teams ? 'Your team takes' : 'You take'} ${sipCount(got.get(me.id))}${from.length ? `. Cheers, ${list(from)}` : ''}.`] : [];
    pour.replaceChildren(...[
      lines.length > 0 && h('p', { class: 'drink' }, icon('sip'), lines.join(' ')),
      b.owed > 0 && h('div', { class: 'give' }, h('p', {}, shared ? `${nameOf(b.giver)} hands out ${sipCount(b.owed)}:` : `Hand out ${sipCount(b.owed)}:`),
        b.can.map((id) => h('button', { class: 'btn slim', type: 'button', onclick: () => { deck.fx('pick'); session.send({ t: 'give', to: id }); } }, icon('sip'), nameOf(id)))),
    ].filter(Boolean));
  }

  const youtube = (s) => `https://www.youtube.com/results?search_query=${encodeURIComponent(`${s.a} ${s.t}`)}`;

  function openWhole() {
    const s = song();
    playing = view.track;
    deck.stop();
    const url = new URL(s.url);
    const frame = s.yt
      ? h('iframe', { class: 'video', src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(s.yt)}?autoplay=1&rel=0&playsinline=1`, title: `${s.t}, the whole song on YouTube`, allow: 'autoplay; encrypted-media; fullscreen; picture-in-picture', referrerpolicy: 'strict-origin-when-cross-origin' })
      : h('iframe', { class: 'apple', src: `https://embed.music.apple.com${url.pathname}?i=${encodeURIComponent(url.searchParams.get('i') ?? '')}&theme=dark`, title: `${s.t} on Apple Music`, allow: 'autoplay *; encrypted-media *' });
    const runsRoom = view.mode === 'together' && isBoss() && matchMedia('(pointer: coarse)').matches;
    whole.replaceChildren(frame, h('p', { class: 'fine' },
      s.yt ? 'Won’t play? ' : 'You need to be signed in to Apple Music to hear all of it. ',
      h('a', { href: youtube(s), target: '_blank', rel: 'noopener' }, 'Find it on YouTube'), '.',
      runsRoom && ' Come straight back, because your phone runs this room.'));
    paintAfter();
  }

  function paintAfter() {
    paintPour();
    ui.stage.classList.toggle('whole-on', playing === view.track);
    const can = listening() && playing !== view.track && (isBoss() || view.held);
    const b = ui.stage.querySelector('.hear');
    if (b) { b.hidden = !can; b.lastChild.textContent = isBoss() ? 'Play the whole song' : 'Play it here too'; }
    const soon = ui.stage.querySelector('.soon');
    if (soon && view.held && !soon.dataset.held) { soon.dataset.held = '1'; soon.textContent = `${nameOf(view.host)} is playing the whole song.`; }
  }
  const hearButton = () => h('button', { class: 'btn hear', type: 'button', onclick: () => { if (isBoss()) session.send({ t: 'hold' }); openWhole(); } }, icon('play'), h('span', {}, 'Play the whole song'));

  // Plain links: they open the song in that app, and the game waits.
  const away = () => {
    deck.stop();
    if (!isBoss()) return;
    session.send({ t: 'hold' });
    if (view.mode === 'together' && matchMedia('(pointer: coarse)').matches) toast('Come straight back, because your phone runs this room.');
  };
  const elsewhere = (s) => h('div', { class: 'apps' }, [
    ['spotify', 'Spotify', `https://open.spotify.com/search/${encodeURIComponent(`${s.a} ${s.t}`)}`],
    ['apple', 'Apple Music', s.url],
  ].map(([name, text, href]) => h('a', { class: 'btn ghost', href, target: '_blank', rel: 'noopener', 'aria-label': `Open in ${text}`, onclick: away }, icon(name), text)));

  const cover = (s) => h('img', { class: 'art', alt: '', src: s.art.replace('100x100', '400x400'), width: 200, height: 200 });

  const tint = (era) => {
    const set = (k, v) => ui.stage.style.setProperty(k, v);
    set('--c', ERAS[era].hex); set('--ink-year', `url(${yearInk(era)})`);
  };

  function paintReveal(s) {
    const r = meNow()?.result, era = decadeOf(s.y);
    const where = !r ? null : r.before == null ? `It goes before ${r.after}.` : r.after == null ? `It goes after ${r.before}.` : r.before === r.after ? `It goes with ${r.before}.` : `It goes between ${r.before} and ${r.after}.`;
    const said = !r ? 'You’re in from the next song.'
      : r.ok ? (r.solo ? `Only ${view.teams ? 'your team' : 'you'} got it. That’s a bonus spark.` : `Right place. It’s on ${view.teams ? 'your team’s' : 'your'} line.`)
        : r.gap == null ? `Out of time. ${where}` : `Wrong place. ${where}`;
    ui.stage.className = `stage reveal ${r?.ok ? 'ok' : 'no'}`;
    tint(era);
    const year = h('p', { class: 'bigyear' }, s.y);
    ui.stage.replaceChildren(
      h('div', { class: 'disc' }, cd.copy(innerWidth < 720 ? 300 : 520), cover(s)), whole,
      h('div', { class: 'facts' }, year, h('h2', {}, s.t), h('p', { class: 'by' }, s.a), h('p', { class: 'verdict' }, icon(r?.ok ? 'check' : 'cross'), said), pour,
        h('div', { class: 'act' }, nextButton(), hearButton()), elsewhere(s)));
    if (!calm.matches) {
      const from = performance.now(), start = s.y + (Math.random() < 0.5 ? -23 : 23);
      const spin = (t) => { const k = Math.min(1, (t - from) / 620), e = 1 - (1 - k) ** 3; year.textContent = Math.round(start + (s.y - start) * e); if (k < 1 && year.isConnected) requestAnimationFrame(spin); };
      requestAnimationFrame(spin);
    }
    scene.reveal(era, !!r?.ok);
    deck.fx(r?.ok ? 'lit' : 'miss');
    if (r?.ok) setTimeout(() => burst(ui.stage.querySelector('.disc'), 22, [ERAS[era].hex, ...INKS[era], '#ffffff']), 60);
    if (r?.solo) setTimeout(() => burst(year, 18), 350);
  }

  // ---- cover shoot

  const shot = { data: null, live: false, by: null };
  const brief = (s, text) => h('div', { class: 'brief' }, h('p', { class: 'kicker' }, text), h('h2', {}, s.t), h('p', { class: 'by' }, s.a));

  function paintShoot(fresh) {
    const s = song(), shared = view.mode === 'turns', b = view.bonus;
    const by = shared ? sides().find((p) => !b.sent.includes(p.id)) : view.players.find((p) => p.id === session.me);
    if (fresh) { Object.assign(shot, { data: null, live: false, by: null }); photos.clear(); ui.stage.className = 'stage shoot'; ui.stage.replaceChildren(); }
    if (!by) return;
    const sent = !shared && b.sent.includes(by.id);
    if (!fresh && shot.by === by.id && shot.sent === sent) { const w = ui.stage.querySelector('.waiting'); if (w) w.textContent = waitingText(); paintTrouble(); return; }
    shot.by = by.id; shot.sent = sent;
    drawShoot(s, by, shared, sent);
  }
  const waitingText = () => { const n = view.players.filter((p) => !p.bot && p.online && !view.bonus.sent.includes(p.id)).length; return n ? `Waiting for ${n} more ${n === 1 ? 'cover' : 'covers'}.` : 'All covers are in.'; };

  function drawShoot(s, by, shared, sent) {
    const video = h('video', { playsinline: true, muted: true, autoplay: true });
    const still = h('img', { alt: 'Your photo' });
    const frame = h('div', { class: 'frame' });
    const keys = h('div', { class: 'act' });
    const hint = h('p', { class: 'hint', role: 'status' });
    camera?.stop();
    camera = new Camera(video);
    const file = h('input', { type: 'file', accept: 'image/*', hidden: true });
    file.onchange = async () => {
      if (!file.files[0]) return;
      try { shot.data = await Camera.fromFile(file.files[0]); camera?.stop(); taken(); } catch { hint.textContent = 'That file isn’t a photo this browser can open.'; }
      file.value = '';
    };
    const choosePhoto = () => h('button', { class: 'btn', type: 'button', onclick: () => file.click() }, icon('photo'), 'Choose a photo');
    const empty = () => {
      frame.className = 'frame';
      frame.replaceChildren(icon('camera'));
      hint.textContent = 'Anything goes: a face, a shoe, the fridge.';
      keys.replaceChildren(Camera.supported ? h('button', { class: 'btn hot', type: 'button', onclick: open }, icon('camera'), 'Open the camera') : '', choosePhoto());
    };
    const open = async () => {
      hint.textContent = '';
      try { await camera.start(); live(); }
      catch (e) { hint.textContent = e.name === 'NotAllowedError' ? 'Camera access is blocked. Allow it in your browser, or choose a photo.' : 'No camera found. Choose a photo instead.'; }
    };
    const live = () => {
      frame.className = 'frame live';
      frame.replaceChildren(video);
      keys.replaceChildren(
        h('button', { class: 'shutter', type: 'button', 'aria-label': 'Take the photo', onclick: () => { shot.data = camera.snap(); camera.stop(); deck.fx('lock'); taken(); } }),
        h('button', { class: 'iconbtn', type: 'button', 'aria-label': 'Switch camera', onclick: () => camera.flip().catch(() => { hint.textContent = 'There’s only one camera here.'; camera.flip().catch(empty); }) }, icon('flip')));
    };
    const taken = () => {
      still.src = shot.data;
      frame.className = 'frame taken';
      frame.replaceChildren(still);
      hint.textContent = '';
      keys.replaceChildren(
        h('button', { class: 'btn hot', type: 'button', onclick: () => session.send({ t: 'photo', by: by.id, data: shot.data }) }, icon('check'), 'Use this cover'),
        h('button', { class: 'btn', type: 'button', onclick: () => { shot.data = null; if (Camera.supported) open(); else empty(); } }, icon('again'), 'Retake'));
    };
    if (sent) {
      still.src = shot.data ?? '';
      frame.className = 'frame taken';
      frame.replaceChildren(shot.data ? still : icon('check'));
      keys.replaceChildren(h('p', { class: 'waiting' }, waitingText()));
      if (isBoss()) keys.append(h('button', { class: 'btn', type: 'button', onclick: () => session.send({ t: 'hurry' }) }, icon('skip'), 'Vote now'));
    } else { shot.data = null; empty(); }
    ui.stage.replaceChildren(
      h('div', { class: 'viewfinder' }, frame, ui.clock),
      h('div', { class: 'facts' }, brief(s, shared ? `${by.name}, photograph an album cover for` : 'Photograph an album cover for'), hint, keys, file, ui.trouble,
        h('p', { class: 'fine' }, shared ? 'Photos stay on this device and are gone when the game ends.' : 'Only the people in this room see your photo. It isn’t stored anywhere.')));
    paintTrouble();
  }

  function paintVote() {
    const b = view.bonus, s = song(), shared = view.mode === 'turns';
    ui.stage.className = 'stage vote';
    ui.stage.replaceChildren(
      brief(s, shared ? 'Agree on the best cover, then tap it' : b.vote >= 0 ? 'Vote in. You can still change it' : 'Tap the best cover for'),
      h('div', { class: 'wall', style: { '--n': Math.min(4, Math.max(2, b.count)) } }, Array.from({ length: b.count }, (_, i) => {
        const own = !shared && i === b.own;
        return h('button', { class: 'sleeve', type: 'button', disabled: own, 'aria-pressed': String(b.vote === i), 'aria-label': own ? 'Your cover' : `Vote for cover ${i + 1}`, onclick: () => { deck.fx('pick'); session.send({ t: 'vote', index: i }); } },
          photos.has(i) ? h('img', { src: photos.get(i), alt: `Cover ${i + 1}` }) : h('span', { class: 'loading' }), own && h('small', {}, 'Yours'));
      })), ui.clock);
  }

  function paintAward() {
    const b = view.bonus, s = song(), era = decadeOf(s.y);
    const names = b.winners.map(nameOf), one = b.sides.length === 1, team = view.teams && view.mode === 'together' && one && nameOf(b.sides[0]);
    const order = b.by.map((id, i) => ({ id, i, votes: b.votes[i], won: b.winners.includes(id) }));
    ui.stage.className = 'stage award';
    tint(era);
    ui.stage.replaceChildren(
      h('div', { class: 'winners' }, order.filter((o) => o.won).map((o) => h('img', { src: photos.get(o.i) ?? '', alt: `${nameOf(o.id)}’s cover` }))), whole,
      h('div', { class: 'facts' },
        h('p', { class: 'kicker' }, `${s.t}, ${s.a}, ${s.y}`),
        h('h2', {}, one ? `${list(names)} ${names.length > 1 ? 'win' : 'wins'} the cover shoot` : names.length ? `${list(names)} tie` : b.count ? 'Nobody voted' : 'No covers this time'),
        h('p', { class: 'verdict' }, one ? `The song is now lit on ${team ? `${team}’s` : 'their'} line.` : names.length ? (view.teams ? 'Two sparks for each team.' : 'Two sparks each.') : 'The song goes back in the box.'),
        h('div', { class: 'rest' }, order.filter((o) => !o.won).map((o) => h('figure', {}, h('img', { src: photos.get(o.i) ?? '', alt: '' }), h('figcaption', {}, nameOf(o.id)), view.mode !== 'turns' && h('figcaption', {}, o.votes === 1 ? '1 vote' : `${o.votes} votes`)))), pour,
        h('div', { class: 'act' }, nextButton(), hearButton()), elsewhere(s)));
    scene.reveal(era, one);
    deck.fx(names.length ? 'lit' : 'miss');
    if (names.length) setTimeout(() => burst(ui.stage.querySelector('.winners'), 30), 100);
  }

  const onState = () => paintTrouble();
  deck.addEventListener('state', onState);

  const onKey = (e) => {
    if (e.target.matches('input, textarea') || document.querySelector('dialog[open]')) return;
    if (view.phase === 'play' && view.mine && !view.mine.locked && /^Arrow/.test(e.key)) {
      e.preventDefault();
      const n = meNow().line.length, step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
      let g = pick == null ? (step > 0 ? -1 : n + 1) : pick;
      do g += step; while (view.mine.dimmed.includes(g));
      if (g >= 0 && g <= n) choose(g);
    } else if (e.key === 'Enter' && !e.target.matches('button, a')) { if (view.phase === 'play') lockIn(); }
    else if (e.key === ' ' && !e.target.matches('button, a')) { e.preventDefault(); deck.toggle(); }
  };
  addEventListener('keydown', onKey);

  screen.close = () => { line.destroy(); camera?.stop(); deck.removeEventListener('state', onState); removeEventListener('keydown', onKey); };
  screen.photo = () => { if (view.phase === 'vote') paintVote(); else if (view.phase === 'award') paintAward(); };
  screen.update = (prev) => {
    const newSong = prev?.track !== view.track || prev?.phase !== view.phase;
    if (view.phase === 'play' && newSong) { pick = null; lastTick = 0; }
    if (pick != null && view.mine?.dimmed.includes(pick)) pick = null;
    if (['play', 'shoot', 'vote'].includes(view.phase)) scene.set('secret');
    paintStrip(); paintStage(); paintLine(newSong ? (view.phase === 'reveal' ? (meNow().result?.ok ? `s${view.track}` : 'missed') : null) : null); paintFoot();
  };
  screen.guess = (hit) => {
    const right = asked.filter((part) => hit[part]), wrong = asked.filter((part) => !hit[part] && !view.mine.named[part]);
    const name = { title: 'song', artist: 'artist' };
    miss = wrong.length === 2 ? 'Neither one is right. Try again.'
      : wrong.length ? `${right.length ? `Got the ${name[right[0]]}. ` : ''}That’s not the ${name[wrong[0]]}. Try again.` : '';
    if (right.length) { deck.fx('spark'); burst(purse, 16 * right.length); } else if (wrong.length) deck.fx('nope');
    for (const part of wrong) {
      const { input, box } = said[part];
      input.setAttribute('aria-invalid', 'true');
      box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake');
    }
    // Carry on typing where there is still a spark to earn.
    const next = wrong[0] ?? open().find((part) => !right.includes(part));
    if (next) { said[next].input.focus(); said[next].input.select(); }
    paintHeard();
  };
  screen.frame = (dt, levels) => {
    line.draw(dt);
    const now = performance.now();
    const total = (view.phase === 'shoot' ? SHOOT_SECONDS : view.phase === 'vote' ? VOTE_SECONDS : view.settings.seconds) * 1000;
    const left = deadline ? Math.max(0, deadline - now) : null;
    Object.assign(cd, { left: left == null ? null : left / total, busy: deck.state === 'loading', playing: deck.state === 'playing' || !listening(), idle: 0 });
    const text = left == null || !['play', 'shoot', 'vote'].includes(view.phase) ? '' : String(Math.ceil(left / 1000));
    if (ui.clock.textContent !== text) {
      ui.clock.textContent = text;
      ui.clock.classList.toggle('low', left != null && left < 6000);
      if (left > 0 && left < 5500 && text !== lastTick) { lastTick = text; deck.fx('tick'); }
    }
    if (view.phase === 'play' && left === 0 && pick != null && !view.mine.locked && leading() && !screen.sent) { screen.sent = view.track; lockIn(); }
    if (screen.sent && screen.sent !== view.track) screen.sent = null;
    const c = ui.stage.querySelector('.count');
    if (c) c.textContent = view.held ? '' : nextAt ? ` ${Math.max(0, Math.ceil((nextAt - now) / 1000))}` : '';
  };
  screen.update(null);
}

// ---------------------------------------------------------------- result

function over() {
  const solo = view.mode === 'solo', me = sideOf(session.me) ?? sides()[0];
  const names = view.winners.map(nameOf);
  const lit = me.line.length, record = solo && lit > store.best;
  if (record) store.best = lit;
  const won = solo ? record : view.winners.includes(me.id) || view.mode === 'turns';
  const star = solo ? me : sides().find((p) => p.id === view.winners[0]) ?? me;
  const ranked = [...sides()].sort((a, b) => b.line.length - a.line.length || b.sparks - a.sparks);
  const sips = !solo && view.settings.party && view.settings.sips;
  const crew = view.teams && view.winners.length === 1 ? list(star.members.map(nameOf)) : '';
  const box = h('section', { class: 'line', 'aria-label': `${star.name}’s line` });
  const host = isBoss();
  show('over', h('main', { class: 'over' }, h('div', { class: 'hero' }, cd.el), topbar(),
    h('section', { class: 'result' },
      h('h2', {}, solo ? `${lit} songs lit` : names.length > 1 ? `${list(names)} share the win` : `${names[0] ?? 'Nobody'} wins`),
      h('p', {}, solo ? (record ? 'That’s your longest line yet.' : `Your best is ${store.best}.`) : `${crew ? `${crew}: ` : ''}${star.line.length} songs, from ${byId.get(star.line[0])?.y} to ${byId.get(star.line.at(-1))?.y}.`),
      !solo && h('ol', { class: `ranks${sips ? ' with-sips' : ''}` }, ranked.map((p) => h('li', {}, h('span', { class: 'nm' }, ...(view.teams ? teamMark(p.k) : [p.name])), h('span', { class: 'pips' }, p.line.map((id) => h('i', { class: 'on', style: { '--c': ERAS[decadeOf(byId.get(id).y)].hex } }))), h('b', {}, p.line.length), sips && h('span', { class: 'drunk', role: 'img', 'aria-label': p.drunk === 1 ? '1 sip' : `${p.drunk} sips` }, icon('sip'), p.drunk)))),
      h('div', { class: 'act' },
        host ? h('button', { class: 'btn hot', type: 'button', onclick: () => { deck.unlock(); session.send({ t: 'again' }); if (view.mode !== 'together') session.send({ t: 'start' }); } }, icon('again'), solo ? 'Run again' : 'Play again') : h('p', { class: 'soon' }, 'Waiting for the host to start another.'),
        h('button', { class: 'btn', type: 'button', onclick: () => home() }, icon('home'), 'Back to the start'))),
    box), 'home', 0.6);
  const line = new Line(box, () => {});
  line.set({ songs: star.line.map((id) => byId.get(id)), ghost: null, pickable: false });
  screen.frame = (dt) => line.draw(dt);
  screen.close = () => line.destroy();
  screen.update = () => {};
  if (won) { deck.fx('lit'); setTimeout(() => burst(root.querySelector('.result h2'), 40), 150); }
}

// ---------------------------------------------------------------- messages

function route(v) {
  const want = v.phase === 'lobby' ? 'lobby' : v.phase === 'over' ? 'over' : 'game';
  if (screen?.name !== want) { if (want !== 'game') deck.stop(); ({ lobby, over, game })[want](); return false; }
  return true;
}

function receive(msg) {
  if (msg?.t === 'view') {
    const prev = view, v = msg.view, now = performance.now();
    view = v;
    deadline = v.left != null ? now + v.left : 0;
    nextAt = v.nextIn != null ? now + v.nextIn : 0;
    startAt = v.startIn != null ? now + v.startIn : 0;
    if (!session) return;
    if (['play', 'shoot'].includes(v.phase) && track !== v.track) {
      track = v.track;
      if (listening() && byId.has(track)) deck.play(byId.get(track)); else deck.stop();
    }
    if (v.phase === 'lobby' || v.phase === 'over') track = null;
    if (route(v)) screen.update?.(prev);
  } else if (msg?.t === 'guess') screen?.guess?.(msg);
  else if (msg?.t === 'photo') {
    if (Number.isInteger(msg.index) && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(msg.data)) { photos.set(msg.index, msg.data); if (['vote', 'award'].includes(view?.phase)) screen?.photo?.(); }
  } else if (msg?.t === 'retrying') toast('Connection dropped. Getting you back in…');
  else if (msg?.t === 'back') toast('You’re back.');
  else if (msg?.t === 'lost') home(ERRORS[msg.why] ?? ERRORS.gone);
}

function leave() {
  connect.n = (connect.n ?? 0) + 1;
  const s = session;
  session = null; view = null; track = null; pick = null;
  photos.clear();
  deck.stop();
  s?.leave();
}

// ---------------------------------------------------------------- confetti

const bits = [];
const SPARKLE = new Path2D(STAR);
function burst(el, n = 30, colours = CONFETTI) {
  if (!el || calm.matches) return;
  const r = el.getBoundingClientRect();
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.283, v = 70 + Math.random() * 330;
    bits.push({ x: r.left + r.width / 2, y: r.top + r.height / 2, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 110, life: 0.7 + Math.random(), age: 0, c: colours[i % colours.length], size: 0.12 + Math.random() * 0.34, turn: a, spin: (Math.random() - 0.5) * 12 });
  }
}
function drawSparks(dt) {
  const c = sparksCanvas, g = c.getContext('2d');
  if (!bits.length) { if (c.dataset.on) { g.clearRect(0, 0, c.width, c.height); c.dataset.on = ''; } return; }
  const d = Math.min(2, devicePixelRatio || 1);
  if (c.width !== Math.round(innerWidth * d) || c.height !== Math.round(innerHeight * d)) { c.width = Math.round(innerWidth * d); c.height = Math.round(innerHeight * d); }
  c.dataset.on = '1';
  g.setTransform(d, 0, 0, d, 0, 0);
  g.clearRect(0, 0, innerWidth, innerHeight);
  for (let i = bits.length - 1; i >= 0; i--) {
    const b = bits[i];
    b.age += dt;
    if (b.age > b.life) { bits.splice(i, 1); continue; }
    b.vy += 420 * dt; b.vx *= 1 - 1.4 * dt; b.vy *= 1 - 0.9 * dt;
    b.x += b.vx * dt; b.y += b.vy * dt;
    b.turn += b.spin * dt;
    const z = b.size * Math.min(1, (1 - b.age / b.life) * 2.5), q = Math.cos(b.turn) * z * d, w = Math.sin(b.turn) * z * d;
    g.setTransform(q, w, -w, q, b.x * d, b.y * d);
    g.fillStyle = b.c; g.fill(SPARKLE);
  }
}

// ---------------------------------------------------------------- go

// Where the light comes from: the disc, or whatever took its place on this screen.
function spot() {
  const lamp = cd.el.isConnected ? cd.el : root.querySelector('.disc, .viewfinder, .wall, .winners, .result');
  const r = lamp?.getBoundingClientRect();
  return r?.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2, size: Math.min(r.width, r.height) } : null;
}

let then = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - then) / 1000);
  then = now;
  const levels = deck.measure();
  if (screen?.frame && view) screen.frame(dt, levels);
  cd.draw(dt, levels);
  scene.draw(dt, levels, spot(), cd.turn);
  drawSparks(dt);
  requestAnimationFrame(frame);
}

addEventListener('scroll', () => document.body.classList.toggle('scrolled', scrollY > 40), { passive: true });

const dialog = document.getElementById('help');
dialog.addEventListener('click', (e) => { if (e.target === dialog || e.target.closest('[data-close]')) dialog.close(); });

try {
  songs = await (await fetch('data/songs.json')).json();
  byId = new Map(songs.map((s) => [s.id, s]));
  home();
} catch (e) {
  console.error(e);
  root.replaceChildren(h('main', { class: 'wait' }, h('p', {}, 'The song list didn’t load. Reload the page to try again.')));
}
requestAnimationFrame(frame);
setTimeout(() => cd.paint(), 30);   // after the first screen is up
