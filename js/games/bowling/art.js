/** 保齡球畫面：球道透視、球瓶、球與引導線（全部以 Canvas 繪製，沒有外部圖檔） */
import { HALF, PIT_Y, BALL_R } from './engine.js';

export const W = 360;
export const H = 470;
const CX = W / 2;
const TOP = 86;
const BOT = 456;

/** 兩台「攝影機」：瞄準時看整條球道，球跑到後段時拉近到瓶區 */
const CAMS = {
  aim: { y0: -0.95, y1: 20.2, sN: 230, sF: 98, q: 1.25 },
  pin: { y0: 13.6, y1: 20.2, sN: 190, sF: 128, q: 1 },
};

function projOne(c, y) {
  const u = (y - c.y0) / (c.y1 - c.y0);
  const t = u >= 0 ? u ** c.q : u;
  return [BOT - t * (BOT - TOP), c.sN + (c.sF - c.sN) * u];
}

/** 球道座標 (x, y) → 畫面座標；s 是該處每公尺的像素數；zoom 0 = 全景、1 = 瓶區特寫 */
export function project(x, y, zoom) {
  const [ya, sa] = projOne(CAMS.aim, y);
  const [yb, sb] = projOne(CAMS.pin, y);
  const s = sa + (sb - sa) * zoom;
  return { x: CX + x * s, y: ya + (yb - ya) * zoom, s };
}

const FONT = '"Noto Sans TC", "Microsoft JhengHei", sans-serif';

