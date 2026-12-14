/** 單一入口結算：寫入戰績、更新個人最佳、解鎖成就、完成每日挑戰 */
import { store } from './storage.js';
import { updateBest, unlockAchievements, dailyChallenges, taipeiDate } from './stats.js';
import { toast } from '../components/ui.js';

export function recordResult(record) {
  const full = { ts: Date.now(), ...record };
  if (!store.addRecord(full)) return { isBest: false };
  const today = taipeiDate(full.ts);
  let isBest = false;
  let unlocked = [];
  const completed = [];
  store.update((d) => {
    isBest = updateBest(d.best, full);
    unlocked = unlockAchievements(d.achievements, d.records, full.ts);
    const done = new Set(d.daily[today] || []);
    for (const c of dailyChallenges(today)) {
      if (!done.has(c.id) && c.done(d.records)) {
        done.add(c.id);
        completed.push(c);
      }
    }
    d.daily[today] = [...done];
    // 只保留最近 30 天
    for (const key of Object.keys(d.daily).sort().slice(0, -30)) delete d.daily[key];
  });
  for (const a of unlocked) toast(`解鎖成就：${a.name}`);
  for (const c of completed) toast(`每日挑戰完成：${c.text}`);
  return { isBest };
}
