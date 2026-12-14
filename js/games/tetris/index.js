/** 俄羅斯方塊畫面與操作：單人三種模式、同機、AI、好友即時 */
import { h, createScope } from '../../components/dom.js';
import { button, modal, modalOpen, toast } from '../../components/ui.js';
import { icon } from '../../components/icons.js';
import { play, vibrate } from '../../core/audio.js';
import { store, randomId } from '../../core/storage.js';
import { recordResult } from '../../core/results.js';
import { showResult, closeResult } from '../../components/result.js';
import { DIFF_NAMES, formatDuration, formatTime } from '../../core/stats.js';
import { Engine, SHAPES, COLS, ROWS, HIDDEN, SPRINT_LINES, TIMED_MS, decodeBoard, emptyBoard } from './engine.js';
import { createBot } from './ai.js';

const COLORS = { I: '#22d3ee', O: '#facc15', T: '#a855f7', S: '#22c55e', Z: '#ef4444', J: '#3b82f6', L: '#fb923c', G: '#64748b' };
export const VARIANTS = { marathon: '經典馬拉松', sprint: '40 行競速', timed: '兩分鐘限時' };

const KEYS_P1 = { ArrowLeft: 'left', ArrowRight: 'right', ArrowDown: 'down', ArrowUp: 'rotate', KeyX: 'rotate', KeyZ: 'rotateCCW', Space: 'hardDrop', KeyC: 'hold' };
const KEYS_P2 = { KeyA: 'left', KeyD: 'right', KeyS: 'down', KeyW: 'rotate', KeyQ: 'rotateCCW', KeyF: 'hardDrop', KeyE: 'hold' };

function drawCell(g, x, y, size, color) {
  g.fillStyle = color;
  g.fillRect(x + 1, y + 1, size - 2, size - 2);
  const bevel = Math.max(2, size * 0.14);
  g.fillStyle = 'rgba(255,255,255,.35)';
  g.fillRect(x + 1, y + 1, size - 2, bevel);
  g.fillRect(x + 1, y + 1, bevel, size - 2);
  g.fillStyle = 'rgba(0,0,0,.28)';
  g.fillRect(x + 1, y + size - 1 - bevel, size - 2, bevel);
  g.fillRect(x + size - 1 - bevel, y + 1, bevel, size - 2);
}

function drawBoard(canvas, board, active, ghostY, flash) {
  const g = canvas.getContext('2d');
  const size = canvas.width / COLS;
  g.fillStyle = '#0a1020';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.strokeStyle = 'rgba(148,163,184,.13)';
  g.lineWidth = 1;
  g.beginPath();
  for (let x = 1; x < COLS; x++) { g.moveTo(Math.round(x * size) + 0.5, 0); g.lineTo(Math.round(x * size) + 0.5, canvas.height); }
  for (let y = 1; y < ROWS - HIDDEN; y++) { g.moveTo(0, Math.round(y * size) + 0.5); g.lineTo(canvas.width, Math.round(y * size) + 0.5); }
  g.stroke();
  for (let y = HIDDEN; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) if (board[y][x]) drawCell(g, x * size, (y - HIDDEN) * size, size, COLORS[board[y][x]]);
  }
  if (active) {
    const shape = SHAPES[active.type][active.rotation];
    const each = (fn) => shape.forEach((row, r) => row.forEach((v, c) => v && fn(active.x + c, r)));
    if (ghostY !== null) {
      g.strokeStyle = COLORS[active.type];
      g.globalAlpha = 0.55;
      g.lineWidth = Math.max(1.5, size * 0.08);
      each((x, r) => ghostY + r >= HIDDEN && g.strokeRect(x * size + 2, (ghostY + r - HIDDEN) * size + 2, size - 4, size - 4));
      g.globalAlpha = 1;
    }
    each((x, r) => active.y + r >= HIDDEN && drawCell(g, x * size, (active.y + r - HIDDEN) * size, size, COLORS[active.type]));
  }
  if (flash?.left > 0) {
    g.fillStyle = `rgba(255,255,255,${(flash.left / 180) * 0.75})`;
    for (const row of flash.rows) g.fillRect(0, (row - HIDDEN) * size, canvas.width, size);
  }
}

