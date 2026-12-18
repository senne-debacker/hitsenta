// Turns tools/songs.txt into data/songs.json by finding each track's 30-second
// preview in the iTunes Search API. Re-runnable: finished tracks are kept.
//   node tools/build-songs.mjs            add anything missing
//   node tools/build-songs.mjs --refresh  look every track up again
import { readFile, writeFile } from 'node:fs/promises';
import { GENRES } from '../js/engine.js';
import { fold } from '../js/match.js';

const here = (p) => new URL(p, import.meta.url);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const refresh = process.argv.includes('--refresh');

const wanted = (await readFile(here('songs.txt'), 'utf8')).split('\n')
  .map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
  .map((l) => { const [t, a, y, tags = ''] = l.split('|').map((s) => s.trim()), [g, party] = tags.split(/\s+/); if (!GENRES.some(([k]) => k === g)) throw new Error(`Unknown genre "${g}": ${l}`); return { t, a, y: +y, g, ...(party === 'party' && { party: 1 }) }; });

let done = [];
try { done = JSON.parse(await readFile(here('../data/songs.json'), 'utf8')); } catch {}
const key = (s) => `${s.t}|${s.a}`;
const have = new Map(refresh ? [] : done.map((s) => [key(s), s]));

const OFF = /\b(live|a cappella|remix|mix|karaoke|re-?record\w*|taylor'?s version|acoustic|demo|instrumental|sped up|slowed|tribute|cover|made famous|originally|version|edit|unplugged|orchestra|dub|reprise|session|mono)\b/i;

// Tribute acts and karaoke labels often carry the real artist's name.
const NOT_THEM = /tribute|karaoke|cover band|made famous|in the style of|lullaby|piano version|ameritz|party tyme|8-?bit/i;

async function search(term, country = 'US') {
  for (let i = 0; i < 6; i++) {
    const r = await fetch(`https://itunes.apple.com/search?media=music&entity=song&limit=50&country=${country}&term=${encodeURIComponent(term)}`);
    if (r.ok) return (await r.json()).results;
    await sleep(20000 * (i + 1));
  }
  return [];
}

function pick(song, results) {
  const t = fold(song.t), a = fold(song.a);
  const scored = results.filter((r) => r.previewUrl && r.kind === 'song').map((r) => {
    const rt = fold(r.trackName), ra = fold(r.artistName);
    if (rt !== t || !(ra.includes(a) || a.includes(ra))) return null;
    if (NOT_THEM.test(r.artistName) || NOT_THEM.test(r.collectionName ?? '')) return null;
    let s = 0;
    const extra = r.trackName.replace(song.t, '');
    if (OFF.test(extra)) s -= /remaster|single version|album version|radio edit/i.test(extra) ? 2 : 50;
    if (OFF.test(r.collectionName || '')) s -= 8;
    if (ra === a) s += 3;
    s -= Math.min(20, Math.max(0, new Date(r.releaseDate).getUTCFullYear() - song.y)) * 0.3;
    return { r, s };
  }).filter(Boolean).sort((x, y) => y.s - x.s);
  return scored[0]?.s > -20 ? scored[0].r : null;
}

function retag(old, { y, g, party }) { Object.assign(old, { y, g }); if (party) old.party = 1; else delete old.party; }
for (const s of wanted) { const old = have.get(key(s)); if (old) retag(old, s); }
await save();

const missing = [];
for (const [n, song] of wanted.entries()) {
  const old = have.get(key(song));
  if (old) { retag(old, song); continue; }
  let hit = null, store = null;
  for (const [term, country] of [[`${song.a} ${song.t}`, 'US'], [song.t, 'US'], [`${song.a} ${song.t}`, 'GB'], [`${song.a} ${song.t}`, 'DE'], [song.t, 'GB'], [`${song.a} ${song.t}`, 'AU']]) {
    hit = pick(song, await search(term, country));
    if (hit) { store = country; break; }
    await sleep(2500);
  }
  if (hit) {
    have.set(key(song), { ...song, ...(store !== 'US' && { c: store }), id: hit.trackId, p: hit.previewUrl, art: hit.artworkUrl100, url: hit.trackViewUrl });
    console.log(`found  ${hit.trackName} / ${hit.artistName} / ${hit.collectionName} / ${hit.releaseDate.slice(0, 4)}`);
  } else { missing.push(key(song)); console.log('MISSING', key(song)); }
  if (n % 10 === 9) { await save(); console.log(`${n + 1}/${wanted.length}`); }
  await sleep(2500);
}
async function save() {
  const out = wanted.map((s) => have.get(key(s))).filter(Boolean);
  await writeFile(here('../data/songs.json'), '[\n' + out.map((s) => JSON.stringify(s)).join(',\n') + '\n]\n');
}
await save();
console.log(`Done. ${wanted.length - missing.length} ready, ${missing.length} missing.`);
