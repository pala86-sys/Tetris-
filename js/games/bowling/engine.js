/**
 * 保齡球物理（純資料、不依賴畫面）。
 * 單位：公尺、秒。x 為球道橫向（0 在中線，向右為正），y 為由犯規線往球瓶的距離。
 * 球與瓶都是圓；站著的瓶被撞到夠快才會倒，倒下的瓶會滑動並撞倒其他瓶。
 * 所有隨機都由種子與計數器決定，相同種子＋相同投球會得到相同結果。
 */
import { seededRandom } from '../../../shared/rules/util.js';

export const HALF = 0.53; // 球道半寬（約 1.06 m）
export const HEAD_Y = 18.29; // 1 號瓶距犯規線
export const PIT_Y = 19.95; // 球溝後方的坑
export const BALL_R = 0.109;
export const PIN_R = 0.06;
export const SPACING = 0.3048;
export const ROW = (SPACING * Math.sqrt(3)) / 2;
export const POS_MAX = 0.45;
export const AIM_MAX = 0.09;
export const HOOK_MAX = 2;

/** 球道難度：瓶被撞倒所需的最低速度（越低越容易倒）、出手誤差（弧度）與是否顯示引導線 */
export const LANES = {
  easy: { name: '簡單', thr: 0.25, noise: 0.004, guide: true },
  normal: { name: '普通', thr: 0.7, noise: 0.007, guide: true },
  hard: { name: '困難', thr: 1.4, noise: 0.012, guide: false },
};
export const LANE_NAMES = { easy: '簡單', normal: '普通', hard: '困難' };

const STEP = 1 / 240;
const BALL_MASS = 7;
const PIN_MASS = 1.6;
const E_BALL = 0.55;
const E_PIN = 0.6;
const HOOK_ACC = 0.5;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const smooth = (t) => { const c = clamp(t, 0, 1); return c * c * (3 - 2 * c); };

export function rack() {
  const pins = [];
  let id = 1;
  for (let r = 0; r < 4; r++) {
    for (let k = 0; k <= r; k++) {
      const x = (k - r / 2) * SPACING;
      const y = HEAD_Y + r * ROW;
      pins.push({ id: id++, x, y, hx: x, hy: y, vx: 0, vy: 0, state: 'stand', t: 0, dir: 1, wobble: 0, fade: 0 });
    }
  }
  return pins;
}

export function createLane({ seed = 1, lane = 'normal' } = {}) {
  return {
    seed: seed >>> 0, draws: 0, lane: LANES[lane] ? lane : 'normal', thr: (LANES[lane] || LANES.normal).thr,
    pins: rack(), ball: null, phase: 'idle', acc: 0, rollTime: 0, settle: 0, events: [],
  };
}

const rand = (lane) => seededRandom((lane.seed ^ Math.imul(++lane.draws, 0x9e3779b1)) >>> 0)();
export const standingIds = (lane) => lane.pins.filter((p) => p.state === 'stand').map((p) => p.id);

/** 球的運動：進入後段（油少）才開始轉彎，速度略有衰減 */
function stepBall(b, dt) {
  if (b.gutter) {
    b.vx = 0;
  } else {
    b.vx += b.hook * HOOK_ACC * smooth((b.y - 7) / 9) * dt;
    const sp = Math.hypot(b.vx, b.vy) || 1;
    b.vx *= b.speed / sp;
    b.vy *= b.speed / sp;
  }
  b.speed *= 1 - 0.02 * dt;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  b.roll += Math.hypot(b.vx, b.vy) * dt;
}

function makeBall({ x, angle, power, hook }, jitter = 0) {
  const a = clamp(angle, -AIM_MAX, AIM_MAX) + jitter;
  const speed = 4.8 + 4.2 * clamp(power, 0, 1);
  return {
    x: clamp(x, -POS_MAX, POS_MAX), y: 0, vx: Math.sin(a) * speed, vy: Math.cos(a) * speed,
    speed, hook: clamp(Math.round(hook), -HOOK_MAX, HOOK_MAX), gutter: false, done: false, roll: 0,
  };
}

