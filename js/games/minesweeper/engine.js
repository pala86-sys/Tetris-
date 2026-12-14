/**
 * 踩地雷引擎（不依賴 DOM）。
 * 佈雷演算法版本 ms-v1：以種子亂數洗牌所有格子，排除首擊格與其周圍後取前 N 格。
 * 相同種子、尺寸與首擊位置必得相同盤面（每日挑戰依此重現）。
 */
import { seededRandom, shuffle } from '../../../shared/rules/util.js';

export const LAYOUT_VERSION = 'ms-v1';
export const PRESETS = {
  easy: { rows: 9, cols: 9, mines: 10 },
  medium: { rows: 16, cols: 16, mines: 40 },
  hard: { rows: 16, cols: 30, mines: 99 },
  daily: { rows: 16, cols: 16, mines: 40 },
};
export const LIMITS = { min: 5, max: 30, minMines: 1 };

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(Number(v) || lo)));

export function sanitizeCustom({ rows, cols, mines } = {}) {
  const r = clamp(rows, LIMITS.min, LIMITS.max);
  const c = clamp(cols, LIMITS.min, LIMITS.max);
  return { rows: r, cols: c, mines: clamp(mines, LIMITS.minMines, r * c - 9) };
}

export function createGame({ rows, cols, mines, seed = (Math.random() * 2 ** 31) | 0 }) {
  return {
    rows, cols, mines, seed,
    status: 'ready', // ready | playing | won | lost
    flags: 0,
    revealed: 0,
    cells: Array.from({ length: rows * cols }, () => ({ mine: false, open: false, flag: false, n: 0 })),
    exploded: -1,
  };
}

export function neighbors(game, i) {
  const r = Math.floor(i / game.cols);
  const c = i % game.cols;
  const out = [];
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;
      const rr = r + dr;
      const cc = c + dc;
      if (rr >= 0 && rr < game.rows && cc >= 0 && cc < game.cols) out.push(rr * game.cols + cc);
    }
  }
  return out;
}

function placeMines(game, first) {
  const all = Array.from({ length: game.cells.length }, (_, i) => i);
  const safe = new Set([first, ...neighbors(game, first)]);
  let pool = all.filter((i) => !safe.has(i));
  if (pool.length < game.mines) pool = all.filter((i) => i !== first);
  for (const i of shuffle(pool, seededRandom(game.seed)).slice(0, game.mines)) game.cells[i].mine = true;
  game.cells.forEach((cell, i) => { cell.n = neighbors(game, i).filter((j) => game.cells[j].mine).length; });
}

const over = (game) => game.status === 'won' || game.status === 'lost';

function open(game, start, changed) {
  const stack = [start];
  while (stack.length) {
    const i = stack.pop();
    const cell = game.cells[i];
    if (cell.open || cell.flag) continue;
    cell.open = true;
    changed.add(i);
    if (cell.mine) {
      game.status = 'lost';
      game.exploded = i;
      continue;
    }
    game.revealed++;
    if (cell.n === 0) stack.push(...neighbors(game, i));
  }
}

function settle(game, changed) {
  if (game.status === 'lost') {
    game.cells.forEach((cell, i) => { if (cell.mine || cell.flag) changed.add(i); });
  } else if (game.revealed === game.cells.length - game.mines) {
    game.status = 'won';
    game.cells.forEach((cell, i) => {
      if (cell.mine && !cell.flag) {
        cell.flag = true;
        changed.add(i);
      }
    });
    game.flags = game.mines;
  }
  return [...changed];
}

/** 翻開一格；回傳有變動的格子索引 */
export function reveal(game, i) {
  const cell = game.cells[i];
  if (!cell || over(game) || cell.open || cell.flag) return [];
  if (game.status === 'ready') {
    placeMines(game, i);
    game.status = 'playing';
  }
  const changed = new Set();
  open(game, i, changed);
  return settle(game, changed);
}

/** 快速展開：數字格周圍旗數相符時，翻開其餘鄰格 */
export function chord(game, i) {
  const cell = game.cells[i];
  if (!cell || over(game) || !cell.open || !cell.n) return [];
  const around = neighbors(game, i);
  if (around.filter((j) => game.cells[j].flag).length !== cell.n) return [];
  const changed = new Set();
  for (const j of around) open(game, j, changed);
  return settle(game, changed);
}

export function toggleFlag(game, i) {
  const cell = game.cells[i];
  if (!cell || over(game) || cell.open) return [];
  cell.flag = !cell.flag;
  game.flags += cell.flag ? 1 : -1;
  return [i];
}
