/**
 * 圍棋 AI：蒙地卡羅樹搜尋（搭配 RAVE）。
 * 支援 9×9 與 13×13，棋力約為初學到入門程度；僅在 Web Worker 執行。
 */
import { isLegal, areaScore, group } from '../../shared/rules/go.js';
import { seededRandom } from '../../shared/rules/util.js';

export const LEVELS = {
  easy: { playouts: 250, timeMs: 700, random: 0.3 },
  normal: { playouts: 2500, timeMs: 1500, random: 0 },
  hard: { playouts: 20000, timeMs: 4000, random: 0 },
};

const EMPTY = 0;
const BORDER = 3;
const RAVE_K = 300;

/** 快速盤面：以偽氣數追蹤棋塊，供大量隨機對局使用 */
class Board {
  constructor(size) {
    this.size = size;
    this.width = size + 2;
    const cells = this.width * this.width;
    this.color = new Uint8Array(cells).fill(BORDER);
    this.head = new Int16Array(cells);
    this.next = new Int16Array(cells);
    this.libs = new Int16Array(cells);
    this.points = [];
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const p = this.index(r, c);
        this.points.push(p);
        this.color[p] = EMPTY;
      }
    }
    this.near = [-this.width, this.width, -1, 1];
    this.diag = [-this.width - 1, -this.width + 1, this.width - 1, this.width + 1];
    this.ko = 0;
    this.last = 0;
  }

  index(r, c) {
    return (r + 1) * this.width + c + 1;
  }

  copyFrom(source) {
    this.color.set(source.color);
    this.head.set(source.head);
    this.next.set(source.next);
    this.libs.set(source.libs);
    this.ko = source.ko;
    this.last = source.last;
  }

  /** 非自殺、非劫爭 */
  legal(p, color) {
    if (this.color[p] !== EMPTY || p === this.ko) return false;
    for (const d of this.near) if (this.color[p + d] === EMPTY) return true;
    for (const d of this.near) {
      const n = p + d;
      const v = this.color[n];
      if (v === BORDER) continue;
      const g = this.head[n];
      let touching = 0;
      for (const e of this.near) if (this.color[p + e] !== EMPTY && this.color[p + e] !== BORDER && this.head[p + e] === g) touching++;
      // 同色棋塊仍有其他氣，或敵方棋塊因此被提
      if (v === color ? this.libs[g] > touching : this.libs[g] === touching) return true;
    }
    return false;
  }

  /** 下在 p 可提走的敵子數（p 為合法點時） */
  captures(p, color) {
    let count = 0;
    const done = [];
    for (const d of this.near) {
      const n = p + d;
      if (this.color[n] !== 3 - color || done.includes(this.head[n])) continue;
      const g = this.head[n];
      done.push(g);
      let touching = 0;
      for (const e of this.near) if (this.color[p + e] === 3 - color && this.head[p + e] === g) touching++;
      if (this.libs[g] !== touching) continue;
      let at = n;
      do {
        count++;
        at = this.next[at];
      } while (at !== n);
    }
    return count;
  }

  /** 是否為己方的眼（隨機對局中不填） */
  isEye(p, color) {
    for (const d of this.near) {
      const v = this.color[p + d];
      if (v !== color && v !== BORDER) return false;
    }
    let enemy = 0;
    let edge = 0;
    for (const d of this.diag) {
      const v = this.color[p + d];
      if (v === BORDER) edge = 1;
      else if (v !== color && v !== EMPTY) enemy++;
    }
    return enemy + edge < 2;
  }

  play(p, color) {
    this.ko = 0;
    this.last = p;
    if (!p) return;
    const { head, next, libs } = this;
    this.color[p] = color;
    head[p] = p;
    next[p] = p;
    libs[p] = 0;
    for (const d of this.near) {
      const v = this.color[p + d];
      if (v === EMPTY) libs[p]++;
      else if (v !== BORDER) libs[head[p + d]]--;
    }
    for (const d of this.near) {
      const n = p + d;
      if (this.color[n] === color && head[n] !== head[p]) this.merge(head[p], head[n]);
    }
    let captured = 0;
    let lastCaptured = 0;
    for (const d of this.near) {
      const n = p + d;
      if (this.color[n] === 3 - color && libs[head[n]] === 0) {
        lastCaptured = n;
        captured += this.remove(head[n]);
      }
    }
    if (captured === 1 && next[p] === p && libs[p] === 1) this.ko = lastCaptured;
  }

  merge(a, b) {
    this.libs[a] += this.libs[b];
    let s = b;
    do {
      this.head[s] = a;
      s = this.next[s];
    } while (s !== b);
    const t = this.next[a];
    this.next[a] = this.next[b];
    this.next[b] = t;
  }

  remove(g) {
    let count = 0;
    let s = g;
    do {
      this.color[s] = EMPTY;
      count++;
      s = this.next[s];
    } while (s !== g);
    do {
      for (const d of this.near) {
        const v = this.color[s + d];
        if (v !== EMPTY && v !== BORDER) this.libs[this.head[s + d]]++;
      }
      s = this.next[s];
    } while (s !== g);
    return count;
  }

  /** 空點歸屬：回傳 1（黑）、2（白）或 0 */
  owner(p) {
    if (this.color[p] !== EMPTY) return this.color[p];
    let seen = 0;
    for (const d of this.near) {
      const v = this.color[p + d];
      if (v === 1 || v === 2) seen |= v;
    }
    return seen === 3 ? 0 : seen;
  }
}

