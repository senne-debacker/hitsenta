// Loose shapes that float around a screen and jump to the music.
// Placed in percent of whatever box they are put in; sizes are for an 800px
// tall window and shrink with lower ones.
import { LEMON } from './palette.js';
import { bubble, burst, cube, note, picture, quaver, record, speaker, star } from './print.js';

const S = (x, y, s, r = 0) => [star, x, y, s, r, 'high'];
const SETS = {
  game: [
    [speaker, 17, 52, 205, 0, 'bass', [110, 130]], [speaker, 83, 52, 205, 0, 'bass flip', [110, 130]],
    [(p) => record(p, { a: '#5a1fd0', b: '#ff43b4' }), 4, 22, 104, 0, 'mid tilt'],
    [(p) => note(p, '#0fd0cb', '#3f7dff'), 28.5, 20, 74, -12, 'mid'], [(p) => quaver(p, '#ff43b4', '#ff8fd0'), 73, 12, 62, 14, 'high'],
    [(p) => burst(p, ['#ffffff', '#ff43b4', '#ff3d4f'], 11, 27, 3), 95.5, 16, 92, 0, 'bass'],
    [cube, 95, 84, 60, 8, 'mid'], [(p) => cube(p, '#ff3d4f', LEMON), 5.5, 86, 54, -12, 'high'],
    S(25.5, 80, 26), S(75, 84, 34), S(9, 48, 16), S(91, 50, 18),
  ],
  home: [
    [(p) => note(p, '#0fd0cb', '#5a1fd0'), 7, 52, 82, -12, 'mid drift'], [(p) => quaver(p, '#ff43b4', '#a45cff'), 17, 12, 58, 12, 'high drift'],
    [bubble, 25, 66, 62, 0, 'mid drift'], [bubble, 12.5, 98, 34, 0, 'mid drift'], [bubble, 83, 4, 44, 0, 'high drift'],
    [(p) => note(p, '#5a1fd0', '#ff43b4'), 92, 56, 88, 10, 'mid drift'], [(p) => quaver(p, '#3f7dff', '#0fd0cb'), 76, 62, 56, -10, 'high drift'],
  ],
  side: [
    [speaker, 4, 78, 250, 0, 'bass drift', [110, 130]], [(p) => record(p, { a: '#1a5cf0', b: '#0fd0cb', label: ['#ffffff', '#c4ff5a'] }), 97, 14, 190, 0, 'mid tilt drift'],
    [(p) => burst(p, ['#ffffff', '#ff43b4', '#ff3d4f'], 11, 27, 3), 2.5, 20, 110, 0, 'bass drift'], [cube, 97, 88, 84, 8, 'mid drift'],
    S(94, 48, 34), S(48, 92, 22),
  ],
};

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
  const set = (k, v) => box.style.setProperty(k, v.toFixed(3));
  set('--bass', levels[0]); set('--mid', (levels[2] + levels[3]) / 2); set('--high', (levels[5] + levels[6]) / 2);
}
