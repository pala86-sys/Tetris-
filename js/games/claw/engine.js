/**
 * 夾娃娃機物理與規則（純資料、可序列化、不依賴畫面）。
 * 座標：x 由左到右 0–1，z 由後到前 0–1；出口在左前角。
 * 所有隨機都由種子與計數器決定，相同種子＋相同操作會得到相同結果。
 */
import { seededRandom } from '../../../shared/rules/util.js';

export const KINDS = [
  { id: 'bear', name: '小熊', points: 1, r: 0.075, weight: 5 },
  { id: 'bunny', name: '兔兔', points: 1, r: 0.072, weight: 5 },
  { id: 'duck', name: '小鴨', points: 1, r: 0.07, weight: 5 },
  { id: 'cat', name: '小貓', points: 2, r: 0.074, weight: 3 },
  { id: 'panda', name: '熊貓', points: 3, r: 0.085, weight: 2 },
];
/** 夾力（越大越容易夾住）；難度越高夾力越弱 */
export const GRIP = { easy: 0.85, normal: 0.6, hard: 0.4 };
export const GRIP_NAMES = { easy: '強', normal: '中', hard: '弱' };
export const CHUTE = { x: 0.2, z: 0.78 };
export const CHUTE_AIM = { x: 0.09, z: 0.89 };
export const HOME = { x: 0.5, z: 0.5 };
export const GRAB_R = 0.085;
export const LIMITS = { x: [0.06, 0.94], z: [0.08, 0.92] };

const T = { down: 0.9, close: 0.55, up: 0.95, release: 0.55 };
const SPEED = { move: 0.5, carry: 0.5, back: 0.9 };

