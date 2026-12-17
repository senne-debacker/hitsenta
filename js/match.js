// Text matching for "name that track" guesses. Shared by the game and the song tools.

/** Reduce a title or artist to the part people actually say out loud. */
export function fold(s) {
  return String(s)
    .normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/\b(feat|ft|featuring)\b.*$/, '')
    .replace(/ø/g, 'o').replace(/ß/g, 'ss').replace(/æ/g, 'ae')
    .replace(/\s[-–—]\s.*$/, '')
    .replace(/[([][^)\]]*[)\]]/g, (m, at, all) => (all.replace(m, '').trim() ? ' ' : m))
    .replace(/&/g, ' and ').replace(/['’`.]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
    .replace(/^the /, '');
}

function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[b.length];
}

const close = (guess, answer) => {
  if (!guess || !answer) return false;
  if (guess === answer) return true;
  const slack = answer.length < 5 ? 0 : answer.length < 9 ? 1 : answer.length < 16 ? 2 : 3;
  return distance(guess, answer) <= slack;
};

/** All the spellings we accept for a title: without brackets, and with them. */
function titles(t) {
  const flat = fold(String(t).replace(/[()[\]]/g, ' '));
  return [fold(t), flat];
}

/** Any one member of a billed pair counts, as does a solo artist's surname. */
function artists(a) {
  const whole = fold(a);
  const parts = whole.split(/ and | with | x /).map((p) => p.trim()).filter((p) => p.length > 2);
  const words = whole.split(' ');
  const surname = words.length === 2 && words[1].length > 4 ? [words[1]] : [];
  return [whole, ...parts, ...surname];
}

/** @returns {{title:boolean, artist:boolean}} which parts of the song a guess names */
export function judge(guess, song) {
  const pieces = [guess, ...String(guess).split(/\s+(?:by|-|–)\s+|,\s*/)].map((g) => fold(g)).filter(Boolean);
  return {
    title: pieces.some((g) => titles(song.t).some((x) => close(g, x))),
    artist: pieces.some((g) => artists(song.a).some((x) => close(g, x))),
  };
}