/** 打吃中的棋塊唯一的氣；否則 0 */
function lastLiberty(board, start) {
  let found = 0;
  let s = start;
  do {
    for (const d of board.near) {
      const n = s + d;
      if (board.color[n] !== EMPTY) continue;
      if (found && found !== n) return 0;
      found = n;
    }
    s = board.next[s];
  } while (s !== start);
  return found;
}

/** 上一手附近的提子或逃子點 */
function urgent(board, color) {
  const out = [];
  const { last } = board;
  if (!last) return out;
  for (const d of [0, ...board.near]) {
    const n = last + d;
    const v = board.color[n];
    if (v !== 1 && v !== 2) continue;
    const lib = lastLiberty(board, n);
    if (lib && board.legal(lib, color)) out.push(lib);
  }
  return out;
}

/** 隨機下到終局；回傳勝方（1 黑、2 白）並記錄各方下過的點 */
function playout(board, color, komi, random, played, empties) {
  let passes = 0;
  const limit = board.size * board.size * 2;
  let count = 0;
  for (const p of board.points) if (board.color[p] === EMPTY) empties[count++] = p;
  for (let move = 0; move < limit && passes < 2; move++) {
    let chosen = 0;
    const hot = urgent(board, color);
    if (hot.length && random() < 0.85) chosen = hot[Math.floor(random() * hot.length)];
    let remaining = count;
    while (!chosen && remaining > 0) {
      const k = Math.floor(random() * remaining);
      const p = empties[k];
      if (board.color[p] === EMPTY && board.legal(p, color) && !board.isEye(p, color)) chosen = p;
      else {
        // 移到尾端，本手不再嘗試
        remaining--;
        empties[k] = empties[remaining];
        empties[remaining] = p;
      }
    }
    if (chosen) {
      passes = 0;
      board.play(chosen, color);
      if (played[chosen] === 0) played[chosen] = color;
      // 更新空點清單（含被提走的點）
      count = 0;
      for (const p of board.points) if (board.color[p] === EMPTY) empties[count++] = p;
    } else {
      passes++;
      board.play(0, color);
    }
    color = 3 - color;
  }
  let black = 0;
  let white = komi;
  for (const p of board.points) {
    const o = board.owner(p);
    if (o === 1) black++;
    else if (o === 2) white++;
  }
  return black > white ? 1 : 2;
}

function load(state) {
  const board = new Board(state.size);
  for (let r = 0; r < state.size; r++) {
    for (let c = 0; c < state.size; c++) {
      const v = state.board[r][c];
      if (v) board.play(board.index(r, c), v === 'black' ? 1 : 2);
    }
  }
  board.last = state.lastMove ? board.index(state.lastMove.r, state.lastMove.c) : 0;
  board.ko = 0;
  return board;
}

/** 依常識給初始分數，減少浪費在一路與二路的模擬 */
function prior(board, p, color, hot) {
  let visits = 10;
  let wins = 5;
  const r = Math.floor(p / board.width) - 1;
  const c = (p % board.width) - 1;
  const line = Math.min(r, c, board.size - 1 - r, board.size - 1 - c);
  const lonely = [...board.near, ...board.diag].every((d) => board.color[p + d] === EMPTY || board.color[p + d] === BORDER);
  if (line === 0 && lonely) { visits += 20; wins += 1; }
  else if (line === 1 && lonely) { visits += 10; wins += 2; }
  else if (line === 2 || line === 3) { visits += 10; wins += 7; }
  if (hot.includes(p)) { visits += 20; wins += 18; }
  const taken = board.captures(p, color);
  if (taken) { visits += 20 + taken * 8; wins += 18 + taken * 8; }
  if (board.last && Math.abs(p - board.last) <= board.width + 1) { visits += 6; wins += 4; }
  return { visits, wins };
}

