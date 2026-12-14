/** 貪食蛇畫面與操作：單人三種玩法、AI、同機、好友即時 */
import { h, createScope } from '../../components/dom.js';
import { button, modal, modalOpen, toast } from '../../components/ui.js';
import { icon } from '../../components/icons.js';
import { play, vibrate } from '../../core/audio.js';
import { store, randomId } from '../../core/storage.js';
import { recordResult } from '../../core/results.js';
import { showResult, closeResult } from '../../components/result.js';
import { DIFF_NAMES, formatDuration } from '../../core/stats.js';
import { SIZE, TARGET, createGame, turn, step, tickMs, xy } from './engine.js';
import { chooseDir } from './ai.js';

export const VARIANTS = { classic: '經典', wrap: '穿牆', maze: '障礙' };
const COLORS = [['#22c55e', '#15803d'], ['#38bdf8', '#0369a1']];
const KEYS = [
  { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' },
  { KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right' },
];

function draw(canvas, game) {
  const g = canvas.getContext('2d');
  const size = canvas.width / SIZE;
  g.fillStyle = '#0a1020';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.fillStyle = 'rgba(148,163,184,.07)';
  for (let y = 0; y < SIZE; y++) for (let x = y % 2; x < SIZE; x += 2) g.fillRect(x * size, y * size, size, size);
  const box = (i, color, inset, radius) => {
    const [x, y] = xy(i);
    g.fillStyle = color;
    g.beginPath();
    g.roundRect(x * size + inset, y * size + inset, size - inset * 2, size - inset * 2, radius);
    g.fill();
  };
  for (const wall of game.walls) box(wall, '#64748b', size * 0.05, size * 0.18);
  if (game.food >= 0) {
    const [x, y] = xy(game.food);
    g.fillStyle = '#f43f5e';
    g.beginPath();
    g.arc((x + 0.5) * size, (y + 0.56) * size, size * 0.34, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#84cc16';
    g.beginPath();
    g.ellipse((x + 0.62) * size, (y + 0.2) * size, size * 0.18, size * 0.09, -0.6, 0, Math.PI * 2);
    g.fill();
  }
  game.snakes.forEach((snake, n) => {
    const [main, dark] = snake.alive ? COLORS[snake.color ?? n] : ['#94a3b8', '#475569'];
    for (let k = snake.body.length - 1; k >= 0; k--) box(snake.body[k], k === 0 ? dark : main, size * (k === 0 ? 0.03 : 0.08), size * 0.3);
    // 眼睛朝前進方向
    const [x, y] = xy(snake.body[0]);
    const [dx, dy] = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[snake.dir];
    g.fillStyle = '#fff';
    for (const side of [-1, 1]) {
      g.beginPath();
      g.arc((x + 0.5 + dx * 0.18 - dy * side * 0.2) * size, (y + 0.5 + dy * 0.18 + dx * side * 0.2) * size, size * 0.1, 0, Math.PI * 2);
      g.fill();
    }
  });
}

export function mount(container, ctx) {
  const { mode, difficulty = 'normal', options = {}, online = null } = ctx;
  const variant = mode === 'solo' ? options.variant || 'classic' : 'classic';
  const speed = mode === 'ai' ? 'normal' : mode === 'solo' ? difficulty : options.speed || 'normal';
  const versus = mode !== 'solo';
  const scope = createScope();

  let game = null;
  let remote = null;
  let frame = 0;
  let last = 0;
  let elapsed = 0;
  let countdown = 0;
  let paused = false;
  let finished = true;
  let matchId = '';
  let startedAt = 0;
  let pauseModal = null;
  let gameNo = null;
  let lastResult = null;

  const names = mode === 'solo' ? ['']
    : mode === 'ai' ? ['你', `AI・${DIFF_NAMES[difficulty]}`]
      : mode === 'local' ? ['玩家 1', '玩家 2']
        : ['你', online.room.players[1 - online.seat]?.name || '對手'];
  const controlled = mode === 'local' ? [0, 1] : [0];

  const canvas = h('canvas', { class: 'snake-canvas', width: 340, height: 340, role: 'img', 'aria-label': '遊戲盤面' });
  const rival = mode === 'online' && h('canvas', { class: 'snake-canvas', width: 170, height: 170, role: 'img', 'aria-label': `${names[1]}的盤面` });
  const overlay = h('div', { class: 'tetris-countdown' });
  const scores = names.map((name, i) => {
    const value = h('strong', {}, '0');
    return {
      value,
      el: h('div', { class: 'tetris-stat' },
        h('span', {}, versus ? h('i', { class: `snake-dot p${i}` }) : null, name || '果實'), value),
    };
  });
  const status = h('p', { class: 'muted snake-status', role: 'status' },
    versus ? `先吃到 ${TARGET} 顆者勝，撞到即落敗${options.bounce && mode !== 'online' ? '（蛇頭對撞不死）' : ''}` : `${VARIANTS[variant]}・${DIFF_NAMES[speed]}速度`);

  const steer = (index, dir) => {
    if (!game || paused || finished) return;
    if (turn(game, index, dir)) play('move');
  };

  const padButton = (index, dir, iconName, label) => h('button', {
    type: 'button', class: `pad-btn snake-${dir}`, 'aria-label': `${names[index] || ''}${label}`,
    onPointerdown: (e) => { e.preventDefault(); steer(index, dir); },
    // 鍵盤啟動（Enter／空白）
    onClick: (e) => { if (e.detail === 0) steer(index, dir); },
  }, icon(iconName));

  const pad = (index) => h('div', { class: 'snake-pad', 'aria-label': `${names[index] || ''}觸控操作` },
    mode === 'local' && h('p', {}, names[index]),
    h('div', { class: 'snake-keys' },
      padButton(index, 'up', 'left', '向上'),
      padButton(index, 'left', 'left', '向左'),
      padButton(index, 'down', 'down', '向下'),
      padButton(index, 'right', 'right', '向右')));

  const pauseBtn = mode !== 'online' && button('暫停', { iconName: 'pause', onClick: () => togglePause() });
  const resultBtn = button('顯示結果', { variant: 'primary', iconName: 'trophy', onClick: () => lastResult && showResult(lastResult) });
  resultBtn.hidden = true;

  container.replaceChildren(h('div', { class: `snake snake-${mode}` },
    h('div', { class: 'tetris-toolbar' }, pauseBtn, resultBtn),
    h('div', { class: 'tetris-stats' }, scores.map((s) => s.el)),
    status,
    h('div', { class: 'snake-fields' },
      h('div', { class: 'snake-box' }, canvas, overlay),
      rival && h('div', { class: 'snake-rival' }, h('span', { class: 'muted' }, names[1]), rival)),
    h('div', { class: 'snake-pads' }, controlled.map(pad)),
    h('p', { class: 'muted keyboard-hint' }, mode === 'local' ? '玩家 1：方向鍵　　玩家 2：W A S D' : '方向鍵或 W A S D 轉向，手機可在盤面上滑動'),
  ));

  // 盤面滑動：超過門檻就轉向，可連續滑
  let origin = null;
  scope.on(canvas, 'pointerdown', (e) => {
    e.preventDefault();
    canvas.setPointerCapture?.(e.pointerId);
    origin = { x: e.clientX, y: e.clientY };
  });
  scope.on(canvas, 'pointermove', (e) => {
    if (!origin) return;
    const dx = e.clientX - origin.x;
    const dy = e.clientY - origin.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < (store.data.settings.swipeStep || 24)) return;
    steer(0, Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
    origin = { x: e.clientX, y: e.clientY };
  });
  scope.on(canvas, 'pointerup', () => { origin = null; });
  scope.on(canvas, 'pointercancel', () => { origin = null; });

  const resize = new ResizeObserver(() => {
    for (const el of [canvas, rival].filter(Boolean)) {
      const width = Math.round(el.clientWidth * (devicePixelRatio || 1));
      if (width && el.width !== width) {
        el.width = width;
        el.height = width;
      }
    }
    render();
  });
  [canvas, rival].filter(Boolean).forEach((el) => resize.observe(el));
  scope.add(() => resize.disconnect());

  // ───── 流程 ─────
  function start(seed = (Math.random() * 2 ** 31) | 0, delay = 3000, resume = null) {
    closeResult();
    pauseModal?.close('restart');
    game = resume || createGame({ seed, players: mode === 'ai' || mode === 'local' ? 2 : 1, variant, bounce: options.bounce });
    remote = null;
    countdown = delay;
    elapsed = 0;
    paused = false;
    finished = false;
    matchId = mode === 'online' ? `online:${online.client.code}:${online.client.startedKey(gameNo)}` : randomId();
    startedAt = Date.now() + delay;
    lastResult = null;
    resultBtn.hidden = true;
    if (pauseBtn) pauseBtn.hidden = false;
    last = performance.now();
    render();
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(loop);
  }

  function togglePause(force) {
    if (mode === 'online' || finished) return;
    paused = force ?? !paused;
    if (paused && !pauseModal) {
      pauseModal = modal({
        title: '已暫停',
        body: h('p', {}, '休息一下，準備好再繼續。'),
        actions: [
          { label: '返回大廳', onClick: ctx.exit },
          { label: '重新開始', onClick: () => start() },
          { label: '繼續遊戲', variant: 'primary' },
        ],
        onClose: () => {
          pauseModal = null;
          paused = false;
          last = performance.now();
        },
      });
    } else if (!paused) pauseModal?.close('resume');
  }

  const sendState = () => {
    if (mode !== 'online') return;
    const [snake] = game.snakes;
    online.client.send('snake', { kind: 'state', body: snake.body, dir: snake.dir, food: game.food, score: snake.food, alive: snake.alive });
  };

  function tick() {
    if (mode === 'ai') turn(game, 1, chooseDir(game, 1, difficulty));
    const events = step(game);
    for (const event of events) {
      if (!controlled.includes(event.snake)) continue;
      if (event.type === 'bump') {
        vibrate(15);
        continue;
      }
      if (event.type === 'eat') {
        play('clear');
        vibrate(20);
      } else vibrate([40, 40, 80]);
    }
    if (mode === 'online') {
      const [snake] = game.snakes;
      sendState();
      sessionStorage.setItem(`arena-snake-${online.client.code}`, JSON.stringify({ gameNo, game }));
      if (!snake.alive) online.client.send('snake', { kind: 'over' });
      else if (snake.food >= TARGET) online.client.send('snake', { kind: 'win' });
      // 勝負由伺服器宣布，本機先停下
      if (!snake.alive || snake.food >= TARGET) game.over = true;
    } else if (game.over) finish();
  }

  function loop(now) {
    if (finished) return;
    const dt = Math.min(now - last, 100);
    last = now;
    // 單機模式在對話框開啟時一併暫停
    if (mode === 'online' || !(paused || modalOpen())) {
      if (countdown > 0) countdown -= dt;
      else if (!game.over) {
        elapsed += dt;
        const ms = tickMs(speed, mode === 'solo' ? game.snakes[0].food : 0);
        if (elapsed >= ms) {
          elapsed -= ms;
          tick();
        }
      }
    }
    render();
    if (!finished) frame = requestAnimationFrame(loop);
  }

  function render() {
    if (!game) return;
    draw(canvas, game);
    game.snakes.forEach((s, i) => { scores[i].value.textContent = String(s.food); });
    if (rival) {
      if (remote) draw(rival, remote);
      scores[1].value.textContent = String(remote?.snakes[0].food ?? 0);
    }
    overlay.textContent = countdown > 0 ? String(Math.ceil(countdown / 1000)) : '';
  }

  /** winner：0＝本機玩家（或玩家 1）、1＝對手、'draw'；單人模式不傳 */
  function finish(winner = game.winner) {
    if (finished) return;
    finished = true;
    cancelAnimationFrame(frame);
    pauseModal?.close('end');
    render();
    const mine = game.snakes[0];
    const durationMs = Math.max(0, Date.now() - startedAt);
    let outcome = 'done';
    let title = '遊戲結束';
    if (versus) {
      outcome = winner === 'draw' ? 'draw' : winner === 0 ? 'win' : 'loss';
      title = winner === 'draw' ? '和局' : mode === 'local' ? `${names[winner]}獲勝` : winner === 0 ? '你獲勝了！' : '你落敗了';
    } else if (game.food < 0) title = '吃滿全場！';
    const theirs = game.snakes[1]?.food ?? remote?.snakes[0].food ?? 0;
    const saved = recordResult({
      id: matchId, game: 'snake', mode, variant: mode === 'solo' ? variant : undefined,
      difficulty: mode === 'ai' || mode === 'solo' ? difficulty : undefined,
      outcome, durationMs, score: mine.food * 10, food: mine.food,
      opponent: versus ? names[1] : undefined,
    });
    play(outcome === 'loss' ? 'lose' : 'win');
    lastResult = {
      game: 'snake', title, tone: outcome, saved,
      rows: [
        ...(versus ? [[names[0], `${mine.food} 顆`], [names[1], `${theirs} 顆`]]
          : [['吃到果實', `${mine.food} 顆`], ['分數', String(mine.food * 10)], ['長度', String(mine.body.length)]]),
        ['時間', formatDuration(durationMs)],
      ],
      note: !versus ? undefined
        : `先吃到 ${TARGET} 顆，或對手撞到即獲勝。${game.snakes.length === 2 && game.snakes.every((s) => !s.alive) ? '本局雙方同時撞到，以果實數判定。' : ''}`,
      actions: mode === 'online'
        ? [
          { label: '再戰一局', variant: 'primary', keepOpen: true, onClick: rematch },
          { label: '返回房間', onClick: () => online.client.send('tolobby') },
          { label: '返回大廳', onClick: ctx.exit },
        ]
        : [
          { label: '再玩一次', variant: 'primary', onClick: () => start() },
          { label: '返回大廳', onClick: ctx.exit },
        ],
    };
    showResult(lastResult);
    resultBtn.hidden = false;
    if (pauseBtn) pauseBtn.hidden = true;
  }

  function rematch() {
    const offer = online.room.offer;
    if (offer?.kind === 'rematch' && offer.from !== online.seat) online.client.send('answer', { kind: 'rematch', accept: true });
    else {
      online.client.send('offer', { kind: 'rematch' });
      toast('已邀請對手再戰，等待回覆…');
    }
  }

  // ───── 鍵盤與視窗 ─────
  scope.on(window, 'keydown', (e) => {
    if (e.target.closest?.('input, textarea') || modalOpen()) return;
    if (e.code === 'Escape' || e.code === 'KeyP') {
      e.preventDefault();
      togglePause();
      return;
    }
    // 只有同機雙人時 WASD 屬於玩家 2
    const index = mode === 'local' && KEYS[1][e.code] ? 1 : 0;
    const dir = KEYS[index][e.code] || (mode !== 'local' ? KEYS[1][e.code] : null);
    if (!dir) return;
    e.preventDefault();
    if (!e.repeat) steer(index, dir);
  });
  scope.on(document, 'visibilitychange', () => { if (document.hidden) togglePause(true); });

  // ───── 線上 ─────
  if (mode === 'online') {
    const onStart = (msg) => {
      if (msg.gameNo === gameNo && !finished) return;
      gameNo = msg.gameNo;
      let resume = null;
      if (msg.resumed) {
        const saved = JSON.parse(sessionStorage.getItem(`arena-snake-${online.client.code}`) || 'null');
        if (saved?.gameNo === msg.gameNo && saved.game.seed === msg.seed >>> 0) resume = saved.game;
      }
      start(msg.seed, msg.resumed ? 1000 : msg.startsIn, resume);
    };
    scope.add(online.client.on('start', onStart));
    scope.add(online.client.on('snake', ({ payload }) => {
      remote = {
        walls: [], food: payload.food,
        snakes: [{ body: payload.body, dir: payload.dir, alive: payload.alive, food: payload.score, color: 1 }],
      };
    }));
    scope.add(online.client.on('result', (msg) => finish(msg.winnerSeat === 'draw' ? 'draw' : msg.winnerSeat === online.seat ? 0 : 1)));
    scope.add(online.client.on('room', (room) => {
      if (room.offer?.kind === 'rematch' && room.offer.from !== online.seat) toast('對手想再戰一局');
    }));
    if (online.client.lastStart) onStart(online.client.lastStart);
  } else start();

  return {
    title: '貪食蛇',
    destroy() {
      finished = true;
      cancelAnimationFrame(frame);
      pauseModal?.close('navigate');
      closeResult();
      scope.dispose();
    },
  };
}
