import test from 'node:test';
import assert from 'node:assert/strict';
import * as go from '../../shared/rules/go.js';
import { chooseMove, estimateDead } from '../../js/ai/go.js';
import { seededRandom } from '../../shared/rules/util.js';
import { Room } from '../../server/room-core.js';

/** 以圖形擺盤：X 黑、O 白 */
function position(rows, turn = 'black') {
  const s = go.create({ size: 9 });
  rows.forEach((line, r) => [...line].forEach((ch, c) => { s.board[r][c] = ch === 'X' ? 'black' : ch === 'O' ? 'white' : null; }));
  return { ...s, turn, history: [go.positionKey(s.board)] };
}
const passTwice = (s) => go.apply(go.apply(s, { pass: true }), { pass: true });

test('圍棋：提子並累計', () => {
  const s = position(['.X.......', 'XO.......', '.X.......']);
  const next = go.apply(s, { r: 1, c: 2 });
  assert.equal(next.board[1][1], null);
  assert.equal(next.captures.black, 1);
});

test('圍棋：禁止自殺，但能提子時可下', () => {
  assert.equal(go.tryPlay(position(['.O.......', 'O........']), 0, 0).error, 'suicide');
  const capture = position(['.OX......', 'OX.......', 'X........']);
  assert.ok(go.apply(capture, { r: 0, c: 0 }));
});

test('圍棋：打劫不可立即提回', () => {
  const s = position(['.XO......', 'XO.O.....', '.XO......']);
  const taken = go.apply(s, { r: 1, c: 2 });
  assert.equal(taken.board[1][1], null);
  assert.equal(go.tryPlay(taken, 1, 1).error, 'ko');
  assert.equal(go.apply(taken, { r: 1, c: 1 }), null);
});

test('圍棋：數子與貼目；死子整塊標記', () => {
  const board = position(['...XO....', '...XO....', '...XO....', '...XO....', '.O.XO....', '...XO....', '...XO....', '...XO....', '...XO....']).board;
  const before = go.areaScore(board, 9, 7.5);
  assert.equal(before.black, 9);
  const after = go.areaScore(board, 9, 7.5, [37]);
  assert.equal(after.black, 36);
  assert.equal(after.white, 45 + 7.5);
});

test('圍棋：雙虛手進入點目，雙方確認才結束，可回到對局', () => {
  let s = passTwice(position(['....X....']));
  assert.equal(s.phase, 'score');
  assert.equal(go.apply(s, { r: 5, c: 5 }), null);
  assert.equal(go.resume(s).phase, 'play');
  s = go.confirm(s, 'black');
  assert.equal(s.winner, null);
  s = go.toggleDead(s, 0, 4);
  assert.deepEqual(s.agreed, { black: false, white: false });
  s = go.confirm(go.confirm(s, 'black'), 'white');
  assert.equal(s.winner, 'white');
  assert.deepEqual(s.score, { black: 0, white: 7.5 });
});

test('圍棋 AI：提掉打吃中的大塊棋，且回傳合法步', () => {
  // 白 8 子只剩一口氣且通向空地：黑不提就會讓它逃出
  const s = position(['XXXXXX...', 'XOOOOX...', 'XOOOO....', 'XXXXXX...', '.........', 'OOOOOOOOO'], 'black');
  for (const level of ['normal', 'hard']) {
    assert.deepEqual(chooseMove(s, level, seededRandom(3)), { r: 2, c: 5 }, level);
  }
  const empty = go.create({ size: 13 });
  assert.ok(go.apply(empty, chooseMove(empty, 'easy', seededRandom(4))));
});

test('圍棋 AI：能判斷明顯的死子', () => {
  const s = position(['...XO....', '...XO....', '...XO....', '...XO....', '.O.XO....', '...XO....', '...XO....', '...XO....', '...XO....']);
  assert.deepEqual(estimateDead(s), [37]);
});

test('房間：點目階段雙方確認、舊版本確認無效、超出範圍被拒', () => {
  const room = new Room(null, { now: () => 1000, token: () => 't' });
  room.enter({ v: 2, type: 'create', payload: { game: 'go', settings: { size: 13, turnSeconds: 30 } } }, 'ABC234');
  room.enter({ v: 2, type: 'join', payload: { game: 'go' } }, 'ABC234');
  const say = (seat, type, payload) => room.handle(seat, { type, payload });
  say(1, 'ready');
  say(0, 'start');
  assert.equal(room.data.state.size, 13);
  say(0, 'move', { move: { r: 3, c: 3 }, ply: 0 });
  say(1, 'move', { move: { pass: true }, ply: 1 });
  say(0, 'move', { move: { pass: true }, ply: 2 });
  assert.equal(room.data.state.phase, 'score');
  assert.equal(room.data.turnDeadline, null);
  const { rev } = room.data.state;
  say(1, 'score', { action: 'toggle', r: 3, c: 3, rev });
  say(0, 'score', { action: 'confirm', rev });
  assert.equal(room.data.state.agreed.black, false);
  assert.ok(say(0, 'score', { action: 'set', dead: 'x', rev: rev + 1 }).some((o) => o.msg.code === 'bad-message'));
  say(0, 'score', { action: 'confirm', rev: rev + 1 });
  say(1, 'score', { action: 'confirm', rev: rev + 1 });
  assert.equal(room.data.status, 'ended');
  assert.equal(room.data.state.winner, 'white');
});
