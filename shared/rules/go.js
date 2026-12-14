/**
 * 圍棋：中國數子法（子空皆地）、白方貼 7.5 目、禁自殺、禁全局同形（打劫）。
 * 雙方連續虛手後進入點目：標記死子，雙方確認後定勝負。
 */
import { makeState, cloneBoard } from './util.js';

export const SEATS = ['black', 'white'];
export const SIZES = [9, 13, 19];
export const KOMI = 7.5;
export const FILES = 'ABCDEFGHJKLMNOPQRST'; // 依圍棋慣例略過 I

const other = (color) => (color === 'black' ? 'white' : 'black');
export const notation = (size, r, c) => `${FILES[c]}${size - r}`;

function neighbors(size, i) {
  const out = [];
  const r = Math.floor(i / size);
  const c = i % size;
  if (r > 0) out.push(i - size);
  if (r < size - 1) out.push(i + size);
  if (c > 0) out.push(i - 1);
  if (c < size - 1) out.push(i + 1);
  return out;
}

const at = (board, size, i) => board[Math.floor(i / size)][i % size];

/** 與 i 相連的同色棋子與其氣 */
export function group(board, size, i) {
  const color = at(board, size, i);
  const stones = [i];
  const seen = new Set(stones);
  const liberties = new Set();
  for (let k = 0; k < stones.length; k++) {
    for (const n of neighbors(size, stones[k])) {
      const v = at(board, size, n);
      if (!v) liberties.add(n);
      else if (v === color && !seen.has(n)) {
        seen.add(n);
        stones.push(n);
      }
    }
  }
  return { stones, liberties };
}

/** 盤面指紋（打劫與全局同形判定用） */
export function positionKey(board) {
  let a = 2166136261;
  let b = 5381;
  for (const row of board) {
    for (const cell of row) {
      const v = cell === 'black' ? 1 : cell === 'white' ? 2 : 0;
      a = Math.imul(a ^ v, 16777619);
      b = (Math.imul(b, 33) + v + 7) | 0;
    }
  }
  return `${(a >>> 0).toString(36)}.${(b >>> 0).toString(36)}`;
}

/** 試下一手；回傳 { board, captured } 或 { error: 'occupied'｜'suicide'｜'ko' } */
export function tryPlay(state, r, c) {
  const { size } = state;
  if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || r >= size || c < 0 || c >= size || state.board[r][c]) {
    return { error: 'occupied' };
  }
  const board = cloneBoard(state.board);
  const color = state.turn;
  const i = r * size + c;
  board[r][c] = color;
  let captured = 0;
  for (const n of neighbors(size, i)) {
    if (at(board, size, n) !== other(color)) continue;
    const g = group(board, size, n);
    if (g.liberties.size) continue;
    for (const s of g.stones) board[Math.floor(s / size)][s % size] = null;
    captured += g.stones.length;
  }
  if (!group(board, size, i).liberties.size) return { error: 'suicide' };
  if (state.history.includes(positionKey(board))) return { error: 'ko' };
  return { board, captured };
}

export const isLegal = (state, r, c) => !state.winner && state.phase === 'play' && !tryPlay(state, r, c).error;

export function legalMoves(state) {
  if (state.winner || state.phase !== 'play') return [];
  const moves = [];
  for (let r = 0; r < state.size; r++) {
    for (let c = 0; c < state.size; c++) if (isLegal(state, r, c)) moves.push({ r, c });
  }
  moves.push({ pass: true });
  return moves;
}

/** 數子：活子加上只鄰接單一顏色的空點；死子視為已提走 */
export function areaScore(board, size, komi, dead = []) {
  const gone = new Set(dead);
  const value = (i) => (gone.has(i) ? null : at(board, size, i));
  const owner = Array.from({ length: size * size }, (_, i) => value(i));
  const seen = new Set();
  for (let i = 0; i < size * size; i++) {
    if (value(i) || seen.has(i)) continue;
    const region = [i];
    const border = new Set();
    seen.add(i);
    for (let k = 0; k < region.length; k++) {
      for (const n of neighbors(size, region[k])) {
        const v = value(n);
        if (v) border.add(v);
        else if (!seen.has(n)) {
          seen.add(n);
          region.push(n);
        }
      }
    }
    if (border.size === 1) for (const p of region) owner[p] = [...border][0];
  }
  const black = owner.filter((v) => v === 'black').length;
  const white = owner.filter((v) => v === 'white').length + komi;
  return { black, white, owner };
}

