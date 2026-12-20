/** 打磚塊的繪圖：全部用 Canvas 畫（邏輯座標 360×480），不使用外部圖檔 */
import { W, H, BRICK_W, BRICK_H, PADDLE_Y, PADDLE_H, BALL_R, ITEMS } from './engine.js';

const FONT = '700 12px system-ui, "Noto Sans TC", "Microsoft JhengHei", sans-serif';

function round(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function background(g, time) {
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#0b1026');
  sky.addColorStop(0.55, '#171046');
  sky.addColorStop(1, '#2a1056');
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  // 星點（位置固定，亮度緩慢閃爍）
  for (let i = 0; i < 46; i++) {
    const x = (i * 97 + 31) % W;
    const y = (i * 53 + 17) % H;
    g.globalAlpha = 0.25 + 0.25 * Math.sin(time * 1.4 + i * 1.7);
    g.fillStyle = '#c4b5fd';
    g.fillRect(x, y, i % 5 === 0 ? 2 : 1, i % 5 === 0 ? 2 : 1);
  }
  g.globalAlpha = 1;
  // 地面的警戒線
  g.strokeStyle = 'rgb(244 63 94 / 0.28)';
  g.setLineDash([6, 8]);
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(0, H - 8);
  g.lineTo(W, H - 8);
  g.stroke();
  g.setLineDash([]);
}

function drawBrick(g, b) {
  const x = b.x + 1;
  const y = b.y + 1;
  const w = BRICK_W - 2;
  const h = BRICK_H - 2;
  if (b.type === 'steel') {
    const grad = g.createLinearGradient(0, y, 0, y + h);
    grad.addColorStop(0, '#94a3b8');
    grad.addColorStop(1, '#334155');
    g.fillStyle = grad;
    round(g, x, y, w, h, 3);
    g.fill();
    g.strokeStyle = '#0f172a';
    g.lineWidth = 1;
    g.stroke();
    g.fillStyle = '#e2e8f0';
    for (const dx of [5, w - 5]) {
      g.beginPath();
      g.arc(x + dx, y + h / 2, 1.5, 0, Math.PI * 2);
      g.fill();
    }
    g.strokeStyle = 'rgb(255 255 255 / 0.22)';
    g.beginPath();
    for (let i = 10; i < w - 8; i += 7) {
      g.moveTo(x + i, y + h - 2);
      g.lineTo(x + i + 5, y + 2);
    }
    g.stroke();
    return;
  }
  const hard = b.type === 'hard';
  const core = b.type === 'core';
  const base = hard ? (b.hp > 1 ? '#cbd5e1' : '#94a3b8') : core ? (b.hp > 2 ? '#ef4444' : '#b91c1c') : b.color;
  const grad = g.createLinearGradient(0, y, 0, y + h);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.18, base);
  grad.addColorStop(1, hard ? '#64748b' : shade(base, -0.32));
  g.fillStyle = grad;
  round(g, x, y, w, h, 3);
  g.fill();
  g.strokeStyle = 'rgb(0 0 0 / 0.35)';
  g.lineWidth = 1;
  g.stroke();
  g.fillStyle = 'rgb(255 255 255 / 0.35)';
  g.fillRect(x + 3, y + 2, w - 6, 2);
  if (b.type === 'bomb') {
    // 爆炸磚：黑色炸彈圖案
    g.fillStyle = '#1c1917';
    g.beginPath();
    g.arc(x + w / 2, y + h / 2 + 0.5, 3.6, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#fef08a';
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(x + w / 2 + 2, y + h / 2 - 2.5);
    g.lineTo(x + w / 2 + 4, y + h / 2 - 4.5);
    g.stroke();
  } else if (b.type === 'gift') {
    // 禮物磚：星星
    g.fillStyle = '#b45309';
    g.font = '700 11px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('★', x + w / 2, y + h / 2 + 0.5);
  } else if (b.type === 'moving') {
    // 滑動磚：左右箭頭
    g.fillStyle = 'rgb(255 255 255 / 0.75)';
    g.font = '700 9px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('◀ ▶', x + w / 2, y + h / 2 + 0.5);
  } else if (core) {
    // 核心磚：用亮點表示剩餘耐久
    g.fillStyle = '#fee2e2';
    for (let i = 0; i < b.hp; i++) {
      g.beginPath();
      g.arc(x + w / 2 + (i - (b.hp - 1) / 2) * 6, y + h / 2 + 0.5, 1.8, 0, Math.PI * 2);
      g.fill();
    }
  }
  if (hard && b.hp < b.maxHp) {
    // 受過一次攻擊：畫出裂痕
    g.strokeStyle = '#1e293b';
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(x + w * 0.35, y);
    g.lineTo(x + w * 0.45, y + h * 0.45);
    g.lineTo(x + w * 0.38, y + h * 0.6);
    g.lineTo(x + w * 0.55, y + h);
    g.stroke();
  }
}

function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v) => Math.max(0, Math.min(255, Math.round(v + 255 * amount)));
  return `rgb(${f(n >> 16)} ${f((n >> 8) & 255)} ${f(n & 255)})`;
}

