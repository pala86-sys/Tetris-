import test from 'node:test';
import assert from "node:assert/strict";
import { chooseThrow, planThrow, simulate, AI_LEVELS } from '../../js/ai/bowling.js';
import { createLane, launch, update, drain, prepareNext, AIM_MAX, POS_MAX, HOOK_MAX, standingIds } from '../../js/games/bowling/engine.js';
import { nextRoll, validRolls, isComplete } from '../../shared/rules/bowling.js';

function throwIt(lane, params) {
  assert.ok(launch(lane, params));
  let end = null;
  for (let i = 0; i < 2000 && !end; i++) { update(lane, 1 / 60); for (const e of drain(lane)) if (e.type === 'end') end = e; }
  return end.knocked.length;
}

test('保齡球 AI：同種子選出同樣的投球，參數都在合法範圍', () => {
  const lane = createLane({ seed: 3 });
  for (const level of Object.keys(AI_LEVELS)) {
    const a = chooseThrow(lane, level, 11);
    assert.deepEqual(a, chooseThrow(lane, level, 11));
    assert.ok(Math.abs(a.x) <= POS_MAX && Math.abs(a.angle) <= AIM_MAX && Math.abs(a.hook) <= HOOK_MAX && a.power > 0 && a.power <= 1);
  }
});

test('保齡球 AI：模擬不會動到真正的球道', () => {
  const lane = createLane({ seed: 5 });
  const snapshot = JSON.stringify(lane);
  simulate(lane, { x: 0, angle: 0, power: 0.8, hook: 0 }, 9);
  chooseThrow(lane, 'easy', 1);
  assert.equal(JSON.stringify(lane), snapshot);
});

test('保齡球 AI：用 generator 逐步規劃也能得到結果', () => {
  const gen = planThrow(createLane({ seed: 2 }), 'easy', 4);
  let steps = 0;
  let r = gen.next();
  while (!r.done) { steps++; r = gen.next(); }
  assert.ok(steps >= AI_LEVELS.easy.tries);
  assert.ok(r.value.power > 0);
});

test('保齡球 AI：困難的第一球比簡單倒更多瓶，也能打完合法的整局', () => {
  const avg = (level) => {
    let sum = 0;
    for (let s = 1; s <= 8; s++) { const lane = createLane({ seed: s }); sum += throwIt(lane, chooseThrow(lane, level, s * 7)); }
    return sum / 8;
  };
  const easy = avg('easy');
  const hard = avg('hard');
  assert.ok(hard > easy + 0.4, `困難 ${hard.toFixed(2)} 應明顯高於簡單 ${easy.toFixed(2)}`);
  const lane = createLane({ seed: 21 });
  const rolls = [];
  for (let next = nextRoll(rolls); next && rolls.length < 25; next = nextRoll(rolls)) {
    assert.equal(standingIds(lane).length, next.standing);
    rolls.push(throwIt(lane, chooseThrow(lane, 'normal', rolls.length + 1)));
    assert.ok(validRolls(rolls));
    prepareNext(lane, nextRoll(rolls)?.standing === 10);
  }
  assert.ok(isComplete(rolls));
});
