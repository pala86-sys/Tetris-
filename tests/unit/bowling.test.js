import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createLane, launch, update, drain, prepareNext, previewPath, standingIds, LANES, HEAD_Y, HALF, AIM_MAX,
} from '../../js/games/bowling/engine.js';
import { nextRoll, validRolls, isComplete, totalOf } from '../../shared/rules/bowling.js';

/** 投一球並跑到結束；回傳 end 事件 */
function roll(lane, params) {
  assert.ok(launch(lane, params));
  let end = null;
  for (let i = 0; i < 2000 && !end; i++) {
    update(lane, 1 / 60);
    for (const e of drain(lane)) if (e.type === 'end') end = e;
  }
  assert.ok(end, '一球必須在時限內結束');
  return end;
}
const fresh = (seed = 1, level = 'normal') => createLane({ seed, lane: level });
const average = (level, params, n = 60) => {
  let sum = 0;
  for (let s = 1; s <= n; s++) sum += roll(fresh(s, level), params).knocked.length;
  return sum / n;
};

test('保齡球物理：同種子同投球結果相同，不同種子的瓶陣反應會不同', () => {
  const params = { x: 0.05, angle: -0.01, power: 0.8, hook: 1 };
  assert.deepEqual(roll(fresh(5), params), roll(fresh(5), params));
  const seen = new Set();
  for (let s = 1; s <= 30; s++) seen.add(roll(fresh(s), params).knocked.join(','));
  assert.ok(seen.size > 3, '瓶陣反應應該有變化');
});

test('保齡球物理：擺好十瓶，標準三角形陣', () => {
  const lane = fresh();
  assert.equal(lane.pins.length, 10);
  assert.equal(standingIds(lane).length, 10);
  const head = lane.pins[0];
  assert.equal(head.id, 1);
  assert.ok(Math.abs(head.x) < 1e-9 && Math.abs(head.y - HEAD_Y) < 1e-9);
  assert.ok(Math.abs(lane.pins[8].x - lane.pins[7].x - 0.3048) < 1e-9);
});

test('保齡球物理：球掉進溝裡不會碰到任何瓶；正中直球會倒不少瓶', () => {
  for (const sign of [1, -1]) {
    const end = roll(fresh(3), { x: 0.44 * sign, angle: 0.08 * sign, power: 0.8, hook: 0 });
    assert.equal(end.knocked.length, 0);
    assert.equal(end.gutter, true);
  }
  const head = roll(fresh(3), { x: 0, angle: 0, power: 0.8, hook: 0 });
  assert.ok(head.knocked.length >= 3, `正中應該倒 3 瓶以上，實際 ${head.knocked.length}`);
  assert.ok(head.knocked.includes(1), '1 號瓶一定會倒');
});

test('保齡球物理：旋轉會讓球轉彎，引導線與實際路徑一致', () => {
  const left = previewPath({ x: 0, angle: 0, power: 0.8, hook: -2 }).at(-1);
  const right = previewPath({ x: 0, angle: 0, power: 0.8, hook: 2 }).at(-1);
  assert.ok(left.x < -0.3 && right.x > 0.3, `旋轉 ±2 應偏離 0.3 m 以上：${left.x}、${right.x}`);
  const straight = previewPath({ x: 0.2, angle: 0.02, power: 0.8, hook: 0 }).at(-1);
  assert.ok(Math.abs(straight.x - (0.2 + Math.tan(0.02) * HEAD_Y)) < 0.05);
  assert.ok(straight.y >= HEAD_Y);
  assert.ok(Math.abs(AIM_MAX) < 0.2 && HALF > 0.5);
});

test('保齡球物理：第二球只剩站著的瓶，位置不變；全倒或換格才重擺', () => {
  const lane = fresh(11);
  const end = roll(lane, { x: 0, angle: 0.01, power: 0.8, hook: 0 });
  const left = standingIds(lane);
  assert.equal(left.length, 10 - end.knocked.length);
  assert.ok(left.length > 0, '這個種子應該留下瓶');
  const before = lane.pins.filter((p) => p.state === 'stand').map((p) => [p.id, p.x, p.y]);
  prepareNext(lane, false);
  assert.deepEqual(lane.pins.map((p) => [p.id, p.x, p.y]), before);
  assert.equal(lane.phase, 'idle');
  prepareNext(lane, true);
  assert.equal(lane.pins.length, 10);
});

test('保齡球物理：球道越難，同樣的投球倒的瓶越少', () => {
  const params = { x: 0, angle: 0, power: 0.8, hook: 0 };
  const easy = average('easy', params);
  const hard = average('hard', params);
  assert.ok(easy > hard + 0.5, `簡單 ${easy.toFixed(2)} 應明顯高於困難 ${hard.toFixed(2)}`);
  assert.ok(LANES.easy.guide && LANES.normal.guide && !LANES.hard.guide);
});

test('保齡球：用物理引擎打完整局，瓶數與計分規則一致', () => {
  for (const level of ['easy', 'normal', 'hard']) {
    const lane = createLane({ seed: 77, lane: level });
    const rolls = [];
    let guard = 0;
    for (let next = nextRoll(rolls); next && guard++ < 40; next = nextRoll(rolls)) {
      assert.equal(standingIds(lane).length, next.standing, '場上的瓶數要等於規則算出的站瓶數');
      // 瞄準中線偏口袋；有剩瓶時瞄準其中一支
      const targets = lane.pins.filter((p) => p.state === 'stand');
      const aim = targets.length ? targets[0].x : 0;
      const end = roll(lane, { x: 0, angle: Math.atan2(aim, HEAD_Y), power: 0.75, hook: 0 });
      rolls.push(end.knocked.length);
      assert.ok(validRolls(rolls), `第 ${rolls.length} 球不合規則：${rolls}`);
      prepareNext(lane, nextRoll(rolls)?.standing === 10);
    }
    assert.ok(isComplete(rolls), '整局必須打完');
    const total = totalOf(rolls);
    assert.ok(total >= 30 && total <= 300, `${level} 總分 ${total}`);
  }
});
