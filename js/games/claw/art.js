/** 夾娃娃機的娃娃與爪子繪圖（Canvas 2D，全部以圖形程式繪製，無外部圖檔） */
import { KINDS } from './engine.js';

/** [亮部, 主色] */
const PAL = {
  bear: { body: ['#c58b57', '#9a6034'], head: ['#d6a070', '#b37744'], ear: '#7d4a28', inner: '#e8c49a' },
  bunny: { body: ['#fffafc', '#f3d9e5'], head: ['#ffffff', '#fbe9f1'], ear: '#f6cfdd', inner: '#ff9ebb' },
  duck: { body: ['#ffe27a', '#f4b81f'], head: ['#fff09a', '#ffd23f'], ear: '#f4b81f', inner: '#ff8a1f' },
  cat: { body: ['#b6c0d1', '#7b869b'], head: ['#cdd6e4', '#94a0b5'], ear: '#6b7587', inner: '#ffb3c6' },
  panda: { body: ['#ffffff', '#e5e7eb'], head: ['#ffffff', '#f1f5f9'], ear: '#1f2937', inner: '#111827' },
};

function ball(g, x, y, rx, ry, [light, base], rot = 0) {
  const fill = g.createRadialGradient(x - rx * 0.35, y - ry * 0.4, Math.min(rx, ry) * 0.1, x, y, Math.max(rx, ry));
  fill.addColorStop(0, light);
  fill.addColorStop(1, base);
  g.fillStyle = fill;
  g.beginPath();
  g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  g.fill();
}

const dot = (g, x, y, r, color) => ball(g, x, y, r, r, [color, color]);

function eyes(g, y, r, gap = 0.26) {
  for (const side of [-1, 1]) {
    dot(g, side * r * gap, y, r * 0.085, '#1b1b2a');
    dot(g, side * r * gap - r * 0.025, y - r * 0.03, r * 0.03, '#ffffff');
  }
}

