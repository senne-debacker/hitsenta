// Compares the years in tools/songs.txt with the first publication date that
// Wikidata has for each song, and prints the ones worth a second look.
//   node tools/check-years.mjs
import { readFile } from 'node:fs/promises';
import { fold } from '../js/match.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const songs = (await readFile(new URL('songs.txt', import.meta.url), 'utf8')).split('\n')
  .filter((l) => l.trim() && !l.startsWith('#'))
  .map((l) => { const [t, a, y] = l.split('|').map((s) => s.trim()); return { t, a, y: +y }; });

const esc = (s) => `"${s.replace(/["\\]/g, '\\$&')}"@en`;
const names = (t) => [...new Set([t, t.replace(/\s*\(.*?\)\s*/g, ' ').trim(), t.replace(/[()]/g, '')].filter(Boolean))];

const seen = new Map();
for (let i = 0; i < songs.length; i += 30) {
  const labels = songs.slice(i, i + 30).flatMap((s) => names(s.t)).map(esc).join(' ');
  const query = `SELECT ?title ?who (MIN(YEAR(?d)) AS ?year) WHERE {
    VALUES ?title { ${labels} } ?song rdfs:label ?title; wdt:P175 ?p; wdt:P577 ?d.
    ?p rdfs:label ?who. FILTER(LANG(?who) = "en") } GROUP BY ?title ?who`;
  for (let n = 0; n < 4; n++) {
    const r = await fetch('https://query.wikidata.org/sparql', {
      method: 'POST',
      headers: { Accept: 'application/sparql-results+json', 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'song-year-checker/1.0' },
      body: new URLSearchParams({ query }),
    }).catch(() => null);
    if (r?.ok) {
      for (const b of (await r.json()).results.bindings) {
        if (!b.year) continue;
        const k = fold(b.title.value);
        seen.set(k, [...(seen.get(k) ?? []), { who: fold(b.who.value), y: +b.year.value }]);
      }
      break;
    }
    await sleep(5000 * (n + 1));
  }
  await sleep(1000);
}

let checked = 0;
const unknown = [];
for (const s of songs) {
  const a = fold(s.a);
  const years = (seen.get(fold(s.t)) ?? []).filter((x) => x.who.includes(a) || a.includes(x.who)).map((x) => x.y);
  if (!years.length) { unknown.push(`${s.t} (${s.a}, ${s.y})`); continue; }
  checked++;
  const first = Math.min(...years);
  if (first !== s.y) console.log(`Wikidata ${first}, listed ${s.y}: ${s.t}, ${s.a}`);
}
console.log(`\nChecked ${checked} of ${songs.length}. Not found: ${unknown.join('; ')}`);
