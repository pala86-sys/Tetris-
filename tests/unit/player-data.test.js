import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore, migrate, STORAGE_KEY } from '../../js/core/storage.js';
import { summarize, updateBest, unlockAchievements, dailyChallenges, ACHIEVEMENTS } from '../../js/core/stats.js';

const memory = (initial) => {
  const map = new Map(initial ? [[STORAGE_KEY, initial]] : []);
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };
};
const rec = (extra) => ({ id: Math.random().toString(), game: 'gomoku', mode: 'ai', outcome: 'win', durationMs: 1000, moves: 20, difficulty: 'normal', ts: Date.now(), ...extra });

test('損毀或舊版資料可遷移為目前版本', () => {
  assert.equal(createStore(memory('{oops')).data.version, 1);
  const data = migrate({ favorites: ['tetris'], records: 'bad', settings: { sfx: false } });
  assert.deepEqual(data.favorites, ['tetris']);
  assert.deepEqual(data.records, []);
  assert.equal(data.settings.sfx, false);
  assert.equal(data.settings.das, 140);
});

test('同一紀錄 ID 不重複寫入，重新載入後仍在', () => {
  const backend = memory();
  const store = createStore(backend);
  assert.equal(store.addRecord(rec({ id: 'a' })), true);
  assert.equal(store.addRecord(rec({ id: 'a' })), false);
  assert.equal(createStore(backend).data.records.length, 1);
});

test('勝率只計 AI 與好友連線', () => {
  const sum = summarize([rec(), rec({ outcome: 'loss' }), rec({ mode: 'local', outcome: 'done' }), rec({ mode: 'solo', outcome: 'win' })]);
  assert.equal(sum.total, 4);
  assert.equal(sum.winRate, 0.5);
});

test('個人最佳：時間越短越好、分數越高越好', () => {
  const best = {};
  const sprint = { game: 'tetris', mode: 'solo', variant: 'sprint', outcome: 'win' };
  assert.equal(updateBest(best, rec({ ...sprint, durationMs: 90000 })), true);
  assert.equal(updateBest(best, rec({ ...sprint, durationMs: 95000 })), false);
  assert.equal(updateBest(best, rec({ ...sprint, durationMs: 80000 })), true);
  assert.equal(updateBest(best, rec({ game: 'tetris', mode: 'solo', variant: 'marathon', score: 500 })), true);
  assert.equal(updateBest(best, rec({ game: 'tetris', mode: 'ai', score: 9999 })), false);
});

test('成就只解鎖一次', () => {
  const unlocked = {};
  const records = [rec({ mode: 'online' })];
  assert.deepEqual(unlockAchievements(unlocked, records).map((a) => a.id), ['first', 'friend']);
  assert.deepEqual(unlockAchievements(unlocked, records), []);
  assert.equal(ACHIEVEMENTS.length, 10);
});

test('每日挑戰同一天固定且涵蓋十一款', () => {
  const a = dailyChallenges('2026-12-14').map((c) => c.text);
  assert.deepEqual(a, dailyChallenges('2026-12-14').map((c) => c.text));
  assert.equal(a.length, 11);
});
