/** 俄羅斯方塊 AI：列舉落點並以盤面高度、空洞、起伏評分 */
import { COLS, ROWS, SHAPES, fits } from './engine.js';

export const LEVELS = {
  easy: { think: 550, step: 130, mistake: 0.18, lookahead: false },
  normal: { think: 280, step: 70, mistake: 0.05, lookahead: false },
  hard: { think: 90, step: 35, mistake: 0, lookahead: true },
};

function placements(board, type) {
  const out = [];
  const rotations = type === 'O' ? 1 : 4;
  for (let rotation = 0; rotation < rotations; rotation++) {
    for (let x = -2; x < COLS; x++) {
      const piece = { type, rotation, x, y: 0 };
      if (!fits(board, piece)) continue;
      while (fits(board, piece, 0, 1)) piece.y++;
      out.push(piece);
    }
  }
  return out;
}

function apply(board, piece) {
  const next = board.map((row) => row.slice());
  const shape = SHAPES[piece.type][piece.rotation];
  shape.forEach((row, r) => row.forEach((v, c) => { if (v) next[piece.y + r][piece.x + c] = piece.type; }));
  const kept = next.filter((row) => !row.every(Boolean));
  const cleared = ROWS - kept.length;
  while (kept.length < ROWS) kept.unshift(Array(COLS).fill(null));
  return { board: kept, cleared };
}

function evaluate(board, cleared) {
  const heights = [];
  let holes = 0;
  for (let x = 0; x < COLS; x++) {
    let height = 0;
    for (let y = 0; y < ROWS; y++) {
      if (board[y][x]) height ||= ROWS - y;
      else if (height) holes++;
    }
    heights.push(height);
  }
  const bumps = heights.slice(1).reduce((s, h, i) => s + Math.abs(h - heights[i]), 0);
  const total = heights.reduce((a, b) => a + b, 0);
  return cleared * 8 - total * 0.5 - holes * 7 - bumps * 0.25 - Math.max(0, Math.max(...heights) - 12) * 4;
}

export function plan(board, type, nextType, lookahead) {
  let best = null;
  let bestScore = -Infinity;
  for (const piece of placements(board, type)) {
    const after = apply(board, piece);
    let score = evaluate(after.board, after.cleared);
    if (lookahead && nextType) {
      let follow = -Infinity;
      for (const n of placements(after.board, nextType)) {
        const two = apply(after.board, n);
        follow = Math.max(follow, evaluate(two.board, two.cleared + after.cleared));
      }
      score = follow;
    }
    if (score > bestScore) {
      bestScore = score;
      best = piece;
    }
  }
  return best;
}

export function createBot(difficulty = 'normal', random = Math.random) {
  const level = LEVELS[difficulty] || LEVELS.normal;
  let target = null;
  let timer = 0;
  let planned = -1;
  let attempts = 0;
  return {
    update(engine, dt) {
      if (engine.over) return;
      timer += dt;
      if (planned !== engine.drawn) {
        if (timer < level.think) return;
        planned = engine.drawn;
        timer = 0;
        attempts = 0;
        target = plan(engine.board, engine.active.type, engine.next[0], level.lookahead);
        if (random() < level.mistake) {
          const all = placements(engine.board, engine.active.type);
          target = all[Math.floor(random() * all.length)] || target;
        }
      }
      if (timer < level.step) return;
      timer = 0;
      attempts++;
      const piece = engine.active;
      if (!target || attempts > 20) engine.hardDrop();
      else if (piece.rotation !== target.rotation) engine.rotate((target.rotation - piece.rotation + 4) % 4 === 3 ? -1 : 1);
      else if (piece.x !== target.x) {
        if (!engine.move(Math.sign(target.x - piece.x))) engine.hardDrop();
      } else engine.hardDrop();
    },
  };
}
