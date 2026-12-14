/**
 * 俄羅斯方塊引擎（不依賴 DOM）。
 * 系統定義：7-Bag、SRS 旋轉與踢牆、Lock Delay 500ms（最多重置 15 次）、DAS/ARR。
 * 盤面 10×22，最上方 2 列為隱藏生成區。
 */
import { seededRandom, shuffle } from '../../../shared/rules/util.js';

export const COLS = 10;
export const ROWS = 22;
export const HIDDEN = 2;
export const TYPES = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];
export const LOCK_DELAY = 500;
export const LOCK_RESETS = 15;
export const GARBAGE = [0, 0, 1, 2, 4];
const LINE_SCORE = [0, 100, 300, 500, 800];
const LEVEL_SPEED = [1000, 900, 800, 700, 600, 500, 450, 400, 350, 300, 280, 260, 240, 220, 200, 180, 160, 140, 120, 100];
export const SPRINT_LINES = 40;
export const TIMED_MS = 120_000;
const VERSUS_GRAVITY = 600;

const rows = (...r) => r.map((line) => [...line].map(Number));
export const SHAPES = {
  I: [rows('0000', '1111', '0000', '0000'), rows('0010', '0010', '0010', '0010'), rows('0000', '0000', '1111', '0000'), rows('0100', '0100', '0100', '0100')],
  O: Array(4).fill(rows('11', '11')),
  T: [rows('010', '111', '000'), rows('010', '011', '010'), rows('000', '111', '010'), rows('010', '110', '010')],
  S: [rows('011', '110', '000'), rows('010', '011', '001'), rows('000', '011', '110'), rows('100', '110', '010')],
  Z: [rows('110', '011', '000'), rows('001', '011', '010'), rows('000', '110', '011'), rows('010', '110', '100')],
  J: [rows('100', '111', '000'), rows('011', '010', '010'), rows('000', '111', '001'), rows('010', '010', '110')],
  L: [rows('001', '111', '000'), rows('010', '010', '011'), rows('000', '111', '100'), rows('110', '010', '010')],
};

