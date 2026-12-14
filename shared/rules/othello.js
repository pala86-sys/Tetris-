import { makeState, cloneBoard } from './util.js';

export const SIZE = 8;
export const SEATS = ['black', 'white'];
const DIRS = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];

const other = (color) => (color === 'black' ? 'white' : 'black');
const inBoard = (r, c) => r >= 0 && r < SIZE && c >= 0 && c < SIZE;

export function flipsFor(board, r, c, color) {
  if (board[r][c]) return [];
  const opp = other(color);
  const all = [];
  for (const [dr, dc] of DIRS) {
    let nr = r + dr;
    let nc = c + dc;
    const line = [];
    while (inBoard(nr, nc) && board[nr][nc] === opp) {
      line.push({ r: nr, c: nc });
      nr += dr;
      nc += dc;
    }
    if (line.length && inBoard(nr, nc) && board[nr][nc] === color) all.push(...line);
  }
  return all;
}

export function movesFor(board, color) {
  const moves = [];
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const flips = flipsFor(board, r, c, color);
      if (flips.length) moves.push({ r, c, flips });
    }
  }
  return moves;
}

export function count(board) {
  let black = 0;
  let white = 0;
  for (const row of board) {
    for (const cell of row) {
      if (cell === 'black') black++;
      else if (cell === 'white') white++;
    }
  }
  return { black, white };
}

export function create() {
  const board = Array.from({ length: SIZE }, () => Array(SIZE).fill(null));
  board[3][3] = board[4][4] = 'white';
  board[3][4] = board[4][3] = 'black';
  return makeState({ board, turn: 'black', passed: null, flipped: [] });
}

export function legalMoves(state) {
  return state.winner ? [] : movesFor(state.board, state.turn);
}

export function apply(state, move) {
  if (state.winner || !Number.isInteger(move?.r) || !Number.isInteger(move?.c) || !inBoard(move.r, move.c)) return null;
  const color = state.turn;
  const flips = flipsFor(state.board, move.r, move.c, color);
  if (!flips.length) return null;
  const board = cloneBoard(state.board);
  board[move.r][move.c] = color;
  for (const f of flips) board[f.r][f.c] = color;
  const next = {
    ...state,
    board,
    turn: other(color),
    ply: state.ply + 1,
    lastMove: { r: move.r, c: move.c },
    flipped: flips,
    passed: null,
  };
  if (!movesFor(board, next.turn).length) {
    if (movesFor(board, color).length) {
      next.passed = next.turn;
      next.turn = color;
    } else {
      const { black, white } = count(board);
      next.winner = black === white ? 'draw' : black > white ? 'black' : 'white';
      next.reason = 'count';
    }
  }
  return next;
}

export const view = (state) => state;
