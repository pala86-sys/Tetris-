import test from 'node:test';
import assert from 'node:assert/strict';
import { Engine, fits, emptyBoard, encodeBoard, decodeBoard, COLS, ROWS, LOCK_DELAY, LOCK_RESETS, SPRINT_LINES, TIMED_MS } from '../../js/games/tetris/engine.js';
import { plan } from '../../js/games/tetris/ai.js';

const make = (opts) => new Engine({ seed: 1, ...opts });
const fillRow = (board, y, holes = []) => {
  for (let x = 0; x < COLS; x++) board[y][x] = holes.includes(x) ? null : 'G';
};
const set = (e, type, extra = {}) => { e.active = { type, rotation: 0, x: 3, y: 2, ...extra }; };

test('7-Bag：每七個方塊各出現一次，相同種子順序相同', () => {
  const a = make({ seed: 42 });
  const b = make({ seed: 42 });
  const seq = (e) => [e.active.type, ...Array.from({ length: 13 }, () => e.take())];
  const one = seq(a);
  assert.deepEqual(one, seq(b));
  assert.equal(new Set(one.slice(0, 7)).size, 7);
  assert.equal(new Set(one.slice(7)).size, 7);
});

test('碰撞：不可超出邊界', () => {
  const b = emptyBoard();
  assert.equal(fits(b, { type: 'O', rotation: 0, x: -1, y: 0 }), false);
  assert.equal(fits(b, { type: 'O', rotation: 0, x: COLS - 1, y: 0 }), false);
  assert.equal(fits(b, { type: 'O', rotation: 0, x: 0, y: ROWS - 1 }), false);
});

test('SRS：貼左牆的直立 I 旋轉時踢牆', () => {
  const e = make();
  set(e, 'I', { rotation: 1, x: -2, y: 8 });
  assert.ok(fits(e.board, e.active));
  assert.equal(e.rotate(1), true);
  assert.equal(e.active.rotation, 2);
  assert.ok(e.active.x >= 0);
});

test('Hold：保留後同一顆方塊鎖定前不可再保留', () => {
  const e = make();
  const first = e.active.type;
  const second = e.next[0];
  assert.equal(e.holdPiece(), true);
  assert.equal(e.hold, first);
  assert.equal(e.active.type, second);
  assert.equal(e.holdPiece(), false);
  e.hardDrop();
  assert.equal(e.holdPiece(), true);
  assert.equal(e.active.type, first);
});

test('Lock Delay：落地後延遲鎖定，移動重置有上限', () => {
  const e = make();
  set(e, 'O', { x: 4, y: ROWS - 2 });
  e.update(LOCK_DELAY - 10);
  assert.equal(e.active.y, ROWS - 2);
  assert.equal(e.board[ROWS - 1][4], null);
  for (let i = 0; i < LOCK_RESETS; i++) {
    e.move(i % 2 ? 1 : -1);
    e.update(LOCK_DELAY - 10);
  }
  e.move(1);
  e.update(20);
  assert.ok(e.board[ROWS - 1].some(Boolean));
});

test('消行計分、連擊與 Back-to-Back', () => {
  const e = make();
  for (let y = ROWS - 4; y < ROWS; y++) fillRow(e.board, y, [0]);
  set(e, 'I', { rotation: 3, x: -1 });
  e.hardDrop();
  assert.equal(e.lines, 4);
  assert.ok(e.score >= 800);
  assert.equal(e.backToBack, true);
  assert.ok(e.drainEvents().some((ev) => ev.type === 'clear' && ev.tetris));
});

test('垃圾行先被消行抵銷，剩餘的保留一個缺口', () => {
  const e = make({ mode: 'versus' });
  e.receive(4);
  fillRow(e.board, ROWS - 1, [4, 5]);
  fillRow(e.board, ROWS - 2, [4, 5]);
  set(e, 'O', { x: 4 });
  e.hardDrop();
  assert.equal(e.lines, 2);
  assert.equal(e.incoming, 3);
  e.drainEvents();
  e.hardDrop();
  assert.equal(e.incoming, 0);
  const garbage = e.board.slice(ROWS - 3);
  assert.ok(garbage.every((row) => row.filter((c) => !c).length === 1));
});

test('40 行競速達標即完成', () => {
  const e = make({ mode: 'sprint' });
  e.lines = SPRINT_LINES - 1;
  fillRow(e.board, ROWS - 1, [4, 5]);
  set(e, 'O', { x: 4 });
  e.hardDrop();
  assert.equal(e.over, true);
  assert.equal(e.cleared, true);
});

test('兩分鐘限時到點結束', () => {
  const e = make({ mode: 'timed' });
  e.time = TIMED_MS - 5;
  e.update(16);
  assert.equal(e.over, true);
  assert.equal(e.time, TIMED_MS);
});

test('DAS/ARR：按住超過延遲才連續移動', () => {
  const e = make({ das: 100, arr: 50 });
  set(e, 'O', { x: 4 });
  e.press('left');
  assert.equal(e.active.x, 3);
  e.update(40);
  assert.equal(e.active.x, 3);
  for (let i = 0; i < 4; i++) e.update(40);
  assert.ok(e.active.x < 3);
  e.release('left');
  const x = e.active.x;
  e.update(200);
  assert.equal(e.active.x, x);
});

test('快照可恢復盤面與後續出塊順序', () => {
  const a = make({ seed: 7 });
  for (let i = 0; i < 5; i++) a.hardDrop();
  const b = make({ seed: 7 });
  b.restore(JSON.parse(JSON.stringify(a.snapshot())));
  assert.equal(encodeBoard(b.board), encodeBoard(a.board));
  assert.deepEqual(b.next, a.next);
  assert.deepEqual(decodeBoard(encodeBoard(a.board)), a.board);
});

test('AI 能找到補滿缺口的落點', () => {
  const board = emptyBoard();
  for (let y = ROWS - 4; y < ROWS; y++) fillRow(board, y, [9]);
  const target = plan(board, 'I', null, false);
  assert.ok(target.rotation % 2 === 1);
});
