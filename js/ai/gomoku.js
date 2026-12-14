/** 五子棋 AI：棋型評分；困難級以整盤評估做 Alpha-Beta */
import { SIZE, DIRS, inBoard, isLegal, winningLine } from '../../shared/rules/gomoku.js';

export const LEVELS = {
  easy: { depth: 0, width: 8, random: 0.45 },
  normal: { depth: 0, width: 12, random: 0.05 },
  hard: { depth: 4, width: 9, random: 0, timeMs: 2000 },
};

const other = (c) => (c === 'black' ? 'white' : 'black');
const SCORE = [
  [0, 0, 0], // 依 [連子數][開放端]
  [1, 2, 6],
  [2, 20, 90],
  [5, 160, 900],
  [10, 1400, 12000],
];
const WIN = 1_000_000;

/** 若 color 下在 (r,c)，各方向棋型分數總和 */
function pointScore(board, r, c, color, rule) {
  let total = 0;
  for (const [dr, dc] of DIRS) {
    let n = 1;
    let open = 0;
    for (const sign of [1, -1]) {
      let y = r + dr * sign;
      let x = c + dc * sign;
      while (inBoard(y, x) && board[y][x] === color) {
        n++;
        y += dr * sign;
        x += dc * sign;
      }
      if (inBoard(y, x) && !board[y][x]) open++;
    }
    if (n >= 5) total += n === 5 || rule === 'free' || color === 'white' ? WIN : 0;
    else total += SCORE[n][open];
  }
  return total;
}

function candidates(board) {
  const seen = new Set();
  const out = [];
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (!board[r][c]) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const y = r + dr;
          const x = c + dc;
          const key = y * SIZE + x;
          if (!inBoard(y, x) || board[y][x] || seen.has(key)) continue;
          seen.add(key);
          out.push({ r: y, c: x });
        }
      }
    }
  }
  return out.length ? out : [{ r: 7, c: 7 }];
}

/** 依攻守價值排序候選點 */
function ranked(board, color, rule, width) {
  const state = { board, turn: color, rule, winner: null };
  return candidates(board)
    .filter(({ r, c }) => isLegal(state, r, c))
    .map(({ r, c }) => ({
      r,
      c,
      score: pointScore(board, r, c, color, rule) * 1.1 + pointScore(board, r, c, other(color), rule)
        + (14 - Math.abs(r - 7) - Math.abs(c - 7)),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, width);
}

/** 棋盤上所有連續五格（只計算一次） */
const WINDOWS = (() => {
  const out = [];
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      for (const [dr, dc] of DIRS) {
        if (!inBoard(r + dr * 4, c + dc * 4)) continue;
        out.push([0, 1, 2, 3, 4].map((i) => [r + dr * i, c + dc * i]));
      }
    }
  }
  return out;
})();
const MINE = [0, 1, 14, 180, 0];
const THEIRS = [0, 1, 12, 130, 0];

/** 整盤靜態評估（color 為即將落子方） */
function evaluate(board, color) {
  let score = 0;
  let theirFours = 0;
  for (const cells of WINDOWS) {
    let mine = 0;
    let theirs = 0;
    for (const [r, c] of cells) {
      const v = board[r][c];
      if (v === color) mine++;
      else if (v) theirs++;
    }
    if (mine && theirs) continue;
    if (mine === 4) return WIN / 2; // 輪到自己且已有四：下一手成五
    if (theirs === 4) theirFours++;
    else score += MINE[mine] - THEIRS[theirs];
  }
  // 對手兩個以上成五點擋不完；只有一個則需應手
  return theirFours > 1 ? -WIN / 2 : score - theirFours * 250;
}

function search(board, color, rule, depth, alpha, beta, ctx) {
  if (depth === 0) return evaluate(board, color);
  const moves = ranked(board, color, rule, ctx.width);
  if (!moves.length) return 0;
  for (const m of moves) {
    if (ctx.now() > ctx.deadline) break;
    board[m.r][m.c] = color;
    const score = winningLine(board, m.r, m.c, color, rule)
      ? WIN + depth
      : -search(board, other(color), rule, depth - 1, -beta, -alpha, ctx);
    board[m.r][m.c] = null;
    if (score >= beta) return score;
    if (score > alpha) alpha = score;
  }
  return alpha === -Infinity ? evaluate(board, color) : alpha;
}

export function chooseMove(state, difficulty = 'normal', random = Math.random, now = Date.now) {
  const level = LEVELS[difficulty] || LEVELS.normal;
  const board = state.board.map((row) => row.slice());
  const color = state.turn;
  const rule = state.rule || 'free';
  const moves = ranked(board, color, rule, level.width);
  if (!moves.length) {
    for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) if (isLegal(state, r, c)) return { r, c };
    return null;
  }
  const pick = (m) => ({ r: m.r, c: m.c });
  const wins = (m, who) => pointScore(board, m.r, m.c, who, rule) >= WIN;
  const win = moves.find((m) => wins(m, color));
  if (win) return pick(win);
  const block = moves.find((m) => wins(m, other(color)));
  if (block && (difficulty !== 'easy' || random() < 0.7)) return pick(block);
  if (random() < level.random) return pick(moves[Math.floor(random() * Math.min(5, moves.length))]);
  if (!level.depth) return pick(moves[0]);

  const ctx = { width: level.width, deadline: now() + level.timeMs, now };
  let best = moves[0];
  let alpha = -Infinity;
  for (const m of moves) {
    if (now() > ctx.deadline) break;
    board[m.r][m.c] = color;
    // 加分必須算進搜尋視窗，否則被剪枝的上界會誤判成更好的走法
    const bonus = Math.min(20, m.score * 0.02);
    const score = -search(board, other(color), rule, level.depth - 1, -Infinity, bonus - alpha, ctx) + bonus;
    board[m.r][m.c] = null;
    if (score > alpha) {
      alpha = score;
      best = m;
    }
  }
  return pick(best);
}
