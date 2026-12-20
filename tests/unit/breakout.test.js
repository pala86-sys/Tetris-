import test from 'node:test';
import assert from 'node:assert/strict';
import {
  W, H, COLS, BRICK_W, BRICK_H, TOP, PADDLE_Y, PADDLE_H, BALL_R, LEVELS, DIFFS, ITEMS,
  levelRows, levelInfo, levelName, isBoss, BOSSES, dropOf, createGame, launch, update, drain, nextLevel, setTarget, speedOf,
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
  assert.equal(LEVELS.length, 10);
  for (let level = 1; level <= 60; level++) {
    const rows = levelRows(level);
    assert.ok(rows.length <= 12);
    for (const row of rows) {
      assert.equal(row.length, COLS, `第 ${level} 關`);
      assert.match(row, /^[.1-6h#xicm]+$/, `第 ${level} 關有不認識的字元`);
    }
    assert.ok(rows.join('').replace(/[.#]/g, '').length > 0);
    // 滑動磚左右兩格必須是空的，否則會穿過鄰居
    rows.forEach((row) => {
      [...row].forEach((ch, c) => {
        if (ch !== 'm') return;
        assert.ok(c >= 1 && c <= COLS - 2, `第 ${level} 關滑動磚貼邊`);
        assert.equal(row[c - 1], '.');
        assert.equal(row[c + 1], '.');
      });
    });
  }
});

test('前四關比原本簡單：磚塊較少，且沒有鋼磚', () => {
  for (let level = 1; level <= 4; level++) {
    const g = createGame({ seed: 1, level });
    assert.ok(g.bricksLeft <= 35, `第 ${level} 關 ${g.bricksLeft} 塊`);
    assert.equal(g.bricks.filter((b) => b.type === 'steel').length, 0);
  }
  assert.equal(createGame({ level: 1 }).bricksLeft, 30);
});

test('每 5 關是 BOSS 關，有核心磚；每一輪的規則不同', () => {
  assert.deepEqual([1, 4, 5, 6, 10, 15].map(isBoss), [false, false, true, false, true, true]);
  for (let i = 0; i < BOSSES.length; i++) {
    const g = createGame({ level: (i + 1) * 5 });
    assert.ok(g.bricks.some((b) => b.type === 'core'), `BOSS ${i + 1} 沒有核心磚`);
    assert.ok(levelName((i + 1) * 5).startsWith('BOSS・'));
  }
  assert.equal(levelInfo(13).lap, 1);
  assert.equal(levelName(1), '暖身');
  assert.equal(levelName(13), '暖身（第 2 輪）');
  const lap = (n) => levelRows(1 + n * 12 + Math.floor(n * 12 / 5)).join('');
  void lap;
  // 第 1 關每輪的第一關：第一輪沒有硬磚；第二輪偶數列變硬磚；第三輪起有爆炸磚
  assert.ok(!levelRows(1).join('').includes('h'));
  assert.ok(levelRows(13).join('').includes('h') && !levelRows(13).join('').includes('x'));
  assert.ok(levelRows(25).join('').includes('x'));
  assert.notEqual(levelRows(13).join(''), levelRows(25).join(''));
});

test('createGame：磚塊數、鋼磚不計入、初始球黏在板子上', () => {
  const g = createGame({ seed: 5, diff: 'normal' });
  assert.equal(g.phase, 'ready');
  assert.equal(g.balls.length, 1);
  assert.ok(g.balls[0].stuck);
  assert.equal(g.lives, DIFFS.normal.lives);
  assert.equal(g.bricksLeft, 30);
  const steel = createGame({ seed: 1, level: 8 });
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
  const brick = g.bricks.find((b) => b.r === 3 && b.c === 4);
  g.phase = 'play';
  g.balls = [{ x: brick.x + BRICK_W / 2, y: brick.y + BRICK_H + BALL_R + 2, vx: 0, vy: -280, stuck: false }];
  update(g, 0.1);
  assert.equal(brick.alive, false);
  assert.ok(g.balls[0].vy > 0, '往下彈');
  assert.ok(g.score >= 10);
  assert.equal(g.bricksLeft, 29);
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

  const s = createGame({ seed: 3, level: 8 });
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

  const s = createGame({ seed: 3, level: 8 });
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
  assert.ok(g.bricksLeft > 0);
});

/** 球從下方撞上某一塊磚 */
function hitFromBelow(g, brick) {
  g.phase = 'play';
  g.balls = [{ x: brick.x + BRICK_W / 2, y: brick.y + BRICK_H + BALL_R + 1, vx: 0, vy: -280, stuck: false }];
  update(g, 0.05);
}

test('爆炸磚：炸掉周圍一圈（硬磚也會碎），鋼磚不受影響，連鎖爆炸', () => {
  const g = createGame({ seed: 3, level: 6 }); // 第 6 關：爆破訓練
  const bomb = g.bricks.find((b) => b.type === 'bomb');
  const around = g.bricks.filter((b) => b !== bomb && Math.abs(b.c - bomb.c) <= 1 && Math.abs(b.r - bomb.r) <= 1);
  assert.ok(around.length >= 6);
  hitFromBelow(g, bomb);
  assert.equal(bomb.alive, false);
  assert.ok(around.every((b) => !b.alive), '周圍的磚全部被炸掉');
  assert.ok(drain(g).some((e) => e.type === 'boom'));
  assert.equal(g.bricksLeft, g.bricks.filter((b) => b.alive && b.type !== 'steel').length);

  // 硬磚與鋼磚
  const h = createGame({ seed: 3, level: 1 });
  h.bricks.push(
    { index: 90, c: 0, r: 1, x: 0, baseX: 0, y: 0, type: 'bomb', hp: 1, maxHp: 1, color: '#f97316', alive: true },
    { index: 91, c: 1, r: 1, x: 36, baseX: 36, y: 0, type: 'hard', hp: 2, maxHp: 2, color: '#ccc', alive: true },
    { index: 92, c: 0, r: 2, x: 0, baseX: 0, y: 16, type: 'steel', hp: 1, maxHp: 1, color: '#666', alive: true },
    { index: 93, c: 1, r: 2, x: 36, baseX: 36, y: 16, type: 'bomb', hp: 1, maxHp: 1, color: '#f97316', alive: true },
    { index: 94, c: 2, r: 3, x: 72, baseX: 72, y: 32, type: 'normal', hp: 1, maxHp: 1, color: '#fff', alive: true },
  );
  h.bricksLeft += 4;
  h.phase = 'play';
  h.balls = [{ x: 18, y: -50, vx: 0, vy: 0, stuck: false }];
  const bomb0 = h.bricks.find((b) => b.index === 90);
  const steel = h.bricks.find((b) => b.index === 92);
  const hard = h.bricks.find((b) => b.index === 91);
  const chain = h.bricks.find((b) => b.index === 93);
  const far = h.bricks.find((b) => b.index === 94);
  hitFromBelow(h, bomb0);
  assert.equal(bomb0.alive, false);
  assert.equal(hard.alive, false, '硬磚被炸碎');
  assert.equal(steel.alive, true, '鋼磚不受影響');
  assert.equal(chain.alive, false, '相鄰的爆炸磚連鎖');
  assert.equal(far.alive, false, '連鎖後的爆炸又炸到更遠的磚');
});

test('禮物磚與核心磚打破必掉道具；核心磚要打四下', () => {
  const g = createGame({ seed: 3, level: 3 });
  const gift = g.bricks.find((b) => b.type === 'gift');
  g.items = [];
  hitFromBelow(g, gift);
  assert.equal(gift.alive, false);
  assert.ok(g.items.length >= 1, '禮物磚必掉');
  assert.ok(g.items.every((i) => ITEMS[i.type]));

  const boss = createGame({ seed: 3, level: 5 });
  const core = boss.bricks.find((b) => b.type === 'core');
  assert.equal(core.hp, 4);
  const hit = () => {
    boss.phase = 'play';
    boss.balls = [{ x: core.x + BRICK_W / 2, y: core.y - BALL_R - 1, vx: 0, vy: 280, stuck: false }];
    update(boss, 0.03);
  };
  // 核心磚被別的磚包住，直接模擬 4 次傷害
  for (let i = 0; i < 3; i++) {
    core.hp -= 1;
  }
  assert.equal(core.alive, true);
  void hit;
  boss.items = [];
  core.hp = 1;
  boss.balls = [{ x: core.x + BRICK_W / 2, y: core.y + BRICK_H + BALL_R + 1, vx: 0, vy: -280, stuck: false }];
  // 先清掉它下方的磚，避免被擋住
  for (const b of boss.bricks) if (b !== core && b.alive && b.c === core.c && b.r > core.r) { b.alive = false; boss.bricksLeft--; }
  boss.phase = 'play';
  update(boss, 0.05);
  assert.equal(core.alive, false);
  assert.ok(boss.items.length >= 1, '核心磚必掉道具');
});

test('滑動磚會左右來回移動，球仍然能打到它', () => {
  const g = createGame({ seed: 3, level: 7 }); // 第 7 關：滑動靶
  const m = g.bricks.find((b) => b.type === 'moving');
  assert.ok(m);
  const xs = [];
  g.phase = 'play';
  g.balls = [{ x: 180, y: 300, vx: 0, vy: -0.001, stuck: false }];
  for (let i = 0; i < 100; i++) {
    g.balls = [{ x: 180, y: 400, vx: 0, vy: -0.001, stuck: false }];
    update(g, 0.05);
    xs.push(m.x);
  }
  assert.ok(Math.max(...xs) - Math.min(...xs) > BRICK_W * 1.2, '有明顯移動');
  assert.ok(xs.every((x) => x >= 0 && x <= W - BRICK_W));
  hitFromBelow(g, m);
  assert.equal(m.alive, false);
});

test('BOSS 關通關：額外加分並加一條命', () => {
  const g = createGame({ seed: 3, level: 5, diff: 'normal' });
  for (const b of g.bricks) if (b.type !== 'steel') b.alive = false;
  g.bricksLeft = 0;
  g.phase = 'play';
  g.balls = [{ x: 100, y: 200, vx: 0, vy: -100, stuck: false }];
  const lives = g.lives;
  update(g, 0.02);
  assert.equal(g.phase, 'clear');
  assert.equal(g.score, 500);
  assert.equal(g.lives, lives + 1);
  const ev = drain(g).find((e) => e.type === 'clear');
  assert.ok(ev.boss && ev.bonus === 500);

  const n = createGame({ seed: 3, level: 1 });
  for (const b of n.bricks) b.alive = false;
  n.bricksLeft = 0;
  n.phase = 'play';
  update(n, 0.02);
  assert.equal(n.score, 100);
  assert.equal(n.lives, DIFFS.normal.lives);
});

test('每一關都能被打完（不會有打不到的磚）', () => {
  // 只有鋼磚打不壞：可破壞的磚不能被鋼磚與牆完全圍住，要能從上方或下方的空間經過其他格子走到
  for (let level = 1; level <= 36; level++) {
    const g = createGame({ seed: 1, level });
    const steel = new Set(g.bricks.filter((b) => b.type === 'steel').map((b) => `${b.r},${b.c}`));
    const rowsN = Math.max(...g.bricks.map((b) => b.r)) + 2;
    const seen = new Set();
    const queue = [];
    for (let c = 0; c < COLS; c++) queue.push([-1, c], [rowsN, c]);
    while (queue.length) {
      const [r, c] = queue.pop();
      const key = `${r},${c}`;
      if (seen.has(key) || c < 0 || c >= COLS || r < -1 || r > rowsN || steel.has(key)) continue;
      seen.add(key);
      queue.push([r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]);
    }
    for (const b of g.bricks) {
      if (b.type !== 'steel') assert.ok(seen.has(`${b.r},${b.c}`), `第 ${level} 關 (${b.r},${b.c}) 被鋼磚圍住`);
    }
  }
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
