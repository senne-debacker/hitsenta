// The logo. HITSENTA has eight letters and the game has eight decades, so each
// letter wears its decade's colour and throws a side in the next one along.
import { ERAS, INKS } from './palette.js';
import { Pen, circle } from './print.js';

// Letters are 200 tall. Parts are filled, or stroked when they have a width.
const LETTERS = {
  H: [150, [{ d: 'M0 0H54V74H96V0H150V200H96V124H54V200H0Z' }]],
  I: [60, [{ d: `M2 72H58V200H2Z${circle(30, 30, 30)}`, cut: circle(30, 30, 9) }]],
  T: [150, [{ d: 'M0 0H150V52H102V200H48V52H0Z' }]],
  S: [140, [{ d: 'M122 50A40 25 0 0 0 78 26H64A36.5 36.5 0 0 0 64 100H76A37 37 0 0 1 76 174H62A40 25 0 0 1 18 150', width: 52 }]],
  E: [126, [{ d: 'M0 0H126V50H54V76H112V124H54V150H126V200H0Z' }]],
  N: [156, [{ d: 'M0 0H52L104 98V0H156V200H104L52 102V200H0Z' }]],
  A: [176, [{ d: 'M60 0H116L176 200H120L110 162H66L56 200H0Z', cut: circle(88, 102, 18) }]],
};
const GAP = 15, SIDE = 15, PAD = 4;

function letter(ch, era, px) {
  const [w, parts] = LETTERS[ch], p = new Pen(w + SIDE + PAD * 2, 200 + SIDE + PAD * 2, px);
  p.g.translate(PAD, PAD);
  const side = era < 7 ? ERAS[era + 1].hex : ERAS[0].hex, box = [-PAD, -PAD, w + PAD * 2, 200 + PAD * 2];
  for (const part of parts) {
    const path = new Path2D(part.d);
    for (let s = SIDE; s > 0; s -= 0.75) { p.g.save(); p.g.translate(s, s); p.fill(path, side, { width: part.width }); p.g.restore(); }
    p.fill(path, { stops: [[0, INKS[era][0]], [0.42, ERAS[era].hex], [1, INKS[era][1]]], angle: 68, ...(era % 2 ? { dots: 5, grain: 0.85 } : { grain: 0.85 }) }, { box, width: part.width });
    if (part.cut) p.fill(part.cut, '#0b0418');
  }
  return p.canvas;
}

/** rows: how the name is split over lines. Every row is set to the same width. */
export function wordmark(rows, width) {
  const box = document.createElement('div');
  box.className = 'wordmark'; box.setAttribute('role', 'img'); box.setAttribute('aria-label', 'HITSENTA');
  let era = 0;
  for (const row of rows) {
    const glyphs = [...row];
    const total = glyphs.reduce((n, ch) => n + LETTERS[ch][0] + GAP, SIDE - GAP), high = 200 + SIDE;
    const line = document.createElement('div');
    line.className = 'wm-row'; line.style.aspectRatio = `${total} / ${high}`;
    let x = 0;
    for (const ch of glyphs) {
      const w = LETTERS[ch][0], full = w + SIDE + PAD * 2, c = letter(ch, era, (full / total) * width);
      c.style.cssText = `left:${((x - PAD) / total) * 100}%;top:${(-PAD / high) * 100}%;width:${(full / total) * 100}%;--i:${era}`;
      line.append(c);
      x += w + GAP; era++;
    }
    box.append(line);
  }
  return box;
}
