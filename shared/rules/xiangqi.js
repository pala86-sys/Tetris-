import { makeState } from './util.js';

export const ROWS = 10;
export const COLS = 9;
export const SEATS = ['red', 'black'];
export const LABEL = {
  red: { K: '帥', A: '仕', B: '相', N: '馬', R: '車', C: '炮', P: '兵' },
  black: { K: '將', A: '士', B: '象', N: '馬', R: '車', C: '砲', P: '卒' },
};
const ORTHO = [[0, 1], [0, -1], [1, 0], [-1, 0]];
const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
// [腳的位移 r, c, 目標位移 r, c]
const HORSE = [
  [-1, 0, -2, -1], [-1, 0, -2, 1], [1, 0, 2, -1], [1, 0, 2, 1],
  [0, -1, -1, -2], [0, -1, 1, -2], [0, 1, -1, 2], [0, 1, 1, 2],
];

const other = (color) => (color === 'red' ? 'black' : 'red');
const inBoard = (r, c) => r >= 0 && r < ROWS && c >= 0 && c < COLS;
const inPalace = (r, c, color) => c >= 3 && c <= 5 && (color === 'red' ? r >= 7 && r <= 9 : r >= 0 && r <= 2);

export function initialBoard() {
  const b = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
  const back = ['R', 'N', 'B', 'A', 'K', 'A', 'B', 'N', 'R'];
  for (let c = 0; c < COLS; c++) {
    b[0][c] = { type: back[c], color: 'black' };
    b[9][c] = { type: back[c], color: 'red' };
  }
  for (const c of [1, 7]) {
    b[2][c] = { type: 'C', color: 'black' };
    b[7][c] = { type: 'C', color: 'red' };
  }
  for (const c of [0, 2, 4, 6, 8]) {
    b[3][c] = { type: 'P', color: 'black' };
    b[6][c] = { type: 'P', color: 'red' };
  }
  return b;
}

/** 單一棋子的走步（尚未檢查是否讓自己被將） */
export function pieceMoves(board, r, c) {
  const piece = board[r][c];
  if (!piece) return [];
  const { type, color } = piece;
  const moves = [];
  const add = (tr, tc) => {
    if (inBoard(tr, tc) && board[tr][tc]?.color !== color) moves.push({ fr: r, fc: c, tr, tc });
  };

  if (type === 'R' || type === 'C') {
    for (const [dr, dc] of ORTHO) {
      let nr = r + dr;
      let nc = c + dc;
      while (inBoard(nr, nc) && !board[nr][nc]) {
        add(nr, nc);
        nr += dr;
        nc += dc;
      }
      if (!inBoard(nr, nc)) continue;
      if (type === 'R') {
        add(nr, nc);
        continue;
      }
      // 炮：必須剛好隔一子才能吃
      nr += dr;
      nc += dc;
      while (inBoard(nr, nc) && !board[nr][nc]) {
        nr += dr;
        nc += dc;
      }
      if (inBoard(nr, nc)) add(nr, nc);
    }
  } else if (type === 'K') {
    for (const [dr, dc] of ORTHO) if (inPalace(r + dr, c + dc, color)) add(r + dr, c + dc);
  } else if (type === 'A') {
    for (const [dr, dc] of DIAG) if (inPalace(r + dr, c + dc, color)) add(r + dr, c + dc);
  } else if (type === 'B') {
    for (const [dr, dc] of DIAG) {
      const tr = r + dr * 2;
      const tc = c + dc * 2;
      if (!inBoard(tr, tc) || (color === 'red' ? tr < 5 : tr > 4)) continue;
      if (!board[r + dr][c + dc]) add(tr, tc);
    }
  } else if (type === 'N') {
    for (const [lr, lc, dr, dc] of HORSE) {
      if (inBoard(r + lr, c + lc) && !board[r + lr][c + lc]) add(r + dr, c + dc);
    }
  } else if (type === 'P') {
    add(r + (color === 'red' ? -1 : 1), c);
    if (color === 'red' ? r <= 4 : r >= 5) {
      add(r, c - 1);
      add(r, c + 1);
    }
  }
  return moves;
}

