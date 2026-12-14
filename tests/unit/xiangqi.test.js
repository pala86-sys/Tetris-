import test from 'node:test';
import assert from 'node:assert/strict';
import * as xiangqi from '../../shared/rules/xiangqi.js';

const empty = () => Array.from({ length: 10 }, () => Array(9).fill(null));
const P = (type, color) => ({ type, color });
const has = (moves, fr, fc, tr, tc) => moves.some((m) => m.fr === fr && m.fc === fc && m.tr === tr && m.tc === tc);
const state = (board, turn = 'red') => ({ ...xiangqi.create(), board, turn });
const generals = () => {
  const b = empty();
  b[9][4] = P('K', 'red');
  b[0][3] = P('K', 'black');
  return b;
};

test('開局紅方合法步數為 44', () => {
  assert.equal(xiangqi.legalMoves(xiangqi.create()).length, 44);
});

test('炮：移動不需炮架，吃子剛好隔一子', () => {
  const b = generals();
  b[7][0] = P('C', 'red');
  b[5][0] = P('R', 'black');
  assert.equal(has(xiangqi.legalMoves(state(b)), 7, 0, 5, 0), false);
  b[6][0] = P('P', 'red');
  assert.equal(has(xiangqi.legalMoves(state(b)), 7, 0, 5, 0), true);
});

test('蹩馬腿與塞象眼', () => {
  const b = generals();
  b[9][1] = P('N', 'red');
  b[9][2] = P('B', 'red');
  assert.equal(has(xiangqi.legalMoves(state(b)), 9, 1, 7, 0), true);
  b[8][1] = P('P', 'red');
  assert.equal(has(xiangqi.legalMoves(state(b)), 9, 1, 7, 0), false);
  assert.equal(has(xiangqi.legalMoves(state(b)), 9, 2, 7, 0), false);
});

test('將帥不可照面', () => {
  const b = empty();
  b[9][4] = P('K', 'red');
  b[0][4] = P('K', 'black');
  b[5][4] = P('R', 'red');
  assert.equal(has(xiangqi.legalMoves(state(b)), 5, 4, 5, 0), false);
});

test('將軍與將死', () => {
  const b = empty();
  b[9][4] = P('K', 'red');
  b[0][4] = P('K', 'black');
  b[1][0] = P('R', 'red');
  b[2][8] = P('R', 'red');
  b[5][4] = P('P', 'red');
  const next = xiangqi.apply(state(b), { fr: 2, fc: 8, tr: 0, tc: 8 });
  assert.equal(next.winner, 'red');
  assert.equal(next.reason, 'checkmate');
});

test('不合法走步回傳 null，原狀態不變', () => {
  const s = xiangqi.create();
  assert.equal(xiangqi.apply(s, { fr: 9, fc: 0, tr: 0, tc: 0 }), null);
  assert.equal(xiangqi.apply(s, undefined), null);
  assert.equal(s.ply, 0);
});
