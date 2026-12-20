/**
 * 打磚塊引擎：固定步長、座標單位為邏輯像素（寬 360、高 480），不依賴 DOM，可獨立測試。
 * 球與磚塊的碰撞用「圓對矩形」，道具掉落由種子、關卡與磚塊編號決定（同一局的雙方會得到一樣的道具）。
 */
export const W = 360;
export const H = 480;
export const COLS = 10;
export const BRICK_W = W / COLS;
export const BRICK_H = 16;
export const TOP = 52; // 第一列磚塊的上緣
export const PADDLE_Y = 454;
export const PADDLE_H = 12;
export const BALL_R = 6;

export const DIFFS = {
  easy: { name: '簡單', lives: 5, paddle: 84, speed: 240 },
  normal: { name: '普通', lives: 3, paddle: 72, speed: 280 },
  hard: { name: '困難', lives: 2, paddle: 60, speed: 330 },
};
export const DIFF_NAMES = { easy: '簡單', normal: '普通', hard: '困難' };

/** time 是持續秒數；0 表示立即生效 */
export const ITEMS = {
  wide: { name: '加長板子', time: 12, letter: '長', color: '#38bdf8', weight: 26 },
  fire: { name: '火球', time: 8, letter: '火', color: '#fb923c', weight: 16 },
  laser: { name: '子彈', time: 10, letter: '彈', color: '#f43f5e', weight: 18 },
  multi: { name: '三連球', time: 0, letter: '三', color: '#a78bfa', weight: 20 },
  slow: { name: '減速', time: 8, letter: '慢', color: '#34d399', weight: 14 },
  life: { name: '加一條命', time: 0, letter: '命', color: '#facc15', weight: 6 },
};
const ITEM_ORDER = Object.keys(ITEMS);

export const COLORS = { 1: '#ef4444', 2: '#f97316', 3: '#eab308', 4: '#22c55e', 5: '#38bdf8', 6: '#a78bfa' };

const DROP_RATE = 16; // 每塊磚被打掉時掉出道具的百分比
const PADDLE_SPEED = 1100; // 板子追上目標的最高速度（像素／秒）
const MAX_BALLS = 8;
const MAX_LIVES = 6;
const WIDE_FACTOR = 1.6;
const SLOW_FACTOR = 0.72;
const BULLET_SPEED = 560;
const LASER_GAP = 0.32;
const ITEM_FALL = 130;
const STEP = 1 / 240;

/**
 * 磚塊字元：數字 1~6 是一般磚（顏色）、h 兩下才破的硬磚、# 打不壞的鋼磚、
 * x 爆炸磚（打破時連帶炸掉周圍一圈）、i 禮物磚（打破必掉道具）、
 * c 核心磚（要打四下，打破必掉道具）、m 滑動磚（左右來回移動，左右兩格要留空）
 */
export const LEVELS = [
  ['..........', '1111111111', '2222222222', '3333333333'],
  ['....66....', '...5555...', '..444444..', '.33333333.', '2222222222'],
  ['1.2.3.4.5.', '.1.2.3.4.5', '6.5.i.3.2.', '.6.5.4.3.2', '1.2.3.4.5.'],
  ['.h.h.h.h.h', '1111111111', '2222222222', '3333333333'],
  ['1111111111', '22x2222x22', '3333333333', '4444444444'],
  ['.m.m.m.m..', '..........', '1111111111', '2222222222', '3333333333'],
  ['#........#', '6#.5555.#6', '66#4444#66', '333#22#333', '3333hh3333'],
  ['..11..11..', '..11..11..', '..........', 'h........h', '.h......h.', '..hhhhhh..'],
  ['1111111111', '##.####.##', '2222222222', 'hh.hhhh.hh', '3333333333'],
  ['hhhhhhhhhh', 'h55555555h', 'h4hhhhhh4h', 'h4h3333h4h', 'h4hh22hh4h', 'h.hhhhhh.h'],
];
export const LEVEL_NAMES = ['暖身', '金字塔', '棋盤與禮物', '硬磚初登場', '爆破訓練', '滑動靶', '鋼柱陣', '雙眼', '鋼牆縫隙', '硬磚圈'];