// SRS 踢牆表（原始定義 y 向上，套用時取負）
const KICKS = {
  '01': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  '10': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  '12': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  '21': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  '23': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  '32': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  '30': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  '03': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
};
const I_KICKS = {
  '01': [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
  '10': [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
  '12': [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
  '21': [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
  '23': [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
  '32': [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
  '30': [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
  '03': [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
};

export const emptyBoard = () => Array.from({ length: ROWS }, () => Array(COLS).fill(null));

export function fits(board, piece, dx = 0, dy = 0) {
  const shape = SHAPES[piece.type][piece.rotation];
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (!shape[r][c]) continue;
      const x = piece.x + dx + c;
      const y = piece.y + dy + r;
      if (x < 0 || x >= COLS || y >= ROWS || y < 0 || board[y][x]) return false;
    }
  }
  return true;
}

export const encodeBoard = (board) => board.map((row) => row.map((c) => c || '.').join('')).join('');
export const decodeBoard = (text) => Array.from({ length: ROWS }, (_, r) => [...text.slice(r * COLS, (r + 1) * COLS)].map((c) => (c === '.' ? null : c)));

export class Engine {
  constructor({ seed = (Math.random() * 2 ** 31) | 0, mode = 'marathon', das = 140, arr = 45, softDrop = 35 } = {}) {
    this.seed = seed;
    this.mode = mode;
    this.das = das;
    this.arr = arr;
    this.softDropMs = softDrop;
    this.bagRandom = seededRandom(seed);
    this.holeRandom = seededRandom(seed ^ 0x5bd1e995);
    this.board = emptyBoard();
    this.queue = [];
    this.drawn = 0;
    this.hold = null;
    this.canHold = true;
    this.score = 0;
    this.lines = 0;
    this.level = 1;
    this.combo = -1;
    this.maxCombo = 0;
    this.backToBack = false;
    this.incoming = 0;
    this.time = 0;
    this.over = false;
    this.cleared = false;
    this.events = [];
    this.keys = { left: null, right: null, down: false };
    this.direction = null;
    this.fill();
    this.spawn();
  }

  fill() {
    while (this.queue.length < 7) this.queue.push(...shuffle(TYPES, this.bagRandom));
  }

  take() {
    const type = this.queue.shift();
    this.drawn++;
    this.fill();
    return type;
  }

  get next() {
    return this.queue.slice(0, 5);
  }

  get gravity() {
    return this.mode === 'versus' ? VERSUS_GRAVITY : LEVEL_SPEED[this.level - 1];
  }

  spawn(type = this.take()) {
    this.active = { type, rotation: 0, x: type === 'O' ? 4 : 3, y: 0 };
    this.fallTimer = 0;
    this.lockTimer = 0;
    this.resets = 0;
    this.lowest = 0;
    if (!fits(this.board, this.active)) this.end();
    else if (fits(this.board, this.active, 0, 1)) this.active.y += 1;
  }

  end(cleared = false) {
    if (this.over) return;
    this.over = true;
    this.cleared = cleared;
    this.events.push({ type: 'over', cleared });
  }

  grounded() {
    return !fits(this.board, this.active, 0, 1);
  }

  ghostY() {
    let dy = 0;
    while (fits(this.board, this.active, 0, dy + 1)) dy++;
    return this.active.y + dy;
  }

  /** 移動或旋轉後重置鎖定計時（有次數上限） */
  touched() {
    if (this.lockTimer > 0 && this.resets < LOCK_RESETS) {
      this.lockTimer = 0;
      this.resets++;
    }
  }

  move(dx) {
    if (this.over || !fits(this.board, this.active, dx, 0)) return false;
    this.active.x += dx;
    this.touched();
    return true;
  }

  rotate(dir = 1) {
    if (this.over) return false;
    const { type, rotation } = this.active;
    const to = (rotation + dir + 4) % 4;
    if (type === 'O') return true;
    const table = type === 'I' ? I_KICKS : KICKS;
    for (const [kx, ky] of table[`${rotation}${to}`]) {
      const test = { type, rotation: to, x: this.active.x + kx, y: this.active.y - ky };
      if (fits(this.board, test)) {
        this.active = test;
        this.touched();
        return true;
      }
    }
    return false;
  }

  /** 下移一格；manual 時計分 */
  step(manual) {
    if (!fits(this.board, this.active, 0, 1)) return false;
    this.active.y++;
    if (this.active.y > this.lowest) {
      this.lowest = this.active.y;
      this.resets = 0;
    }
    this.lockTimer = 0;
    if (manual) this.score++;
    return true;
  }

  hardDrop() {
    if (this.over) return;
    let distance = 0;
    while (fits(this.board, this.active, 0, 1)) {
      this.active.y++;
      distance++;
    }
    this.score += distance * 2;
    this.lock();
  }

  holdPiece() {
    if (this.over || !this.canHold) return false;
    const current = this.active.type;
    const stored = this.hold;
    this.hold = current;
    if (stored) this.spawn(stored);
    else this.spawn();
    this.canHold = false;
    return true;
  }

  receive(lines) {
    this.incoming += lines;
  }

  lock() {
    const shape = SHAPES[this.active.type][this.active.rotation];
    let visible = false;
    for (let r = 0; r < shape.length; r++) {
      for (let c = 0; c < shape[r].length; c++) {
        if (!shape[r][c]) continue;
        this.board[this.active.y + r][this.active.x + c] = this.active.type;
        if (this.active.y + r >= HIDDEN) visible = true;
      }
    }
    const full = this.board.map((row, i) => (row.every(Boolean) ? i : -1)).filter((i) => i >= 0);
    const count = full.length;
    this.canHold = true;
    this.events.push({ type: 'lock' });
    if (!visible && !count) return this.end();

    if (count) {
      this.board = this.board.filter((_, i) => !full.includes(i));
      while (this.board.length < ROWS) this.board.unshift(Array(COLS).fill(null));
      this.combo++;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      const tetris = count === 4;
      let points = LINE_SCORE[count] * this.level;
      if (tetris && this.backToBack) points = Math.floor(points * 1.5);
      this.backToBack = tetris;
      this.score += points + 50 * this.combo * this.level;
      this.lines += count;
      let attack = GARBAGE[count];
      // 消行先抵銷即將進來的垃圾行
      const cancel = Math.min(attack, this.incoming);
      this.incoming -= cancel;
      attack -= cancel;
      this.events.push({ type: 'clear', count, rows: full, combo: this.combo, tetris });
      if (attack && this.mode === 'versus') this.events.push({ type: 'attack', lines: attack });
      if (this.mode === 'marathon') {
        const level = Math.min(LEVEL_SPEED.length, Math.floor(this.lines / 10) + 1);
        if (level > this.level) {
          this.level = level;
          this.events.push({ type: 'level', level });
        }
      }
      if (this.mode === 'sprint' && this.lines >= SPRINT_LINES) return this.end(true);
    } else {
      this.combo = -1;
      if (this.incoming) this.applyGarbage();
    }
    if (!this.over) this.spawn();
    return undefined;
  }

  applyGarbage() {
    const lines = Math.min(this.incoming, ROWS);
    this.incoming -= lines;
    const hole = Math.floor(this.holeRandom() * COLS);
    const overflow = this.board.slice(0, lines).some((row) => row.some(Boolean));
    this.board.splice(0, lines);
    for (let i = 0; i < lines; i++) {
      const row = Array(COLS).fill('G');
      row[hole] = null;
      this.board.push(row);
    }
    if (overflow) this.end();
  }

  press(key) {
    if (this.over) return;
    if (key === 'left' || key === 'right') {
      this.keys[key] = { held: 0, repeat: 0 };
      this.direction = key;
      this.move(key === 'left' ? -1 : 1);
    } else if (key === 'down') {
      this.keys.down = true;
      if (!this.step(true)) return;
      this.fallTimer = 0;
    } else if (key === 'rotate') this.rotate(1);
    else if (key === 'rotateCCW') this.rotate(-1);
    else if (key === 'hardDrop') this.hardDrop();
    else if (key === 'hold') this.holdPiece();
  }

  release(key) {
    if (key === 'down') this.keys.down = false;
    else if (key === 'left' || key === 'right') {
      this.keys[key] = null;
      const other = key === 'left' ? 'right' : 'left';
      if (this.direction === key) this.direction = this.keys[other] ? other : null;
    }
  }

  releaseAll() {
    this.keys = { left: null, right: null, down: false };
    this.direction = null;
  }

  update(dt) {
    if (this.over) return;
    this.time += dt;
    if (this.mode === 'timed' && this.time >= TIMED_MS) {
      this.time = TIMED_MS;
      this.end(true);
      return;
    }

    const state = this.direction && this.keys[this.direction];
    if (state) {
      state.held += dt;
      if (state.held >= this.das) {
        state.repeat += dt;
        const dx = this.direction === 'left' ? -1 : 1;
        // ARR 0 表示瞬間移到底
        if (this.arr <= 0) while (this.move(dx));
        else {
          while (state.repeat >= this.arr) {
            state.repeat -= this.arr;
            this.move(dx);
          }
        }
      }
    }

    if (this.grounded()) {
      this.lockTimer += dt;
      if (this.lockTimer >= LOCK_DELAY) this.lock();
      return;
    }
    this.fallTimer += dt;
    const interval = this.keys.down ? Math.min(this.softDropMs, this.gravity) : this.gravity;
    while (this.fallTimer >= interval) {
      this.fallTimer -= interval;
      if (!this.step(this.keys.down)) break;
    }
  }

  drainEvents() {
    const out = this.events;
    this.events = [];
    return out;
  }

  serialize() {
    return {
      board: encodeBoard(this.board),
      active: this.active ? { ...this.active } : null,
      hold: this.hold,
      next: this.next,
      score: this.score,
      lines: this.lines,
    };
  }

  /** 重新整理後恢復用的快照 */
  snapshot() {
    return {
      seed: this.seed, drawn: this.drawn, board: encodeBoard(this.board), active: this.active, hold: this.hold,
      canHold: this.canHold, score: this.score, lines: this.lines, level: this.level, combo: this.combo,
      maxCombo: this.maxCombo, backToBack: this.backToBack, incoming: this.incoming, time: this.time,
    };
  }

  restore(s) {
    while (this.drawn < s.drawn) this.take();
    for (const key of ['hold', 'canHold', 'score', 'lines', 'level', 'combo', 'maxCombo', 'backToBack', 'incoming', 'time']) this[key] = s[key];
    this.board = decodeBoard(s.board);
    this.active = { ...s.active };
    this.events = [];
    this.over = false;
  }
}
