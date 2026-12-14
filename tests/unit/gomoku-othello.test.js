import test from 'node:test';
import assert from 'node:assert/strict';
import * as gomoku from '../../shared/rules/gomoku.js';
import * as othello from '../../shared/rules/othello.js';

const stones = (rule, black, white = []) => {
  const s = gomoku.create({ rule });
  for (const [r, c] of black) s.board[r][c] = 'black';
  for (const [r, c] of white) s.board[r][c] = 'white';
  return s;
};

test('五子棋：五連獲勝並回報連線', () => {
  const s = gomoku.apply(stones('free', [[7, 0], [7, 1], [7, 2], [7, 3]]), { r: 7, c: 4 });
  assert.equal(s.winner, 'black');
  assert.equal(s.line.length, 5);
});

test('長連：自由規則算勝，標準五連不算', () => {
  const black = [[7, 0], [7, 1], [7, 2], [7, 4], [7, 5]];
  assert.equal(gomoku.apply(stones('free', black), { r: 7, c: 3 }).winner, 'black');
  assert.ok(!gomoku.apply(stones('standard', black), { r: 7, c: 3 }).winner);
});

test('禁手：長連、雙四、雙活三', () => {
  assert.equal(gomoku.forbidden(stones('renju', [[7, 0], [7, 1], [7, 2], [7, 4], [7, 5]]).board, 7, 3), 'overline');
  assert.equal(gomoku.forbidden(stones('renju', [[7, 4], [7, 5], [7, 6], [4, 7], [5, 7], [6, 7]]).board, 7, 7), 'double-four');
  assert.equal(gomoku.forbidden(stones('renju', [[7, 5], [7, 6], [5, 7], [6, 7]]).board, 7, 7), 'double-three');
});

test('禁手：被堵住的三不算活三；成五優先於禁手', () => {
  assert.equal(gomoku.forbidden(stones('renju', [[7, 5], [7, 6], [5, 7], [6, 7]], [[7, 4]]).board, 7, 7), null);
  const five = stones('renju', [[7, 3], [7, 4], [7, 5], [7, 6], [5, 7], [6, 7], [8, 7]]);
  assert.equal(gomoku.forbidden(five.board, 7, 7), null);
});

test('禁手只限制黑方', () => {
  const s = stones('renju', [], [[7, 5], [7, 6], [5, 7], [6, 7]]);
  s.turn = 'white';
  assert.ok(gomoku.apply(s, { r: 7, c: 7 }));
});

test('黑白棋：開局四步，落子翻一子', () => {
  const s = othello.create();
  assert.equal(othello.legalMoves(s).length, 4);
  assert.deepEqual(othello.count(othello.apply(s, { r: 2, c: 3 }).board), { black: 4, white: 1 });
});

test('黑白棋：八方向翻面', () => {
  const s = othello.create();
  s.board = Array.from({ length: 8 }, () => Array(8).fill(null));
  for (const dr of [-1, 0, 1]) {
    for (const dc of [-1, 0, 1]) {
      if (!dr && !dc) continue;
      s.board[3 + dr][3 + dc] = 'white';
      s.board[3 + dr * 2][3 + dc * 2] = 'black';
    }
  }
  assert.equal(othello.flipsFor(s.board, 3, 3, 'black').length, 8);
});

test('黑白棋：對手無步時跳過；雙方無步即結束', () => {
  const s = othello.create();
  s.board = Array.from({ length: 8 }, () => Array(8).fill(null));
  s.board[0] = ['black', 'white', null, null, null, null, null, null];
  s.board[7] = ['black', 'white', null, null, null, null, null, null];
  const passed = othello.apply(s, { r: 0, c: 2 });
  assert.equal(passed.passed, 'white');
  assert.equal(passed.turn, 'black');
  const end = othello.apply(passed, { r: 7, c: 2 });
  assert.equal(end.winner, 'black');
  assert.equal(end.reason, 'count');
});
