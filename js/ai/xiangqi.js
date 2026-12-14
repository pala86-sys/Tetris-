/** 象棋 AI：Negamax + Alpha-Beta + 迭代加深 */
import { ROWS, COLS, pieceMoves, makeMove, unmakeMove, movesFor } from '../../shared/rules/xiangqi.js';

const VALUE = { K: 100000, R: 900, C: 450, N: 400, B: 200, A: 200, P: 100 };
const MATE = 1_000_000;
export const LEVELS = {
  easy: { depth: 1, timeMs: 300, quiet: false, random: 0.4 },
  normal: { depth: 2, timeMs: 900, quiet: true, random: 0.05 },
  hard: { depth: 4, timeMs: 1500, quiet: true, random: 0 },
  expert: { depth: 6, timeMs: 3500, quiet: true, random: 0 },
};

const other = (c) => (c === 'red' ? 'black' : 'red');

function positional(type, color, r, c) {
  const advance = color === 'red' ? 9 - r : r;
  const center = 4 - Math.abs(c - 4);
  if (type === 'P') return advance >= 5 ? 80 + center * 10 + (advance - 5) * 10 : 0;
  if (type === 'N') return center * 8 + Math.min(advance, 7) * 6;
  if (type === 'C') return center * 6;
  if (type === 'R') return advance * 4 + center * 2;
  return 0;
}

export function evaluate(board, color) {
  let score = 0;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const p = board[r][c];
      if (!p) continue;
      const v = VALUE[p.type] + positional(p.type, p.color, r, c);
      score += p.color === color ? v : -v;
    }
  }
  return score;
}

/** 兩將照面時，可直接吃對方的將（搜尋用） */
function flyingCapture(board, color) {
  let own = null;
  let foe = null;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 3; c <= 5; c++) {
      const p = board[r][c];
      if (p?.type !== 'K') continue;
      if (p.color === color) own = { r, c };
      else foe = { r, c };
    }
  }
  if (!own || !foe || own.c !== foe.c) return null;
  for (let r = Math.min(own.r, foe.r) + 1; r < Math.max(own.r, foe.r); r++) if (board[r][own.c]) return null;
  return { fr: own.r, fc: own.c, tr: foe.r, tc: foe.c };
}

/** 走法排序：先考慮以小吃大 */
function ordered(board, color, capturesOnly = false) {
  const moves = [];
  const fly = flyingCapture(board, color);
  if (fly) moves.push({ ...fly, score: MATE });
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (board[r][c]?.color !== color) continue;
      for (const m of pieceMoves(board, r, c)) {
        const target = board[m.tr][m.tc];
        if (capturesOnly && !target) continue;
        m.score = target ? VALUE[target.type] * 10 - VALUE[board[r][c].type] : 0;
        moves.push(m);
      }
    }
  }
  return moves.sort((a, b) => b.score - a.score);
}

class Timeout extends Error {}

function quiesce(board, color, alpha, beta, depth, ctx) {
  const stand = evaluate(board, color);
  if (stand >= beta || depth === 0) return stand;
  alpha = Math.max(alpha, stand);
  for (const m of ordered(board, color, true)) {
    if (board[m.tr][m.tc]?.type === 'K') return MATE;
    const captured = makeMove(board, m);
    const score = -quiesce(board, other(color), -beta, -alpha, depth - 1, ctx);
    unmakeMove(board, m, captured);
    if (score >= beta) return score;
    alpha = Math.max(alpha, score);
  }
  return alpha;
}

function search(board, color, depth, alpha, beta, ctx) {
  if ((++ctx.nodes & 1023) === 0 && ctx.now() > ctx.deadline) throw new Timeout();
  if (depth === 0) return ctx.quiet ? quiesce(board, color, alpha, beta, 4, ctx) : evaluate(board, color);
  for (const m of ordered(board, color)) {
    if (board[m.tr][m.tc]?.type === 'K') return MATE + depth;
    const captured = makeMove(board, m);
    const score = -search(board, other(color), depth - 1, -beta, -alpha, ctx);
    unmakeMove(board, m, captured);
    if (score >= beta) return score;
    if (score > alpha) alpha = score;
  }
  return alpha;
}

export function chooseMove(state, difficulty = 'normal', random = Math.random, now = Date.now) {
  const level = LEVELS[difficulty] || LEVELS.normal;
  const board = state.board.map((row) => row.slice());
  const color = state.turn;
  let root = movesFor(board, color);
  if (!root.length) return null;
  if (random() < level.random) return root[Math.floor(random() * root.length)];

  const ctx = { nodes: 0, deadline: now() + level.timeMs, quiet: level.quiet, now };
  let best = root[0];
  try {
    for (let depth = 1; depth <= level.depth; depth++) {
      const scored = [];
      let alpha = -Infinity;
      for (const m of root) {
        const captured = makeMove(board, m);
        const score = -search(board, other(color), depth - 1, -Infinity, -alpha + 1, ctx);
        unmakeMove(board, m, captured);
        scored.push({ m, score });
        alpha = Math.max(alpha, score);
      }
      scored.sort((a, b) => b.score - a.score);
      best = scored[0].m;
      root = scored.map((s) => s.m);
      if (scored[0].score >= MATE) break;
    }
  } catch (e) {
    if (!(e instanceof Timeout)) throw e;
  }
  return { fr: best.fr, fc: best.fc, tr: best.tr, tc: best.tc };
}
