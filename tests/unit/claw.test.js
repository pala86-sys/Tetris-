import test from 'node:test';
import assert from 'node:assert/strict';
import { createMachine, update, startDrop, drain, pointsOf, KINDS, GRAB_R } from '../../js/games/claw/engine.js';

/** 把爪子移到 (x, z) 並完整跑完一次放爪，回傳這次夾到的娃娃 */
function attempt(m, x, z) {
  m.claw.x = x;
  m.claw.z = z;
  assert.ok(startDrop(m));
  let won = null;
  for (let i = 0; i < 2000 && won === null; i++) {
    update(m, 1 / 60);
    for (const e of drain(m)) if (e.type === 'end') won = e.won;
  }
  assert.ok(won, '一次放爪必須結束');
  return won;
}

test('夾娃娃機：同種子的佈置相同，娃娃不會出界或擠在出口', () => {
  const a = createMachine({ seed: 7 });
  const b = createMachine({ seed: 7 });
  assert.deepEqual(a.toys, b.toys);
  assert.ok(a.toys.length >= 11);
  for (const t of a.toys) {
    assert.ok(t.x > 0 && t.x < 1 && t.z > 0 && t.z < 1);
    assert.ok(!(t.x < 0.2 && t.z > 0.78), '出口不能一開始就有娃娃');
  }
  assert.notDeepEqual(createMachine({ seed: 8 }).toys, a.toys);
});

test('夾娃娃機：空夾會回到原位待命；結果由種子決定', () => {
  const m = createMachine({ seed: 3 });
  assert.deepEqual(attempt(m, 0.97, 0.05) , []);
  assert.equal(m.claw.phase, 'idle');
  assert.ok(Math.abs(m.claw.x - 0.5) < 1e-9);
  const first = createMachine({ seed: 5 });
  const second = createMachine({ seed: 5 });
  const target = first.toys[0];
  assert.deepEqual(attempt(first, target.x, target.z), attempt(second, target.x, target.z));
  assert.deepEqual(first.toys, second.toys);
});

test('夾娃娃機：夾力越強越容易夾到，且不會夾一次就全中', () => {
  const rate = (grip) => {
    let hits = 0;
    const trials = 150;
    for (let seed = 1; seed <= trials; seed++) {
      const m = createMachine({ seed, grip });
      const t = m.toys.find((o) => o.layer === 1) || m.toys[0];
      // 稍微偏一點，模擬不是每次都瞄得很準
      const off = (seed % 5) * 0.012;
      if (attempt(m, t.x + off, t.z).length) hits++;
    }
    return hits / trials;
  };
  const [easy, normal, hard] = ['easy', 'normal', 'hard'].map(rate);
  assert.ok(easy > normal && normal > hard, `${easy} ${normal} ${hard}`);
  assert.ok(easy >= 0.4 && easy <= 0.9, `簡單 ${easy}`);
  assert.ok(hard >= 0.08 && hard <= 0.45, `困難 ${hard}`);
});

test('夾娃娃機：夾到的娃娃會離開場地並計分；爪子範圍外的不受影響', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const m = createMachine({ seed, grip: 'easy' });
    const before = m.toys.length;
    const t = m.toys.find((o) => o.layer === 1) || m.toys[0];
    const won = attempt(m, t.x, t.z);
    assert.equal(m.toys.length, before - won.length);
    if (won.length) {
      assert.equal(pointsOf(won), won.reduce((s, k) => s + KINDS[k].points, 0));
      return;
    }
  }
  assert.fail('60 次簡單模式都沒夾到');
});

test('夾娃娃機：存檔後還原，繼續操作的結果一致', () => {
  const m = createMachine({ seed: 11, grip: 'normal' });
  attempt(m, m.toys[1].x, m.toys[1].z);
  const copy = JSON.parse(JSON.stringify(m));
  const { x, z } = m.toys[2];
  assert.deepEqual(attempt(m, x, z), attempt(copy, x, z));
  assert.deepEqual(m.toys, copy.toys);
  assert.ok(GRAB_R > 0);
});
