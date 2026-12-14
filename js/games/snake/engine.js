/**
 * 貪食蛇規則（純資料、可序列化）。一或兩條蛇共用一個盤面。
 * 對戰：先吃到 TARGET 顆果實者勝；撞牆、撞身體即落敗。
 * 同時撞到時果實多者勝（相同才和局），避免落後方靠對撞逼和。
 */
import { seededRandom } from '../../../shared/rules/util.js';

export const SIZE = 17;
export const TARGET = 15;
export const SPEEDS = { easy: 190, normal: 140, hard: 100 };
export const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const OPPOSITE = { up: 'down', down: 'up', left: 'right', right: 'left' };

const at = (x, y) => y * SIZE + x;
export const xy = (i) => [i % SIZE, Math.floor(i / SIZE)];

/** 下一格；撞牆回傳 -1（穿牆模式則從另一側出現） */
export function neighbor(game, index, dir) {
  let [x, y] = xy(index);
  x += DIRS[dir][0];
  y += DIRS[dir][1];
  if (game.wrap) {
    x = (x + SIZE) % SIZE;
    y = (y + SIZE) % SIZE;
  } else if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return -1;
  return at(x, y);
}

/** 第 k 個候選格由種子決定，雙方同種子時果實順序大致相同 */
function placeFood(game) {
  const taken = new Set([...game.walls, ...game.snakes.flatMap((s) => s.body)]);
  if (taken.size >= SIZE * SIZE) return -1;
  for (let tries = 0; tries < 2000; tries++) {
    const cell = Math.floor(seededRandom((game.seed ^ Math.imul(++game.draws, 0x9e3779b1)) >>> 0)() * SIZE * SIZE);
    if (!taken.has(cell)) return cell;
  }
  return [...Array(SIZE * SIZE).keys()].find((i) => !taken.has(i));
}

/** 四組對稱的短牆，避開出生列 */
const MAZE = [[3, 3], [4, 3], [5, 3], [3, 4], [11, 3], [12, 3], [13, 3], [13, 4], [3, 13], [4, 13], [5, 13], [3, 12], [11, 13], [12, 13], [13, 13], [13, 12]];

export function createGame({ seed = 1, players = 1, variant = 'classic', bounce = false } = {}) {
  const snake = (x, y, dir) => {
    const back = dir === 'right' ? -1 : 1;
    return { body: [at(x, y), at(x + back, y), at(x + back * 2, y)], dir, queue: [], alive: true, food: 0 };
  };
  const game = {
    seed: seed >>> 0,
    draws: 0,
    wrap: variant === 'wrap',
    bounce, // 頭對頭相撞時雙方原地停住，不判死
    walls: variant === 'maze' ? MAZE.map(([x, y]) => at(x, y)) : [],
    snakes: players === 2 ? [snake(4, 6, 'right'), snake(12, 10, 'left')] : [snake(5, 8, 'right')],
    food: -1,
    over: false,
    winner: null, // 0、1 或 'draw'（僅雙蛇盤面）
    ticks: 0,
  };
  game.food = placeFood(game);
  return game;
}

/** 排入轉向；不可直接回頭，最多預存兩步以支援快速連按 */
export function turn(game, i, dir) {
  const snake = game.snakes[i];
  if (!snake?.alive || !DIRS[dir] || snake.queue.length >= 2) return false;
  const last = snake.queue.at(-1) ?? snake.dir;
  if (dir === last || dir === OPPOSITE[last]) return false;
  snake.queue.push(dir);
  return true;
}

/** 前進一格，回傳事件：eat、crash、bump */
export function step(game) {
  if (game.over) return [];
  game.ticks++;
  const events = [];
  const moves = game.snakes.map((snake) => {
    snake.dir = snake.queue.shift() ?? snake.dir;
    const head = neighbor(game, snake.body[0], snake.dir);
    const eats = head === game.food;
    return { head, eats, body: [head, ...(eats ? snake.body : snake.body.slice(0, -1))] };
  });
  // 頭對頭：撞向同一格，或互相穿過對方的頭
  const [p, q] = moves;
  if (game.bounce && q && ((p.head >= 0 && p.head === q.head) || (p.head === game.snakes[1].body[0] && q.head === game.snakes[0].body[0]))) {
    game.snakes.forEach((snake, i) => {
      snake.bumped = snake.dir;
      events.push({ type: 'bump', snake: i });
    });
    return events;
  }
  const crashed = moves.map((move, i) => move.head < 0
    || game.walls.includes(move.head)
    || move.body.slice(1).includes(move.head)
    || moves.some((other, j) => j !== i && other.body.includes(move.head)));
  moves.forEach((move, i) => {
    const snake = game.snakes[i];
    if (crashed[i]) {
      snake.alive = false;
      events.push({ type: 'crash', snake: i });
      return;
    }
    snake.body = move.body;
    snake.bumped = null;
    if (move.eats) {
      snake.food++;
      events.push({ type: 'eat', snake: i });
    }
  });
  if (events.some((e) => e.type === 'eat')) game.food = placeFood(game);

  if (game.snakes.length === 1) game.over = crashed[0] || game.food < 0;
  else {
    const reached = game.snakes.map((s) => s.alive && s.food >= TARGET);
    if (crashed[0] && crashed[1]) {
      const [a, b] = game.snakes.map((s) => s.food);
      game.winner = a === b ? 'draw' : a > b ? 0 : 1;
    } else if (crashed[0] || crashed[1]) game.winner = crashed[0] ? 1 : 0;
    else if (reached[0] || reached[1]) game.winner = reached[0] && reached[1] ? 'draw' : reached[0] ? 0 : 1;
    else if (game.food < 0) game.winner = 'draw';
    game.over = game.winner !== null;
  }
  return events;
}

/** 每格毫秒數；單人模式每吃 5 顆加快一些 */
export const tickMs = (speed, food = 0) => Math.max(75, (SPEEDS[speed] || SPEEDS.normal) - Math.floor(food / 5) * 6);
