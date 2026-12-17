/** Build an element. Text always goes in as text, never as HTML. */
export function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (k === 'style') for (const [a, b] of Object.entries(v)) e.style.setProperty(a, b);
    else if (k in e && typeof v !== 'string') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat(3).filter((x) => x != null && x !== false).map((x) => (typeof x === 'number' ? String(x) : x)));
  return e;
}

const ICONS = {
  play: '<path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M8 5v14M16 5v14" stroke-width="3.4"/>',
  spark: '<path d="M12 2.5l2.3 7.2 7.2 2.3-7.2 2.3L12 21.5l-2.3-7.2L2.500 12l7.200-2.300z" fill="currentColor" stroke="none"/>',
  sound: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/>',
  mute: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16 9.500l5 5M21 9.500l-5 5"/>',
  check: '<path d="M5 12.500l4.500 4.500L19 7.500"/>',
  cross: '<path d="M6.500 6.500l11 11M17.500 6.500l-11 11"/>',
  exit: '<path d="M14 4.500H6v15h8M10.500 12H20M16.500 8l4 4-4 4"/>',
  camera: '<path d="M4 8h3.500L9 5.500h6L16.500 8H20v11H4z"/><circle cx="12" cy="13" r="3.400"/>',
  flip: '<path d="M5 10a7.500 7.500 0 0 1 13.500-2.500M19 14a7.500 7.500 0 0 1-13.500 2.500M18.800 4v3.800H15M5.200 20v-3.800H9"/>',
  fuse: '<path d="M12 3v18M7 7.500h10v9H7z"/>',
  robot: '<path d="M5 9h14v10H5zM12 9V5M9 13.500v1.500M15 13.500v1.500"/>',
  vinyl: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.600"/><path d="M6.500 12A5.500 5.500 0 0 1 12 6.500"/>',
  cassette: '<rect x="2.500" y="5" width="19" height="14" rx="2.500"/><circle cx="8.200" cy="11" r="2"/><circle cx="15.800" cy="11" r="2"/><path d="M8 19l1.200-3.200h5.600L16 19"/>',
  radio: '<rect x="2.500" y="8.500" width="19" height="11.500" rx="2.500"/><path d="M6 8.500L17 3.500M14.500 12.500h4M14.500 16h4"/><circle cx="8.200" cy="14.200" r="2.800"/>',
  jukebox: '<path d="M5 21V10.500a7 7 0 0 1 14 0V21zM8.500 21v-6h7v6M8.500 11a3.500 3.500 0 0 1 7 0"/>',
  sip: '<path d="M5.500 4h13l-1.800 16.500H7.300zM6.400 11.500h11.200"/>',
  swap: '<path d="M7 4L3.500 7.500 7 11M4 7.500h16M17 13l3.500 3.500L17 20M20 16.500H4"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.600 9.500a2.450 2.450 0 1 1 3.500 2.200c-.8.4-1.100.9-1.100 1.800M12 16.600v.2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  next: '<path d="M9 5.500l6.500 6.500L9 18.500"/>',
  out: '<path d="M13.500 5H19v5.500M19 5l-8.500 8.500M17 14.500V19H5V7h4.500"/>',
  solo: '<circle cx="12" cy="8" r="3.600"/><path d="M5 20c.5-4 3.300-6 7-6s6.500 2 7 6"/>',
  phone: '<rect x="7" y="2.500" width="10" height="19" rx="2.200"/><path d="M11 18.200h2"/>',
  link: '<path d="M10 14l4-4M8.500 11.500L6 14a3.500 3.500 0 0 0 5 5l2.500-2.500M15.500 12.500L18 10a3.500 3.500 0 0 0-5-5l-2.500 2.500"/>',
};
export function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', `icon i-${name}`); s.setAttribute('aria-hidden', 'true');
  s.innerHTML = ICONS[name];
  return s;
}
