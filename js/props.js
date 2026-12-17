// The two speakers beside the disc. They pump to the bass.
// Placed in percent of the stage; sizes are for an 800px tall window and shrink
// with lower ones.
import { picture, speaker } from './print.js';

const SETS = { game: [[speaker, 19, 54, 168, 0, 'bass', [110, 130]], [speaker, 81, 54, 168, 0, 'bass flip', [110, 130]]] };

export function crowd(set) {
  const box = document.createElement('div');
  box.className = `crowd at-${set}`; box.setAttribute('aria-hidden', 'true');
  SETS[set].forEach(([draw, x, y, s, r, cls, room = [104, 104]], i) => {
    const c = picture(s, draw, ...room);
    c.className = `prop ${cls}`;
    c.style.cssText = `left:${x}%;top:${y}%;--s:${s};--r:${r}deg;--n:${i}`;
    box.append(c);
  });
  return box;
}

const calm = matchMedia('(prefers-reduced-motion: reduce)');
/** Hand the current loudness to the stylesheet. */
export function bounce(box, levels) {
  if (!box || calm.matches) return;
  box.style.setProperty('--bass', levels[0].toFixed(3));
}
