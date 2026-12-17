import { h, icon } from './dom.js';
import { Deck } from './audio.js';
import { Scene } from './scene.js';
import { Line } from './line.js';
import { Ring } from './ring.js';
import { Camera } from './camera.js';
import { wordmark } from './wordmark.js';
import { ERAS, UNLIT } from './palette.js';
import { AUTO_COST, DIM_COST, FUSES, MAX_PLAYERS, SHOOT_SECONDS, VOTE_SECONDS, cleanName, decadeOf } from './engine.js';
import { LocalSession } from './session.js';
import { HostSession, betterRoom, cleanCode, joinByCode, quickMatch } from './net.js';

const root = document.getElementById('app');
const deck = new Deck();
const scene = new Scene(document.getElementById('scene'));
const sparksCanvas = document.getElementById('sparks');
const calm = matchMedia('(prefers-reduced-motion: reduce)');

let songs = [], byId = new Map();
let session = null, view = null, screen = null;
let pick = null, deadline = 0, nextAt = 0, startAt = 0, track = null, lastTick = 0;
const photos = new Map();

const store = {
  get name() { return localStorage.getItem('tl-name') ?? ''; },
  set name(v) { localStorage.setItem('tl-name', v); },
  get best() { return Number(localStorage.getItem('tl-best') ?? 0); },
  set best(v) { localStorage.setItem('tl-best', String(v)); },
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

function show(name, node, horizon) {
  screen?.close?.();
  screen = { name };
  document.body.dataset.screen = name;
  root.replaceChildren(node);
  scrollTo(0, 0);
  if (horizon) scene.set('idle', horizon);
}

function toast(text) {
  const t = h('div', { class: 'toast', role: 'status' }, text);
  document.body.append(t);
  setTimeout(() => t.remove(), 4200);
}

const soundControl = () => {
  const b = h('button', { class: 'plain', type: 'button', 'aria-label': 'Mute' }, icon(deck.volume ? 'sound' : 'mute'));
  const r = h('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(deck.volume), 'aria-label': 'Volume' });
  const paint = () => { b.replaceChildren(icon(deck.volume ? 'sound' : 'mute')); b.setAttribute('aria-label', deck.volume ? 'Mute' : 'Unmute'); r.value = String(deck.volume); r.style.setProperty('--v', `${deck.volume * 100}%`); };
  let before = deck.volume || 0.8;
  b.onclick = () => { if (deck.volume) { before = deck.volume; deck.setVolume(0); } else deck.setVolume(before); paint(); };
  r.oninput = () => { deck.setVolume(Number(r.value)); paint(); };
  paint();
  return h('div', { class: 'sound' }, b, r);
};

function home(message) {
  leave();
  const invited = cleanCode(new URLSearchParams(location.search).get('room'));
  const name = h('input', { id: 'name', maxlength: '16', autocomplete: 'nickname', placeholder: 'Your name', value: store.name, spellcheck: 'false' });
  const note = h('p', { class: 'note', role: 'alert' }, message ?? '');
  const go = (fn) => async (e) => {
    e?.preventDefault();
    deck.unlock();
    if (!name.value.trim()) { note.textContent = 'Type a name first, so the others know who you are.'; name.focus(); return; }
    store.name = cleanName(name.value);
    note.textContent = '';
    fn();
  };
  const code = h('input', { class: 'code-in', maxlength: '4', placeholder: 'Code', 'aria-label': 'Room code', autocapitalize: 'characters', autocomplete: 'off', spellcheck: 'false', value: invited });
  code.oninput = () => { code.value = cleanCode(code.value); };
  const join = go(() => { if (code.value.length < 4) { note.textContent = 'Room codes are four characters long.'; code.focus(); return; } joinRoom(code.value); });

  const small = innerWidth < 720;
  const main = h('main', { class: `home${invited ? ' invited' : ''}` },
    h('header', { class: 'corner' }, h('button', { class: 'plain text', type: 'button', onclick: help }, 'How to play'), soundControl()),
    h('h1', {}, wordmark(small ? ['TRACK', 'LIGHT'] : ['TRACKLIGHT'])),
    h('p', { class: 'tag' }, 'Hear a song. Find its place in time.'),
    h('div', { class: 'launch' },
      h('div', { class: 'who' }, h('label', { for: 'name' }, 'Playing as'), name),
      invited && h('form', { class: 'joining', onsubmit: join },
        h('p', {}, 'You’re invited to room ', h('b', {}, invited)),
        h('button', { class: 'btn hot', type: 'submit' }, 'Join the room')),
      h('div', { class: 'modes' },
        h('button', { class: `btn${invited ? '' : ' hot'}`, type: 'button', onclick: go(online) }, h('b', {}, 'Quick match'), h('span', {}, 'Play whoever’s online')),
        h('button', { class: 'btn', type: 'button', onclick: go(() => hostRoom(false)) }, h('b', {}, 'Play with friends'), h('span', {}, 'Make a room, send the link')),
        h('button', { class: 'btn', type: 'button', onclick: go(() => hostRoom(true)) }, h('b', {}, 'Party mode'), h('span', {}, 'Floor-fillers and photo rounds'))),
      h('div', { class: 'more' },
        h('button', { class: 'plain text', type: 'button', onclick: go(solo) }, 'Solo run', store.best ? h('small', {}, `best ${store.best}`) : null),
        h('button', { class: 'plain text', type: 'button', onclick: go(passSetup) }, 'Share one device'),
        !invited && h('form', { class: 'codebox', onsubmit: join }, code, h('button', { class: 'plain text', type: 'submit' }, 'Join room'))),
      note));
  show('home', main, small ? 0.5 : 0.47);
}

function help() {
  const d = document.getElementById('help');
  d.showModal();
}

function busy(text) {
  show('busy', h('main', { class: 'wait' }, h('div', { class: 'loader', 'aria-hidden': 'true' }, ERAS.map((e, i) => h('i', { style: { '--c': e.hex, '--i': i } }))), h('p', { role: 'status' }, text), h('button', { class: 'plain text', type: 'button', onclick: () => home() }, 'Cancel')), 0.5);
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
const hostRoom = (party) => connect('Opening your room…', (on) => new HostSession({ songs, name: store.name, settings: { party, ...(party && { goal: 10, seconds: 45 }) } }).open(on));
const joinRoom = (code) => connect(`Joining room ${code}…`, (on) => joinByCode(code, store.name).open(on));

function local(mode, names, settings) {
  connect.n = (connect.n ?? 0) + 1;
  session = new LocalSession({ songs, mode, names, settings });
  session.open(receive);
  session.send({ t: 'start' });
}
const solo = () => local('solo', [store.name], {});

function passSetup() {
  const settings = { goal: 7, seconds: 0, party: false, decades: ERAS.map((_, i) => i) };
  const list = h('ol', { class: 'names' });
  const field = (value = '') => {
    const row = h('li', {}, h('input', { maxlength: '16', placeholder: `Player ${list.children.length + 1}`, value, 'aria-label': 'Player name' }),
      h('button', { class: 'plain', type: 'button', 'aria-label': 'Remove player', onclick: () => { if (list.children.length > 2) row.remove(); } }, icon('cross')));
    list.append(row);
    return row;
  };
  field(store.name); field();
  const panel = h('div', { class: 'settings' });
  const paint = () => panel.replaceChildren(...settingRows(settings, true, (patch) => { Object.assign(settings, patch); paint(); }, 'turns'));
  paint();
  show('setup', h('main', { class: 'lobby' },
    topbar(),
    h('section', { class: 'lobby-a' }, h('h2', {}, 'Who’s playing?'), list,
      h('button', { class: 'plain text', type: 'button', onclick: () => { if (list.children.length < MAX_PLAYERS) field().querySelector('input').focus(); } }, 'Add a player')),
    h('section', { class: 'lobby-b' }, panel,
      h('button', { class: 'btn hot wide', type: 'button', onclick: () => {
        deck.unlock();
        local('turns', [...list.querySelectorAll('input')].map((i, n) => i.value.trim() || `Player ${n + 1}`), settings);
      } }, 'Start playing'))), 0.62);
}

const topbar = (...extra) => h('header', { class: 'bar' },
  h('button', { class: 'plain text leave', type: 'button', onclick: () => home() }, icon('exit'), h('span', {}, 'Leave')), ...extra, soundControl());

// ---------------------------------------------------------------- settings and lobby

function settingRows(s, editable, change, mode) {
  const choice = (label, key, options, hint) => h('fieldset', { disabled: !editable }, h('legend', {}, label),
    h('div', { class: 'seg' }, options.map(([v, text]) => h('button', { type: 'button', 'aria-pressed': String(s[key] === v), onclick: () => change({ [key]: v }) }, text))),
    hint && h('p', {}, hint));
  return [
    !view?.isPublic && choice('Game', 'party', [[false, 'Classic'], [true, 'Party']],
      s.party ? `Party songs only, plus a cover shoot every ${mode === 'turns' ? 'two laps' : 'third round'}: everyone photographs an album cover for the song, and the best one wins it.` : null),
    choice('Songs to win', 'goal', [[5, '5'], [7, '7'], [10, '10'], [15, '15']]),
    choice('Time per song', 'seconds', [...(mode === 'turns' ? [[0, 'No limit']] : []), [20, '20s'], [30, '30s'], [45, '45s'], [60, '60s']]),
    mode !== 'turns' && choice('Music plays on', 'sound', [['all', 'Every device'], ['host', 'Host only']]),
    h('fieldset', { disabled: !editable }, h('legend', {}, 'Decades'),
      h('div', { class: 'eras' }, ERAS.map((e, i) => {
        const on = s.decades.includes(i);
        return h('button', { type: 'button', style: { '--c': e.hex }, 'aria-pressed': String(on), onclick: () => {
          const next = on ? s.decades.filter((d) => d !== i) : [...s.decades, i].sort((a, b) => a - b);
          if (next.length < 2) toast('Keep at least two decades on.'); else change({ decades: next });
        } }, e.label);
      }))),
  ].filter(Boolean);
}

function lobby() {
  const title = h('div', { class: 'room-title' });
  const people = h('ul', { class: 'people' });
  const panel = h('div', { class: 'settings' });
  const actions = h('div', { class: 'lobby-go' });
  show('lobby', h('main', { class: 'lobby' }, topbar(),
    h('section', { class: 'lobby-a' }, title, people),
    h('section', { class: 'lobby-b' }, panel, actions)), 0.62);

  const link = () => `${location.origin}${location.pathname}?room=${view.code}`;
  const share = async () => {
    const data = { title: 'Tracklight', text: `Join my Tracklight room: ${view.code}`, url: link() };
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
    people.replaceChildren(...view.players.map((p) => h('li', { class: p.online ? '' : 'away' },
      h('span', { class: 'nm' }, p.name), p.bot && icon('robot'),
      h('small', {}, [p.id === view.host && 'host', p.id === session?.me && 'you'].filter(Boolean).join(', ')),
      host && p.id !== session.me && h('button', { class: 'plain', type: 'button', 'aria-label': `Remove ${p.name}`, onclick: () => session.send({ t: 'kick', id: p.id }) }, icon('cross')))),
    host && n < MAX_PLAYERS ? h('li', { class: 'add' }, h('button', { class: 'plain text', type: 'button', onclick: () => session.send({ t: 'bot' }) }, 'Add a robot')) : '');
    panel.replaceChildren(...settingRows(view.settings, host, (settings) => session.send({ t: 'settings', settings }), 'together'));
    const humans = view.players.filter((p) => !p.bot).length;
    actions.replaceChildren(...(host
      ? [h('button', { class: 'btn hot wide', type: 'button', disabled: n < 2, onclick: () => session.send({ t: 'start' }) }, 'Start the game'),
        h('p', {}, n < 2 ? 'You need at least two players. Robots count.' : view.settings.party && humans < 3 ? 'Cover shoots are best with three or more people, so there’s a vote to win.' : '')]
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
const meNow = () => view.players.find((p) => p.id === view.you);
const isBoss = () => view.mode !== 'together' || view.host === session?.me;
const listening = () => view.settings.sound === 'all' || view.mode !== 'together' || view.host === session?.me;

function game() {
  const ui = {
    round: h('p', { class: 'round' }),
    strip: h('ul', { class: 'strip' }),
    stage: h('section', { class: 'stage', 'aria-live': 'polite' }),
    ringBox: h('div', { class: 'ring' }),
    canvas: h('canvas', { 'aria-hidden': 'true' }),
    play: h('button', { class: 'playbtn', type: 'button', onclick: () => deck.toggle() }),
    clock: h('p', { class: 'clock' }),
    trouble: h('div', { class: 'trouble' }),
    line: h('section', { class: 'line', 'aria-label': 'Your line' }),
    foot: h('footer', { class: 'controls' }),
  };
  ui.ringBox.append(ui.canvas, ui.play);
  show('game', h('main', { class: 'game' }, topbar(ui.round), ui.strip, ui.stage, ui.line, ui.foot), innerWidth < 720 ? 0.66 : 0.5);
  const line = new Line(ui.line, choose);
  const ring = new Ring(ui.canvas);

  const guess = h('input', { placeholder: 'Name the title or artist', maxlength: '80', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'Name the title or artist', enterkeyhint: 'send' });
  const guessForm = h('form', { class: 'guess', onsubmit: (e) => { e.preventDefault(); if (guess.value.trim()) session.send({ t: 'guess', text: guess.value }); } },
    guess, h('button', { class: 'plain text', type: 'submit' }, 'Guess'));
  const heard = h('p', { class: 'heard', role: 'status' });
  const dim = h('button', { class: 'power', type: 'button', onclick: () => session.send({ t: 'dim' }) }, 'Rule out half', h('span', { class: 'cost' }, icon('spark'), DIM_COST));
  const auto = h('button', { class: 'power', type: 'button', onclick: () => session.send({ t: 'auto' }) }, 'Place it for me', h('span', { class: 'cost' }, icon('spark'), AUTO_COST));
  const purse = h('p', { class: 'purse' });
  const lockBtn = h('button', { class: 'btn hot lock', type: 'button', onclick: lockIn }, 'Lock it in');
  let camera = null, key = '';

  function choose(g) { if (view.phase !== 'play' || view.mine?.locked || view.mine?.waiting) return; pick = g; deck.fx('pick'); paintLine('ghost'); paintFoot(); }
  function lockIn() { if (pick == null || view.phase !== 'play' || view.mine.locked) return; deck.fx('lock'); session.send({ t: 'lock', gap: pick }); }

  function paintLine(focus) {
    const me = meNow(), lit = me.line.map((id) => byId.get(id)).filter(Boolean);
    const hidden = ['shoot', 'vote', 'award'].includes(view.phase);
    ui.line.hidden = hidden;
    if (hidden) return;
    const r = view.phase === 'reveal' ? me.result : null, locked = view.mine?.locked;
    line.set({
      songs: lit,
      ghost: view.phase === 'play' && !view.mine.waiting ? (locked ? view.mine.gap : pick) : null,
      pickable: view.phase === 'play' && !locked && !view.mine.waiting,
      dimmed: view.phase === 'play' ? view.mine.dimmed : [],
      missed: r && !r.ok ? { gap: r.right, song: song() } : null,
      fresh: r?.ok ? view.track : null,
      focus,
    });
  }

  function paintStrip() {
    const solo = view.mode === 'solo';
    ui.strip.classList.toggle('solo', solo);
    ui.round.textContent = view.mode === 'turns' && view.phase !== 'shoot' && view.phase !== 'vote' && view.phase !== 'award'
      ? `${view.players.find((p) => p.id === view.turn)?.name}’s turn`
      : ['shoot', 'vote', 'award'].includes(view.phase) ? 'Cover shoot' : `Round ${view.round}`;
    if (solo) {
      const p = view.players[0];
      ui.strip.replaceChildren(h('li', {}, h('span', { class: 'fuses', role: 'img', 'aria-label': `${p.fuses} fuses left` }, Array.from({ length: FUSES }, (_, i) => h('i', { class: i < p.fuses ? 'ok' : 'blown' }, icon('fuse')))),
        h('span', { class: 'nm' }, `${p.line.length} lit`), store.best ? h('small', {}, `best ${store.best}`) : null));
      return;
    }
    const sent = view.phase === 'shoot' ? view.bonus.sent : view.phase === 'vote' ? view.bonus.voted : null;
    ui.strip.replaceChildren(...view.players.map((p) => {
      const done = sent ? sent.includes(p.id) : p.locked;
      const st = view.phase === 'reveal' && p.result ? (p.result.ok ? 'hit' : 'out') : done ? 'done' : '';
      const turn = view.turn === p.id && (view.phase === 'play' || view.phase === 'reveal');
      return h('li', { class: [st, !p.online && 'away', p.id === view.you && 'me', turn && 'turn'].filter(Boolean).join(' ') },
        h('span', { class: 'nm' }, p.name),
        h('span', { class: 'state', 'aria-label': { hit: 'got it', out: 'missed', done: 'ready' }[st] ?? null }, st === 'hit' || st === 'done' ? icon('check') : st === 'out' ? icon('cross') : null),
        h('span', { class: 'pips', role: 'img', 'aria-label': `${p.line.length} of ${view.settings.goal}` }, Array.from({ length: view.settings.goal }, (_, i) => {
          const s = byId.get(p.line[i]);
          return h('i', s ? { class: 'on', style: { '--c': ERAS[decadeOf(s.y)].hex } } : {});
        })),
        h('span', { class: 'sp' }, icon('spark'), p.sparks));
    }));
  }

  function paintFoot() {
    const me = meNow(), m = view.mine, playing = view.phase === 'play' && !m?.waiting;
    ui.foot.hidden = !playing;
    if (!playing) return;
    const both = m.named.title && m.named.artist;
    guessForm.hidden = both;
    purse.replaceChildren(icon('spark'), h('b', {}, me.sparks), me.sparks === 1 ? ' spark' : ' sparks');
    dim.disabled = m.locked || m.dimmed.length > 0 || me.sparks < DIM_COST || me.line.length < 2;
    auto.disabled = m.locked || me.sparks < AUTO_COST;
    const left = view.players.filter((p) => p.online && !p.waiting && !p.locked).length;
    lockBtn.disabled = m.locked || pick == null;
    lockBtn.textContent = m.locked ? (left ? `Locked. Waiting for ${left} more` : 'Locked') : pick == null ? 'Tap a gap on your line' : 'Lock it in';
    const got = [m.named.title && 'title', m.named.artist && 'artist'].filter(Boolean);
    if (both) heard.textContent = 'You named the title and the artist.';
    else if (got.length) heard.textContent = `You got the ${got[0]}. The ${got[0] === 'title' ? 'artist' : 'title'} is worth another spark.`;
    else if (!heard.dataset.miss) heard.textContent = 'Each one you get right earns a spark.';
    if (!ui.foot.children.length) ui.foot.append(h('div', { class: 'naming' }, guessForm, heard), h('div', { class: 'powers' }, purse, dim, auto), lockBtn);
  }

  function paintStage() {
    const s = song(), k = `${view.phase}:${view.round}:${view.track}`;
    if (view.phase === 'shoot') return paintShoot(k !== key && (key = k));
    if (k !== key) { camera?.stop(); camera = null; }
    if (view.phase === 'vote') { key = k; return paintVote(); }
    if (view.phase === 'award') { if (k !== key) { key = k; paintAward(); } return undefined; }
    if (k === key) return paintTrouble();
    key = k;
    if (view.phase === 'play') {
      guess.value = ''; heard.dataset.miss = '';
      ui.stage.className = 'stage listening';
      ui.stage.replaceChildren(ui.ringBox, ui.clock, ui.trouble);
      paintTrouble();
    } else paintReveal(s);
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
      deck.state === 'failed' && isBoss() && h('button', { class: 'btn slim', type: 'button', onclick: () => session.send({ t: 'skip' }) }, 'Skip it'),
    ].filter(Boolean));
  }

  const nextLabel = () => {
    if (view.last) return 'See the result';
    if (view.mode === 'turns' && view.phase === 'reveal') {
      const i = view.players.findIndex((p) => p.id === view.turn);
      return `Pass to ${view.players[(i + 1) % view.players.length].name}`;
    }
    return 'Next song';
  };
  const nextButton = () => (isBoss()
    ? h('button', { class: 'btn hot', type: 'button', onclick: () => session.send({ t: 'next' }) }, nextLabel(), h('span', { class: 'count' }))
    : h('p', { class: 'soon' }, view.last ? 'Final result' : 'Next song', h('span', { class: 'count' })));

  const cover = (s) => h('img', { class: 'art', alt: '', src: s.art.replace('100x100', '400x400'), width: 200, height: 200 });

  function paintReveal(s) {
    const r = meNow()?.result, era = decadeOf(s.y);
    const where = !r ? null : r.before == null ? `It goes before ${r.after}.` : r.after == null ? `It goes after ${r.before}.` : r.before === r.after ? `It goes with ${r.before}.` : `It goes between ${r.before} and ${r.after}.`;
    const said = !r ? 'You’re in from the next song.'
      : r.ok ? (r.solo ? 'Only you got it. That’s a bonus spark.' : 'Right place. It’s on your line.')
        : r.gap == null ? `Out of time. ${where}` : `Wrong place. ${where}`;
    ui.stage.className = `stage reveal ${r?.ok ? 'ok' : 'no'}`;
    ui.stage.style.setProperty('--c', ERAS[era].hex);
    const year = h('p', { class: 'bigyear' }, s.y);
    ui.stage.replaceChildren(
      h('div', { class: 'disc' }, cover(s)),
      h('div', { class: 'facts' }, year, h('h2', {}, s.t), h('p', { class: 'by' }, s.a), h('p', { class: 'verdict' }, icon(r?.ok ? 'check' : 'cross'), said),
        h('div', { class: 'act' }, nextButton(), h('a', { class: 'plain text', href: s.url, target: '_blank', rel: 'noopener' }, 'Hear it on Apple Music'))));
    if (!calm.matches) {
      const from = performance.now(), start = s.y + (Math.random() < 0.5 ? -23 : 23);
      const spin = (t) => { const k = Math.min(1, (t - from) / 620), e = 1 - (1 - k) ** 3; year.textContent = Math.round(start + (s.y - start) * e); if (k < 1 && year.isConnected) requestAnimationFrame(spin); };
      requestAnimationFrame(spin);
    }
    scene.reveal(era, !!r?.ok);
    deck.fx(r?.ok ? 'lit' : 'miss');
    if (r?.ok) setTimeout(() => burst(ui.stage.querySelector('.disc'), 46, ERAS[era].hex), 60);
    if (r?.solo) setTimeout(() => burst(year, 40), 350);
  }

  // ---- cover shoot

  const shot = { data: null, live: false, by: null };
  const brief = (s, text) => h('div', { class: 'brief' }, h('p', { class: 'kicker' }, text), h('h2', {}, s.t), h('p', { class: 'by' }, s.a));

  function paintShoot(fresh) {
    const s = song(), shared = view.mode === 'turns', b = view.bonus;
    const people = view.players.filter((p) => !p.bot);
    const by = shared ? people.find((p) => !b.sent.includes(p.id)) : view.players.find((p) => p.id === session.me);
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
    const choosePhoto = () => h('button', { class: 'plain text', type: 'button', onclick: () => file.click() }, 'Choose a photo');
    const empty = () => {
      frame.className = 'frame';
      frame.replaceChildren(icon('camera'));
      hint.textContent = 'Anything goes: a face, a shoe, the fridge.';
      keys.replaceChildren(Camera.supported ? h('button', { class: 'btn hot', type: 'button', onclick: open }, 'Open the camera') : '', choosePhoto());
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
        h('button', { class: 'plain', type: 'button', 'aria-label': 'Switch camera', onclick: () => camera.flip().catch(() => { hint.textContent = 'There’s only one camera here.'; camera.flip().catch(empty); }) }, icon('flip')));
    };
    const taken = () => {
      still.src = shot.data;
      frame.className = 'frame taken';
      frame.replaceChildren(still);
      hint.textContent = '';
      keys.replaceChildren(
        h('button', { class: 'btn hot', type: 'button', onclick: () => session.send({ t: 'photo', by: by.id, data: shot.data }) }, 'Use this cover'),
        h('button', { class: 'plain text', type: 'button', onclick: () => { shot.data = null; if (Camera.supported) open(); else empty(); } }, 'Retake'));
    };
    if (sent) {
      still.src = shot.data ?? '';
      frame.className = 'frame taken';
      frame.replaceChildren(shot.data ? still : icon('check'));
      keys.replaceChildren(h('p', { class: 'waiting' }, waitingText()));
      if (isBoss()) keys.append(h('button', { class: 'plain text', type: 'button', onclick: () => session.send({ t: 'hurry' }) }, 'Vote now'));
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
    const name = (id) => view.players.find((p) => p.id === id)?.name ?? 'Someone';
    const names = b.winners.map(name), one = names.length === 1;
    const order = b.by.map((id, i) => ({ id, i, votes: b.votes[i], won: b.winners.includes(id) }));
    const list = new Intl.ListFormat('en').format(names);
    ui.stage.className = 'stage award';
    ui.stage.style.setProperty('--c', ERAS[era].hex);
    ui.stage.replaceChildren(
      h('div', { class: 'winners' }, order.filter((o) => o.won).map((o) => h('img', { src: photos.get(o.i) ?? '', alt: `${name(o.id)}’s cover` }))),
      h('div', { class: 'facts' },
        h('p', { class: 'kicker' }, `${s.t}, ${s.a}, ${s.y}`),
        h('h2', {}, one ? `${names[0]} wins the cover shoot` : names.length ? `${list} tie` : b.count ? 'Nobody voted' : 'No covers this time'),
        h('p', { class: 'verdict' }, one ? 'The song is now lit on their line.' : names.length ? 'Two sparks each.' : 'The song goes back in the box.'),
        h('div', { class: 'rest' }, order.filter((o) => !o.won).map((o) => h('figure', {}, h('img', { src: photos.get(o.i) ?? '', alt: '' }), h('figcaption', {}, name(o.id)), view.mode !== 'turns' && h('figcaption', {}, o.votes === 1 ? '1 vote' : `${o.votes} votes`)))),
        h('div', { class: 'act' }, nextButton())));
    scene.reveal(era, one);
    deck.fx(names.length ? 'lit' : 'miss');
    if (names.length) setTimeout(() => burst(ui.stage.querySelector('.winners'), 70), 100);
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
    const n = (hit.title ? 1 : 0) + (hit.artist ? 1 : 0);
    heard.dataset.miss = n ? '' : '1';
    if (n) { guess.value = ''; deck.fx('spark'); burst(purse, 16 * n); paintFoot(); }
    else { heard.textContent = 'Not it. Try again.'; deck.fx('nope'); guessForm.classList.remove('shake'); void guessForm.offsetWidth; guessForm.classList.add('shake'); guess.select(); }
  };
  screen.frame = (dt, levels) => {
    line.draw(dt);
    const now = performance.now();
    const total = (view.phase === 'shoot' ? SHOOT_SECONDS : view.phase === 'vote' ? VOTE_SECONDS : view.settings.seconds) * 1000;
    const left = deadline ? Math.max(0, deadline - now) : null;
    if (view.phase === 'play') ring.draw(dt, levels, left == null ? 1 : left / total, UNLIT, deck.state === 'loading');
    const text = left == null || !['play', 'shoot', 'vote'].includes(view.phase) ? '' : String(Math.ceil(left / 1000));
    if (ui.clock.textContent !== text) {
      ui.clock.textContent = text;
      ui.clock.classList.toggle('low', left != null && left < 6000);
      if (left > 0 && left < 5500 && text !== lastTick) { lastTick = text; deck.fx('tick'); }
    }
    if (view.phase === 'play' && left === 0 && pick != null && !view.mine.locked && !screen.sent) { screen.sent = view.track; lockIn(); }
    if (screen.sent && screen.sent !== view.track) screen.sent = null;
    const c = ui.stage.querySelector('.count');
    if (c) c.textContent = nextAt ? ` ${Math.max(0, Math.ceil((nextAt - now) / 1000))}` : '';
  };
  screen.update(null);
}

// ---------------------------------------------------------------- result

function over() {
  const solo = view.mode === 'solo', me = view.players.find((p) => p.id === session.me) ?? view.players[0];
  const names = view.winners.map((id) => view.players.find((p) => p.id === id)?.name).filter(Boolean);
  const lit = me.line.length, record = solo && lit > store.best;
  if (record) store.best = lit;
  const won = solo ? record : view.winners.includes(session.me) || view.mode === 'turns';
  const star = solo ? me : view.players.find((p) => p.id === view.winners[0]) ?? me;
  const ranked = [...view.players].sort((a, b) => b.line.length - a.line.length || b.sparks - a.sparks);
  const box = h('section', { class: 'line', 'aria-label': `${star.name}’s line` });
  const host = isBoss();
  show('over', h('main', { class: 'over' }, topbar(),
    h('section', { class: 'result' },
      h('h2', {}, solo ? `${lit} songs lit` : names.length > 1 ? `${new Intl.ListFormat('en').format(names)} share the win` : `${names[0] ?? 'Nobody'} wins`),
      h('p', {}, solo ? (record ? 'That’s your longest line yet.' : `Your best is ${store.best}.`) : `${star.line.length} songs, from ${byId.get(star.line[0])?.y} to ${byId.get(star.line.at(-1))?.y}.`),
      !solo && h('ol', { class: 'ranks' }, ranked.map((p) => h('li', {}, h('span', { class: 'nm' }, p.name), h('span', { class: 'pips' }, p.line.map((id) => h('i', { class: 'on', style: { '--c': ERAS[decadeOf(byId.get(id).y)].hex } }))), h('b', {}, p.line.length)))),
      h('div', { class: 'act' },
        host ? h('button', { class: 'btn hot', type: 'button', onclick: () => { deck.unlock(); session.send({ t: 'again' }); if (view.mode !== 'together') session.send({ t: 'start' }); } }, solo ? 'Run again' : 'Play again') : h('p', { class: 'soon' }, 'Waiting for the host to start another.'),
        h('button', { class: 'plain text', type: 'button', onclick: () => home() }, 'Back to the start'))),
    box), innerWidth < 720 ? 0.6 : 0.5);
  scene.set('idle');
  const line = new Line(box, () => {});
  line.set({ songs: star.line.map((id) => byId.get(id)), ghost: null, pickable: false });
  screen.frame = (dt) => line.draw(dt);
  screen.close = () => line.destroy();
  screen.update = () => {};
  if (won) { deck.fx('lit'); setTimeout(() => burst(root.querySelector('.result h2'), 90), 150); }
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

// ---------------------------------------------------------------- gold sparks

const bits = [];
function burst(el, n = 30, colour = '#ffc857') {
  if (!el || calm.matches) return;
  const r = el.getBoundingClientRect();
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.283, v = 70 + Math.random() * 330;
    bits.push({ x: r.left + r.width / 2, y: r.top + r.height / 2, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 110, life: 0.6 + Math.random() * 0.9, age: 0, c: Math.random() < 0.3 ? '#fff' : colour });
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
  g.globalCompositeOperation = 'lighter';
  g.lineCap = 'round';
  for (let i = bits.length - 1; i >= 0; i--) {
    const b = bits[i];
    b.age += dt;
    if (b.age > b.life) { bits.splice(i, 1); continue; }
    b.vy += 420 * dt; b.vx *= 1 - 1.4 * dt; b.vy *= 1 - 0.9 * dt;
    b.x += b.vx * dt; b.y += b.vy * dt;
    g.globalAlpha = (1 - b.age / b.life) ** 1.5;
    g.strokeStyle = b.c; g.lineWidth = 2.2;
    g.beginPath(); g.moveTo(b.x, b.y); g.lineTo(b.x - b.vx * 0.03, b.y - b.vy * 0.03); g.stroke();
  }
  g.globalAlpha = 1;
}

// ---------------------------------------------------------------- go

let then = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - then) / 1000);
  then = now;
  const levels = deck.measure();
  scene.draw(dt, levels);
  if (screen?.frame && view) screen.frame(dt, levels);
  drawSparks(dt);
  requestAnimationFrame(frame);
}

addEventListener('scroll', () => document.body.classList.toggle('scrolled', scrollY > 40), { passive: true });

let wide = innerWidth >= 720;
addEventListener('resize', () => { const w = innerWidth >= 720; if (w !== wide) { wide = w; if (screen?.name === 'home') home(); } });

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
