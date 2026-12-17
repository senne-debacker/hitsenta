// Adds a YouTube video to songs in data/songs.json, so the whole song can be
// played after the reveal. Video ids come from Wikidata, and each one is checked
// with YouTube: it must still exist, allow embedding, and name the song.
//   node tools/find-videos.mjs            look up songs without a video
//   node tools/find-videos.mjs --refresh  check every song again
import { readFile, writeFile } from 'node:fs/promises';
import { fold } from '../js/match.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const file = new URL('../data/songs.json', import.meta.url);
const songs = JSON.parse(await readFile(file, 'utf8'));
const refresh = process.argv.includes('--refresh');
const todo = songs.filter((s) => refresh || !s.yt);

const esc = (s) => `"${s.replace(/["\\]/g, '\\$&')}"@en`;
const names = (t) => [...new Set([t, t.replace(/\s*\(.*?\)\s*/g, ' ').trim(), t.replace(/[()]/g, '')].filter(Boolean))];
const found = new Map();
const tally = { candidates: 0, gone: 0, title: 0, failedBatches: 0, failedChecks: 0 };

for (let i = 0; i < todo.length; i += 15) {
  let ok = false;
  const labels = todo.slice(i, i + 15).flatMap((s) => names(s.t)).map(esc).join(' ');
  const query = `SELECT DISTINCT ?title ?who ?yt WHERE {
    VALUES ?title { ${labels} } ?song rdfs:label ?title; wdt:P175 ?p; wdt:P1651 ?yt.
    ?p rdfs:label ?who. FILTER(LANG(?who) = "en") }`;
  for (let n = 0; n < 4; n++) {
    const r = await fetch('https://query.wikidata.org/sparql', {
      method: 'POST',
      headers: { Accept: 'application/sparql-results+json', 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'song-video-finder/1.0' },
      body: new URLSearchParams({ query }),
    }).catch(() => null);
    if (r?.ok) {
      for (const b of (await r.json()).results.bindings) {
        const k = fold(b.title.value);
        found.set(k, [...(found.get(k) ?? []), { who: fold(b.who.value), id: b.yt.value }]);
      }
      ok = true;
      break;
    }
    await sleep(5000 * (n + 1));
  }
  if (!ok) tally.failedBatches++;
  await sleep(1000);
}

/** Like fold(), but keeps the whole title: "ABBA - Dancing Queen" has the song after the dash. */
const plain = (t) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/&/g, ' and ').replace(/['’`.]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/^the /, '');

/** Official uploads only: no concerts, covers, karaoke or lyric re-uploads. */
const OFF = /\b(live|karaoke|cover|remix|reaction|tutorial|instrumental|teaser|trailer|behind the scenes|making of|acoustic|unplugged|sped up|slowed|taylor'?s version|performance|slow version|preview|snippet)\b/i;

async function usable(song, id) {
  if (!/^[\w-]{11}$/.test(id)) return false;
  tally.candidates++;
  let r = null;
  for (let n = 0; n < 4; n++) {
    r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`).catch(() => null);
    if (r && (r.ok || [400, 401, 403, 404].includes(r.status))) break;
    await sleep(3000 * (n + 1));
  }
  if (!r || r.status === 429 || r.status >= 500) { tally.failedChecks++; return false; }
  if (!r.ok) { tally.gone++; return false; }
  const v = await r.json();
  // Wikidata often lists a cover's video under the original song, so the artist must match too.
  const squash = (t) => plain(t).replace(/ /g, ''), credits = squash(`${v.title} ${v.author_name}`);
  const byThem = [song.a, ...song.a.split(/\s*(?:&|,)\s*/)].some((n) => squash(n).length > 1 && credits.includes(squash(n)));
  const fits = byThem && !OFF.test(v.title.replace(song.t, '')) && names(song.t).some((n) => ` ${plain(v.title)} `.includes(` ${plain(n)} `));
  if (!fits) { tally.title++; console.log(`  passed over: ${song.t}, ${song.a} -> "${v.title}" by ${v.author_name}`); }
  return fits;
}

let added = 0;
for (const s of todo) {
  const a = fold(s.a);
  const ids = [...new Set((found.get(fold(s.t)) ?? []).filter((x) => x.who.includes(a) || a.includes(x.who)).map((x) => x.id))];
  delete s.yt;
  for (const id of ids) {
    if (await usable(s, id)) { s.yt = id; added++; break; }
    await sleep(120);
  }
}
await writeFile(file, '[\n' + songs.map((s) => JSON.stringify(s)).join(',\n') + '\n]\n');
const have = songs.filter((s) => s.yt);
console.log(tally);
console.log(`Added ${added}. ${have.length} of ${songs.length} songs have a full video, ${have.filter((s) => s.party).length} of ${songs.filter((s) => s.party).length} party songs.`);
