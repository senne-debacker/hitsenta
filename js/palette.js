// One colour per decade. The same eight run through the logo (one letter each),
// the records on every line and the reveal, so a glance at the colour tells you
// the era. Nothing else in the game may use colour to mean something.
export const ERAS = [
  { label: '50s', hex: '#ff3d4f' },
  { label: '60s', hex: '#ff7a1c' },
  { label: '70s', hex: '#ffb400' },
  { label: '80s', hex: '#ff43b4' },
  { label: '90s', hex: '#a45cff' },
  { label: '00s', hex: '#3f7dff' },
  { label: '10s', hex: '#0fd0cb' },
  { label: '20s', hex: '#74e45c' },
];
/** A lighter and a deeper ink for each decade, for the grain to fade between. */
export const INKS = [
  ['#ff9a6b', '#c4127a'], ['#ffc400', '#f0303c'], ['#fbff2b', '#ff6a1c'], ['#ffb3d9', '#8a1fd6'],
  ['#e0b8ff', '#3b1fd0'], ['#6fd3ff', '#3a12b8'], ['#b4ffe4', '#0b6fd6'], ['#f2ff3d', '#0ba58d'],
];
export const INK = '#0b0418';
export const LEMON = '#f8fa19';
export const CONFETTI = ['#f8fa19', '#ff43b4', '#0fd0cb', '#ffffff', '#3f7dff', '#ff7a1c'];
export const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