/** 每 5 關是 BOSS 關：打破後額外加分、加一條命 */
export const BOSS_EVERY = 5;
export const BOSSES = [
  { name: '守門核心', rows: ['x........x', 'hhhhhhhhhh', 'h.x.cc.x.h', 'hhhhhhhhhh', 'x...cc...x'] },
  { name: '雙子要塞', rows: ['i........i', 'hxhhhhhhxh', 'hhccxxcchh', 'hxhhhhhhxh'] },
  { name: '終極核心', rows: ['.m.m.m.m..', '..........', 'hhhxccxhhh', 'hhhhhhhhhh', 'i.x....x.i'] },
];
const BOSS_BONUS = 500;
const CLEAR_BONUS = 100;
const BRICK_POINTS = { normal: 10, hard: 25, bomb: 15, gift: 15, core: 60 };
const BRICK_HP = { hard: 2, core: 4 };
const MOVE_PERIOD = 4.2;
const MOVE_AMP = BRICK_W * 0.9;
const SPECIALS = { h: 'hard', '#': 'steel', x: 'bomb', i: 'gift', c: 'core', m: 'moving' };
const SPECIAL_COLORS = { hard: '#cbd5e1', steel: '#64748b', bomb: '#f97316', gift: '#facc15', core: '#ef4444', moving: '#14b8a6' };

