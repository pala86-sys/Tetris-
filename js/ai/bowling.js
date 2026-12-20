/**
 * 保齡球 AI：在心裡用物理引擎模擬許多種投球，挑倒瓶最多的一種。
 * 難度越高，嘗試的投球越多、每種模擬的次數越多、出手越穩。
 * AI 看不到實際投球時的亂數（模擬用另外的種子），所以和玩家一樣會有失手。
 */
import { seededRandom } from '../../shared/rules/util.js';
import {
  launch, update, drain, AIM_MAX, POS_MAX, HOOK_MAX, HEAD_Y,
} from '../games/bowling/engine.js';

export const AI_LEVELS = {
  easy: { tries: 8, sims: 2, noise: 0.018, powers: [0.45, 0.6, 0.75, 0.95] },
  normal: { tries: 14, sims: 2, noise: 0.012, powers: [0.55, 0.7, 0.82] },
  hard: { tries: 140, sims: 6, noise: 0.001, powers: [0.7, 0.8, 0.85] },
};

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** 以目前球道的瓶陣為起點，模擬一次投球，回傳倒下的瓶數 */
export function simulate(lane, params, seed) {
  const copy = {
    ...lane, seed: seed >>> 0, draws: 0, ball: null, events: [], phase: 'idle', acc: 0,
    pins: lane.pins.filter((p) => p.state === 'stand').map((p) => ({ ...p })),
  };
  const before = copy.pins.length;
  launch(copy, params);
  for (let i = 0; i < 400 && copy.phase === 'rolling'; i++) update(copy, 1 / 30);
  drain(copy);
  return before - copy.pins.filter((p) => p.state === 'stand').length;
}

const value = (knocked, standing) => knocked + (knocked === standing ? 2 : 0); // 清台比較有價值

/**
 * 逐步規劃：每次 next() 評估一個候選投球；全部評完後回傳 { done: true, value: 投球參數 }。
 * 用 generator 是為了讓畫面可以分段執行，不會卡住。
 */
export function* planThrow(lane, level = 'normal', seed = (Math.random() * 2 ** 31) | 0) {
  const cfg = AI_LEVELS[level] || AI_LEVELS.normal;
  const random = seededRandom(seed);
  const standing = lane.pins.filter((p) => p.state === 'stand');
  const pick = (list) => list[Math.floor(random() * list.length)];
  const scored = [];
  for (let i = 0; i < cfg.tries; i++) {
    const target = pick(standing);
    const hook = Math.round((random() * 2 - 1) * HOOK_MAX);
    const x = clamp((random() * 2 - 1) * POS_MAX, -POS_MAX, POS_MAX);
    const aimAt = target.x + (random() - 0.5) * 0.1;
    const params = {
      x, hook, power: pick(cfg.powers),
      angle: clamp(Math.atan2(aimAt - x - hook * 0.22, HEAD_Y), -AIM_MAX, AIM_MAX),
    };
    let total = 0;
    for (let s = 0; s < cfg.sims; s++) total += value(simulate(lane, params, Math.floor(random() * 2 ** 31)), standing.length);
    scored.push({ params, score: total / cfg.sims });
    yield;
  }
  // 前幾名再多模擬幾次，避免被運氣好的一次騙到
  scored.sort((a, b) => b.score - a.score);
  let best = null;
  for (const c of scored.slice(0, 4)) {
    let total = 0;
    const rounds = cfg.sims * 3;
    for (let s = 0; s < rounds; s++) total += value(simulate(lane, c.params, Math.floor(random() * 2 ** 31)), standing.length);
    const score = total / rounds;
    if (!best || score > best.score) best = { params: c.params, score };
    yield;
  }
  const p = best.params;
  return {
    x: clamp(p.x + (random() - 0.5) * cfg.noise * 6, -POS_MAX, POS_MAX),
    angle: clamp(p.angle + (random() - 0.5) * 2 * cfg.noise, -AIM_MAX, AIM_MAX),
    hook: p.hook,
    power: p.power,
  };
}

/** 一次跑完（測試與工具用） */
export function chooseThrow(lane, level, seed) {
  const gen = planThrow(lane, level, seed);
  for (let r = gen.next(); ; r = gen.next()) if (r.done) return r.value;
}

