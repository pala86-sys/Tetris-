import test from 'node:test';
import assert from 'node:assert/strict';
import {
  W, H, COLS, BRICK_W, BRICK_H, TOP, PADDLE_Y, PADDLE_H, BALL_R, LEVELS, DIFFS, ITEMS,
  levelRows, dropOf, createGame, launch, update, drain, nextLevel, setTarget, speedOf,
} from '../../js/games/breakout/engine.js';

/** update 一次最多推進 0.1 秒，長時間的模擬要分段 */
function run(game, seconds) {
  for (let t = 0; t < seconds; t += 0.05) update(game, 0.05);
}

/** 板子追著最低的球，當作會玩的機器人 */
function bot(game, seconds, { every = 1 / 60, onStep } = {}) {
  let t = 0;
  while (t < seconds && game.phase !== 'over' && game.phase !== 'clear') {
    if (game.phase === 'ready') launch(game);
    const ball = game.balls.reduce((a, b) => (!a || b.y > a.y ? b : a), null);
    if (ball) setTarget(game, ball.x + Math.sin(t * 3) * game.paddle.w * 0.3);
    update(game, every);
    onStep?.();
    t += every;
  }
}

test('每一關都是 10 欄，且至少有一塊可以打破的磚', () => {
  assert.equal(LEVELS.length, 8);
  for (let level = 1; level <= 20; level++) {
    const rows = levelRows(level);
    assert.ok(rows.length <= 12);
    for (const row of rows) assert.equal(row.length, COLS, `第 ${level} 關`);
    assert.ok(rows.join('').replace(/[.#]/g, '').length > 0);
  }
  assert.ok(levelRows(9).some((row) => row.includes('h')), '第二輪會出現硬磚');
});

test('createGame：磚塊數、鋼磚不計入、初始球黏在板子上', () => {
  const g = createGame({ seed: 5, diff: 'normal' });
  assert.equal(g.phase, 'ready');
  assert.equal(g.balls.length, 1);
  assert.ok(g.balls[0].stuck);
  assert.equal(g.lives, DIFFS.normal.lives);
  assert.equal(g.bricksLeft, 40);
  const steel = createGame({ seed: 1, level: 5 });
  assert.equal(steel.bricks.filter((b) => b.type === 'steel').length, 8);
  assert.equal(steel.bricksLeft, steel.bricks.length - 8);
});

test('球永遠待在場內，速度保持不變', () => {
  const g = createGame({ seed: 9, diff: 'easy' });
  bot(g, 20, {
    onStep() {
      for (const b of g.balls) {
        assert.ok(b.x >= BALL_R - 0.01 && b.x <= W - BALL_R + 0.01, `x=${b.x}`);
        assert.ok(b.y >= BALL_R - 0.01 && b.y <= H + BALL_R, `y=${b.y}`);
        assert.ok(Math.abs(Math.hypot(b.vx, b.vy) - speedOf(g)) < 0.5);
      }
    },
  });
});

test('同樣的種子與操作，結果完全相同', () => {
  const run = () => {
    const g = createGame({ seed: 77, diff: 'normal' });
    bot(g, 15);
    return [g.score, g.broken, g.lives, g.balls.map((b) => [b.x.toFixed(3), b.y.toFixed(3)]), g.items.length];
  };
  assert.deepEqual(run(), run());
});

test('球打到磚塊：磚消失、球往下彈、加分', () => {
  const g = createGame({ seed: 3, diff: 'normal' });
  const brick = g.bricks.find((b) => b.r === 4 && b.c === 4);
  g.phase = 'play';
  g.balls = [{ x: brick.x + BRICK_W / 2, y: brick.y + BRICK_H + BALL_R + 2, vx: 0, vy: -280, stuck: false }];
  update(g, 0.1);
  assert.equal(brick.alive, false);
  assert.ok(g.balls[0].vy > 0, '往下彈');
  assert.ok(g.score >= 10);
  assert.equal(g.bricksLeft, 39);
  assert.ok(drain(g).some((e) => e.type === 'brick'));
});

test('硬磚要打兩下，鋼磚打不壞', () => {
  // 第 1 列上方沒有別的磚，從上方往下打
  const above = (g, brick) => {
    g.phase = 'play';
    g.balls = [{ x: brick.x + BRICK_W / 2, y: brick.y - BALL_R - 2, vx: 0, vy: 280, stuck: false }];
    update(g, 0.1);
  };
  const g = createGame({ seed: 3, level: 4 });
  const hard = g.bricks.find((b) => b.type === 'hard');
  above(g, hard);
  assert.equal(hard.alive, true);
  assert.equal(hard.hp, 1);
  assert.ok(g.balls[0].vy < 0);
  above(g, hard);
  assert.equal(hard.alive, false);

  const s = createGame({ seed: 3, level: 5 });
  const steel = s.bricks.find((b) => b.type === 'steel' && b.r === 0);
  for (let i = 0; i < 4; i++) {
    above(s, steel);
    assert.ok(s.balls[0].vy < 0, '被彈回');
  }
  assert.equal(steel.alive, true);
  assert.equal(s.score, 0);
});

test('火球會穿過磚塊連續打破，鋼磚仍然會把它彈開', () => {
  const g = createGame({ seed: 3, level: 1 });
  g.phase = 'play';
  g.fx.fire = 8;
  const col = 4;
  g.balls = [{ x: col * BRICK_W + BRICK_W / 2, y: TOP + 4 * BRICK_H + BRICK_H + BALL_R + 2, vx: 0, vy: -280, stuck: false }];
  run(g, 0.3);
  const broken = g.bricks.filter((b) => b.c === col && !b.alive).length;
  assert.ok(broken >= 3, `只打破 ${broken} 塊`);
  assert.ok(g.balls[0].vy < 0, '沒有被彈回來');

  const s = createGame({ seed: 3, level: 5 });
  s.phase = 'play';
  s.fx.fire = 8;
  const steel = s.bricks.find((b) => b.type === 'steel' && b.r === 0);
  s.balls = [{ x: steel.x + BRICK_W / 2, y: steel.y - BALL_R - 2, vx: 0, vy: 280, stuck: false }];
  update(s, 0.1);
  assert.ok(s.balls[0].vy < 0);
  assert.equal(steel.alive, true);
});

test('板子：擊球位置決定反彈角度，連擊在碰板後歸零', () => {
  const g = createGame({ seed: 3 });
  g.phase = 'play';
  g.paddle.x = 180;
  g.paddle.target = 180;
  g.combo = 5;
  const drop = (x) => {
    g.balls = [{ x, y: PADDLE_Y - PADDLE_H / 2 - BALL_R - 1, vx: 0, vy: 280, stuck: false }];
    update(g, 0.05);
    return g.balls[0];
  };
  const center = drop(180);
  assert.ok(Math.abs(center.vx) < 1 && center.vy < 0);
  assert.equal(g.combo, 0);
  const right = drop(180 + g.paddle.w / 2 - 2);
  assert.ok(right.vx > 100 && right.vy < 0);
  const left = drop(180 - g.paddle.w / 2 + 2);
  assert.ok(left.vx < -100 && left.vy < 0);
});

test('掉球扣一條命，命用完就結束', () => {
  const g = createGame({ seed: 3, diff: 'hard' });
  for (let life = DIFFS.hard.lives; life > 0; life--) {
    g.phase = 'play';
    g.balls = [{ x: 20, y: H - 5, vx: 0, vy: 300, stuck: false }];
    g.paddle.target = 300;
    update(g, 0.2);
  }
  assert.equal(g.lives, 0);
  assert.equal(g.phase, 'over');
  const types = drain(g).map((e) => e.type);
  assert.ok(types.includes('lost') && types.at(-1) === 'over');
});

test('道具：加長、三連球、加命、子彈、減速', () => {
  const take = (type, game = createGame({ seed: 3 })) => {
    game.phase = 'play';
    game.balls = [{ x: 100, y: 200, vx: 60, vy: -250, stuck: false }];
    game.items = [{ type, x: game.paddle.x, y: PADDLE_Y - 6 }];
    update(game, 0.05);
    return game;
  };
  const wide = take('wide');
  assert.ok(wide.fx.wide > 11);
  update(wide, 1);
  assert.ok(wide.paddle.w > DIFFS.normal.paddle * 1.4);

  const multi = take('multi');
  assert.equal(multi.balls.length, 3);
  const many = createGame({ seed: 3 });
  for (let i = 0; i < 4; i++) take('multi', many);
  assert.ok(many.balls.length <= 8);

  const life = take('life');
  assert.equal(life.lives, DIFFS.normal.lives + 1);
  const full = createGame({ seed: 3, lives: 6 });
  assert.equal(take('life', full).lives, 6);

  const slow = take('slow');
  assert.ok(speedOf(slow) < DIFFS.normal.speed);

  const laser = take('laser');
  laser.balls = [{ x: 20, y: 300, vx: 0, vy: -1, stuck: false }];
  const before = laser.bricksLeft;
  run(laser, 1.2);
  assert.ok(laser.bricksLeft < before, '子彈打破了磚塊');
  assert.ok(drain(laser).some((e) => e.type === 'laser'));
});

test('道具掉落由種子決定且合理', () => {
  assert.equal(dropOf(5, 1, 12), dropOf(5, 1, 12));
  let drops = 0;
  const kinds = new Set();
  for (let i = 0; i < 2000; i++) {
    const t = dropOf(11, 1 + (i % 8), i);
    if (t) { drops++; kinds.add(t); assert.ok(ITEMS[t]); }
  }
  assert.ok(drops > 200 && drops < 450, `掉落 ${drops}`);
  assert.equal(kinds.size, 6);
});

test('機器人能清完簡單的第 1 關，並進入下一關', () => {
  const g = createGame({ seed: 4, diff: 'easy' });
  bot(g, 400);
  assert.equal(g.phase, 'clear', `phase=${g.phase} 剩 ${g.bricksLeft} 塊`);
  assert.equal(g.bricksLeft, 0);
  assert.ok(drain(g).some((e) => e.type === 'clear'));
  const score = g.score;
  nextLevel(g);
  assert.equal(g.level, 2);
  assert.equal(g.phase, 'ready');
  assert.equal(g.score, score);
  assert.ok(g.bricksLeft > 0 && g.bricksLeft !== 40);
});

test('不接球會輸掉所有生命', () => {
  const g = createGame({ seed: 4, diff: 'normal' });
  g.paddle.x = 10;
  g.paddle.target = 10;
  let t = 0;
  while (g.phase !== 'over' && t < 300) {
    if (g.phase === 'ready') launch(g);
    update(g, 1 / 60);
    t += 1 / 60;
  }
  assert.equal(g.phase, 'over');
  assert.equal(g.lives, 0);
});
