/**
 * 暗棋 AI。只接收玩家可見的盤面（未翻開棋子沒有身分），
 * 以「尚未現身的棋子池」估算翻棋與走向暗棋的期望值。
 */
import { ROWS, COLS, PIECE_SET, canCapture, movesFor, pieceMoves } from '../../shared/rules/darkchess.js';

const VALUE = { K: 600, A: 270, B: 180, R: 130, N: 90, C: 160, P: 70 };
export const LEVELS = {
  easy: { random: 0.55, risk: 0.3, escape: 0 },
  normal: { random: 0.1, risk: 0.9, escape: 0.4 },
  hard: { random: 0, risk: 1, escape: 0.9 },
};

/** 未現身棋子清單 */
export function unseenPool(state) {
  const pool = ['red', 'black'].flatMap((color) => PIECE_SET.map((type) => ({ type, color })));
  const known = [...state.board.flat().filter((c) => c && c.revealed), ...state.captured];
  for (const k of known) {
    const i = pool.findIndex((p) => p.type === k.type && p.color === k.color);
    if (i >= 0) pool.splice(i, 1);
  }
  return pool;
}

/** (r,c) 的棋子是否可被敵方明棋吃到；回傳是否受威脅 */
function threatened(board, r, c) {
  const me = board[r][c];
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const e = board[y][x];
      if (!e?.revealed || e.color === me.color || !canCapture(e.type, me.type)) continue;
      if (pieceMoves(board, y, x).some((m) => m.tr === r && m.tc === c)) return true;
    }
  }
  return false;
}

function riskAt(board, r, c) {
  return board[r][c]?.revealed && threatened(board, r, c) ? VALUE[board[r][c].type] : 0;
}

function scoreMove(state, move, color, pool, level) {
  const board = state.board.map((row) => row.slice());
  if (move.flip) {
    // 翻開一枚未知棋子的期望值
    let total = 0;
    for (const piece of pool) {
      board[move.fr][move.fc] = { ...piece, revealed: true };
      const exposed = threatened(board, move.fr, move.fc) ? VALUE[piece.type] : 0;
      if (piece.color === color) total += 15 - exposed * level.risk;
      else total += exposed ? VALUE[piece.type] * 0.3 : -VALUE[piece.type] * 0.15;
    }
    return pool.length ? total / pool.length : 0;
  }
  const mover = board[move.fr][move.fc];
  const target = board[move.tr][move.tc];
  if (target && !target.revealed) {
    let total = 0;
    for (const piece of pool) {
      if (piece.color === color) total -= 5;
      else total += canCapture(mover.type, piece.type) ? VALUE[piece.type] : -VALUE[mover.type];
    }
    return pool.length ? total / pool.length - 10 : 0;
  }
  const escape = riskAt(board, move.fr, move.fc) * level.escape;
  board[move.tr][move.tc] = mover;
  board[move.fr][move.fc] = null;
  return (target ? VALUE[target.type] : 0) + escape - riskAt(board, move.tr, move.tc) * level.risk;
}

export function chooseMove(state, difficulty = 'normal', random = Math.random) {
  const level = LEVELS[difficulty] || LEVELS.normal;
  const color = state.turn;
  const moves = movesFor(state.board, color);
  if (!moves.length) return null;
  if (random() < level.random) return moves[Math.floor(random() * moves.length)];
  const pool = unseenPool(state);
  const last = state.lastMove;
  let best = null;
  let bestScore = -Infinity;
  for (const move of moves) {
    let score = scoreMove(state, move, color, pool, level) + random() * 4;
    if (!move.flip && !state.board[move.tr][move.tc]) {
      score -= 8;
      // 避免兩手之間來回踱步
      if (last && move.tr === last.fr && move.tc === last.fc) score -= 10;
    }
    if (score > bestScore) {
      bestScore = score;
      best = move;
    }
  }
  return best ?? moves[0];
}