function drawItem(g, item, time) {
  const def = ITEMS[item.type];
  const bob = Math.sin(time * 6 + item.x) * 1.2;
  const x = item.x - 15;
  const y = item.y - 9 + bob;
  g.shadowColor = def.color;
  g.shadowBlur = 10;
  const grad = g.createLinearGradient(0, y, 0, y + 18);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.25, def.color);
  grad.addColorStop(1, shade(def.color, -0.35));
  g.fillStyle = grad;
  round(g, x, y, 30, 18, 9);
  g.fill();
  g.shadowBlur = 0;
  g.strokeStyle = 'rgb(255 255 255 / 0.85)';
  g.lineWidth = 1.5;
  g.stroke();
  g.fillStyle = '#0f172a';
  g.font = FONT;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(def.letter, item.x, y + 9.5);
}

function drawPaddle(g, game, time) {
  const p = game.paddle;
  const x = p.x - p.w / 2;
  const y = PADDLE_Y - PADDLE_H / 2;
  const fx = game.fx;
  const glow = fx.laser > 0 ? '#f43f5e' : fx.fire > 0 ? '#fb923c' : fx.wide > 0 ? '#38bdf8' : '#a5b4fc';
  g.shadowColor = glow;
  g.shadowBlur = 14;
  const grad = g.createLinearGradient(0, y, 0, y + PADDLE_H);
  grad.addColorStop(0, '#f8fafc');
  grad.addColorStop(0.4, fx.wide > 0 ? '#7dd3fc' : '#c7d2fe');
  grad.addColorStop(1, fx.wide > 0 ? '#0369a1' : '#4338ca');
  g.fillStyle = grad;
  round(g, x, y, p.w, PADDLE_H, PADDLE_H / 2);
  g.fill();
  g.shadowBlur = 0;
  g.strokeStyle = 'rgb(15 23 42 / 0.7)';
  g.lineWidth = 1.5;
  g.stroke();
  // 中央的指示燈
  g.fillStyle = glow;
  g.fillRect(p.x - 10, y + 4, 20, 3);
  if (fx.laser > 0) {
    // 兩側的砲管，快到時間會閃爍
    const blink = fx.laser < 2 && Math.floor(time * 8) % 2 === 0;
    g.fillStyle = blink ? '#fecdd3' : '#f43f5e';
    for (const cx of [x + 7, x + p.w - 7]) g.fillRect(cx - 2.5, y - 8, 5, 9);
  }
}

function drawBall(g, ball, fire) {
  const r = BALL_R;
  g.shadowColor = fire ? '#f97316' : '#67e8f9';
  g.shadowBlur = fire ? 18 : 10;
  const grad = g.createRadialGradient(ball.x - 2, ball.y - 2, 1, ball.x, ball.y, r + 1);
  if (fire) {
    grad.addColorStop(0, '#fffbeb');
    grad.addColorStop(0.5, '#fbbf24');
    grad.addColorStop(1, '#ea580c');
  } else {
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.6, '#a5f3fc');
    grad.addColorStop(1, '#0891b2');
  }
  g.fillStyle = grad;
  g.beginPath();
  g.arc(ball.x, ball.y, r, 0, Math.PI * 2);
  g.fill();
  g.shadowBlur = 0;
}

/**
 * fx：{ time, shake, trails: Map<ball, {x,y}[]>, particles: [{x,y,vx,vy,life,max,color,size}], flash }
 */
export function drawScene(g, game, fx) {
  g.save();
  if (fx.shake > 0) g.translate((Math.random() - 0.5) * fx.shake * 14, (Math.random() - 0.5) * fx.shake * 14);
  background(g, fx.time);
  for (const b of game.bricks) if (b.alive) drawBrick(g, b);

  const fire = game.fx.fire > 0;
  for (const [ball, trail] of fx.trails) {
    trail.forEach((pt, i) => {
      const k = (i + 1) / trail.length;
      g.globalAlpha = k * (fire ? 0.5 : 0.28);
      g.fillStyle = fire ? '#fb923c' : '#67e8f9';
      g.beginPath();
      g.arc(pt.x, pt.y, BALL_R * (0.35 + 0.55 * k), 0, Math.PI * 2);
      g.fill();
    });
    g.globalAlpha = 1;
    void ball;
  }

  for (const it of game.items) drawItem(g, it, fx.time);

  g.fillStyle = '#fecdd3';
  g.shadowColor = '#f43f5e';
  g.shadowBlur = 8;
  for (const b of game.bullets) g.fillRect(b.x - 1.5, b.y - 7, 3, 12);
  g.shadowBlur = 0;

  drawPaddle(g, game, fx.time);
  if (game.phase !== 'clear' && game.phase !== 'over') for (const ball of game.balls) drawBall(g, ball, fire);

  for (const p of fx.particles) {
    g.globalAlpha = Math.max(0, p.life / p.max);
    g.fillStyle = p.color;
    g.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  g.globalAlpha = 1;
  if (fx.flash > 0) {
    g.fillStyle = `rgb(244 63 94 / ${Math.min(0.35, fx.flash)})`;
    g.fillRect(0, 0, W, H);
  }
  g.restore();
}

export { W, H };
