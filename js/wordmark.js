// The logo: one tube of light that comes in from the left edge of the screen,
// spells the name, and runs out of the right.
const NS = 'http://www.w3.org/2000/svg';
const GLYPH = {
  T: [68, ['M34 0V100']],
  A: [64, ['M0 100V32a32 32 0 0 1 64 0V100', 'M0 64H64']],
  S: [58, ['M56 18A27.5 25 0 0 0 29 0H27A25 25 0 0 0 27 50H31A25 25 0 0 1 31 100H29A27.5 25 0 0 1 2 82']],
  E: [50, ['M50 0H0V100H50', 'M0 50H42']],
  N: [64, ['M0 100V0L64 100V0']],
  I: [20, ['M10 0V100']],
  H: [62, ['M0 0V100', 'M62 0V100', 'M0 50H62']],
};
const GAP = 25;

// Coordinates are moved into place rather than transformed, so that one
// gradient can run across the whole word.
function move(path, dx, dy) {
  return path.replace(/([MLHVAa])([^MLHVAa]*)/g, (_, cmd, args) => {
    const n = args.trim().split(/[\s,]+/).filter(Boolean).map(Number);
    if (cmd === 'H') n[0] += dx;
    if (cmd === 'V') n[0] += dy;
    if (cmd === 'M' || cmd === 'L') { n[0] += dx; n[1] += dy; }
    if (cmd === 'A') { n[5] += dx; n[6] += dy; }
    return cmd + n.join(' ');
  });
}

export function wordmark(lines, label = 'HITSENTA') {
  const s = document.createElementNS(NS, 'svg');
  const id = `wm${Math.random().toString(36).slice(2, 7)}`;
  const PAD = 34, ROW = 152;
  const widths = lines.map((l) => [...l].reduce((w, ch) => w + GLYPH[ch][0] + GAP, -GAP));
  const W = Math.max(...widths);
  let d = '';
  lines.forEach((l, row) => {
    let x = (W - widths[row]) / 2;
    const y = row * ROW;
    [...l].forEach((ch, i) => {
      const shift = (p) => `<path d="${move(p, x, y)}" pathLength="1"/>`;
      d += GLYPH[ch][1].map(shift).join('');
      // The line runs in through the bar of the first letter and out through the last.
      if (ch === 'T') d += `<path d="M${x} ${y}H${x + 68}" pathLength="1"/>`;
      if (row === 0 && i === 0) d += `<path d="M-3000 ${y + 50}H${x}" pathLength="1"/>`;
      if (row === lines.length - 1 && i === l.length - 1) d += `<path d="M${x + GLYPH[ch][0]} ${y + 64}H4000" pathLength="1"/>`;
      x += GLYPH[ch][0] + GAP;
    });
  });
  const H = (lines.length - 1) * ROW + 100;
  const cols = ['#ff7a3d', '#ff5d73', '#ff4fc3', '#b86bff', '#6c7dff', '#35b4ff', '#25e6cf', '#8af05a'];
  s.setAttribute('viewBox', `${-PAD} ${-PAD} ${W + PAD * 2} ${H + PAD * 2}`);
  s.setAttribute('role', 'img'); s.setAttribute('aria-label', label);
  s.setAttribute('class', 'wordmark');
  s.innerHTML = `<defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${W}" y2="${H * 0.25}">
    ${cols.map((c, i) => `<stop offset="${i / 7}" stop-color="${c}"/>`).join('')}</linearGradient>
    <g id="${id}g">${d}</g></defs>
    ${[[46, 0.06], [32, 0.1], [23, 0.16]].map(([w, o]) => `<use href="#${id}g" stroke="url(#${id})" stroke-width="${w}" opacity="${o}"/>`).join('')}
    <use href="#${id}g" stroke="url(#${id})" stroke-width="15"/><use href="#${id}g" stroke="#0b0722" stroke-width="12"/>
    <use href="#${id}g" stroke="url(#${id})" stroke-width="12" opacity=".68"/><use href="#${id}g" stroke="#fff" stroke-width="4.4" opacity=".4"/>
    <use href="#${id}g" stroke="#fff" stroke-width="1.5"/>`;
  return s;
}
