// Avatares desenhados em SVG (offline, distintos por cor, cabelo e acessório).
const BG = [['#2f6fd1', '#173a7a'], ['#c2453c', '#6d1d18'], ['#7c4bc4', '#3d1f6e'], ['#d08a1e', '#7a4a07'],
  ['#1f9a8a', '#0c4d45'], ['#c23d84', '#661844'], ['#4a8c2f', '#234a12'], ['#5a6577', '#2a3140'],
  ['#e0673b', '#7d2d10'], ['#3b9dd6', '#164f73'], ['#9b6b3c', '#4d3218'], ['#8f2fb0', '#45125a']];
const SKIN = ['#f2c9a0', '#d9a77a', '#a86b45', '#7a4a2c', '#f5d6b8', '#c68b5c'];
const HAIR = ['#2b1d12', '#6b3e1e', '#d6a14a', '#1a1a1a', '#8a2b1a', '#bfbfbf'];

export const AVATAR_COUNT = 12;

export function avatarSVG(i) {
  i = ((i % AVATAR_COUNT) + AVATAR_COUNT) % AVATAR_COUNT;
  const [b1, b2] = BG[i];
  const skin = SKIN[(i * 5) % SKIN.length];
  const hair = HAIR[(i * 7 + 1) % HAIR.length];
  const style = i % 6;
  const acc = Math.floor(i / 2) % 4;
  const hairs = [
    `<path d="M26 44c0-17 10-26 24-26s24 9 24 26c-6-8-14-11-24-11s-18 3-24 11z" fill="${hair}"/>`,
    `<path d="M24 50c-2-22 10-33 26-33s28 11 26 33c-3-10-6-14-8-15-6 4-30 4-36 0-2 1-5 5-8 15z" fill="${hair}"/><path d="M24 50c-1 12 1 22 5 28l4-26zM76 50c1 12-1 22-5 28l-4-26z" fill="${hair}"/>`,
    `<path d="M28 40c4-14 14-20 24-20 12 0 20 8 22 18-10-6-20-2-28-6-6 2-12 4-18 8z" fill="${hair}"/>`,
    `<circle cx="50" cy="22" r="9" fill="${hair}"/><path d="M27 44c0-15 10-23 23-23s23 8 23 23c-5-6-13-9-23-9s-18 3-23 9z" fill="${hair}"/>`,
    `<path d="M25 46c0-18 11-27 25-27s25 9 25 27l-4 2c-2-8-6-12-10-13-4 5-18 5-22 0-4 1-8 5-10 13z" fill="${hair}"/><path d="M30 30l6-10 6 8 8-10 8 10 6-8 6 10" fill="${hair}"/>`,
    `<path d="M30 36c2-10 10-16 20-16s18 6 20 16" stroke="${hair}" stroke-width="6" fill="none" stroke-linecap="round"/>`,
  ][style];
  const accs = [
    '',
    '<g stroke="#111" stroke-width="2.4" fill="rgba(255,255,255,.25)"><circle cx="41" cy="50" r="6"/><circle cx="59" cy="50" r="6"/><path d="M47 50h6" fill="none"/></g>',
    `<path d="M40 64c4-3 16-3 20 0-3 2-6 3-10 1-4 2-7 1-10-1z" fill="${hair}"/>`,
    '<path d="M26 34h48l-6-14H32z" fill="#1d1d1d"/><rect x="22" y="33" width="56" height="5" rx="2" fill="#1d1d1d"/><rect x="32" y="29" width="36" height="3" fill="#d8b45a"/>',
  ][acc];
  return `<svg viewBox="0 0 100 100" aria-hidden="true"><defs><radialGradient id="ag${i}" cx="50%" cy="35%" r="70%"><stop offset="0" stop-color="${b1}"/><stop offset="1" stop-color="${b2}"/></radialGradient></defs>`
    + `<circle cx="50" cy="50" r="49" fill="url(#ag${i})" stroke="#d8b45a" stroke-width="2.5"/>`
    + `<path d="M22 94c3-16 14-22 28-22s25 6 28 22" fill="${b2}" opacity=".9"/>`
    + `<rect x="44" y="62" width="12" height="12" rx="4" fill="${skin}"/>`
    + `<ellipse cx="50" cy="48" rx="21" ry="23" fill="${skin}"/>`
    + `<circle cx="42" cy="50" r="2.6" fill="#1b1b1b"/><circle cx="58" cy="50" r="2.6" fill="#1b1b1b"/>`
    + `<path d="M43 60c4 3 10 3 14 0" stroke="#7a3a2a" stroke-width="2.2" fill="none" stroke-linecap="round"/>`
    + hairs + accs + '</svg>';
}
