/** 自繪圖示、頭像與遊戲封面（皆為本專案原創 SVG） */
import { svg } from './dom.js';

const PATHS = {
  home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  users: 'M9 11a4 4 0 100-8 4 4 0 000 8zM2 21c0-4 3-6 7-6s7 2 7 6M16 3.5a4 4 0 010 7.5M18 15c2.5.6 4 2.6 4 6',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  settings: 'M12 15a3 3 0 100-6 3 3 0 000 6zM12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1',
  volume: 'M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 010 6M19 6a8 8 0 010 12',
  mute: 'M4 9v6h4l5 4V5L8 9zM17 9l5 6M22 9l-5 6',
  back: 'M15 5l-7 7 7 7',
  help: 'M9 9a3 3 0 114 2.8c-.8.3-1 1-1 2.2M12 18v.5',
  pause: 'M8 5v14M16 5v14',
  play: 'M7 4l13 8-13 8z',
  restart: 'M4 12a8 8 0 102.5-5.8M4 4v4h4',
  undo: 'M9 7L4 12l5 5M4 12h10a6 6 0 016 6',
  flag: 'M5 21V4M5 4h12l-2 4 2 4H5',
  draw: 'M5 9h14M5 15h14',
  share: 'M18 8a3 3 0 100-6 3 3 0 000 6zM6 15a3 3 0 100-6 3 3 0 000 6zM18 22a3 3 0 100-6 3 3 0 000 6zM8.6 10.6l6.8-4M8.6 13.4l6.8 4',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  star: 'M12 3l2.7 5.8 6.3.7-4.7 4.3 1.3 6.2L12 16.9 6.4 20l1.3-6.2L3 9.5l6.3-.7z',
  close: 'M6 6l12 12M18 6L6 18',
  chat: 'M4 5h16v11H9l-5 4z',
  left: 'M19 12H5M11 6l-6 6 6 6',
  right: 'M5 12h14M13 6l6 6-6 6',
  down: 'M12 5v14M6 13l6 6 6-6',
  drop: 'M12 3v12M6 10l6 6 6-6M5 21h14',
  rotate: 'M20 12a8 8 0 11-2.5-5.8M20 4v4h-4',
  rotateCCW: 'M4 12a8 8 0 102.5-5.8M4 4v4h4',
  hold: 'M5 4h14v16l-7-4-7 4z',
  first: 'M6 5v14M18 5l-9 7 9 7z',
  prev: 'M16 5l-9 7 9 7z',
  next: 'M8 5l9 7-9 7z',
  last: 'M18 5v14M6 5l9 7-9 7z',
  zoomIn: 'M11 18a7 7 0 100-14 7 7 0 000 14zM16 16l5 5M8 11h6M11 8v6',
  zoomOut: 'M11 18a7 7 0 100-14 7 7 0 000 14zM16 16l5 5M8 11h6',
  mine: 'M12 17a5 5 0 100-10 5 5 0 000 10zM12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6',
  trophy: 'M7 4h10v5a5 5 0 01-10 0zM7 6H3c0 4 2 5 4 5M17 6h4c0 4-2 5-4 5M12 14v4M8 21h8',
};

export function icon(name) {
  return svg(
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${PATHS[name] || ''}"/></svg>`,
    'icon',
  );
}

const HUES = [190, 260, 330, 20, 45, 140, 210, 290, 0, 100, 170, 230];

export function avatar(index = 0, className = 'avatar') {
  const i = ((index % 12) + 12) % 12;
  const hue = HUES[i];
  const eyes = [
    '<circle cx="14" cy="18" r="2.5"/><circle cx="26" cy="18" r="2.5"/>',
    '<rect x="11" y="16" width="6" height="4" rx="1"/><rect x="23" y="16" width="6" height="4" rx="1"/>',
    '<path d="M11 19q3-4 6 0M23 19q3-4 6 0" stroke="#08101f" stroke-width="2.5" fill="none"/>',
  ][i % 3];
  const mouth = i % 2 === 0 ? 'M13 26q7 6 14 0' : 'M14 27h12';
  const antenna = i % 4 === 0 ? `<path d="M20 2v6" stroke="hsl(${hue} 80% 70%)" stroke-width="3"/>` : '';
  return svg(
    `<svg viewBox="0 0 40 40" aria-hidden="true">${antenna}<rect x="3" y="6" width="34" height="31" rx="${8 + (i % 3) * 4}" fill="hsl(${hue} 75% 62%)"/><g fill="#08101f">${eyes}</g><path d="${mouth}" stroke="#08101f" stroke-width="2.5" fill="none" stroke-linecap="round"/></svg>`,
    className,
  );
}

