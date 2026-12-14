import { makeState, shuffle } from './util.js';
import { LABEL } from './xiangqi.js';

export { LABEL };
export const ROWS = 4;
export const COLS = 8;
export const SEATS = ['red', 'black'];
export const PIECE_SET = ['K', 'A', 'A', 'B', 'B', 'N', 'N', 'R', 'R', 'C', 'C', 'P', 'P', 'P', 'P', 'P'];
export const RANK = { K: 7, A: 6, B: 5, R: 4, N: 3, C: 2, P: 1 };
const ORTHO = [[0, 1], [0, -1], [1, 0], [-1, 0]];
const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const HORSE = [
  [-1, 0, -2, -1], [-1, 0, -2, 1], [1, 0, 2, -1], [1, 0, 2, 1],
  [0, -1, -1, -2], [0, -1, 1, -2], [0, 1, -1, 2], [0, 1, 1, 2],
];

const other = (color) => (color === 'red' ? 'black' : 'red');
const inBoard = (r, c) => r >= 0 && r < ROWS && c >= 0 && c < COLS;

export function canCapture(attacker, defender) {
  if (attacker === 'P' && defender === 'K') return true;
  return RANK[attacker] >= RANK[defender];
}

/** 全部 32 枚混合洗牌，位置不透露顏色 */
export function create(options = {}, random = Math.random) {
  const pieces = shuffle(
    ['red', 'black'].flatMap((color) => PIECE_SET.map((type) => ({ type, color, revealed: false }))),
    random,
  );
  const board = Array.from({ length: ROWS }, (_, r) => pieces.slice(r * COLS, (r + 1) * COLS));
  return makeState({ board, turn: 'red', captured: [], event: null });
}

/** 已翻開棋子的走步；只依賴「是否已翻開」，不需知道暗棋身分 */
export function pieceMoves(board, r, c) {
  const cell = board[r][c];
  if (!cell || !cell.revealed) return [];
  const { type, color } = cell;
  const moves = [];
  const add = (tr, tc) => {
    if (!inBoard(tr, tc)) return;
    const t = board[tr][tc];
    if (t && t.revealed && (t.color === color || !canCapture(type, t.type))) return;
    moves.push({ fr: r, fc: c, tr, tc, flip: false });
  };

  if (type === 'K') ORTHO.forEach(([dr, dc]) => add(r + dr, c + dc));
  else if (type === 'A') DIAG.forEach(([dr, dc]) => add(r + dr, c + dc));
  else if (type === 'B') {
    DIAG.forEach(([dr, dc]) => {
      if (inBoard(r + dr * 2, c + dc * 2) && !board[r + dr][c + dc]) add(r + dr * 2, c + dc * 2);
    });
  } else if (type === 'N') {
    HORSE.forEach(([lr, lc, dr, dc]) => {
      if (inBoard(r + lr, c + lc) && !board[r + lr][c + lc]) add(r + dr, c + dc);
    });
  } else if (type === 'R' || type === 'C') {
    ORTHO.forEach(([dr, dc]) => {
      let nr = r + dr;
      let nc = c + dc;
      while (inBoard(nr, nc) && !board[nr][nc]) {
        add(nr, nc);
        nr += dr;
        nc += dc;
      }
      if (!inBoard(nr, nc)) return;
      if (type === 'R') {
        add(nr, nc);
        return;
      }
      nr += dr;
      nc += dc;
      while (inBoard(nr, nc) && !board[nr][nc]) {
        nr += dr;
        nc += dc;
      }
      if (inBoard(nr, nc)) add(nr, nc);
    });
  } else if (type === 'P') add(r + (color === 'red' ? -1 : 1), c);
  return moves;
}

export function movesFor(board, color) {
  const moves = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const cell = board[r][c];
      if (!cell) continue;
      if (!cell.revealed) moves.push({ fr: r, fc: c, tr: r, tc: c, flip: true });
      else if (cell.color === color) moves.push(...pieceMoves(board, r, c));
    }
  }
  return moves;
}

export function legalMoves(state) {
  return state.winner ? [] : movesFor(state.board, state.turn);
}

export function apply(state, move) {
  const legal = legalMoves(state).find(
    (m) => m.fr === move?.fr && m.fc === move?.fc && m.tr === move?.tr && m.tc === move?.tc,
  );
  if (!legal) return null;
  const board = state.board.map((row) => row.slice());
  const mover = board[legal.fr][legal.fc];
  let captured = null;
  let event = 'move';

  if (legal.flip) {
    board[legal.fr][legal.fc] = { ...mover, revealed: true };
    event = 'flip';
  } else {
    const target = board[legal.tr][legal.tc];
    const shown = target && { ...target, revealed: true };
    if (!target) {
      board[legal.tr][legal.tc] = mover;
      board[legal.fr][legal.fc] = null;
    } else if (shown.color === mover.color) {
      // 翻到己方棋子：只翻開，原棋不動
      board[legal.tr][legal.tc] = shown;
      event = 'flip';
    } else if (canCapture(mover.type, shown.type)) {
      board[legal.tr][legal.tc] = mover;
      board[legal.fr][legal.fc] = null;
      captured = shown;
      event = 'capture';
    } else {
      board[legal.tr][legal.tc] = shown;
      board[legal.fr][legal.fc] = null;
      captured = mover;
      event = 'capture';
    }
  }

  const turn = other(state.turn);
  const next = {
    ...state,
    board,
    turn,
    event,
    ply: state.ply + 1,
    lastMove: legal,
    captured: captured ? [...state.captured, captured] : state.captured,
  };
  if (captured?.type === 'K') {
    next.winner = other(captured.color);
    next.reason = 'general';
  } else if (!board.some((row) => row.some((c) => c && c.color === turn))) {
    next.winner = state.turn;
    next.reason = 'eliminated';
  } else if (movesFor(board, turn).length === 0) {
    next.winner = state.turn;
    next.reason = 'stalemate';
  }
  return next;
}

/** 對玩家（與 AI）公開的內容：未翻開的棋子不含身分 */
export function view(state) {
  return {
    ...state,
    board: state.board.map((row) => row.map((cell) => (cell && !cell.revealed ? { revealed: false } : cell))),
  };
}