/** 引導線：只算球本身的路徑（不含瓶），供瞄準畫面使用 */
export function previewPath(params) {
  const b = makeBall(params);
  const out = [{ x: b.x, y: 0 }];
  let n = 0;
  while (b.y < HEAD_Y + 0.3 && n++ < 4000) {
    stepBall(b, STEP);
    if (!b.gutter && Math.abs(b.x) > HALF) b.gutter = true;
    if (n % 40 === 0) out.push({ x: b.x, y: b.y });
  }
  out.push({ x: b.x, y: b.y });
  return out;
}

/** 投出一球；power 0–1，angle 為弧度（正值偏右），hook −2…2 */
export function launch(lane, params) {
  if (lane.phase !== 'idle') return false;
  // 出手總有一點誤差，太用力（超過 85%）準度會更差
  const wild = LANES[lane.lane].noise + Math.max(0, params.power - 0.85) * 0.14;
  const jitter = (rand(lane) - 0.5) * 2 * wild;
  lane.ball = makeBall({ ...params, x: params.x + (rand(lane) - 0.5) * 0.02 }, jitter);
  lane.phase = 'rolling';
  lane.rollTime = 0;
  lane.settle = 0;
  lane.acc = 0;
  lane.events.push({ type: 'launch' });
  return true;
}

/** 下一球：reset 為 true 時重新擺滿十瓶，否則只清掉倒下的 */
export function prepareNext(lane, reset) {
  if (reset) lane.pins = rack();
  else {
    lane.pins = lane.pins.filter((p) => p.state === 'stand');
    lane.pins.forEach((p) => { p.vx = p.vy = 0; p.wobble = 0; });
  }
  lane.ball = null;
  lane.phase = 'idle';
  lane.events.push({ type: 'ready' });
}

function knockCheck(lane, p) {
  if (p.state !== 'stand') return;
  const v = Math.hypot(p.vx, p.vy);
  if (v > lane.thr) {
    p.state = 'down';
    p.t = 0;
    p.dir = p.vx >= 0 ? 1 : -1;
    lane.events.push({ type: 'pin', id: p.id, v });
  } else {
    p.vx = p.vy = 0;
    if (v > 0.02) p.wobble = 0.45;
  }
}

function rotate(p, angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  [p.vx, p.vy] = [p.vx * c - p.vy * s, p.vx * s + p.vy * c];
}

function ballVsPins(lane, b) {
  for (const p of lane.pins) {
    if (p.state === 'gone') continue;
    const dx = p.x - b.x;
    const dy = p.y - b.y;
    const d = Math.hypot(dx, dy);
    const min = BALL_R + PIN_R;
    if (d >= min || d === 0) continue;
    const nx = dx / d;
    const ny = dy / d;
    const over = min - d;
    if (p.state === 'down') { p.x += nx * over; p.y += ny * over; }
    const rel = (b.vx - p.vx) * nx + (b.vy - p.vy) * ny;
    if (rel <= 0) continue;
    const j = ((1 + E_BALL) * rel) / (1 / BALL_MASS + 1 / PIN_MASS);
    b.vx -= (j / BALL_MASS) * nx;
    b.vy -= (j / BALL_MASS) * ny;
    p.vx += (j / PIN_MASS) * nx;
    p.vy += (j / PIN_MASS) * ny;
    rotate(p, (rand(lane) - 0.5) * 0.3);
    b.speed = Math.hypot(b.vx, b.vy);
    knockCheck(lane, p);
  }
}