function findGeneral(board, color) {
  for (let r = 0; r < ROWS; r++) {
    for (let c = 3; c <= 5; c++) {
      const p = board[r][c];
      if (p && p.type === 'K' && p.color === color) return { r, c };
    }
  }
  return null;
}

export function inCheck(board, color) {
  const general = findGeneral(board, color);
  if (!general) return true;
  const enemy = other(color);
  const eg = findGeneral(board, enemy);
  if (eg && eg.c === general.c) {
    let blocked = false;
    for (let r = Math.min(eg.r, general.r) + 1; r < Math.max(eg.r, general.r); r++) {
      if (board[r][general.c]) { blocked = true; break; }
    }
    if (!blocked) return true;
  }
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (board[r][c]?.color !== enemy) continue;
      if (pieceMoves(board, r, c).some((m) => m.tr === general.r && m.tc === general.c)) return true;
    }
  }
  return false;
}

/** 原地走一步並回傳被吃的棋子，供搜尋使用 */
export function makeMove(board, m) {
  const captured = board[m.tr][m.tc];
  board[m.tr][m.tc] = board[m.fr][m.fc];
  board[m.fr][m.fc] = null;
  return captured;
}

export function unmakeMove(board, m, captured) {
  board[m.fr][m.fc] = board[m.tr][m.tc];
  board[m.tr][m.tc] = captured;
}

export function movesFor(board, color) {
  const all = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (board[r][c]?.color !== color) continue;
      for (const m of pieceMoves(board, r, c)) {
        const captured = makeMove(board, m);
        if (!inCheck(board, color)) all.push(m);
        unmakeMove(board, m, captured);
      }
    }
  }
  return all;
}

const CN = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

/** 中式記譜，例如「炮二平五」「馬8進7」 */
export function notation(board, m) {
  const p = board[m.fr][m.fc];
  const red = p.color === 'red';
  const num = (n) => (red ? CN[n] : String(n));
  const file = (c) => (red ? COLS - c : c + 1);
  let name = LABEL[p.color][p.type] + num(file(m.fc));
  const twins = [];
  for (let r = 0; r < ROWS; r++) {
    const q = board[r][m.fc];
    if (q && q.color === p.color && q.type === p.type) twins.push(r);
  }
  if (twins.length > 1 && !['A', 'B'].includes(p.type)) {
    const ordered = red ? twins : twins.slice().reverse(); // 前者在先
    const index = ordered.indexOf(m.fr);
    const prefix = index === 0 ? '前' : index === ordered.length - 1 ? '後' : '中';
    name = prefix + LABEL[p.color][p.type];
  }
  if (m.fr === m.tr) return `${name}平${num(file(m.tc))}`;
  const forward = red ? m.tr < m.fr : m.tr > m.fr;
  const diagonal = ['N', 'A', 'B'].includes(p.type);
  return `${name}${forward ? '進' : '退'}${num(diagonal ? file(m.tc) : Math.abs(m.tr - m.fr))}`;
}

export function create() {
  return makeState({ board: initialBoard(), turn: 'red', check: false, moves: [], captured: [] });
}

export function legalMoves(state) {
  return state.winner ? [] : movesFor(state.board.map((row) => row.slice()), state.turn);
}

export function apply(state, move) {
  const legal = legalMoves(state).find(
    (m) => m.fr === move?.fr && m.fc === move?.fc && m.tr === move?.tr && m.tc === move?.tc,
  );
  if (!legal) return null;
  const board = state.board.map((row) => row.slice());
  const text = notation(board, legal);
  const captured = makeMove(board, legal);
  const turn = other(state.turn);
  const next = {
    ...state,
    board,
    turn,
    ply: state.ply + 1,
    lastMove: legal,
    check: inCheck(board, turn),
    moves: [...state.moves, text],
    captured: captured ? [...state.captured, captured] : state.captured,
  };
  if (movesFor(board.map((row) => row.slice()), turn).length === 0) {
    next.winner = state.turn;
    next.reason = next.check ? 'checkmate' : 'stalemate';
  }
  return next;
}

export const view = (state) => state;