export function create(options = {}) {
  const size = SIZES.includes(options.size) ? options.size : 9;
  const board = Array.from({ length: size }, () => Array(size).fill(null));
  return makeState({
    board,
    size,
    komi: KOMI,
    turn: 'black',
    phase: 'play',
    passes: 0,
    captures: { black: 0, white: 0 },
    history: [positionKey(board)],
    moves: [],
    dead: [],
    agreed: { black: false, white: false },
    rev: 0,
  });
}

const enterScoring = (state) => ({
  ...state, phase: 'score', dead: [], agreed: { black: false, white: false }, rev: state.rev + 1,
});

export function apply(state, move) {
  if (state.winner || state.phase !== 'play' || !move) return null;
  const color = state.turn;
  const base = { ...state, turn: other(color), ply: state.ply + 1 };
  let next;
  if (move.pass === true) {
    next = { ...base, passes: state.passes + 1, lastMove: null, moves: [...state.moves, '虛手'] };
    if (next.passes >= 2) return enterScoring(next);
  } else {
    const result = tryPlay(state, move.r, move.c);
    if (result.error) return null;
    next = {
      ...base,
      board: result.board,
      passes: 0,
      lastMove: { r: move.r, c: move.c },
      captures: { ...state.captures, [color]: state.captures[color] + result.captured },
      history: [...state.history, positionKey(result.board)],
      moves: [...state.moves, notation(state.size, move.r, move.c)],
    };
  }
  // 安全上限：過長的對局直接進入點目
  return next.ply >= state.size * state.size * 3 ? enterScoring(next) : next;
}

/** 只接受有棋子的點，並擴及整塊棋 */
function expand(state, indexes) {
  const out = new Set();
  for (const i of indexes) {
    if (!Number.isInteger(i) || i < 0 || i >= state.size * state.size || !at(state.board, state.size, i) || out.has(i)) continue;
    group(state.board, state.size, i).stones.forEach((s) => out.add(s));
  }
  return [...out].sort((a, b) => a - b);
}

const changeDead = (state, dead) => ({ ...state, dead, agreed: { black: false, white: false }, rev: state.rev + 1 });

export function setDead(state, indexes) {
  if (state.winner || state.phase !== 'score' || !Array.isArray(indexes) || indexes.length > state.size * state.size) return null;
  return changeDead(state, expand(state, indexes));
}

export function toggleDead(state, r, c) {
  if (state.winner || state.phase !== 'score' || !state.board[r]?.[c]) return null;
  const { stones } = group(state.board, state.size, r * state.size + c);
  const dead = new Set(state.dead);
  const marked = dead.has(r * state.size + c);
  stones.forEach((s) => (marked ? dead.delete(s) : dead.add(s)));
  return changeDead(state, [...dead].sort((a, b) => a - b));
}

export function confirm(state, color) {
  if (state.winner || state.phase !== 'score' || !SEATS.includes(color)) return null;
  const agreed = { ...state.agreed, [color]: true };
  const next = { ...state, agreed };
  if (agreed.black && agreed.white) {
    const { black, white } = areaScore(state.board, state.size, state.komi, state.dead);
    next.winner = black > white ? 'black' : 'white';
    next.reason = 'score';
    next.score = { black, white };
  }
  return next;
}

/** 對死活有爭議時回到對局 */
export function resume(state) {
  if (state.winner || state.phase !== 'score') return null;
  return { ...state, phase: 'play', passes: 0, dead: [], agreed: { black: false, white: false }, rev: state.rev + 1 };
}

export const view = (state) => state;