function pinsVsPins(lane) {
  const list = lane.pins.filter((p) => p.state !== 'gone');
  for (let i = 0; i < list.length; i++) {
    for (let k = i + 1; k < list.length; k++) {
      const a = list[i];
      const c = list[k];
      if (a.state === 'stand' && c.state === 'stand') continue;
      const dx = c.x - a.x;
      const dy = c.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = PIN_R * 2;
      if (d >= min || d === 0) continue;
      const nx = dx / d;
      const ny = dy / d;
      const over = min - d;
      if (a.state === 'stand') { c.x += nx * over; c.y += ny * over; }
      else if (c.state === 'stand') { a.x -= nx * over; a.y -= ny * over; }
      else { a.x -= (nx * over) / 2; a.y -= (ny * over) / 2; c.x += (nx * over) / 2; c.y += (ny * over) / 2; }
      const rel = (a.vx - c.vx) * nx + (a.vy - c.vy) * ny;
      if (rel <= 0) continue;
      const j = ((1 + E_PIN) * rel) / 2;
      a.vx -= j * nx; a.vy -= j * ny;
      c.vx += j * nx; c.vy += j * ny;
      rotate(c, (rand(lane) - 0.5) * 0.3);
      knockCheck(lane, a);
      knockCheck(lane, c);
    }
  }
}

function stepPins(lane, dt) {
  const damp = Math.exp(-3 * dt);
  for (const p of lane.pins) {
    if (p.state === 'gone') { p.fade += dt; continue; }
    if (p.state === 'stand') { p.wobble = Math.max(0, p.wobble - dt); continue; }
    if (p.state !== 'down') continue;
    p.t += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= damp;
    p.vy *= damp;
    const speed = Math.hypot(p.vx, p.vy);
    if (Math.abs(p.x) > HALF + 0.14 || p.y > PIT_Y + 0.05 || (speed < 0.05 && p.t > 0.6) || p.t > 2.4) p.state = 'gone';
  }
}

function step(lane) {
  const b = lane.ball;
  if (!b.done) {
    stepBall(b, STEP);
    if (!b.gutter && Math.abs(b.x) > HALF && b.y < HEAD_Y - 1) {
      b.gutter = true;
      b.x = Math.sign(b.x) * (HALF + 0.07);
      lane.events.push({ type: 'gutter' });
    } else if (!b.gutter && Math.abs(b.x) > HALF + 0.02) {
      b.gutter = true; // 球在瓶區邊緣掉進溝：不再碰瓶
      lane.events.push({ type: 'gutter' });
    }
    if (!b.gutter) ballVsPins(lane, b);
    else if (Math.abs(b.x) < HALF + 0.07) b.x = Math.sign(b.x || 1) * (HALF + 0.07);
    if (b.y > PIT_Y || b.speed < 0.3) b.done = true;
  }
  pinsVsPins(lane);
  stepPins(lane, STEP);
  lane.rollTime += STEP;
}

/** 推進模擬 dt 秒；結束時送出 end 事件（knocked 為這一球倒下的瓶號） */
export function update(lane, dt) {
  if (lane.phase === 'settled') {
    for (const p of lane.pins) if (p.state === 'gone') p.fade += dt; // 倒下的瓶淡出
    return;
  }
  if (lane.phase !== 'rolling') return;
  lane.acc += Math.min(dt, 0.1);
  let n = 0;
  while (lane.acc >= STEP && n++ < 40 && lane.phase === 'rolling') {
    lane.acc -= STEP;
    step(lane);
    const moving = lane.pins.some((p) => p.state === 'down');
    if (lane.ball.done && !moving) lane.settle += STEP;
    else lane.settle = 0;
    if (lane.settle > 0.4 || lane.rollTime > 9) {
      lane.pins.forEach((p) => { if (p.state === 'down') p.state = 'gone'; });
      lane.ball.done = true;
      lane.phase = 'settled';
      const knocked = lane.pins.filter((p) => p.state === 'gone').map((p) => p.id);
      lane.events.push({ type: 'end', knocked, gutter: lane.ball.gutter });
    }
  }
}

export function drain(lane) {
  const out = lane.events;
  lane.events = [];
  return out;
}