function drawPieces(canvas, types, dim) {
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, canvas.width, canvas.height);
  const slot = canvas.height / Math.max(1, Number(canvas.dataset.slots || 1));
  const size = Math.min(canvas.width / 4.4, slot / 2.6);
  g.globalAlpha = dim ? 0.35 : 1;
  types.forEach((type, i) => {
    if (!type) return;
    const shape = SHAPES[type][0].filter((row) => row.some(Boolean));
    const width = shape[0].length;
    const ox = (canvas.width - width * size) / 2;
    const oy = i * slot + (slot - shape.length * size) / 2;
    shape.forEach((row, r) => row.forEach((v, c) => v && drawCell(g, ox + c * size, oy + r * size, size, COLORS[type])));
  });
  g.globalAlpha = 1;
}

export function mount(container, ctx) {
  const { mode, difficulty = 'normal', options = {}, online = null } = ctx;
  const variant = mode === 'solo' ? options.variant || 'marathon' : 'versus';
  const scope = createScope();
  const settings = () => store.data.settings;
  const coarse = matchMedia('(pointer: coarse)').matches;

  let engines = [];
  let bot = null;
  let frame = 0;
  let last = 0;
  let countdown = 0;
  let paused = false;
  let finished = true;
  let matchId = '';
  let startedAt = 0;
  let pauseModal = null;
  let remote = null;
  let lastSent = 0;
  let sentState = '';
  let gameNo = null;
  let flashes = [];

  const count = mode === 'solo' ? 1 : 2;
  const names = mode === 'solo' ? ['']
    : mode === 'ai' ? ['你', `AI・${DIFF_NAMES[difficulty]}`]
      : mode === 'local' ? ['玩家 1', '玩家 2']
        : ['你', online.room.players[1 - online.seat]?.name || '對手'];
  /** 由本機控制的引擎索引 */
  const controlled = mode === 'local' ? [0, 1] : [0];

  const panes = Array.from({ length: count }, (_, i) => {
    const board = h('canvas', { class: 'tetris-canvas', width: 300, height: 600, role: 'img', 'aria-label': `${names[i] || ''}遊戲盤面` });
    const hold = h('canvas', { class: 'tetris-preview', width: 120, height: 80 });
    const next = h('canvas', { class: 'tetris-preview tetris-next', width: 120, height: 320, dataset: { slots: 4 } });
    const popup = h('div', { class: 'tetris-popup', 'aria-live': 'polite' });
    const overlay = h('div', { class: 'tetris-countdown' });
    const incoming = h('div', { class: 'tetris-incoming' });
    const stat = (label) => {
      const value = h('strong', {}, '0');
      return { value, el: h('div', { class: 'tetris-stat' }, h('span', {}, label), value) };
    };
    const stats = { score: stat('分數'), lines: stat(variant === 'sprint' ? '剩餘行' : '行數'), level: stat(variant === 'timed' ? '剩餘時間' : variant === 'sprint' ? '時間' : variant === 'versus' ? '連擊' : '等級') };
    const el = h('section', { class: `tetris-pane ${mode !== 'local' && i === 1 ? 'opponent' : ''}` },
      names[i] && h('h2', { class: 'tetris-name' }, names[i]),
      h('div', { class: 'tetris-stats' }, stats.score.el, stats.lines.el, stats.level.el),
      h('div', { class: 'tetris-field' },
        h('div', { class: 'tetris-side' }, h('span', {}, '保留'), hold),
        h('div', { class: 'tetris-board-box' }, incoming, board, overlay, popup),
        h('div', { class: 'tetris-side' }, h('span', {}, '下一個'), next)));
    return { el, board, hold, next, popup, overlay, incoming, stats };
  });

  // ───── 觸控 ─────
  const press = (index, key) => {
    const engine = engines[index];
    if (!engine || paused || countdown > 0 || finished) return;
    engine.press(key);
    if (key === 'rotate' || key === 'rotateCCW') play('rotate');
    else if (key === 'left' || key === 'right') play('move');
    else if (key === 'hardDrop') vibrate(20);
  };
  const release = (index, key) => engines[index]?.release(key);

  function padButton(index, key, iconName, label, extra = '') {
    const el = h('button', { type: 'button', class: `pad-btn ${extra}`, 'aria-label': label }, icon(iconName), extra.includes('wide') && h('span', {}, label));
    let held = false;
    const up = () => {
      if (!held) return;
      held = false;
      release(index, key);
    };
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      el.setPointerCapture?.(e.pointerId);
      held = true;
      press(index, key);
    });
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    // 鍵盤啟動（Enter／空白）
    el.addEventListener('click', (e) => {
      if (e.detail !== 0) return;
      press(index, key);
      release(index, key);
    });
    return el;
  }

  function pad(index) {
    const gesture = settings().touchMode === 'gesture' && mode !== 'local';
    return h('div', { class: 'tetris-pad', 'aria-label': '觸控操作' },
      mode === 'local' && h('p', {}, names[index]),
      !gesture && h('div', { class: 'pad-row' },
        padButton(index, 'rotateCCW', 'rotateCCW', '逆時針旋轉'),
        padButton(index, 'left', 'left', '左移'),
        padButton(index, 'down', 'down', '軟降'),
        padButton(index, 'right', 'right', '右移'),
        padButton(index, 'rotate', 'rotate', '順時針旋轉')),
      gesture && h('p', { class: 'muted' }, '在盤面上左右滑移動、點一下旋轉、下滑快降'),
      h('div', { class: 'pad-row' },
        padButton(index, 'hold', 'hold', '保留', 'wide'),
        padButton(index, 'hardDrop', 'drop', '硬降', 'wide accent')));
  }

  /** 手勢模式：拖曳移動、點擊旋轉、下滑軟降 */
  function bindGestures(canvas) {
    let origin = null;
    scope.on(canvas, 'pointerdown', (e) => {
      if (settings().touchMode !== 'gesture' || e.pointerType === 'mouse') return;
      e.preventDefault();
      canvas.setPointerCapture?.(e.pointerId);
      origin = { x: e.clientX, y: e.clientY, moved: false, at: performance.now() };
    });
    scope.on(canvas, 'pointermove', (e) => {
      if (!origin) return;
      const step = settings().swipeStep;
      const dx = e.clientX - origin.x;
      const dy = e.clientY - origin.y;
      if (Math.abs(dx) >= step) {
        const key = dx > 0 ? 'right' : 'left';
        press(0, key);
        release(0, key);
        origin.x += Math.sign(dx) * step;
        origin.moved = true;
      }
      if (dy >= step * 1.5 && Math.abs(dy) > Math.abs(dx)) {
        press(0, 'down');
        origin.soft = true;
        origin.moved = true;
      }
    });
    const end = (e) => {
      if (!origin) return;
      if (origin.soft) release(0, 'down');
      if (!origin.moved && e.type === 'pointerup' && performance.now() - origin.at < 300) {
        press(0, 'rotate');
        release(0, 'rotate');
      }
      origin = null;
    };
    scope.on(canvas, 'pointerup', end);
    scope.on(canvas, 'pointercancel', end);
  }

  const pauseBtn = mode !== 'online' && button('暫停', { iconName: 'pause', onClick: () => togglePause() });
  const resultBtn = button('顯示結果', { variant: 'primary', iconName: 'trophy', onClick: () => lastResult && showResult(lastResult) });
  resultBtn.hidden = true;
  const pads = h('div', { class: `tetris-pads ${coarse ? '' : 'desktop'}` }, controlled.map(pad));
  container.replaceChildren(h('div', { class: `tetris tetris-${mode}` },
    h('div', { class: 'tetris-toolbar' },
      h('span', { class: 'muted' }, mode === 'solo' ? VARIANTS[variant] : ''),
      mode === 'local' && coarse && h('span', { class: 'muted' }, '同機雙人建議使用平板橫向或實體鍵盤'),
      pauseBtn, resultBtn),
    h('div', { class: 'tetris-panes' }, panes.map((p) => p.el)),
    coarse || mode !== 'local' ? pads : h('p', { class: 'muted keyboard-hint' }, '玩家 1：方向鍵・Z/X・空白・C　　玩家 2：A D W S・Q・F・E'),
  ));
  bindGestures(panes[0].board);

  // 依顯示尺寸設定畫布解析度
  const resize = new ResizeObserver(() => {
    for (const pane of panes) {
      const width = Math.round(pane.board.clientWidth * (devicePixelRatio || 1));
      if (width && pane.board.width !== width) {
        pane.board.width = width;
        pane.board.height = width * 2;
      }
    }
    render();
  });
  panes.forEach((p) => resize.observe(p.board));
  scope.add(() => resize.disconnect());

  // ───── 流程 ─────
  function start(seed = (Math.random() * 2 ** 31) | 0, delay = 3000, resume = null) {
    closeResult();
    pauseModal?.close('restart');
    const options = { seed, mode: variant, das: settings().das, arr: settings().arr, softDrop: settings().softDrop };
    engines = Array.from({ length: mode === 'online' ? 1 : count }, () => new Engine(options));
    if (resume) engines[0].restore(resume);
    bot = mode === 'ai' ? createBot(difficulty) : null;
    remote = mode === 'online' ? { board: emptyBoard(), active: null, hold: null, next: [], score: 0, lines: 0 } : null;
    countdown = delay;
    paused = false;
    finished = false;
    flashes = [];
    sentState = '';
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
    if (paused) {
      engines.forEach((e) => e.releaseAll());
      if (!pauseModal) {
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
      }
    } else pauseModal?.close('resume');
  }

  function popup(index, text, strong) {
    const el = panes[index].popup;
    el.textContent = text;
    el.classList.remove('show', 'strong');
    void el.offsetWidth;
    el.classList.add('show');
    if (strong) el.classList.add('strong');
  }

  function handleEvents(index) {
    const engine = engines[index];
    for (const event of engine.drainEvents()) {
      const mine = controlled.includes(index);
      if (event.type === 'lock' && mine) {
        play('lock');
        if (mode === 'online') sessionStorage.setItem(`arena-tetris-${online.client.code}`, JSON.stringify({ gameNo, ...engine.snapshot() }));
      } else if (event.type === 'clear') {
        flashes[index] = { rows: event.rows, left: 180 };
        const text = [event.tetris && 'TETRIS!', event.combo > 0 && `COMBO ×${event.combo}`].filter(Boolean).join(' ');
        if (text) popup(index, text, event.tetris);
        if (mine) {
          play(event.tetris ? 'tetris' : event.combo > 0 ? 'combo' : 'clear');
          vibrate(event.tetris ? [30, 30, 60] : 25);
        }
      } else if (event.type === 'level') popup(index, `等級 ${event.level}`, true);
      else if (event.type === 'attack') {
        if (mode === 'online') online.client.send('tetris', { kind: 'attack', lines: event.lines });
        else {
          engines[1 - index].receive(event.lines);
          popup(1 - index, `攻擊 +${event.lines}`);
        }
      } else if (event.type === 'over') {
        if (mode === 'online') {
          sendState(true);
          online.client.send('tetris', { kind: 'over' });
        } else finish(index, event.cleared);
      }
    }
  }

  function sendState(force) {
    if (mode !== 'online' || !engines[0]) return;
    const now = performance.now();
    if (!force && now - lastSent < 100) return;
    const state = engines[0].serialize();
    const text = JSON.stringify(state);
    if (text === sentState) return;
    if (online.client.send('tetris', { kind: 'state', ...state })) {
      sentState = text;
      lastSent = now;
    }
  }

  function loop(now) {
    if (finished) return;
    const dt = Math.min(now - last, 50);
    last = now;
    // 單機模式在對話框開啟時一併暫停
    const halted = mode !== 'online' && (paused || modalOpen());
    if (!halted) {
      if (countdown > 0) countdown -= dt;
      else {
        engines.forEach((engine, i) => {
          if (finished) return;
          if (bot && i === 1) bot.update(engine, dt);
          engine.update(dt);
          handleEvents(i);
        });
        sendState();
      }
      flashes.forEach((f) => { if (f) f.left -= dt; });
    }
    render();
    if (!finished) frame = requestAnimationFrame(loop);
  }

  function render() {
    panes.forEach((pane, i) => {
      const engine = engines[i];
      const view = engine || remote;
      if (!view) return;
      drawBoard(pane.board, view.board, engine && !engine.over ? engine.active : view.active, engine && !engine.over ? engine.ghostY() : null, flashes[i]);
      drawPieces(pane.hold, [view.hold], engine && !engine.canHold);
      drawPieces(pane.next, view.next.slice(0, 4));
      pane.stats.score.value.textContent = view.score.toLocaleString('zh-TW');
      pane.stats.lines.value.textContent = variant === 'sprint' ? Math.max(0, SPRINT_LINES - view.lines) : view.lines;
      if (engine) {
        pane.stats.level.value.textContent = variant === 'timed' ? formatTime(TIMED_MS - engine.time).slice(0, -2)
          : variant === 'sprint' ? formatTime(engine.time)
            : variant === 'versus' ? Math.max(0, engine.combo) : engine.level;
        pane.incoming.style.height = `${Math.min(100, engine.incoming * 5)}%`;
      } else pane.stats.level.value.textContent = '—';
      pane.overlay.textContent = countdown > 0 ? String(Math.ceil(countdown / 1000)) : '';
    });
  }

  let lastResult = null;
  function finish(loserIndex, cleared, onlineWin) {
    if (finished) return;
    finished = true;
    cancelAnimationFrame(frame);
    pauseModal?.close('end');
    render();
    const engine = engines[0];
    const durationMs = mode === 'solo' ? Math.round(engine.time) : Math.max(0, Date.now() - startedAt);
    let outcome = 'done';
    let title = '遊戲結束';
    if (mode === 'solo') {
      if (variant === 'sprint') {
        outcome = cleared ? 'win' : 'loss';
        title = cleared ? `完成！${formatTime(engine.time)}` : '未完成';
      } else if (variant === 'timed') title = cleared ? '時間到！' : '遊戲結束';
    } else if (mode === 'local') title = `${names[1 - loserIndex]}獲勝`;
    else {
      const won = mode === 'online' ? onlineWin : loserIndex !== 0;
      outcome = won ? 'win' : 'loss';
      title = won ? '你獲勝了！' : '你落敗了';
    }
    const saved = recordResult({
      id: matchId, game: 'tetris', mode, variant: mode === 'solo' ? variant : undefined,
      difficulty: mode === 'ai' ? difficulty : undefined, outcome, durationMs,
      score: engine.score, lines: engine.lines, combo: Math.max(0, engine.maxCombo), moves: engine.drawn,
      opponent: mode === 'solo' ? undefined : names[1],
    });
    play(outcome === 'loss' ? 'lose' : 'win');
    const other = engines[1] || remote;
    const rows = mode === 'local'
      ? [0, 1].map((i) => [names[i], `${engines[i].score.toLocaleString('zh-TW')} 分・${engines[i].lines} 行`])
      : [
        ['分數', engine.score.toLocaleString('zh-TW')],
        ['消除行數', String(engine.lines)],
        ['最大連擊', String(Math.max(0, engine.maxCombo))],
        ['時間', formatDuration(durationMs)],
        other && ['對手', `${names[1]}・${other.score.toLocaleString('zh-TW')} 分・${other.lines} 行`],
      ].filter(Boolean);
    lastResult = {
      game: 'tetris', title, tone: outcome, rows, saved,
      note: mode === 'solo' ? undefined : '對戰以對手堆到頂定勝負，分數高不代表獲勝。',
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
  const onKey = (e, down) => {
    if (e.target.closest?.('input, textarea')) return;
    if (down && (e.code === 'Escape' || e.code === 'KeyP') && !modalOpen()) {
      e.preventDefault();
      togglePause();
      return;
    }
    let index = 0;
    let key = KEYS_P1[e.code];
    if (mode === 'local' && KEYS_P2[e.code]) {
      index = 1;
      key = KEYS_P2[e.code];
    }
    if (!key || modalOpen()) return;
    e.preventDefault();
    if (down) {
      if (!e.repeat) press(index, key);
    } else release(index, key);
  };
  scope.on(window, 'keydown', (e) => onKey(e, true));
  scope.on(window, 'keyup', (e) => onKey(e, false));
  scope.on(window, 'blur', () => engines.forEach((e) => e.releaseAll()));
  scope.on(document, 'visibilitychange', () => {
    if (document.hidden) {
      engines.forEach((e) => e.releaseAll());
      togglePause(true);
    }
  });

  // ───── 線上 ─────
  if (mode === 'online') {
    const onStart = (msg) => {
      if (msg.gameNo === gameNo && !finished) return;
      gameNo = msg.gameNo;
      let resume = null;
      if (msg.resumed) {
        const saved = JSON.parse(sessionStorage.getItem(`arena-tetris-${online.client.code}`) || 'null');
        if (saved?.gameNo === msg.gameNo && saved.seed === msg.seed) resume = saved;
      }
      start(msg.seed, msg.resumed ? 1000 : msg.startsIn, resume);
    };
    scope.add(online.client.on('start', onStart));
    scope.add(online.client.on('tetris', ({ payload }) => {
      if (!remote) return;
      if (payload.kind === 'attack') {
        engines[0]?.receive(payload.lines);
        popup(0, `受到攻擊 +${payload.lines}`);
      } else if (payload.kind === 'state') {
        remote = { ...payload, board: decodeBoard(payload.board) };
      }
    }));
    scope.add(online.client.on('result', (msg) => finish(msg.winnerSeat === online.seat ? 1 : 0, false, msg.winnerSeat === online.seat)));
    scope.add(online.client.on('room', (room) => {
      if (room.offer?.kind === 'rematch' && room.offer.from !== online.seat) toast('對手想再戰一局');
    }));
    if (online.client.lastStart) onStart(online.client.lastStart);
  } else start();

  return {
    title: '俄羅斯方塊',
    destroy() {
      finished = true;
      cancelAnimationFrame(frame);
      pauseModal?.close('navigate');
      closeResult();
      scope.dispose();
    },
  };
}
