import test from 'node:test';
import assert from 'node:assert/strict';
import * as dark from '../../shared/rules/darkchess.js';
import { seededRandom } from '../../shared/rules/util.js';

const empty = () => Array.from({ length: 4 }, () => Array(8).fill(null));
const P = (type, color, revealed = true) => ({ type, color, revealed });
const state = (board, turn = 'red') => ({ ...dark.create(), board, turn });

test('兵可吃將、兵不可吃士', () => {
  assert.equal(dark.canCapture('P', 'K'), true);
  assert.equal(dark.canCapture('P', 'A'), false);
});

test('翻棋後換手', () => {
  const next = dark.apply(dark.create(), { fr: 0, fc: 0, tr: 0, tc: 0 });
  assert.equal(next.board[0][0].revealed, true);
  assert.equal(next.turn, 'black');
});

test('走向己方暗棋只翻開，原棋不消失', () => {
  const b = empty();
  b[1][1] = P('R', 'red');
  b[1][2] = P('P', 'red', false);
  b[3][7] = P('P', 'black', false);
  const next = dark.apply(state(b), { fr: 1, fc: 1, tr: 1, tc: 2 });
  assert.equal(next.board.flat().filter((c) => c?.color === 'red').length, 2);
  assert.equal(next.board[1][2].revealed, true);
});

test('吃掉將即獲勝', () => {
  const b = empty();
  b[1][1] = P('P', 'red');
  b[0][1] = P('K', 'black');
  const next = dark.apply(state(b), { fr: 1, fc: 1, tr: 0, tc: 1 });
  assert.equal(next.winner, 'red');
});

test('公開視圖不含任何暗棋身分', () => {
  const view = dark.view(dark.create());
  assert.ok(view.board.flat().every((c) => Object.keys(c).join() === 'revealed' && c.revealed === false));
});

test('開局不可由位置推知暗棋顏色', () => {
  const colors = new Set();
  for (let seed = 1; seed <= 20; seed++) dark.create({}, seededRandom(seed)).board[0].forEach((c) => colors.add(c.color));
  assert.equal(colors.size, 2);
});