export function hash32(a, b = 0, c = 0) {
  let h = (a ^ Math.imul((b + 0x9e3779b1) | 0, 0x85ebca6b) ^ Math.imul((c + 0x7f4a7c15) | 0, 0xc2b2ae35)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return (h ^ (h >>> 16)) >>> 0;
}

export const isBoss = (level) => level % BOSS_EVERY === 0;

/** 第 level 關的樣式、名稱與第幾輪（lap 0 是第一輪） */
export function levelInfo(level) {
  if (isBoss(level)) {
    const i = level / BOSS_EVERY - 1;
    const boss = BOSSES[i % BOSSES.length];
    return { rows: boss.rows, name: boss.name, boss: true, lap: Math.floor(i / BOSSES.length) };
  }
  const i = level - Math.floor(level / BOSS_EVERY) - 1; // 不含 BOSS 關的第幾關（從 0 起算）
  return { rows: LEVELS[i % LEVELS.length], name: LEVEL_NAMES[i % LEVELS.length], boss: false, lap: Math.floor(i / LEVELS.length) };
}

/**
 * 第二輪起每一輪換一種規則：奇數輪偶數列變硬磚、偶數輪奇數列變硬磚，
 * 第三輪起每一列另外有一塊變成爆炸磚（位置由關卡與列決定）
 */
function applyLap(rows, lap, level) {
  if (lap <= 0) return rows;
  return rows.map((row, r) => {
    let s = row;
    const hardRow = lap % 2 === 1 ? r % 2 === 0 : r % 2 === 1;
    if (hardRow) s = s.replace(/[1-6]/g, 'h');
    if (lap >= 2) {
      const c = (r * 3 + level) % COLS;
      if (/[1-6h]/.test(s[c])) s = s.slice(0, c) + 'x' + s.slice(c + 1);
    }
    return s;
  });
}

export function levelRows(level) {
  const info = levelInfo(level);
  return applyLap(info.rows, info.lap, level);
}

export function levelName(level) {
  const info = levelInfo(level);
  return (info.boss ? 'BOSS・' : '') + info.name + (info.lap > 0 ? `（第 ${info.lap + 1} 輪）` : '');
}

/** 這一關決定掉哪種道具（或不掉） */
export function dropOf(seed, level, index, guaranteed = false) {
  const h = hash32(seed, level, index);
  if (!guaranteed && h % 100 >= DROP_RATE) return null;
  let roll = (h >>> 8) % 100;
  for (const type of ITEM_ORDER) {
    roll -= ITEMS[type].weight;
    if (roll < 0) return type;
  }
  return 'wide';
}

export function speedOf(game) {
  const base = game.cfg.speed + Math.min(120, (game.level - 1) * 14);
  return base * (game.fx.slow > 0 ? SLOW_FACTOR : 1);
}

export function createGame({ seed = 1, diff = 'normal', level = 1, lives, score = 0 } = {}) {
  const cfg = DIFFS[diff] || DIFFS.normal;
  const game = {
    seed: seed >>> 0,
    diff: DIFFS[diff] ? diff : 'normal',
    cfg,
    level,
    score,
    lives: lives ?? cfg.lives,
    combo: 0,
    broken: 0, // 累計打掉的磚塊
    caught: 0, // 累計接到的道具
    launches: 0,
    bricksLeft: 0,
    bricksTotal: 0,
    paddle: { x: W / 2, target: W / 2, w: cfg.paddle },
    balls: [],
    items: [],
    bullets: [],
    bricks: [],
    fx: { wide: 0, fire: 0, laser: 0, slow: 0 },
    laserCd: 0,
    phase: 'ready', // ready 球在板子上、play 進行中、clear 過關、over 結束
    time: 0,
    events: [],
  };
  buildLevel(game);
  stickBall(game);
  return game;
}

function buildLevel(game) {
  game.bricks = [];
  game.bricksLeft = 0;
  levelRows(game.level).forEach((row, r) => {
    [...row].forEach((ch, c) => {
      if (ch === '.') return;
      const type = SPECIALS[ch] || 'normal';
      const hp = BRICK_HP[type] || 1;
      const brick = {
        index: r * COLS + c, c, r, x: c * BRICK_W, baseX: c * BRICK_W, y: TOP + r * BRICK_H, type,
        hp, maxHp: hp, color: SPECIAL_COLORS[type] || COLORS[ch], alive: true,
      };
      game.bricks.push(brick);
      if (type !== 'steel') game.bricksLeft++;
    });
  });
  game.bricksTotal = game.bricksLeft;
}

function stickBall(game) {
  game.balls = [{ x: game.paddle.x, y: PADDLE_Y - PADDLE_H / 2 - BALL_R, vx: 0, vy: 0, stuck: true }];
  game.phase = 'ready';
}

export function setTarget(game, x) {
  game.paddle.target = Math.min(W, Math.max(0, x));
}

/** 發球：只在球黏在板子上時有效。角度由種子決定，不會筆直向上 */
export function launch(game) {
  if (game.phase !== 'ready') return false;
  const ball = game.balls[0];
  const roll = hash32(game.seed, game.level * 31 + game.lives, game.launches++) / 0x100000000;
  const side = roll < 0.5 ? -1 : 1;
  const angle = side * (0.18 + (roll * 2 % 1) * 0.3);
  const speed = speedOf(game);
  ball.stuck = false;
  ball.vx = speed * Math.sin(angle);
  ball.vy = -speed * Math.cos(angle);
  game.phase = 'play';
  game.events.push({ type: 'launch' });
  return true;
}

export function nextLevel(game) {
  game.level += 1;
  game.items = [];
  game.bullets = [];
  game.fx = { wide: 0, fire: 0, laser: 0, slow: 0 };
  game.combo = 0;
  buildLevel(game);
  stickBall(game);
}

export function drain(game) {
  const list = game.events;
  game.events = [];
  return list;
}

export function update(game, dt) {
  let left = Math.min(dt, 0.1);
  while (left > 1e-9) {
    const h = Math.min(STEP, left);
    left -= h;
    step(game, h);
  }
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function step(game, dt) {
  if (game.phase === 'clear' || game.phase === 'over') return;
  game.time += dt;
  for (const b of game.bricks) {
    if (b.type === 'moving' && b.alive) b.x = clamp(b.baseX + MOVE_AMP * Math.sin((Math.PI * 2 * game.time) / MOVE_PERIOD + (b.r % 2) * Math.PI), 0, W - BRICK_W);
  }
  const p = game.paddle;
  const fx = game.fx;

  // 板子：追上目標位置，寬度平順變化
  const wantW = game.cfg.paddle * (fx.wide > 0 ? WIDE_FACTOR : 1);
  p.w += clamp(wantW - p.w, -260 * dt, 260 * dt);
  const move = clamp(p.target - p.x, -PADDLE_SPEED * dt, PADDLE_SPEED * dt);
  p.x = clamp(p.x + move, p.w / 2, W - p.w / 2);

  for (const k of Object.keys(fx)) if (fx[k] > 0) fx[k] = Math.max(0, fx[k] - dt);

  if (game.phase === 'ready') {
    const ball = game.balls[0];
    ball.x = p.x;
    return;
  }

  // 子彈
  if (fx.laser > 0) {
    game.laserCd -= dt;
    if (game.laserCd <= 0) {
      game.laserCd = LASER_GAP;
      game.bullets.push({ x: p.x - p.w / 2 + 7, y: PADDLE_Y - 8 }, { x: p.x + p.w / 2 - 7, y: PADDLE_Y - 8 });
      game.events.push({ type: 'laser' });
    }
  }
  for (const b of game.bullets) {
    b.y -= BULLET_SPEED * dt;
    if (b.y < -10) { b.dead = true; continue; }
    const brick = brickAt(game, b.x, b.y - 4);
    if (brick) {
      b.dead = true;
      if (brick.type === 'steel') game.events.push({ type: 'steel', x: b.x, y: b.y });
      else hitBrick(game, brick, 1, false);
    }
  }
  game.bullets = game.bullets.filter((b) => !b.dead);

  // 球
  const speed = speedOf(game);
  for (const ball of game.balls) {
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    if (ball.x < BALL_R) { ball.x = BALL_R; ball.vx = Math.abs(ball.vx); game.events.push({ type: 'wall' }); }
    else if (ball.x > W - BALL_R) { ball.x = W - BALL_R; ball.vx = -Math.abs(ball.vx); game.events.push({ type: 'wall' }); }
    if (ball.y < BALL_R) { ball.y = BALL_R; ball.vy = Math.abs(ball.vy); game.events.push({ type: 'wall' }); }

    collideBricks(game, ball);

    if (ball.vy > 0 && ball.y + BALL_R >= PADDLE_Y - PADDLE_H / 2 && ball.y - BALL_R <= PADDLE_Y + PADDLE_H / 2
      && ball.x >= p.x - p.w / 2 - BALL_R * 0.6 && ball.x <= p.x + p.w / 2 + BALL_R * 0.6) {
      const rel = clamp((ball.x - p.x) / (p.w / 2), -1, 1);
      const angle = rel * 1.05;
      ball.vx = speed * Math.sin(angle);
      ball.vy = -speed * Math.cos(angle);
      ball.y = PADDLE_Y - PADDLE_H / 2 - BALL_R;
      game.combo = 0;
      game.events.push({ type: 'paddle', x: ball.x });
    }
    normalize(ball, speed);
  }
  game.balls = game.balls.filter((b) => b.y - BALL_R <= H);

  // 道具
  for (const item of game.items) {
    item.y += ITEM_FALL * dt;
    if (item.y + 9 >= PADDLE_Y - PADDLE_H / 2 && item.y - 9 <= PADDLE_Y + PADDLE_H / 2 && Math.abs(item.x - p.x) <= p.w / 2 + 12) {
      item.dead = true;
      applyItem(game, item.type);
    } else if (item.y > H + 12) item.dead = true;
  }
  game.items = game.items.filter((i) => !i.dead);

  if (game.bricksLeft <= 0) {
    const boss = isBoss(game.level);
    const bonus = boss ? BOSS_BONUS : CLEAR_BONUS;
    game.phase = 'clear';
    game.score += bonus;
    if (boss) game.lives = Math.min(MAX_LIVES, game.lives + 1);
    game.items = [];
    game.bullets = [];
    game.events.push({ type: 'clear', level: game.level, bonus, boss });
    return;
  }
  if (!game.balls.length) loseLife(game);
}

function normalize(ball, speed) {
  const s = Math.hypot(ball.vx, ball.vy);
  if (s < 1e-6) return;
  let { vx, vy } = ball;
  const min = speed * 0.28;
  if (Math.abs(vy) < min) {
    vy = (vy < 0 || vy === 0 ? -1 : 1) * min;
    vx = Math.sign(vx || 1) * Math.sqrt(Math.max(0, s * s - vy * vy));
  }
  const k = speed / Math.hypot(vx, vy);
  ball.vx = vx * k;
  ball.vy = vy * k;
}

function loseLife(game) {
  game.lives -= 1;
  game.combo = 0;
  game.items = [];
  game.bullets = [];
  game.fx = { wide: 0, fire: 0, laser: 0, slow: 0 };
  if (game.lives <= 0) {
    game.phase = 'over';
    game.events.push({ type: 'over' });
    return;
  }
  stickBall(game);
  game.events.push({ type: 'lost', lives: game.lives });
}

function brickAt(game, x, y) {
  for (const b of game.bricks) {
    if (b.alive && x >= b.x && x < b.x + BRICK_W && y >= b.y && y < b.y + BRICK_H) return b;
  }
  return null;
}

function collideBricks(game, ball) {
  const hits = [];
  for (const b of game.bricks) {
    if (!b.alive) continue;
    if (Math.abs(ball.x - b.x - BRICK_W / 2) > BRICK_W / 2 + BALL_R || Math.abs(ball.y - b.y - BRICK_H / 2) > BRICK_H / 2 + BALL_R) continue;
    const cx = clamp(ball.x, b.x, b.x + BRICK_W);
    const cy = clamp(ball.y, b.y, b.y + BRICK_H);
    const dx = ball.x - cx;
    const dy = ball.y - cy;
    const d2 = dx * dx + dy * dy;
    if (d2 <= BALL_R * BALL_R) hits.push({ b, d2, dx, dy, cx, cy });
  }
  if (!hits.length) return;
  hits.sort((a, b) => a.d2 - b.d2);
  if (game.fx.fire > 0) {
    let bounced = false;
    for (const h of hits) {
      if (h.b.type === 'steel') {
        if (!bounced) { reflect(ball, h); bounced = true; }
        game.events.push({ type: 'steel', x: h.cx, y: h.cy });
      } else hitBrick(game, h.b, 9, true);
    }
    return;
  }
  const h = hits[0];
  reflect(ball, h);
  hitBrick(game, h.b, 1, false);
}

function reflect(ball, h) {
  const d = Math.sqrt(h.d2);
  let nx;
  let ny;
  if (d > 1e-6) {
    nx = h.dx / d;
    ny = h.dy / d;
    ball.x = h.cx + nx * (BALL_R + 0.01);
    ball.y = h.cy + ny * (BALL_R + 0.01);
  } else {
    // 球心已在磚裡：從最近的一面推出去
    const b = h.b;
    const gaps = [[ball.x - b.x, -1, 0], [b.x + BRICK_W - ball.x, 1, 0], [ball.y - b.y, 0, -1], [b.y + BRICK_H - ball.y, 0, 1]];
    const [gap, ax, ay] = gaps.sort((a, c) => a[0] - c[0])[0];
    nx = ax;
    ny = ay;
    ball.x += nx * (gap + BALL_R);
    ball.y += ny * (gap + BALL_R);
  }
  const dot = ball.vx * nx + ball.vy * ny;
  if (dot < 0) {
    ball.vx -= 2 * dot * nx;
    ball.vy -= 2 * dot * ny;
  }
}

function hitBrick(game, brick, damage, byFire) {
  if (brick.type === 'steel' || !brick.alive) return;
  brick.hp -= damage;
  game.combo += 1;
  const bonus = 2 * Math.min(game.combo, 10);
  if (brick.hp > 0) {
    game.score += 5 + bonus;
    game.events.push({ type: 'dent', x: brick.x + BRICK_W / 2, y: brick.y + BRICK_H / 2, color: brick.color });
    return;
  }
  brick.alive = false;
  game.bricksLeft -= 1;
  game.broken += 1;
  const points = (BRICK_POINTS[brick.type] || BRICK_POINTS.normal) + bonus;
  game.score += points;
  const type = dropOf(game.seed, game.level, brick.index, brick.type === 'gift' || brick.type === 'core');
  if (type) game.items.push({ type, x: brick.x + BRICK_W / 2, y: brick.y + BRICK_H / 2 });
  game.events.push({
    type: 'brick', x: brick.x + BRICK_W / 2, y: brick.y + BRICK_H / 2, color: brick.color, points, fire: byFire, drop: type,
  });
  if (brick.type === 'bomb') blast(game, brick);
}

/** 爆炸磚：炸掉周圍一圈（連續的爆炸磚會連鎖），硬磚一次炸毀，核心磚只受 2 點傷害，鋼磚不受影響 */
function blast(game, bomb) {
  game.events.push({ type: 'boom', x: bomb.x + BRICK_W / 2, y: bomb.y + BRICK_H / 2 });
  for (const b of game.bricks) {
    if (!b.alive || b.type === 'steel') continue;
    if (Math.abs(b.c - bomb.c) <= 1 && Math.abs(b.r - bomb.r) <= 1) hitBrick(game, b, 2, false);
  }
}

function applyItem(game, type) {
  game.caught += 1;
  game.score += 20;
  const def = ITEMS[type];
  if (def.time) game.fx[type] = def.time;
  if (type === 'laser') game.laserCd = 0;
  if (type === 'multi') {
    const extra = [];
    for (const ball of game.balls) {
      for (const turn of [0.36, -0.36]) {
        if (game.balls.length + extra.length >= MAX_BALLS) break;
        const cos = Math.cos(turn);
        const sin = Math.sin(turn);
        extra.push({ x: ball.x, y: ball.y, vx: ball.vx * cos - ball.vy * sin, vy: ball.vx * sin + ball.vy * cos, stuck: false });
      }
    }
    game.balls.push(...extra);
  }
  if (type === 'life') game.lives = Math.min(MAX_LIVES, game.lives + 1);
  game.events.push({ type: 'item', item: type, x: game.paddle.x, y: PADDLE_Y });
}
