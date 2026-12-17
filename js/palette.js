// One colour per decade. The same eight run through the logo, the beams, every
// player's line and the reveal, so a glance at the colour tells you the era.
export const ERAS = [
  { label: '50s', hex: '#ff7a3d' },
  { label: '60s', hex: '#ff5d73' },
  { label: '70s', hex: '#ff4fc3' },
  { label: '80s', hex: '#b86bff' },
  { label: '90s', hex: '#6c7dff' },
  { label: '00s', hex: '#35b4ff' },
  { label: '10s', hex: '#25e6cf' },
  { label: '20s', hex: '#8af05a' },
];
export const UNLIT = '#e9e2ff';
export const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
