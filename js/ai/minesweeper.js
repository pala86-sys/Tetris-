/**
 * 搶地雷 AI：只用看得到的數字推理（不讀地雷位置）。
 * 目標是點到地雷，所以優先點確定有雷的格子，其次點機率最高者。
 */
import { neighbors } from '../../shared/rules/minesweeper.js';

const LEVELS = {
  easy: { sharp: 0.45, subset: false },
  normal: { sharp: 0.85, subset: false },
  hard: { sharp: 1, subset: true },
};

/** 每個數字格給出一條限制：這些未知格裡有 need 顆雷 */
function constraints(state, safe, sure) {
  const { size, cells } = state;
  const list = [];
  cells.forEach((v, i) => {
    if (typeof v !== 'number' || v === 0) return;
    let need = v;
    const unknown = [];
    for (const n of neighbors(size, i)) {
      if (typeof cells[n] === 'string' || sure.has(n)) need--;
      else if (cells[n] === null && !safe.has(n)) unknown.push(n);
    }
    if (unknown.length) list.push({ unknown, need });
  });
  return list;
}

/** 反覆推導確定有雷與確定安全的格子 */
export function deduce(state, subset = true) {
  const safe = new Set();
  const sure = new Set();
  for (let changed = true; changed;) {
    changed = false;
    const settle = ({ unknown, need }) => {
      const target = need === 0 ? safe : need === unknown.length ? sure : null;
      for (const n of unknown) {
        if (target && !target.has(n)) {
          target.add(n);
          changed = true;
        }
      }
    };
    const list = constraints(state, safe, sure);
    list.forEach(settle);
    if (changed || !subset) continue;
    // 子集推理：A 包含於 B 時，B 多出來的格子裡有 needB − needA 顆雷
    for (const a of list) {
      for (const b of list) {
        if (a.unknown.length < b.unknown.length && a.unknown.every((n) => b.unknown.includes(n))) {
          settle({ unknown: b.unknown.filter((n) => !a.unknown.includes(n)), need: b.need - a.need });
        }
      }
    }
  }
  return { safe, sure };
}

export function chooseMove(state, difficulty = 'normal', random = Math.random) {
  const level = LEVELS[difficulty] || LEVELS.normal;
  const { size, cells } = state;
  const hidden = [...cells.keys()].filter((i) => cells[i] === null);
  const toMove = (i) => ({ r: Math.floor(i / size), c: i % size });
  const pick = (list) => toMove(list[Math.floor(random() * list.length)]);
  if (random() >= level.sharp) return pick(hidden);

  const { safe, sure } = deduce(state, level.subset);
  if (sure.size) return pick([...sure]);

  const found = cells.filter((v) => typeof v === 'string').length;
  const open = hidden.filter((i) => !safe.has(i));
  const chance = new Map();
  for (const { unknown, need } of constraints(state, safe, sure)) {
    for (const n of unknown) chance.set(n, Math.max(chance.get(n) || 0, need / unknown.length));
  }
  const density = (state.total - found) / Math.max(1, open.length);
  let best = [];
  let top = -1;
  for (const i of open.length ? open : hidden) {
    const p = chance.get(i) ?? density;
    if (p > top + 1e-9) {
      top = p;
      best = [i];
    } else if (p > top - 1e-9) best.push(i);
  }
  return pick(best);
}
