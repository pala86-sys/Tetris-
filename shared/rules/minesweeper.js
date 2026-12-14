/**
 * 搶地雷（踩地雷的雙人回合制玩法）：兩人輪流點同一個盤面找地雷。
 * 點到地雷得 1 分並繼續；點到安全格翻開數字、換對手。先找到過半者勝。
 */
import { makeState, shuffle } from './util.js';

export const SEATS = ['red', 'blue'];
/** 邊長 → 地雷數（奇數，不會和局） */
export const SIZES = { 12: 31, 16: 51 };

const other = (color) => (color === 'red' ? 'blue' : 'red');

export function neighbors(size, i) {
  const r = Math.floor(i / size);
  const c = i % size;
  const out = [];
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      const y = r + dr;
      const x = c + dc;
      if ((dr || dc) && y >= 0 && y < size && x >= 0 && x < size) out.push(y * size + x);
    }
  }
  return out;
}

export function create(options = {}, random = Math.random) {
  const size = SIZES[options.size] ? Number(options.size) : 12;
  const total = SIZES[size];
  const mines = shuffle([...Array(size * size).keys()], random).slice(0, total).sort((a, b) => a - b);
  return makeState({
    size,
    total,
    mines,
    // null：未翻開；0–8：已翻開的數字；'red'／'blue'：該方找到的地雷
    cells: Array(size * size).fill(null),
    scores: { red: 0, blue: 0 },
    turn: 'red',
  });
}

export function legalMoves(state) {
  if (state.winner) return [];
  const moves = [];
  state.cells.forEach((v, i) => {
    if (v === null) moves.push({ r: Math.floor(i / state.size), c: i % state.size });
  });
  return moves;
}

export function apply(state, move) {
  const { size } = state;
  const { r, c } = move || {};
  if (state.winner || !Number.isInteger(r) || !Number.isInteger(c) || r < 0 || c < 0 || r >= size || c >= size) return null;
  const index = r * size + c;
  if (state.cells[index] !== null) return null;
  const cells = state.cells.slice();
  const mines = new Set(state.mines);
  const next = { ...state, cells, ply: state.ply + 1, lastMove: { r, c } };
  if (mines.has(index)) {
    cells[index] = state.turn;
    next.scores = { ...state.scores, [state.turn]: state.scores[state.turn] + 1 };
    if (next.scores[state.turn] * 2 > state.total) {
      next.winner = state.turn;
      next.reason = 'majority';
    }
    return next;
  }
  // 翻開；周圍沒有地雷時向外展開
  const queue = [index];
  while (queue.length) {
    const i = queue.pop();
    if (cells[i] !== null) continue;
    const around = neighbors(size, i);
    cells[i] = around.filter((n) => mines.has(n)).length;
    if (cells[i] === 0) queue.push(...around.filter((n) => cells[n] === null));
  }
  next.turn = other(state.turn);
  return next;
}

/** 對局中不送出地雷位置；結束後公開 */
export function view(state) {
  if (state.winner) return state;
  const { mines, ...visible } = state;
  return visible;
}