function drawBackdrop(g, time) {
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#120a2e');
  bg.addColorStop(0.5, '#1e1050');
  bg.addColorStop(1, '#0b0720');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  // 霓虹招牌
  g.fillStyle = '#2a1668';
  g.beginPath();
  g.roundRect(70, 10, 220, 38, 10);
  g.fill();
  g.strokeStyle = '#22d3ee';
  g.lineWidth = 2;
  g.stroke();
  g.fillStyle = '#f0abfc';
  g.font = `800 22px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('保齡球', W / 2, 30);
  // 閃爍的燈
  for (let i = 0; i < 9; i++) {
    const on = (Math.floor(time * 4) + i) % 3 === 0;
    g.fillStyle = on ? '#22d3ee' : '#22d3ee44';
    g.beginPath();
    g.arc(30 + i * 37.5, 62, on ? 3.2 : 2.4, 0, Math.PI * 2);
    g.fill();
  }
}

const slices = (zoom, y0, y1, n = 28) => Array.from({ length: n + 1 }, (_, i) => y0 + ((y1 - y0) * i) / n);

function strip(g, ys, xl, xr, zoom) {
  g.beginPath();
  ys.forEach((y, i) => { const p = project(xl, y, zoom); if (i) g.lineTo(p.x, p.y); else g.moveTo(p.x, p.y); });
  [...ys].reverse().forEach((y) => { const p = project(xr, y, zoom); g.lineTo(p.x, p.y); });
  g.closePath();
}

function drawLane(g, zoom) {
  const ys = slices(zoom, -1.4, PIT_Y);
  // 溝
  const gutter = g.createLinearGradient(0, TOP, 0, BOT);
  gutter.addColorStop(0, '#07040f');
  gutter.addColorStop(1, '#34305a');
  g.fillStyle = gutter;
  strip(g, ys, -HALF - 0.2, -HALF, zoom);
  g.fill();
  strip(g, ys, HALF, HALF + 0.2, zoom);
  g.fill();
  // 球道木板
  const wood = g.createLinearGradient(0, TOP, 0, BOT);
  wood.addColorStop(0, '#9a6a35');
  wood.addColorStop(0.6, '#d9a45c');
  wood.addColorStop(1, '#f1c27d');
  g.fillStyle = wood;
  strip(g, ys, -HALF, HALF, zoom);
  g.fill();
  g.strokeStyle = 'rgba(90,50,10,.22)';
  g.lineWidth = 1;
  g.beginPath();
  for (let i = -5; i <= 5; i++) {
    ys.forEach((y, k) => { const p = project((i / 5.5) * HALF, y, zoom); if (k) g.lineTo(p.x, p.y); else g.moveTo(p.x, p.y); });
  }
  g.stroke();
  // 犯規線
  const l = project(-HALF, 0, zoom);
  const r = project(HALF, 0, zoom);
  g.strokeStyle = '#ef4444';
  g.lineWidth = 3;
  g.beginPath(); g.moveTo(l.x, l.y); g.lineTo(r.x, r.y); g.stroke();
  // 圓點與箭頭
  g.fillStyle = 'rgba(70,35,5,.55)';
  for (let i = -3; i <= 3; i++) {
    const p = project(i * 0.14, 2.2, zoom);
    g.beginPath(); g.arc(p.x, p.y, Math.max(1.3, p.s * 0.018), 0, Math.PI * 2); g.fill();
  }
  for (let i = -3; i <= 3; i++) {
    const tip = project(i * 0.12, 4.9 + (3 - Math.abs(i)) * 0.35, zoom);
    const a = project(i * 0.12 - 0.04, 4.3 + (3 - Math.abs(i)) * 0.35, zoom);
    const b = project(i * 0.12 + 0.04, 4.3 + (3 - Math.abs(i)) * 0.35, zoom);
    g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(tip.x, tip.y); g.lineTo(b.x, b.y); g.closePath(); g.fill();
  }
  // 後方的坑
  const back = project(-HALF - 0.2, PIT_Y, zoom);
  g.fillStyle = '#05030c';
  g.fillRect(back.x - 2, TOP - 28, (CX - back.x) * 2 + 4, back.y - (TOP - 28));
}

export function drawPin(g, x, y, s, tip = 0, alpha = 1) {
  const h = 0.3 * s;
  const w = 0.121 * s;
  g.save();
  g.globalAlpha = alpha;
  g.translate(x, y);
  // 地面陰影
  g.fillStyle = 'rgba(40,20,0,.28)';
  g.beginPath(); g.ellipse(0, 0, w * 0.55, w * 0.2, 0, 0, Math.PI * 2); g.fill();
  g.rotate(tip);
  const body = g.createLinearGradient(-w / 2, 0, w / 2, 0);
  body.addColorStop(0, '#d8dee9');
  body.addColorStop(0.35, '#ffffff');
  body.addColorStop(1, '#b8c0d0');
  g.fillStyle = body;
  g.strokeStyle = 'rgba(30,20,60,.55)';
  g.lineWidth = Math.max(0.6, w * 0.06);
  g.beginPath();
  g.moveTo(-w * 0.34, 0);
  g.bezierCurveTo(-w * 0.62, -h * 0.2, -w * 0.52, -h * 0.5, -w * 0.17, -h * 0.64);
  g.bezierCurveTo(-w * 0.3, -h * 0.76, -w * 0.28, -h, 0, -h);
  g.bezierCurveTo(w * 0.28, -h, w * 0.3, -h * 0.76, w * 0.17, -h * 0.64);
  g.bezierCurveTo(w * 0.52, -h * 0.5, w * 0.62, -h * 0.2, w * 0.34, 0);
  g.closePath();
  g.fill();
  g.stroke();
  g.fillStyle = '#e11d48';
  g.fillRect(-w * 0.22, -h * 0.74, w * 0.44, h * 0.045);
  g.fillRect(-w * 0.2, -h * 0.67, w * 0.4, h * 0.03);
  g.restore();
}

export function drawBall(g, x, y, r, roll = 0) {
  g.fillStyle = 'rgba(40,20,0,.3)';
  g.beginPath(); g.ellipse(x, y, r * 0.95, r * 0.34, 0, 0, Math.PI * 2); g.fill();
  const cy = y - r * 0.85;
  const body = g.createRadialGradient(x - r * 0.35, cy - r * 0.4, r * 0.1, x, cy, r);
  body.addColorStop(0, '#a78bfa');
  body.addColorStop(0.45, '#5b21b6');
  body.addColorStop(1, '#1e0b4a');
  g.fillStyle = body;
  g.beginPath(); g.arc(x, cy, r, 0, Math.PI * 2); g.fill();
  // 三個指孔，隨滾動旋轉
  g.fillStyle = '#0b0420';
  for (const [dx, dy] of [[-0.28, -0.4], [0.2, -0.46], [0, -0.16]]) {
    const a = roll * 1.4;
    const px = (dx * Math.cos(a) - dy * Math.sin(a)) * r;
    const py = (dx * Math.sin(a) + dy * Math.cos(a)) * r;
    if (py < r * 0.1) { g.beginPath(); g.arc(x + px, cy + py, Math.max(1, r * 0.1), 0, Math.PI * 2); g.fill(); }
  }
  g.fillStyle = 'rgba(255,255,255,.55)';
  g.beginPath(); g.ellipse(x - r * 0.38, cy - r * 0.42, r * 0.2, r * 0.12, -0.6, 0, Math.PI * 2); g.fill();
}

function drawGuide(g, path, zoom, time) {
  g.save();
  g.lineCap = 'round';
  g.setLineDash([1, 7]);
  g.lineDashOffset = -time * 14;
  g.strokeStyle = 'rgba(255,255,255,.9)';
  g.lineWidth = 3;
  g.beginPath();
  path.forEach((pt, i) => { const p = project(pt.x, pt.y, zoom); if (i) g.lineTo(p.x, p.y); else g.moveTo(p.x, p.y); });
  g.stroke();
  g.restore();
}

function drawMeter(g, power) {
  const x = W - 30;
  const top = 150;
  const bot = 410;
  const grad = g.createLinearGradient(0, bot, 0, top);
  grad.addColorStop(0, '#22c55e');
  grad.addColorStop(0.7, '#facc15');
  grad.addColorStop(1, '#ef4444');
  g.fillStyle = 'rgba(10,5,30,.75)';
  g.beginPath(); g.roundRect(x - 14, top - 22, 28, bot - top + 44, 10); g.fill();
  g.fillStyle = grad;
  g.beginPath(); g.roundRect(x - 7, top, 14, bot - top, 6); g.fill();
  const my = bot - (bot - top) * power;
  g.fillStyle = '#fff';
  g.beginPath(); g.moveTo(x - 14, my); g.lineTo(x - 5, my - 6); g.lineTo(x - 5, my + 6); g.closePath(); g.fill();
  g.fillRect(x - 9, my - 1.5, 18, 3);
  g.font = `700 10px ${FONT}`;
  g.textAlign = 'center';
  g.fillStyle = '#fff';
  g.fillText('快', x, top - 8);
  g.fillText('慢', x, bot + 14);
  const edge = bot - (bot - top) * 0.85;
  g.strokeStyle = '#fff';
  g.lineWidth = 1;
  g.setLineDash([2, 2]);
  g.beginPath(); g.moveTo(x - 12, edge); g.lineTo(x + 12, edge); g.stroke();
  g.setLineDash([]);
}

/**
 * view: { lane, zoom, time, ready: { x }, guide: path | null, meter: power | null }
 * ready 有值時，球停在犯規線前等待出手；否則畫模擬中的球。
 */
export function drawScene(g, view) {
  const { lane, zoom, time } = view;
  g.clearRect(0, 0, W, H);
  drawBackdrop(g, time);
  drawLane(g, zoom);
  if (view.guide) drawGuide(g, view.guide, zoom, time);

  const items = [];
  for (const p of lane.pins) {
    if (p.state === 'gone' && p.fade >= 0.45) continue;
    const pt = project(p.x, p.y, zoom);
    let tip = 0;
    let alpha = 1;
    if (p.state !== 'stand') {
      tip = Math.min(1, p.t / 0.22) * p.dir * Math.PI * 0.46;
      if (p.state === 'gone') alpha = Math.max(0, 1 - p.fade / 0.45);
    } else if (p.wobble > 0) tip = Math.sin(p.wobble * 40) * 0.08 * (p.wobble / 0.45);
    items.push({ y: p.y, draw: () => drawPin(g, pt.x, pt.y, pt.s, tip, alpha) });
  }
  const ball = lane.ball;
  if (view.ready) {
    const pt = project(view.ready.x, 0, zoom);
    items.push({ y: 0, draw: () => drawBall(g, pt.x, pt.y, BALL_R * pt.s, 0) });
  } else if (ball && !(ball.done && ball.y > PIT_Y)) {
    const pt = project(ball.x, ball.y, zoom);
    items.push({ y: ball.y, draw: () => drawBall(g, pt.x, pt.y, BALL_R * pt.s, ball.roll) });
  }
  items.sort((a, b) => b.y - a.y).forEach((i) => i.draw());
  if (view.meter !== null && view.meter !== undefined) drawMeter(g, view.meter);
}
