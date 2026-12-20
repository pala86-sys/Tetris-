/** 打磚塊畫面與操作：單人闖關、同機輪流（掉球換人）、好友連線（各自闖關，時間到比分數） */
import { h, createScope } from '../../components/dom.js';
import { button, modal, modalOpen, toast } from '../../components/ui.js';
import { play, vibrate } from '../../core/audio.js';
import { randomId } from '../../core/storage.js';
import { recordResult } from '../../core/results.js';
import { showResult, closeResult } from '../../components/result.js';
import { formatDuration } from '../../core/stats.js';
import {
  W, H, DIFFS, DIFF_NAMES, ITEMS, createGame, launch, update, drain, nextLevel, setTarget, levelName, isBoss,
} from './engine.js';
import { drawScene } from './art.js';

const TIME_LIMIT = 240; // 連線時每人的總時間（秒）
const AUTO_LAUNCH = 3; // 連線時球黏在板子上超過這個秒數會自動發球
const KEY_SPEED = 540; // 鍵盤移動板子的速度（邏輯像素／秒）
const SEND_GAP = 1.2; // 連線時回報分數的最短間隔（秒）
const TRAIL = 9;

const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function mount(container, ctx) {
  const { mode, options = {}, online = null } = ctx;
  const diff = DIFFS[options.diff] ? options.diff : 'normal';
  const local = mode === 'local';
  const slots = local || mode === 'online' ? 2 : 1;
  const names = local ? ['玩家 1', '玩家 2'] : mode === 'online' ? ['你', online.room.players[1 - online.seat]?.name || '對手'] : ['你'];
  const scope = createScope();
  const storageKey = mode === 'online' ? `arena-breakout-${online.client.code}` : '';

  let games = [];
  let remote = { score: 0, level: 1, done: false };
  let turn = 0;
  let stage = 'over'; // count 倒數、play 進行、clearing 過關停頓、over 結束
  let finished = true;
  let paused = false;
  let countdown = 0;
  let clearTimer = 0;
  let readyClock = 0;
  let elapsed = 0;
  let sendClock = 0;
  let lastSent = '';
  let startedAt = 0;
  let matchId = '';
  let gameNo = null;
  let seedUsed = 0;
  let last = 0;
  let frame = 0;
  let pauseModal = null;
  let lastResult = null;
  let waiting = false;
  const sfxAt = {};
  const hold = { left: false, right: false };
  let drag = null;
  const fx = { time: 0, shake: 0, flash: 0, trails: new Map(), particles: [] };

  const cur = () => games[turn];

  // ───── 畫面元件 ─────
  const canvas = h('canvas', { class: 'brk-canvas', width: W * 2, height: H * 2, role: 'img', 'aria-label': '打磚塊的場地：上方是磚塊，下方是左右移動的板子' });
  const overlay = h('div', { class: 'brk-countdown', 'aria-hidden': 'true' });
  const popupEl = h('div', { class: 'brk-popup', role: 'status', 'aria-live': 'polite' });
  const status = h('p', { class: 'brk-status', role: 'status', 'aria-live': 'polite' });
  const chips = h('div', { class: 'brk-chips', 'aria-label': '目前的道具效果' });
  const cards = Array.from({ length: slots }, () => {
    const score = h('span', { class: 'brk-score' }, '0');
    const sub = h('span', { class: 'brk-sub' });
    return { root: h('div', { class: 'brk-card' }, h('div', { class: 'brk-head' }, h('strong', {}), score), sub), score, sub, name: null };
  });
  cards.forEach((c, i) => { c.name = c.root.querySelector('strong'); c.name.textContent = names[i]; });

  const holdButton = (label, key, text) => {
    const b = h('button', { type: 'button', class: 'brk-hold', 'aria-label': label }, text);
    const set = (v) => { hold[key] = v; };
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture?.(e.pointerId); set(true); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, () => set(false));
    return b;
  };
  const leftBtn = holdButton('向左移動板子（按住）', 'left', '◀');
  const rightBtn = holdButton('向右移動板子（按住）', 'right', '▶');
  const launchBtn = button('發球', { variant: 'primary', iconName: 'play', onClick: () => tryLaunch() });
  launchBtn.classList.add('brk-launch');
  const pauseBtn = mode !== 'online' && button('暫停', { iconName: 'pause', onClick: () => togglePause() });
  const resultBtn = button('顯示結果', { variant: 'primary', iconName: 'trophy', onClick: () => lastResult && showResult(lastResult) });
  resultBtn.hidden = true;

  container.replaceChildren(h('div', { class: `brk brk-${mode}` },
    h('div', { class: 'tetris-toolbar' }, pauseBtn, resultBtn),
    h('div', { class: 'brk-cards' }, cards.map((c) => c.root)),
    h('div', { class: 'brk-field' }, canvas, overlay, popupEl),
    chips,
    status,
    h('div', { class: 'brk-pad' }, leftBtn, launchBtn, rightBtn),
    h('p', { class: 'muted keyboard-hint' }, '滑鼠移動或手指拖曳控制板子，點一下畫面發球；也可用方向鍵或 A D 移動、空白鍵發球。'),
  ));

  const g2d = canvas.getContext('2d');
  const resize = new ResizeObserver(() => {
    const width = Math.round(canvas.clientWidth * (devicePixelRatio || 1));
    if (width && canvas.width !== width) {
      canvas.width = width;
      canvas.height = Math.round((width * H) / W);
    }
  });
  resize.observe(canvas);
  scope.add(() => resize.disconnect());

  function popup(text, tone = '') {
    popupEl.textContent = text;
    popupEl.className = `brk-popup ${tone}`;
    void popupEl.offsetWidth;
    popupEl.classList.add('show');
  }

  function sfx(name, gap = 60) {
    const now = performance.now();
    if (now - (sfxAt[name] || 0) < gap) return;
    sfxAt[name] = now;
    play(name);
  }

  // ───── 流程 ─────
  function begin(seed = (Math.random() * 2 ** 31) | 0, delay = mode === 'online' ? 3000 : 800, resume = null) {
    closeResult();
    pauseModal?.close('restart');
    seedUsed = seed >>> 0;
    games = Array.from({ length: local ? 2 : 1 }, (_, i) => createGame({
      seed: seedUsed, diff,
      ...(resume && i === 0 ? { level: resume.level, lives: resume.lives, score: resume.score } : {}),
    }));
    remote = { score: 0, level: 1, done: false };
    fx.trails.clear();
    fx.particles = [];
    fx.shake = 0;
    fx.flash = 0;
    turn = 0;
    stage = 'count';
    countdown = delay;
    elapsed = resume?.elapsed || 0;
    readyClock = 0;
    sendClock = 0;
    lastSent = '';
    paused = false;
    finished = false;
    waiting = false;
    matchId = mode === 'online' ? `online:${online.client.code}:${online.client.startedKey(gameNo)}` : randomId();
    startedAt = Date.now() + delay - elapsed * 1000;
    lastResult = null;
    resultBtn.hidden = true;
    if (pauseBtn) pauseBtn.hidden = false;
    if (resume?.done) {
      games[0].phase = 'over';
      games[0].balls = [];
      stage = 'over';
      waiting = true;
    }
    refresh(true);
    last = performance.now();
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
          { label: '重新開始', onClick: () => begin() },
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

  const canPlay = () => stage === 'play' && !paused && !finished && !modalOpen();

  function tryLaunch() {
    if (!canPlay()) return;
    if (launch(cur())) {
      readyClock = 0;
      sfx('move', 0);
    }
  }

  function burst(x, y, color, n = 9, speed = 150) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random() * 0.8);
      fx.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, life: 0.5 + Math.random() * 0.3, max: 0.8, color, size: 2 + Math.random() * 2.5 });
    }
    if (fx.particles.length > 220) fx.particles.splice(0, fx.particles.length - 220);
  }

  function onEvent(e) {
    if (e.type === 'brick') {
      sfx('place', 45);
      burst(e.x, e.y, e.color, e.fire ? 12 : 8, e.fire ? 220 : 150);
      if (e.drop) sfx('flip', 200);
    } else if (e.type === 'boom') {
      sfx('boom', 80);
      burst(e.x, e.y, '#fb923c', 16, 260);
      fx.shake = Math.max(fx.shake, 0.3);
      vibrate(20);
    } else if (e.type === 'dent') {
      sfx('lock', 60);
      burst(e.x, e.y, '#e2e8f0', 4, 100);
    } else if (e.type === 'steel') {
      sfx('lock', 90);
      burst(e.x, e.y, '#cbd5e1', 3, 90);
    } else if (e.type === 'paddle') sfx('flip', 80);
    else if (e.type === 'wall') sfx('click', 70);
    else if (e.type === 'item') {
      sfx('combo', 0);
      popup(ITEMS[e.item].name, 'good');
      vibrate(12);
    } else if (e.type === 'lost') {
      sfx('boom', 0);
      vibrate([40, 40, 80]);
      fx.shake = 0.6;
      fx.flash = 0.35;
      fx.trails.clear();
      popup(`剩 ${e.lives} 條命`, 'bad');
      if (local && games[1 - turn].phase !== 'over') switchTurn();
      persist();
    } else if (e.type === 'clear') {
      sfx('tetris', 0);
      popup(e.boss ? `BOSS 擊破！+${e.bonus}、加一條命` : `第 ${e.level} 關完成！ +${e.bonus}`, 'good');
      vibrate([30, 40, 60]);
      stage = 'clearing';
      clearTimer = e.boss ? 2.8 : 1.7;
      fx.trails.clear();
    } else if (e.type === 'over') onOver();
  }

  function switchTurn() {
    turn = 1 - turn;
    fx.trails.clear();
    readyClock = 0;
    toast(`輪到${names[turn]}`);
  }

  function onOver() {
    sfx('lose', 0);
    fx.shake = 0.8;
    fx.flash = 0.4;
    fx.trails.clear();
    if (local) {
      if (games[1 - turn].phase === 'over') finish();
      else {
        popup(`${names[turn]}的球用完了`, 'bad');
        switchTurn();
      }
    } else if (mode === 'online') doneOnline();
    else finish();
  }

  function doneOnline() {
    stage = 'over';
    waiting = true;
    const g = games[0];
    online.client.send('breakout', { kind: 'done', score: g.score, level: g.level });
    persist(true);
    refresh(true);
  }

  function persist(done = false) {
    if (mode !== 'online') return;
    const g = games[0];
    sessionStorage.setItem(storageKey, JSON.stringify({ gameNo, seed: seedUsed, score: g.score, level: g.level, lives: Math.max(1, g.lives), elapsed, done }));
  }

  function sendScore(dt) {
    if (mode !== 'online' || stage === 'over') return;
    sendClock += dt;
    if (sendClock < SEND_GAP) return;
    sendClock = 0;
    const g = games[0];
    const key = `${g.score}:${g.level}`;
    if (key === lastSent) return;
    lastSent = key;
    online.client.send('breakout', { kind: 'score', score: g.score, level: g.level });
    persist();
  }

  // ───── 迴圈 ─────
  function loop(now) {
    if (finished) return;
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    const halted = mode !== 'online' && (paused || modalOpen());
    if (!halted) tick(dt);
    fx.time += halted ? 0 : dt;
    render();
    if (!finished) frame = requestAnimationFrame(loop);
  }

  function tick(dt) {
    stepFx(dt);
    if (stage === 'count') {
      countdown -= dt * 1000;
      const g = cur();
      if (countdown <= 0) {
        stage = 'play';
        popup(`第 ${g.level} 關・${levelName(g.level)}`, isBoss(g.level) ? 'bad' : '');
        refresh(true);
      }
      return;
    }
    if (stage === 'clearing') {
      clearTimer -= dt;
      if (clearTimer <= 0) {
        const g = cur();
        nextLevel(g);
        readyClock = 0;
        stage = 'play';
        popup(`第 ${g.level} 關・${levelName(g.level)}`, isBoss(g.level) ? 'bad' : '');
        persist();
      }
      return;
    }
    if (stage !== 'play') return;
    const g = cur();
    elapsed += dt;
    const dir = (hold.right ? 1 : 0) - (hold.left ? 1 : 0);
    if (dir) setTarget(g, g.paddle.target + dir * KEY_SPEED * dt);
    if (g.phase === 'ready' && mode === 'online') {
      readyClock += dt;
      if (readyClock >= AUTO_LAUNCH) tryLaunch();
    }
    update(g, dt);
    for (const e of drain(g)) onEvent(e);
    if (mode === 'online' && stage === 'play' && elapsed >= TIME_LIMIT) {
      g.phase = 'over';
      g.balls = [];
      popup('時間到', 'bad');
      doneOnline();
    }
    sendScore(dt);
    refresh();
  }

  function stepFx(dt) {
    fx.shake = Math.max(0, fx.shake - dt * 1.6);
    fx.flash = Math.max(0, fx.flash - dt * 1.2);
    for (const p of fx.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 420 * dt;
    }
    fx.particles = fx.particles.filter((p) => p.life > 0);
    const g = cur();
    if (!g) return;
    const live = new Set(g.balls);
    for (const ball of fx.trails.keys()) if (!live.has(ball)) fx.trails.delete(ball);
    if (stage !== 'play') return;
    for (const ball of g.balls) {
      if (ball.stuck) continue;
      const trail = fx.trails.get(ball) || [];
      trail.push({ x: ball.x, y: ball.y });
      if (trail.length > TRAIL) trail.shift();
      fx.trails.set(ball, trail);
    }
  }

  function render() {
    const g = cur();
    if (!g) return;
    g2d.setTransform(canvas.width / W, 0, 0, canvas.width / W, 0, 0);
    drawScene(g2d, g, fx);
    overlay.textContent = stage === 'count' && countdown > 0 ? String(Math.ceil(countdown / 1000)) : '';
  }

  // ───── 資訊列 ─────
  const hearts = (n) => (n > 0 ? '♥'.repeat(Math.min(n, 6)) : '—');
  let chipText = '';
  let statusText = '';

  function refresh(force = false) {
    for (let i = 0; i < slots; i++) {
      const c = cards[i];
      let score;
      let sub;
      let active;
      if (mode === 'online' && i === 1) {
        score = remote.score;
        sub = `第 ${remote.level} 關${remote.done ? '・已結束' : ''}`;
        active = false;
      } else {
        const g = games[i];
        if (!g) continue;
        score = g.score;
        sub = g.phase === 'over' ? `第 ${g.level} 關・已結束` : `第 ${g.level} 關・命 ${hearts(g.lives)}`;
        active = local ? turn === i && !finished : !finished && g.phase !== 'over';
      }
      const text = String(score);
      if (force || c.score.textContent !== text) c.score.textContent = text;
      if (force || c.sub.textContent !== sub) c.sub.textContent = sub;
      c.root.classList.toggle('active', !!active);
    }
    const g = cur();
    if (!g) return;
    const active = Object.entries(g.fx).filter(([, v]) => v > 0);
    const nextChips = stage === 'play' ? active.map(([k, v]) => `${k}${Math.ceil(v)}`).join('|') : '';
    if (force || nextChips !== chipText) {
      chipText = nextChips;
      chips.replaceChildren(...(stage === 'play' ? active : []).map(([k, v]) => h('span', { class: 'brk-chip', style: `--c:${ITEMS[k].color}` }, `${ITEMS[k].name} ${Math.ceil(v)} 秒`)));
    }
    let text = '';
    if (waiting) text = '你的球用完了，等待對手完成…';
    else if (stage === 'play' && g.phase === 'ready') text = local ? `${names[turn]}：點一下畫面或按空白鍵發球` : '點一下畫面或按空白鍵發球';
    else if (stage === 'play' && mode === 'online') text = `剩餘 ${clock(Math.max(0, TIME_LIMIT - elapsed))}`;
    else if (stage === 'play' && local) text = `${names[turn]}・磚塊剩 ${g.bricksLeft}`;
    else if (stage === 'play') text = `磚塊剩 ${g.bricksLeft}`;
    if (force || text !== statusText) {
      statusText = text;
      status.textContent = text;
    }
    launchBtn.disabled = !(stage === 'play' && g.phase === 'ready' && !finished);
  }

  // ───── 結算 ─────
  function finish(winner) {
    if (finished) return;
    finished = true;
    stage = 'over';
    cancelAnimationFrame(frame);
    pauseModal?.close('end');
    const durationMs = Math.max(0, Date.now() - startedAt);
    const mine = games[0];
    let outcome = 'done';
    let title = `${mine.score.toLocaleString('zh-TW')} 分`;
    if (local) {
      const [a, b] = games;
      const result = a.score === b.score ? 'draw' : a.score > b.score ? 0 : 1;
      title = result === 'draw' ? '和局' : `${names[result]}獲勝`;
    } else if (mode === 'online') {
      outcome = winner === 'draw' ? 'draw' : winner === online.seat ? 'win' : 'loss';
      title = outcome === 'draw' ? '和局' : outcome === 'win' ? '你獲勝了！' : '你落敗了';
    } else if (mine.level >= 4) title = `第 ${mine.level} 關，高手！`;
    const saved = recordResult({
      id: matchId, game: 'breakout', mode, difficulty: diff, outcome, durationMs,
      score: mine.score, level: mine.level, bricks: mine.broken, items: mine.caught,
      opponent: mode === 'online' ? names[1] : undefined,
    });
    play(outcome === 'loss' ? 'lose' : 'win');
    const line = (g) => `${g.score.toLocaleString('zh-TW')} 分（第 ${g.level} 關、磚塊 ${g.broken}）`;
    lastResult = {
      game: 'breakout', title, tone: outcome, saved,
      rows: local
        ? [[names[0], line(games[0])], [names[1], line(games[1])], ['難度', DIFF_NAMES[diff]]]
        : [
          ['分數', `${mine.score.toLocaleString('zh-TW')} 分`],
          ...(mode === 'online' ? [['對手', `${remote.score.toLocaleString('zh-TW')} 分（第 ${remote.level} 關）`]] : []),
          ['到達關卡', `第 ${mine.level} 關`], ['打掉磚塊', `${mine.broken} 塊`], ['接到道具', `${mine.caught} 個`], ['難度', DIFF_NAMES[diff]], ['時間', formatDuration(durationMs)],
        ],
      note: '連續打掉磚塊不碰板子有連擊加分；過關加 100 分。',
      actions: mode === 'online'
        ? [
          { label: '再戰一局', variant: 'primary', keepOpen: true, onClick: rematch },
          { label: '返回房間', onClick: () => online.client.send('tolobby') },
          { label: '返回大廳', onClick: ctx.exit },
        ]
        : [
          { label: '再玩一次', variant: 'primary', onClick: () => begin() },
          { label: '返回大廳', onClick: ctx.exit },
        ],
    };
    showResult(lastResult);
    resultBtn.hidden = false;
    if (pauseBtn) pauseBtn.hidden = true;
    refresh(true);
  }

  function rematch() {
    const offer = online.room.offer;
    if (offer?.kind === 'rematch' && offer.from !== online.seat) online.client.send('answer', { kind: 'rematch', accept: true });
    else {
      online.client.send('offer', { kind: 'rematch' });
      toast('已邀請對手再戰，等待回覆…');
    }
  }

  // ───── 輸入 ─────
  const fieldX = (e) => {
    const rect = canvas.getBoundingClientRect();
    return ((e.clientX - rect.left) / rect.width) * W;
  };

  scope.on(canvas, 'pointerdown', (e) => {
    e.preventDefault();
    canvas.setPointerCapture?.(e.pointerId);
    const touch = e.pointerType !== 'mouse';
    drag = { id: e.pointerId, x0: fieldX(e), px0: cur()?.paddle.x ?? W / 2, moved: false, t0: performance.now(), touch };
    if (!touch && canPlay()) setTarget(cur(), fieldX(e));
  });
  scope.on(canvas, 'pointermove', (e) => {
    if (!canPlay()) return;
    if (e.pointerType === 'mouse') setTarget(cur(), fieldX(e));
    else if (drag && drag.id === e.pointerId) {
      const dx = fieldX(e) - drag.x0;
      if (Math.abs(dx) > 6) drag.moved = true;
      // 手指拖曳用相對移動，板子不會被手指擋住
      setTarget(cur(), drag.px0 + dx * 1.2);
    }
  });
  const release = (e, launchAllowed) => {
    if (drag && drag.id === e.pointerId) {
      if (launchAllowed && !drag.moved && performance.now() - drag.t0 < 500) tryLaunch();
      drag = null;
    }
  };
  scope.on(canvas, 'pointerup', (e) => release(e, true));
  scope.on(canvas, 'pointercancel', (e) => release(e, false));

  const keyDir = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
  scope.on(window, 'keydown', (e) => {
    const field = e.target.closest?.('textarea, input');
    if (field || modalOpen()) return;
    if (e.code === 'Escape' || e.code === 'KeyP') {
      e.preventDefault();
      togglePause();
    } else if (keyDir[e.code]) {
      e.preventDefault();
      hold[keyDir[e.code]] = true;
    } else if (e.code === 'Space' || e.code === 'ArrowUp' || (e.code === 'Enter' && !e.target.closest?.('button'))) {
      e.preventDefault();
      if (!e.repeat) tryLaunch();
    }
  });
  scope.on(window, 'keyup', (e) => { if (keyDir[e.code]) hold[keyDir[e.code]] = false; });
  scope.on(window, 'blur', () => { hold.left = false; hold.right = false; });
  scope.on(document, 'visibilitychange', () => { if (document.hidden) togglePause(true); });

  // ───── 線上 ─────
  if (mode === 'online') {
    const onStart = (msg) => {
      if (msg.gameNo === gameNo && !finished) return;
      gameNo = msg.gameNo;
      let resume = null;
      if (msg.resumed) {
        const saved = JSON.parse(sessionStorage.getItem(storageKey) || 'null');
        if (saved?.gameNo === msg.gameNo && saved.seed === msg.seed >>> 0) resume = saved;
      }
      begin(msg.seed, msg.resumed ? 800 : msg.startsIn, resume);
    };
    scope.add(online.client.on('start', onStart));
    scope.add(online.client.on('breakout', ({ payload }) => {
      if (Number.isInteger(payload?.score) && Number.isInteger(payload?.level)) {
        remote = { score: payload.score, level: payload.level, done: !!payload.done };
        refresh(true);
      }
    }));
    scope.add(online.client.on('result', (msg) => finish(msg.winnerSeat)));
    scope.add(online.client.on('room', (room) => {
      if (room.offer?.kind === 'rematch' && room.offer.from !== online.seat) toast('對手想再戰一局');
    }));
    if (online.client.lastStart) onStart(online.client.lastStart);
  } else begin();

  return {
    title: '打磚塊',
    destroy() {
      finished = true;
      cancelAnimationFrame(frame);
      pauseModal?.close('navigate');
      closeResult();
      scope.dispose();
    },
  };
}
