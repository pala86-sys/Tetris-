/** 貪食蛇 AI：往果實的最短路徑，較高難度會避開死路與對手蛇頭 */
import { DIRS, neighbor } from './engine.js';

const LEVELS = {
  easy: { wander: 0.25, space: false, heads: false },
  normal: { wander: 0.06, space: true, heads: false },
  hard: { wander: 0, space: true, heads: true },
};

/** 從 start 出發的廣度搜尋：回傳可達格數與到 goal 的距離 */
function search(game, start, blocked, goal) {
  const dist = new Map([[start, 0]]);
  const queue = [start];
  for (let k = 0; k < queue.length; k++) {
    for (const dir of Object.keys(DIRS)) {
      const n = neighbor(game, queue[k], dir);
      if (n < 0 || blocked.has(n) || dist.has(n)) continue;
      dist.set(n, dist.get(queue[k]) + 1);
      queue.push(n);
    }
  }
  return { area: queue.length, distance: dist.get(goal) ?? Infinity };
}

export function chooseDir(game, i, difficulty = 'normal', random = Math.random) {
  const level = LEVELS[difficulty] || LEVELS.normal;
  const snake = game.snakes[i];
  // 尾端下一步會移開，不視為障礙
  const blocked = new Set([...game.walls, ...game.snakes.flatMap((s) => s.body.slice(0, -1))]);
  const danger = new Set();
  if (level.heads) {
    game.snakes.forEach((other, j) => {
      if (j !== i) for (const dir of Object.keys(DIRS)) danger.add(neighbor(game, other.body[0], dir));
    });
  }
  const open = Object.keys(DIRS)
    .map((dir) => ({ dir, cell: neighbor(game, snake.body[0], dir) }))
    .filter((o) => o.cell >= 0 && !blocked.has(o.cell));
  // 剛對撞過就換個方向，避免一直頂在一起
  const others = open.filter((o) => o.dir !== snake.bumped);
  const options = others.length ? others : open;
  if (!options.length) return snake.dir;
  if (random() < level.wander) return options[Math.floor(random() * options.length)].dir;
  const scored = options.map((o) => {
    const { area, distance } = search(game, o.cell, blocked, game.food);
    let score = Number.isFinite(distance) ? 1000 - distance : area;
    if (level.space && area < snake.body.length + 2) score -= 2000 - area;
    if (danger.has(o.cell)) score -= 1500;
    if (o.dir === snake.dir) score += 0.5;
    return { ...o, score };
  });
  return scored.sort((a, b) => b.score - a.score)[0].dir;
}