const art = (inner) => `<svg viewBox="0 0 160 100" aria-hidden="true" preserveAspectRatio="xMidYMid slice">${inner}</svg>`;
const block = (x, y, c) => `<rect x="${x}" y="${y}" width="17" height="17" rx="3" fill="${c}"/><rect x="${x + 2}" y="${y + 2}" width="13" height="4" rx="2" fill="#fff" opacity=".35"/>`;
const disc = (x, y, r, fill, stroke = '#0006') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>`;
const chessman = (x, y, ch, color) => `${disc(x, y, 19, '#f3dcae', color)}<circle cx="${x}" cy="${y}" r="14" fill="none" stroke="${color}"/><text x="${x}" y="${y + 7}" text-anchor="middle" font-size="19" font-weight="700" fill="${color}" font-family="serif">${ch}</text>`;
const blocks = (list, color) => list.map(([x, y]) => block(x, y, color)).join('');

const COVERS = {
  tetris: () => `<rect width="160" height="100" fill="#15173a"/>${blocks([[44, 68], [62, 68], [80, 68], [98, 68], [80, 50]], '#8b5cf6')}${blocks([[44, 50], [62, 50], [44, 32]], '#22d3ee')}${blocks([[98, 14], [116, 14], [98, 32]], '#6366f1')}`,
  xiangqi: () => `<rect width="160" height="100" fill="#6b4423"/><path d="M0 20h160M0 50h160M0 80h160M30 0v100M70 0v100M110 0v100M150 0v100" stroke="#e8c78f" opacity=".45"/>${chessman(55, 52, '帥', '#b91c1c')}${chessman(108, 46, '將', '#1f2937')}`,
  darkchess: () => `<rect width="160" height="100" fill="#4a1420"/>${disc(40, 50, 22, '#7c2d12', '#fbbf24')}<circle cx="40" cy="50" r="12" fill="none" stroke="#fbbf24" stroke-width="2"/>${chessman(90, 46, '炮', '#b91c1c')}${disc(132, 60, 20, '#7c2d12', '#fbbf24')}`,
  gomoku: () => `<rect width="160" height="100" fill="#c99a52"/><path d="M0 14h160M0 32h160M0 50h160M0 68h160M0 86h160M26 0v100M44 0v100M62 0v100M80 0v100M98 0v100M116 0v100M134 0v100" stroke="#5b3b12" stroke-width=".8"/>${[[44, 86], [62, 68], [80, 50], [98, 32], [116, 14]].map(([x, y]) => disc(x, y, 8, '#111827')).join('')}${[[62, 50], [80, 68], [98, 50], [44, 68]].map(([x, y]) => disc(x, y, 8, '#f8fafc')).join('')}`,
  othello: () => `<rect width="160" height="100" fill="#0f7a55"/><path d="M0 25h160M0 50h160M0 75h160M40 0v100M80 0v100M120 0v100" stroke="#05382a" stroke-width="2"/>${disc(60, 37, 11, '#0b0f14')}${disc(100, 37, 11, '#f8fafc')}${disc(60, 63, 11, '#f8fafc')}${disc(100, 63, 11, '#0b0f14')}${disc(140, 63, 11, '#f8fafc')}`,
  go: () => `<rect width="160" height="100" fill="#d8b26a"/><path d="M0 20h160M0 40h160M0 60h160M0 80h160M20 0v100M40 0v100M60 0v100M80 0v100M100 0v100M120 0v100M140 0v100" stroke="#6b4a17" stroke-width="1"/>${[[60, 40], [80, 20], [100, 40], [80, 60]].map(([x, y]) => disc(x, y, 9.5, '#111827')).join('')}${disc(80, 40, 9.5, '#f8fafc')}${[[120, 60], [100, 80], [120, 80]].map(([x, y]) => disc(x, y, 9.5, '#f8fafc')).join('')}${disc(40, 60, 9.5, '#111827')}`,
  snake: () => `<rect width="160" height="100" fill="#0c2a22"/><path d="M26 74H62V42H98V26H112" fill="none" stroke="#22c55e" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/><circle cx="114" cy="26" r="10" fill="#15803d"/><circle cx="117" cy="22" r="2.5" fill="#fff"/><circle cx="117" cy="30" r="2.5" fill="#fff"/><circle cx="130" cy="64" r="10" fill="#f43f5e"/><ellipse cx="135" cy="52" rx="7" ry="3.5" fill="#84cc16" transform="rotate(-35 135 52)"/>`,
  claw: () => `<rect width="160" height="100" fill="#5b21b6"/><rect x="14" y="10" width="132" height="80" rx="8" fill="#2b1a5c" stroke="#ffe0f0" stroke-width="4"/><rect x="18" y="26" width="124" height="6" fill="#d1d5db"/><path d="M80 32v16" stroke="#e5e7eb" stroke-width="2"/><path d="M80 48l-14 14M80 48l14 14M80 48v16" stroke="#e5e7eb" stroke-width="4" stroke-linecap="round" fill="none"/><circle cx="48" cy="72" r="13" fill="#d6a070"/><circle cx="40" cy="62" r="5" fill="#9a6034"/><circle cx="56" cy="62" r="5" fill="#9a6034"/><circle cx="100" cy="74" r="12" fill="#fff"/><circle cx="94" cy="64" r="4" fill="#111827"/><circle cx="106" cy="64" r="4" fill="#111827"/><circle cx="76" cy="76" r="11" fill="#ffd23f"/><rect x="18" y="68" width="22" height="20" rx="3" fill="#1a0b2e" stroke="#fbbf24" stroke-width="2"/>`,
  bowling: () => `<rect width="160" height="100" fill="#1e1050"/><path d="M54 0H106L138 100H22Z" fill="#d9a45c"/><path d="M54 0L22 100M106 0L138 100" stroke="#5a3410" stroke-width="3"/><rect x="77" y="15" width="6" height="11" rx="3" fill="#fff"/><rect x="77" y="18" width="6" height="1.6" fill="#e11d48"/><rect x="69" y="21" width="6" height="11" rx="3" fill="#fff"/><rect x="69" y="24" width="6" height="1.6" fill="#e11d48"/><rect x="85" y="21" width="6" height="11" rx="3" fill="#fff"/><rect x="85" y="24" width="6" height="1.6" fill="#e11d48"/><rect x="61" y="27" width="6" height="11" rx="3" fill="#fff"/><rect x="61" y="30" width="6" height="1.6" fill="#e11d48"/><rect x="77" y="27" width="6" height="11" rx="3" fill="#fff"/><rect x="77" y="30" width="6" height="1.6" fill="#e11d48"/><rect x="93" y="27" width="6" height="11" rx="3" fill="#fff"/><rect x="93" y="30" width="6" height="1.6" fill="#e11d48"/><rect x="53" y="33" width="6" height="11" rx="3" fill="#fff"/><rect x="53" y="36" width="6" height="1.6" fill="#e11d48"/><rect x="69" y="33" width="6" height="11" rx="3" fill="#fff"/><rect x="69" y="36" width="6" height="1.6" fill="#e11d48"/><rect x="85" y="33" width="6" height="11" rx="3" fill="#fff"/><rect x="85" y="36" width="6" height="1.6" fill="#e11d48"/><rect x="101" y="33" width="6" height="11" rx="3" fill="#fff"/><rect x="101" y="36" width="6" height="1.6" fill="#e11d48"/><circle cx="80" cy="80" r="13" fill="#7c3aed"/><circle cx="75" cy="73" r="4" fill="#c4b5fd"/><circle cx="80" cy="84" r="1.8" fill="#1e0b4a"/><circle cx="86" cy="81" r="1.8" fill="#1e0b4a"/><circle cx="82" cy="76" r="1.8" fill="#1e0b4a"/>`,
  breakout: () => `<rect width="160" height="100" fill="#14103a"/>${[['#ef4444', 0], ['#f97316', 1], ['#eab308', 2], ['#22c55e', 3]].map(([c, r]) => Array.from({ length: 7 }, (_, i) => (r === 2 && i === 3 ? '' : `<rect x="${12 + i * 20}" y="${12 + r * 12}" width="18" height="10" rx="2" fill="${c}"/>`)).join('')).join('')}<circle cx="70" cy="62" r="5" fill="#a5f3fc"/><path d="M70 62L88 40" stroke="#a5f3fc" stroke-width="1.5" stroke-dasharray="3 3"/><rect x="42" y="84" width="48" height="8" rx="4" fill="#c7d2fe"/>`,
  minesweeper: () => `<rect width="160" height="100" fill="#0e2344"/>${Array.from({ length: 15 }, (_, i) => `<rect x="${32 + (i % 5) * 20}" y="${20 + Math.floor(i / 5) * 20}" width="18" height="18" rx="3" fill="${[2, 6, 7, 12].includes(i) ? '#1e3a66' : '#3b5b8c'}"/>`).join('')}<text x="81" y="33" text-anchor="middle" font-size="13" font-weight="700" fill="#fbbf24">1</text><text x="61" y="53" text-anchor="middle" font-size="13" font-weight="700" fill="#fb923c">2</text><path d="M101 63v-14l11 4-11 4" fill="#fb923c" stroke="#fb923c" stroke-width="2"/>`,
};

export const cover = (id) => svg(art(COVERS[id]?.() ?? ''), 'cover-art');