const rand = (m) => seededRandom((m.seed ^ Math.imul(++m.draws, 0x9e3779b1)) >>> 0)();
const clamp = (v, [lo, hi]) => Math.min(hi, Math.max(lo, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const inChute = (t) => t.x < CHUTE.x - 0.03 && t.z > CHUTE.z + 0.04;

function pickKind(m) {
  let roll = rand(m) * KINDS.reduce((s, k) => s + k.weight, 0);
  for (let i = 0; i < KINDS.length; i++) {
    roll -= KINDS[i].weight;
    if (roll < 0) return i;
  }
  return 0;
}

export function createMachine({ seed = 1, grip = 'normal', count = 14 } = {}) {
  const m = {
    seed: seed >>> 0,
    grip: GRIP[grip] ? grip : 'normal',
    draws: 0,
    nextId: 1,
    toys: [],
    dropping: [],
    claw: { x: HOME.x, z: HOME.z, phase: 'idle', t: 0, drop: 0, open: 1, held: [], won: [] },
    events: [],
  };
  const flat = Math.ceil(count * 0.78);
  for (let tries = 0; m.toys.length < flat && tries < 400; tries++) {
    const toy = { id: m.nextId, kind: pickKind(m), x: 0.1 + rand(m) * 0.8, z: 0.08 + rand(m) * 0.62, layer: 0, tilt: rand(m) - 0.5, fallY: 0 };
    const r = KINDS[toy.kind].r;
    const free = m.toys.every((o) => dist(o, toy) > (r + KINDS[o.kind].r) * 0.9) && !(toy.x < 0.3 && toy.z > 0.6);
    if (!free) continue;
    m.nextId++;
    m.toys.push(toy);
  }
  // 其餘疊在兩隻之間或某隻身上
  for (let tries = 0; m.toys.length < count && tries < 200; tries++) {
    const base = m.toys.filter((t) => t.layer === 0);
    const a = base[Math.floor(rand(m) * base.length)];
    const b = base.filter((o) => o !== a && dist(o, a) < (KINDS[o.kind].r + KINDS[a.kind].r) * 1.4)[0];
    const toy = {
      id: m.nextId, kind: pickKind(m), layer: 1, tilt: rand(m) - 0.5, fallY: 0,
      x: b ? (a.x + b.x) / 2 : a.x + (rand(m) - 0.5) * 0.03,
      z: b ? (a.z + b.z) / 2 : a.z - 0.02,
    };
    if (m.toys.some((o) => o.layer === 1 && dist(o, toy) < 0.09)) continue;
    m.nextId++;
    m.toys.push(toy);
  }
  return m;
}

/** 推開重疊的娃娃（毛絨絨可以稍微壓在一起） */
function relax(m, passes = 4) {
  for (let p = 0; p < passes; p++) {
    for (const a of m.toys) {
      if (a.held) continue;
      for (const b of m.toys) {
        if (b.held || b.id <= a.id || a.layer !== b.layer) continue;
        const min = (KINDS[a.kind].r + KINDS[b.kind].r) * 0.82;
        let d = dist(a, b);
        if (d >= min) continue;
        let nx = (b.x - a.x) / (d || 1);
        let nz = (b.z - a.z) / (d || 1);
        if (!d) {
          const angle = rand(m) * Math.PI * 2;
          nx = Math.cos(angle);
          nz = Math.sin(angle);
          d = 0;
        }
        const push = (min - d) / 2;
        a.x -= nx * push;
        a.z -= nz * push;
        b.x += nx * push;
        b.z += nz * push;
      }
    }
    for (const t of m.toys) {
      if (t.held) continue;
      t.x = Math.min(0.95, Math.max(0.05, t.x));
      t.z = Math.min(0.94, Math.max(0.07, t.z));
    }
  }
}

/** 下面沒有支撐的上層娃娃會掉到地上 */
function settle(m) {
  for (const t of m.toys) {
    if (t.held || t.layer !== 1) continue;
    const supported = m.toys.some((o) => !o.held && o.layer === 0 && dist(o, t) < (KINDS[o.kind].r + KINDS[t.kind].r) * 0.95);
    if (!supported) {
      t.layer = 0;
      t.fallY = 0.25;
      m.events.push({ type: 'fall' });
    }
  }
  relax(m);
  // 被推進出口的娃娃也算夾到
  for (const t of m.toys.filter((o) => !o.held && o.layer === 0 && inChute(o))) win(m, t, false);
}

function win(m, toy, animate = true) {
  m.toys = m.toys.filter((t) => t !== toy);
  m.claw.won.push(toy.kind);
  if (animate) m.dropping.push({ kind: toy.kind, t: 0, x: CHUTE_AIM.x, z: CHUTE_AIM.z });
  m.events.push({ type: 'prize', kind: toy.kind });
}

function slip(m, entry) {
  const toy = m.toys.find((t) => t.id === entry.id);
  m.claw.held = m.claw.held.filter((h) => h !== entry);
  if (!toy) return;
  toy.held = false;
  toy.layer = 0;
  toy.x = m.claw.x + (rand(m) - 0.5) * 0.07;
  toy.z = m.claw.z + (rand(m) - 0.5) * 0.07;
  toy.fallY = 1 - m.claw.drop;
  m.events.push({ type: 'slip' });
  settle(m);
}

/** 爪子合起來的瞬間：決定夾到哪些娃娃、夾得牢不牢 */
function grab(m) {
  const c = m.claw;
  const near = m.toys
    .map((t) => ({ t, d: dist(t, c) }))
    .filter((o) => o.d <= GRAB_R * 1.15)
    .sort((a, b) => (b.t.layer - a.t.layer) || (a.d - b.d))
    .slice(0, 2);
  const topCovered = near.some((o) => o.t.layer === 1);
  near.forEach(({ t, d }, i) => {
    const kind = KINDS[t.kind];
    let p = GRIP[m.grip] * (1 - 0.5 * (d / GRAB_R)) * (kind.r > 0.08 ? 0.85 : 1) * (i ? 0.65 : 1) * (topCovered && t.layer === 0 ? 0.6 : 1);
    p = Math.min(0.95, Math.max(0.05, p));
    const entry = { id: t.id, phase: null, at: 0 };
    if (rand(m) > p) {
      entry.phase = rand(m) < 0.65 ? 'up' : 'carry';
      entry.at = 0.15 + rand(m) * 0.8;
    } else if (rand(m) < (m.grip === 'easy' ? 0.03 : 0.1)) {
      // 牢牢夾住的娃娃，搬運途中偶爾還是會晃掉
      entry.phase = 'carry';
      entry.at = 0.2 + rand(m) * 0.7;
    }
    t.held = true;
    c.held.push(entry);
  });
  m.events.push({ type: 'grab', count: c.held.length });
}

/** 爪尖放下時把附近的娃娃撥開 */
function jostle(m, dt) {
  const c = m.claw;
  if (c.drop < 0.55) return;
  for (const t of m.toys) {
    if (t.held || (t.layer === 0 && c.drop < 0.8)) continue;
    const d = dist(t, c);
    const reach = GRAB_R * 1.25;
    if (d < reach && d > 0) {
      const push = (reach - d) * dt * 2.2;
      t.x += ((t.x - c.x) / d) * push;
      t.z += ((t.z - c.z) / d) * push;
    }
  }
  relax(m, 2);
}

function moveToward(c, target, speed, dt) {
  const d = Math.hypot(target.x - c.x, target.z - c.z);
  const step = speed * dt;
  if (d <= step) {
    c.x = target.x;
    c.z = target.z;
    return true;
  }
  c.x += ((target.x - c.x) / d) * step;
  c.z += ((target.z - c.z) / d) * step;
  return false;
}

/** 按下放爪鈕 */
export function startDrop(m) {
  if (m.claw.phase !== 'idle') return false;
  m.claw.phase = 'down';
  m.claw.t = 0;
  m.claw.won = [];
  m.events.push({ type: 'drop' });
  return true;
}

export const isBusy = (m) => m.claw.phase !== 'idle';

/** input：搖桿 { x, z }，各為 −1 到 1 */
export function update(m, dt, input = { x: 0, z: 0 }) {
  dt = Math.min(dt, 0.05);
  const c = m.claw;
  for (const t of m.toys) if (t.fallY > 0) t.fallY = Math.max(0, t.fallY - dt * 1.8);
  m.dropping = m.dropping.filter((d) => (d.t += dt) < 0.9);
  switch (c.phase) {
    case 'idle':
      c.x = clamp(c.x + Math.max(-1, Math.min(1, input.x || 0)) * SPEED.move * dt, LIMITS.x);
      c.z = clamp(c.z + Math.max(-1, Math.min(1, input.z || 0)) * SPEED.move * dt, LIMITS.z);
      break;
    case 'down':
      c.drop = Math.min(1, c.drop + dt / T.down);
      jostle(m, dt);
      if (c.drop >= 1) {
        c.phase = 'closing';
        c.t = 0;
        grab(m);
      }
      break;
    case 'closing':
      c.t += dt;
      c.open = 1 - 0.85 * Math.min(1, c.t / T.close);
      if (c.t >= T.close) {
        c.phase = 'up';
        c.t = 0;
      }
      break;
    case 'up': {
      c.t += dt;
      const progress = Math.min(1, c.t / T.up);
      c.drop = 1 - progress;
      for (const e of [...c.held]) if (e.phase === 'up' && e.at <= progress) slip(m, e);
      if (progress >= 1) {
        c.phase = c.held.length ? 'carry' : 'return';
        c.t = 0;
        c.from = { x: c.x, z: c.z };
      }
      break;
    }
    case 'carry': {
      const done = moveToward(c, CHUTE_AIM, SPEED.carry, dt);
      const total = Math.hypot(CHUTE_AIM.x - c.from.x, CHUTE_AIM.z - c.from.z) || 1;
      const progress = 1 - Math.hypot(CHUTE_AIM.x - c.x, CHUTE_AIM.z - c.z) / total;
      for (const e of [...c.held]) if (e.phase === 'carry' && e.at <= progress) slip(m, e);
      if (!c.held.length) c.phase = 'return';
      else if (done) {
        c.phase = 'release';
        c.t = 0;
      }
      break;
    }
    case 'release':
      c.t += dt;
      c.open = Math.min(1, 0.15 + (c.t / T.release) * 0.85 * 2);
      if (c.held.length && c.t >= 0.15) {
        for (const e of c.held) {
          const toy = m.toys.find((t) => t.id === e.id);
          if (toy) win(m, toy);
        }
        c.held = [];
      }
      if (c.t >= T.release) c.phase = 'return';
      break;
    case 'return': {
      c.open = Math.min(1, c.open + dt * 2);
      if (moveToward(c, HOME, SPEED.back, dt) && c.open >= 1) {
        c.phase = 'idle';
        c.drop = 0;
        m.events.push({ type: 'end', won: c.won.slice() });
      }
      break;
    }
    default:
  }
}

export function drain(m) {
  const events = m.events;
  m.events = [];
  return events;
}

export const pointsOf = (kinds) => kinds.reduce((sum, k) => sum + KINDS[k].points, 0);
