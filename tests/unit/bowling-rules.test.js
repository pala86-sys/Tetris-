import test from 'node:test';
import assert from 'node:assert/strict';
import { scoreCard, validRolls, isComplete, nextRoll, marks, totalOf, strikesOf, sparesOf } from '../../shared/rules/bowling.js';

const many = (n, v) => Array(n).fill(v);

test('保齡球計分：滿分、全補中、全洗溝、無獎勵的一局', () => {
  assert.equal(totalOf(many(12, 10)), 300);
  assert.equal(isComplete(many(12, 10)), true);
  assert.equal(totalOf([...many(20, 5), 5]), 150);
  assert.equal(totalOf(many(20, 0)), 0);
  assert.equal(totalOf(many(20, 4)), 80);
  // 經典範例：X 7/ 9- X -8 8/ -6 X X X81 = 167
  assert.equal(totalOf([10, 7, 3, 9, 0, 10, 0, 8, 8, 2, 0, 6, 10, 10, 10, 8, 1]), 167);
});

test('保齡球計分：獎勵球還沒投時，該格分數保持未定', () => {
  const card = scoreCard([10]);
  assert.equal(card.frames[0].score, null);
  assert.equal(card.total, 0);
  const spare = scoreCard([7, 3, 5]);
  assert.equal(spare.frames[0].score, 15);
  assert.equal(spare.frames[1].score, null);
  assert.equal(scoreCard([10, 10]).frames[0].score, null);
  assert.equal(scoreCard([10, 10, 10]).frames[0].score, 30);
  assert.equal(scoreCard(many(12, 10)).complete, true);
  assert.equal(scoreCard([10, 3, 4]).frames[0].score, 17);
  assert.equal(scoreCard([10, 3, 4]).total, 24);
});

test('保齡球規則：下一球、第 10 格補球與非法序列', () => {
  assert.deepEqual(nextRoll([]), { frame: 1, ball: 1, standing: 10 });
  assert.deepEqual(nextRoll([4]), { frame: 1, ball: 2, standing: 6 });
  assert.deepEqual(nextRoll([4, 6]), { frame: 2, ball: 1, standing: 10 });
  assert.deepEqual(nextRoll([10]), { frame: 2, ball: 1, standing: 10 });
  const tenth = many(18, 0);
  assert.deepEqual(nextRoll([...tenth, 10]), { frame: 10, ball: 2, standing: 10 });
  assert.deepEqual(nextRoll([...tenth, 10, 6]), { frame: 10, ball: 3, standing: 4 });
  assert.deepEqual(nextRoll([...tenth, 10, 10]), { frame: 10, ball: 3, standing: 10 });
  assert.deepEqual(nextRoll([...tenth, 4, 6]), { frame: 10, ball: 3, standing: 10 });
  assert.equal(nextRoll([...tenth, 4, 5]), null);
  assert.equal(isComplete([...tenth, 4, 5]), true);
  assert.equal(isComplete([...tenth, 10, 10]), false);
  assert.equal(validRolls([...tenth, 4, 5, 1]), false, '結束後不能再投');
  assert.equal(validRolls([6, 5]), false, '同一格不能超過 10 瓶');
  assert.equal(validRolls([11]), false);
  assert.equal(validRolls([-1]), false);
  assert.equal(validRolls([1.5]), false);
  assert.equal(validRolls('x'), false);
  assert.equal(validRolls([...tenth, 10, 5, 6]), false, '全倒後的補球只能打剩下的瓶');
  assert.equal(validRolls(many(22, 0)), false);
});

test('保齡球記號：X、/、- 與第 10 格', () => {
  assert.deepEqual(marks([10], 0), ['', 'X']);
  assert.deepEqual(marks([7, 3], 0), ['7', '/']);
  assert.deepEqual(marks([0, 9], 3), ['-', '9']);
  assert.deepEqual(marks([4], 3), ['4', '']);
  assert.deepEqual(marks([10, 10, 10], 9), ['X', 'X', 'X']);
  assert.deepEqual(marks([10, 7, 3], 9), ['X', '7', '/']);
  assert.deepEqual(marks([6, 4, 10], 9), ['6', '/', 'X']);
  assert.deepEqual(marks([5, 3], 9), ['5', '3', '']);
  assert.equal(strikesOf(many(12, 10)), 12);
  assert.equal(sparesOf([...many(20, 5), 5]), 10);
});
