import { makeState, cloneBoard } from './util.js';

export const SIZE = 15;
export const SEATS = ['black', 'white'];
export const RULES = { free: '自由規則', standard: '標準五連', renju: '禁手規則' };
export const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];

const other = (color) => (color === 'black' ? 'white' : 'black');
export const inBoard = (r, c) => r >= 0 && r < SIZE && c >= 0 && c < SIZE;

/** 通過 (r,c) 沿某方向的同色連續棋子（視 (r,c) 為該色） */
export function lineThrough(board, r, c, dr, dc, color) {
  const cells = [[r, c]];
  for (const sign of [1, -1]) {
    let nr = r + dr * sign;
    let nc = c + dc * sign;
    while (inBoard(nr, nc) && board[nr][nc] === color) {
      cells.push([nr, nc]);
      nr += dr * sign;
      nc += dc * sign;
    }
  }
  return cells;
}

/** 回傳致勝連線（座標陣列）或 null。(r,c) 需已放上 color */
export function winningLine(board, r, c, color, rule = 'free') {
  const exact = rule === 'standard' || (rule === 'renju' && color === 'black');
  for (const [dr, dc] of DIRS) {
    const cells = lineThrough(board, r, c, dr, dc, color);
    if (exact ? cells.length === 5 : cells.length >= 5) return cells;
  }
  return null;
}

/** 此方向上，含 (r,c) 的「四」有幾個（以組成棋子區分） */
function fours(board, r, c, dr, dc) {
  const found = new Set();
  for (let k = -4; k <= 4; k++) {
    const qr = r + dr * k;
    const qc = c + dc * k;
    if (!inBoard(qr, qc) || board[qr][qc]) continue;
    board[qr][qc] = 'black';
    const cells = lineThrough(board, qr, qc, dr, dc, 'black');
    board[qr][qc] = null;
    if (cells.length !== 5 || !cells.some(([a, b]) => a === r && b === c)) continue;
    found.add(cells.filter(([a, b]) => a !== qr || b !== qc).map(([a, b]) => a * SIZE + b).sort((x, y) => x - y).join(','));
  }
  return found.size;
}

/** 是否為「活三」：存在一個合法點可形成兩端皆能成五的四 */
function openThree(board, r, c, dr, dc, depth) {
  for (let k = -4; k <= 4; k++) {
    const qr = r + dr * k;
    const qc = c + dc * k;
    if (!inBoard(qr, qc) || board[qr][qc]) continue;
    board[qr][qc] = 'black';
    const cells = lineThrough(board, qr, qc, dr, dc, 'black');
    let straight = cells.length === 4 && cells.some(([a, b]) => a === r && b === c);
    if (straight) {
      const along = cells.map(([a, b]) => (dr ? (a - r) / dr : (b - c) / dc));
      for (const end of [Math.min(...along) - 1, Math.max(...along) + 1]) {
        const er = r + dr * end;
        const ec = c + dc * end;
        if (!inBoard(er, ec) || board[er][ec]) { straight = false; break; }
        const br = er + dr * Math.sign(end);
        const bc = ec + dc * Math.sign(end);
        if (inBoard(br, bc) && board[br][bc] === 'black') { straight = false; break; }
      }
    }
    board[qr][qc] = null;
    if (!straight) continue;
    if (depth >= 3) return true;
    if (!forbidden(board, qr, qc, depth + 1)) return true;
  }
  return false;
}

/**
 * 黑棋禁手判定（(r,c) 目前為空）。回傳 'overline'｜'double-four'｜'double-three'｜null。
 * 恰好成五優先於任何禁手。
 */
export function forbidden(board, r, c, depth = 0) {
  if (board[r][c]) return null;
  board[r][c] = 'black';
  let result = null;
  const lengths = DIRS.map(([dr, dc]) => lineThrough(board, r, c, dr, dc, 'black').length);
  if (!lengths.includes(5)) {
    if (lengths.some((n) => n > 5)) result = 'overline';
    else if (DIRS.reduce((sum, [dr, dc]) => sum + fours(board, r, c, dr, dc), 0) >= 2) result = 'double-four';
    else if (DIRS.filter(([dr, dc]) => !fours(board, r, c, dr, dc) && openThree(board, r, c, dr, dc, depth)).length >= 2) {
      result = 'double-three';
    }
  }
  board[r][c] = null;
  return result;
}

export function create(options = {}) {
  return makeState({
    board: Array.from({ length: SIZE }, () => Array(SIZE).fill(null)),
    turn: 'black',
    rule: RULES[options.rule] ? options.rule : 'free',
    line: null,
  });
}

export function isLegal(state, r, c) {
  if (state.winner || !inBoard(r, c) || state.board[r][c]) return false;
  return !(state.rule === 'renju' && state.turn === 'black' && forbidden(state.board, r, c));
}

export function legalMoves(state) {
  const moves = [];
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) if (isLegal(state, r, c)) moves.push({ r, c });
  }
  return moves;
}

export function apply(state, move) {
  const r = move?.r;
  const c = move?.c;
  if (!Number.isInteger(r) || !Number.isInteger(c) || !isLegal(state, r, c)) return null;
  const board = cloneBoard(state.board);
  const color = state.turn;
  board[r][c] = color;
  const next = { ...state, board, ply: state.ply + 1, lastMove: { r, c }, turn: other(color) };
  const line = winningLine(board, r, c, color, state.rule);
  if (line) {
    next.winner = color;
    next.reason = 'five';
    next.line = line;
  } else if (board.every((row) => row.every(Boolean))) {
    next.winner = 'draw';
    next.reason = 'full';
  } else if (state.rule === 'renju' && next.turn === 'black' && legalMoves(next).length === 0) {
    next.winner = 'draw';
    next.reason = 'no-move';
  }
  return next;
}

export const view = (state) => state;