function createNode(board, color, filter) {
  const hot = urgent(board, color);
  const children = [];
  for (const p of board.points) {
    if (!board.legal(p, color) || board.isEye(p, color) || (filter && !filter(p))) continue;
    const { visits, wins } = prior(board, p, color, hot);
    children.push({ move: p, visits, wins, rave: 0, raveWins: 0, node: null });
  }
  if (!children.length) children.push({ move: 0, visits: 1, wins: 0.5, rave: 0, raveWins: 0, node: null });
  return { children, total: 1 };
}

function select(node) {
  let best = null;
  let bestValue = -1;
  for (const child of node.children) {
    const beta = child.rave / (child.rave + child.visits + (child.rave * child.visits) / RAVE_K || 1);
    const value = (1 - beta) * (child.wins / child.visits)
      + beta * (child.rave ? child.raveWins / child.rave : 0)
      + 0.08 * Math.sqrt(Math.log(node.total) / child.visits);
    if (value > bestValue) {
      bestValue = value;
      best = child;
    }
  }
  return best;
}

export function chooseMove(state, difficulty = 'normal', random = seededRandom((Math.random() * 2 ** 31) | 0), now = Date.now) {
  const level = LEVELS[difficulty] || LEVELS.normal;
  const me = state.turn === 'black' ? 1 : 2;
  const rootBoard = load(state);

  // 對手虛手且目前局面已領先：虛手結束對局
  if (state.passes >= 1) {
    const dead = estimateDead(state, random);
    const score = areaScore(state.board, state.size, state.komi, dead);
    if ((score.black > score.white ? 1 : 2) === me) return { pass: true };
  }

  const width = rootBoard.width;
  const toMove = (p) => ({ r: Math.floor(p / width) - 1, c: (p % width) - 1 });
  // 根節點以正式規則過濾（含全局同形）
  const root = createNode(rootBoard, me, (p) => {
    const { r, c } = toMove(p);
    return isLegal(state, r, c);
  });
  if (root.children.length === 1 && !root.children[0].move) return { pass: true };

  const board = new Board(state.size);
  const played = new Uint8Array(width * width);
  const empties = new Int16Array(state.size * state.size);
  const deadline = now() + level.timeMs;

  for (let i = 0; i < level.playouts && (i % 32 || now() < deadline); i++) {
    board.copyFrom(rootBoard);
    let color = me;
    let node = root;
    const path = [];
    // 沿樹下降，訪問過的節點才展開
    for (;;) {
      const child = select(node);
      path.push({ node, child, color });
      board.play(child.move, color);
      color = 3 - color;
      if (!child.move || path.length > 60) break;
      if (!child.node) {
        if (child.visits < 24) break;
        child.node = createNode(board, color);
      }
      node = child.node;
    }
    played.fill(0);
    const winner = playout(board, color, state.komi, random, played, empties);
    for (let d = path.length - 1; d >= 0; d--) {
      const { node: at, child, color: mover } = path[d];
      at.total++;
      child.visits++;
      if (winner === mover) child.wins++;
      if (child.move) played[child.move] = mover;
      for (const sibling of at.children) {
        if (played[sibling.move] !== mover) continue;
        sibling.rave++;
        if (winner === mover) sibling.raveWins++;
      }
    }
  }

  const ranked = [...root.children].sort((a, b) => b.visits - a.visits);
  let pick = ranked[0];
  if (random() < level.random) pick = ranked[Math.floor(random() * Math.min(6, ranked.length))];
  return pick.move ? toMove(pick.move) : { pass: true };
}

/** 以隨機對局估計死子：回傳多半歸對手所有的棋塊索引 */
export function estimateDead(state, random = seededRandom(1), rounds = 160) {
  const { size } = state;
  const rootBoard = load(state);
  const board = new Board(size);
  const played = new Uint8Array(rootBoard.width * rootBoard.width);
  const empties = new Int16Array(size * size);
  const owned = Array.from({ length: size * size }, () => [0, 0, 0]);
  for (let i = 0; i < rounds; i++) {
    board.copyFrom(rootBoard);
    board.last = 0;
    playout(board, 1 + (i % 2), 0, random, played, empties);
    for (let p = 0; p < size * size; p++) owned[p][board.owner(rootBoard.points[p])]++;
  }
  const dead = [];
  const seen = new Set();
  for (let i = 0; i < size * size; i++) {
    const color = state.board[Math.floor(i / size)][i % size];
    if (!color || seen.has(i)) continue;
    const { stones } = group(state.board, size, i);
    stones.forEach((s) => seen.add(s));
    const enemy = color === 'black' ? 2 : 1;
    const rate = stones.reduce((sum, s) => sum + owned[s][enemy], 0) / (stones.length * rounds);
    if (rate > 0.6) dead.push(...stones);
  }
  return dead.sort((a, b) => a - b);
}