/** 以 (cx, cy) 為身體中心、r 為半徑畫一隻娃娃 */
export function drawToy(g, kind, cx, cy, r, tilt = 0) {
  const id = KINDS[kind].id;
  const p = PAL[id];
  g.save();
  g.translate(cx, cy);
  g.rotate(tilt * 0.3);
  // 落地陰影
  g.fillStyle = 'rgba(0,0,0,.18)';
  g.beginPath();
  g.ellipse(0, r * 0.95, r * 0.85, r * 0.22, 0, 0, Math.PI * 2);
  g.fill();

  const headY = -r * 0.32;
  const headR = r * 0.72;
  // 耳朵畫在頭後面
  if (id === 'bear' || id === 'panda') {
    for (const side of [-1, 1]) {
      dot(g, side * headR * 0.72, headY - headR * 0.72, headR * 0.34, p.ear);
      if (id === 'bear') dot(g, side * headR * 0.72, headY - headR * 0.72, headR * 0.18, p.inner);
    }
  } else if (id === 'bunny') {
    for (const side of [-1, 1]) {
      ball(g, side * headR * 0.42, headY - headR * 1.25, headR * 0.22, headR * 0.62, [p.head[0], p.ear], side * 0.12);
      ball(g, side * headR * 0.42, headY - headR * 1.2, headR * 0.11, headR * 0.45, [p.inner, p.inner], side * 0.12);
    }
  } else if (id === 'cat') {
    for (const side of [-1, 1]) {
      g.fillStyle = p.ear;
      g.beginPath();
      g.moveTo(side * headR * 0.95, headY - headR * 0.2);
      g.lineTo(side * headR * 0.78, headY - headR * 1.05);
      g.lineTo(side * headR * 0.2, headY - headR * 0.78);
      g.closePath();
      g.fill();
      g.fillStyle = p.inner;
      g.beginPath();
      g.moveTo(side * headR * 0.8, headY - headR * 0.4);
      g.lineTo(side * headR * 0.72, headY - headR * 0.82);
      g.lineTo(side * headR * 0.38, headY - headR * 0.68);
      g.closePath();
      g.fill();
    }
  }
  // 身體與手
  ball(g, 0, r * 0.28, r * 0.88, r * 0.78, p.body);
  if (id === 'panda') {
    for (const side of [-1, 1]) ball(g, side * r * 0.7, r * 0.2, r * 0.26, r * 0.4, [p.ear, p.ear], side * 0.4);
  } else {
    for (const side of [-1, 1]) ball(g, side * r * 0.78, r * 0.22, r * 0.22, r * 0.36, p.body, side * 0.4);
  }
  // 頭
  ball(g, 0, headY, headR, headR * 0.92, p.head);
  if (id === 'panda') {
    for (const side of [-1, 1]) ball(g, side * headR * 0.38, headY + headR * 0.02, headR * 0.2, headR * 0.27, ['#374151', '#111827'], side * 0.5);
  }
  eyes(g, headY + headR * 0.05, headR * 1.05);
  if (id === 'duck') {
    ball(g, 0, headY + headR * 0.35, headR * 0.34, headR * 0.2, ['#ffb347', p.inner]);
  } else {
    ball(g, 0, headY + headR * 0.38, headR * 0.3, headR * 0.22, id === 'bear' ? ['#f3dcc0', p.inner] : ['#ffffff', '#ffffffa0']);
    dot(g, 0, headY + headR * 0.3, headR * 0.09, id === 'cat' || id === 'bunny' ? '#ff7f9f' : '#2a1a10');
  }
  if (id === 'cat') {
    g.strokeStyle = 'rgba(30,30,50,.45)';
    g.lineWidth = Math.max(1, r * 0.03);
    for (const side of [-1, 1]) {
      for (const dy of [-0.05, 0.08]) {
        g.beginPath();
        g.moveTo(side * headR * 0.35, headY + headR * (0.42 + dy));
        g.lineTo(side * headR * 0.95, headY + headR * (0.38 + dy * 2));
        g.stroke();
      }
    }
  }
  // 腮紅
  g.fillStyle = 'rgba(255,120,150,.28)';
  for (const side of [-1, 1]) {
    g.beginPath();
    g.ellipse(side * headR * 0.58, headY + headR * 0.36, headR * 0.15, headR * 0.1, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

/** 獎品列用的小圖示 */
export function toyIcon(kind, size = 34) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size * 2;
  canvas.style.width = canvas.style.height = `${size}px`;
  const g = canvas.getContext('2d');
  g.scale(2, 2);
  drawToy(g, kind, size / 2, size * 0.52, size * 0.36);
  return canvas;
}

/** 爪子：三爪，從 (x, hubY) 的軸心垂下，open 0（閉）–1（張開） */
export function drawClaw(g, x, hubY, scale, open) {
  const a = 0.2 + open * 0.62;
  const upper = 20 * scale;
  const lower = 17 * scale;
  g.save();
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const metal = g.createLinearGradient(x - 14 * scale, 0, x + 14 * scale, 0);
  metal.addColorStop(0, '#e5e7eb');
  metal.addColorStop(0.5, '#9ca3af');
  metal.addColorStop(1, '#d1d5db');
  const prong = (side, w, dim) => {
    const kx = x + side * (6 * scale + Math.sin(a) * upper);
    const ky = hubY + 6 * scale + Math.cos(a) * upper;
    const tx = kx - side * Math.sin(a * 0.35 + 0.25) * lower;
    const ty = ky + Math.cos(a * 0.35 + 0.25) * lower;
    g.strokeStyle = dim ? '#6b7280' : metal;
    g.lineWidth = w * scale;
    g.beginPath();
    g.moveTo(x + side * 5 * scale, hubY + 4 * scale);
    g.lineTo(kx, ky);
    g.lineTo(tx, ty);
    g.stroke();
    g.fillStyle = dim ? '#6b7280' : '#f43f5e';
    g.beginPath();
    g.arc(tx, ty, (w * 0.55) * scale, 0, Math.PI * 2);
    g.fill();
  };
  prong(-0.55, 4, true);
  prong(0.55, 4, true);
  prong(-1, 5.5, false);
  prong(1, 5.5, false);
  // 軸心
  const hub = g.createLinearGradient(x - 11 * scale, 0, x + 11 * scale, 0);
  hub.addColorStop(0, '#6b7280');
  hub.addColorStop(0.5, '#e5e7eb');
  hub.addColorStop(1, '#6b7280');
  g.fillStyle = hub;
  g.beginPath();
  g.roundRect(x - 11 * scale, hubY - 5 * scale, 22 * scale, 13 * scale, 4 * scale);
  g.fill();
  g.restore();
}
