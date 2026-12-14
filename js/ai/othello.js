/** 黑白棋 AI：位置權重 + 行動力 Alpha-Beta，專家級在終局做完全搜尋 */
import { SIZE, movesFor, count } from '../../shared/rules/othello.js';

const W = [
  [120, -20, 20, 5, 5, 20, -20, 120],
  [-20, -40, -5, -5, -5, -5, -40, -20],
  [20, -5, 15, 3, 3, 15, -5, 20],
  [5, -5, 3, 3, 3, 3, -5, 5],
  [5, -5, 3, 3, 3, 3, -5, 5],
  [20, -5, 15, 3, 3, 15, -5, 20],
  [-20, -40, -5, -5, -5, -5, -40, -20],
  [120, -20, 20, 5, 5, 20, -20, 120],
];
export const LEVELS = {
  easy: { depth: 1, random: 0.5, endgame: 0 },
  normal: { depth: 2, random: 0.08, endgame: 0 },
  hard: { depth: 4, random: 0, endgame: 8 },
  expert: { depth: 6, random: 0, endgame: 12 },
};

const other = (c) => (c === 'black' ? 'white' : 'black');

function play(board, move, color) {
  const next = board.map((row) => row.slice());
  next[move.r][move.c] = color;
  for (const f of move.flips) next[f.r][f.c] = color;
  return next;
}

function discDiff(board, color) {
  const n = count(board);
  return color === 'black' ? n.black - n.white : n.white - n.black;
}

function evaluate(board, color) {
  let score = 0;
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (board[r][c]) score += board[r][c] === color ? W[r][c] : -W[r][c];
    }
  }
  return score + (movesFor(board, color).length - movesFor(board, other(color)).length) * 8;
}

function search(board, color, depth, alpha, beta, exact, passed) {
  const moves = movesFor(board, color);
  if (!moves.length) {
    if (passed) return discDiff(board, color) * 1000;
    return -search(board, other(color), depth, -beta, -alpha, exact, true);
  }
  if (depth <= 0 && !exact) return evaluate(board, color);
  moves.sort((a, b) => W[b.r][b.c] - W[a.r][a.c]);
  for (const m of moves) {
    const score = -search(play(board, m, color), other(color), depth - 1, -beta, -alpha, exact, false);
    if (score >= beta) return score;
    if (score > alpha) alpha = score;
  }
  return alpha;
}

export function chooseMove(state, difficulty = 'normal', random = Math.random) {
  const level = LEVELS[difficulty] || LEVELS.normal;
  const color = state.turn;
  const moves = movesFor(state.board, color);
  if (!moves.length) return null;
  if (random() < level.random) {
    const pick = moves[Math.floor(random() * moves.length)];
    return { r: pick.r, c: pick.c };
  }
  const empties = state.board.flat().filter((v) => !v).length;
  const exact = empties <= level.endgame;
  let best = moves[0];
  let alpha = -Infinity;
  moves.sort((a, b) => W[b.r][b.c] - W[a.r][a.c]);
  for (const m of moves) {
    const score = -search(play(state.board, m, color), other(color), level.depth - 1, -Infinity, -alpha, exact, false);
    if (score > alpha) {
      alpha = score;
      best = m;
    }
  }
  return { r: best.r, c: best.c };
}
