/** 夾娃娃機畫面與操作：單人、同機輪流、好友連線（各自一台機器比成績） */
import { h, createScope } from '../../components/dom.js';
import { button, modal, modalOpen, toast } from '../../components/ui.js';
import { play, vibrate } from '../../core/audio.js';
import { store, randomId } from '../../core/storage.js';
import { recordResult } from '../../core/results.js';
import { showResult, closeResult } from '../../components/result.js';
import { DIFF_NAMES, formatDuration } from '../../core/stats.js';
import {
  KINDS, CHUTE, CHUTE_AIM, GRIP_NAMES, createMachine, update, startDrop, drain, pointsOf,
} from './engine.js';
import { drawToy, drawClaw, toyIcon } from './art.js';

export const TRIES = { solo: 10, local: 5, online: 5 };
const IDLE_SECONDS = 15;

// ───── 畫面幾何：正面略俯視的透視 ─────
const W = 360;
const H = 400;
const GL = 14;
const GR = 346;
const GT = 70;
const GB = 370;
const FAR_Y = 218;
const NEAR_Y = 366;
const FAR = [62, 298];
const NEAR = [22, 338];
const lerp = (a, b, t) => a + (b - a) * t;
function proj(x, z) {
  const left = lerp(FAR[0], NEAR[0], z);
  const right = lerp(FAR[1], NEAR[1], z);
  return { x: left + (right - left) * x, y: lerp(FAR_Y, NEAR_Y, z), s: lerp(0.72, 1.06, z), w: right - left };
}

function drawCabinet(g, time, info) {
  const body = g.createLinearGradient(0, 0, 0, H);
  body.addColorStop(0, '#d63384');
  body.addColorStop(0.55, '#8b2fc9');
  body.addColorStop(1, '#4c1d95');
  g.fillStyle = body;
  g.fillRect(0, 0, W, H);
  // 側邊亮條
  g.fillStyle = 'rgba(255,255,255,.14)';
  g.fillRect(3, 70, 4, 300);
  g.fillRect(W - 7, 70, 4, 300);
  // 招牌
  const sign = g.createLinearGradient(0, 8, 0, 62);
  sign.addColorStop(0, '#fff1a8');
  sign.addColorStop(1, '#ffb703');
  g.fillStyle = sign;
  g.beginPath();
  g.roundRect(10, 8, W - 20, 54, 14);
  g.fill();
  g.fillStyle = '#7a1d5a';
  g.font = '800 27px "Noto Sans TC", "Microsoft JhengHei", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('夾娃娃機', W / 2, 36);
  g.font = '700 11px "Noto Sans TC", "Microsoft JhengHei", sans-serif';
  g.textAlign = 'left';
  g.fillText(info.left, 22, 20);
  g.textAlign = 'right';
  g.fillText(info.right, W - 22, 20);
  // 跑馬燈
  const lights = 22;
  for (let i = 0; i < lights; i++) {
    const t = i / lights;
    const perimeter = t * 2 * (W - 40 + 38);
    let x;
    let y;
    if (perimeter < W - 40) [x, y] = [20 + perimeter, 13];
    else if (perimeter < W - 40 + 38) [x, y] = [W - 20, 13 + (perimeter - (W - 40))];
    else if (perimeter < 2 * (W - 40) + 38) [x, y] = [W - 20 - (perimeter - (W - 40) - 38), 51];
    else [x, y] = [20, 51 - (perimeter - 2 * (W - 40) - 38)];
    const on = (Math.floor(time * 6) + i) % 3 === 0;
    g.fillStyle = on ? '#ff3d81' : '#ffffffaa';
    g.beginPath();
    g.arc(x, y, on ? 2.6 : 2, 0, Math.PI * 2);
    g.fill();
  }
  // 取物口擋板
  g.fillStyle = '#1d0b33';
  g.beginPath();
  g.roundRect(18, 374, 104, 21, 8);
  g.fill();
  g.strokeStyle = '#f9a8d4';
  g.lineWidth = 1.5;
  g.stroke();
  g.fillStyle = '#f9a8d4';
  g.font = '700 11px "Noto Sans TC", "Microsoft JhengHei", sans-serif';
  g.textAlign = 'center';
  g.fillText('取物口', 70, 385);
}

function drawRoom(g, time) {
  // 後牆
  const wall = g.createLinearGradient(0, GT, 0, FAR_Y);
  wall.addColorStop(0, '#2b1a5c');
  wall.addColorStop(1, '#6d3fa8');
  g.fillStyle = wall;
  g.fillRect(GL, GT, GR - GL, GB - GT);
  g.fillStyle = 'rgba(255,255,255,.06)';
  for (let i = 0; i < 9; i++) for (let j = 0; j < 3; j++) {
    g.beginPath();
    g.arc(GL + 20 + i * 40 + (j % 2) * 20, GT + 30 + j * 55, 4, 0, Math.PI * 2);
    g.fill();
  }
  // 側牆
  g.fillStyle = 'rgba(10,0,40,.35)';
  g.beginPath();
  g.moveTo(GL, GT); g.lineTo(FAR[0], FAR_Y); g.lineTo(NEAR[0], NEAR_Y + 6); g.lineTo(GL, GB); g.closePath();
  g.fill();
  g.beginPath();
  g.moveTo(GR, GT); g.lineTo(FAR[1], FAR_Y); g.lineTo(NEAR[1], NEAR_Y + 6); g.lineTo(GR, GB); g.closePath();
  g.fill();
  // 地板
  const floor = g.createLinearGradient(0, FAR_Y, 0, NEAR_Y);
  floor.addColorStop(0, '#f6c3dc');
  floor.addColorStop(1, '#ffe4f0');
  g.fillStyle = floor;
  g.beginPath();
  g.moveTo(FAR[0], FAR_Y); g.lineTo(FAR[1], FAR_Y); g.lineTo(NEAR[1], NEAR_Y + 6); g.lineTo(NEAR[0], NEAR_Y + 6); g.closePath();
  g.fill();
  g.strokeStyle = 'rgba(160,60,120,.18)';
  g.lineWidth = 1;
  g.beginPath();
  for (let i = 0; i <= 8; i++) {
    const a = proj(i / 8, 0);
    const b = proj(i / 8, 1.06);
    g.moveTo(a.x, a.y); g.lineTo(b.x, b.y);
  }
  for (let j = 0; j <= 6; j++) {
    const a = proj(0, j / 6);
    const b = proj(1, j / 6);
    g.moveTo(a.x, a.y); g.lineTo(b.x, b.y);
  }
  g.stroke();
  // 出口
  const corners = [proj(0, CHUTE.z), proj(CHUTE.x, CHUTE.z), proj(CHUTE.x, 1.02), proj(0, 1.02)];
  g.fillStyle = '#1a0b2e';
  g.beginPath();
  corners.forEach((c, i) => (i ? g.lineTo(c.x, c.y) : g.moveTo(c.x, c.y)));
  g.closePath();
  g.fill();
  g.strokeStyle = `rgba(251,191,36,${0.65 + Math.sin(time * 4) * 0.3})`;
  g.lineWidth = 2.5;
  g.stroke();
  const label = proj(CHUTE.x / 2, (CHUTE.z + 1) / 2);
  g.fillStyle = '#fbbf24';
  g.font = '800 13px "Noto Sans TC", "Microsoft JhengHei", sans-serif';
  g.textAlign = 'center';
  g.fillText('出口', label.x, label.y + 4);
  // 橫桿
  const rail = g.createLinearGradient(0, GT + 4, 0, GT + 16);
  rail.addColorStop(0, '#f3f4f6');
  rail.addColorStop(1, '#6b7280');
  g.fillStyle = rail;
  g.fillRect(GL, GT + 4, GR - GL, 11);
}

function drawScene(g, m, time, info) {
  g.clearRect(0, 0, W, H);
  drawCabinet(g, time, info);
  g.save();
  g.beginPath();
  g.roundRect(GL, GT, GR - GL, GB - GT, 10);
  g.clip();
  drawRoom(g, time);

  const c = m.claw;
  const at = proj(c.x, c.z);
  const railY = GT + 16;
  const hubY = lerp(railY + 34, at.y - 70 * at.s, c.drop);
  // 爪子的地面陰影
  g.fillStyle = `rgba(80,0,60,${0.12 + c.drop * 0.2})`;
  g.beginPath();
  g.ellipse(at.x, at.y, 20 * at.s * (1 - c.drop * 0.3), 6 * at.s, 0, 0, Math.PI * 2);
  g.fill();

  const radius = (t) => KINDS[t.kind].r * proj(t.x, t.z).w * 1.35;
  const drawLoose = (t) => {
    const p = proj(t.x, t.z);
    const r = radius(t);
    const lift = (t.layer ? r * 0.85 : 0) + t.fallY * r * 3;
    drawToy(g, t.kind, p.x, p.y - r * 0.6 - lift, r, t.tilt);
  };
  const loose = m.toys.filter((t) => !t.held).sort((a, b) => a.z - b.z || a.layer - b.layer);
  loose.forEach(drawLoose);

  // 掉進出口的娃娃
  for (const d of m.dropping) {
    const p = proj(d.x, d.z);
    const r = KINDS[d.kind].r * p.w * 1.35;
    g.globalAlpha = Math.max(0, 1 - d.t / 0.9);
    drawToy(g, d.kind, p.x, p.y - r * 0.6 + d.t * 70, r * (1 - d.t * 0.3), d.t * 3);
    g.globalAlpha = 1;
  }

  // 纜線與滑車
  g.strokeStyle = '#d1d5db';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(at.x, railY + 4);
  g.lineTo(at.x, hubY - 4);
  g.stroke();
  const car = g.createLinearGradient(at.x - 18, 0, at.x + 18, 0);
  car.addColorStop(0, '#9ca3af');
  car.addColorStop(0.5, '#f3f4f6');
  car.addColorStop(1, '#9ca3af');
  g.fillStyle = car;
  g.beginPath();
  g.roundRect(at.x - 18, railY - 8, 36, 16, 5);
  g.fill();
  g.fillStyle = '#ef4444';
  g.beginPath();
  g.arc(at.x + 10, railY, 2.5, 0, Math.PI * 2);
  g.fill();

  // 夾著的娃娃跟著爪子晃
  const moving = c.phase === 'carry' || c.phase === 'up';
  for (const e of c.held) {
    const t = m.toys.find((o) => o.id === e.id);
    if (!t) continue;
    const r = KINDS[t.kind].r * at.w * 1.35;
    const sway = moving ? Math.sin(time * 9 + t.id) * 2.5 : 0;
    drawToy(g, t.kind, at.x + sway, hubY + 22 * at.s + r * 0.5, r, sway * 0.08);
  }
  drawClaw(g, at.x, hubY, at.s, c.open);
  g.restore();

  // 玻璃邊框與反光
  g.strokeStyle = '#ffe0f0';
  g.lineWidth = 5;
  g.beginPath();
  g.roundRect(GL, GT, GR - GL, GB - GT, 10);
  g.stroke();
  g.save();
  g.beginPath();
  g.roundRect(GL, GT, GR - GL, GB - GT, 10);
  g.clip();
  const shine = g.createLinearGradient(GL, GT, GL + 200, GT + 300);
  shine.addColorStop(0, 'rgba(255,255,255,.16)');
  shine.addColorStop(0.28, 'rgba(255,255,255,0)');
  shine.addColorStop(0.55, 'rgba(255,255,255,.07)');
  shine.addColorStop(0.62, 'rgba(255,255,255,0)');
  g.fillStyle = shine;
  g.fillRect(GL, GT, GR - GL, GB - GT);
  g.restore();
}

export function mount(container, ctx) {
  const { mode, options = {}, online = null } = ctx;
  const grip = options.grip || 'normal';
  const scope = createScope();
  const players = mode === 'local' ? 2 : 1;
  const perPlayer = TRIES[mode];
  const total = perPlayer * players;
  const names = mode === 'local' ? ['玩家 1', '玩家 2']
    : mode === 'online' ? ['你', online.room.players[1 - online.seat]?.name || '對手'] : ['你'];

  let machine = null;
  let used = 0;
  let mine = [[], []];
  let theirs = { points: 0, prizes: 0, used: 0 };
  let finishedMine = false;
  let finished = true;
  let paused = false;
  let countdown = 0;
  let idleLeft = IDLE_SECONDS;
  let afterEnd = 0;
  let startedAt = 0;
  let matchId = '';
  let gameNo = null;
  let last = 0;
  let frame = 0;
  let pauseModal = null;
  let lastResult = null;
  const keys = new Set();
  const stick = { x: 0, z: 0 };

  const current = () => (mode === 'local' ? used % 2 : 0);
  const pointsOfPlayer = (i) => pointsOf(mine[i]);

  // ───── 畫面元件 ─────
  const canvas = h('canvas', { class: 'claw-canvas', width: W * 2, height: H * 2, role: 'img', 'aria-label': '夾娃娃機的玻璃櫃，裡面有許多娃娃' });
  const overlay = h('div', { class: 'claw-countdown', 'aria-hidden': 'true' });
  const popupEl = h('div', { class: 'claw-popup', role: 'status', 'aria-live': 'polite' });
  const status = h('p', { class: 'claw-status', role: 'status', 'aria-live': 'polite' });
  const cards = names.map(() => h('div', { class: 'claw-player' }));
  const trays = names.map(() => h('div', { class: 'claw-tray', 'aria-label': '夾到的娃娃' }));

  const knob = h('div', { class: 'claw-knob' });
  const stickEl = h('div', { class: 'claw-stick', role: 'group', 'aria-label': '搖桿，也可以用方向鍵或 W A S D 移動爪子' }, knob);
  const dropBtn = h('button', { type: 'button', class: 'claw-drop', 'aria-label': '放爪（空白鍵）' }, h('span', {}, '放爪'));
  const pauseBtn = mode !== 'online' && button('暫停', { iconName: 'pause', onClick: () => togglePause() });
  const resultBtn = button('顯示結果', { variant: 'primary', iconName: 'trophy', onClick: () => lastResult && showResult(lastResult) });
  resultBtn.hidden = true;

  container.replaceChildren(h('div', { class: `claw claw-${mode}` },
    h('div', { class: 'tetris-toolbar' }, pauseBtn, resultBtn),
    h('div', { class: 'claw-players' }, cards),
    h('div', { class: 'claw-cabinet' }, canvas, overlay, popupEl),
    h('div', { class: 'claw-panel' }, stickEl, h('div', { class: 'claw-info' }, status), dropBtn),
    h('div', { class: 'claw-trays' }, trays),
    h('p', { class: 'muted keyboard-hint' }, '方向鍵或 W A S D 移動爪子，空白鍵放爪；手機用搖桿與按鈕。'),
  ));

  const g = canvas.getContext('2d');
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
    popupEl.className = `claw-popup ${tone}`;
    void popupEl.offsetWidth;
    popupEl.classList.add('show');
  }

  // ───── 搖桿 ─────
  let dragging = null;
  const moveStick = (e) => {
    const box = stickEl.getBoundingClientRect();
    const radius = box.width / 2;
    let dx = (e.clientX - (box.left + radius)) / radius;
    let dz = (e.clientY - (box.top + radius)) / radius;
    const len = Math.hypot(dx, dz);
    if (len > 1) {
      dx /= len;
      dz /= len;
    }
    const live = len < 0.14 ? [0, 0] : [dx, dz];
    [stick.x, stick.z] = live;
    knob.style.transform = `translate(${dx * 28}px, ${dz * 28}px)`;
  };
  const releaseStick = () => {
    dragging = null;
    stick.x = stick.z = 0;
    knob.style.transform = '';
  };
  scope.on(stickEl, 'pointerdown', (e) => {
    e.preventDefault();
    stickEl.setPointerCapture?.(e.pointerId);
    dragging = e.pointerId;
    moveStick(e);
  });
  scope.on(stickEl, 'pointermove', (e) => { if (dragging === e.pointerId) moveStick(e); });
  scope.on(stickEl, 'pointerup', releaseStick);
  scope.on(stickEl, 'pointercancel', releaseStick);
  scope.on(dropBtn, 'pointerdown', (e) => {
    e.preventDefault();
    drop();
  });
  scope.on(dropBtn, 'click', (e) => { if (e.detail === 0) drop(); });

  function drop() {
    if (finished || paused || countdown > 0 || afterEnd > 0 || finishedMine || !machine) return;
    if (startDrop(machine)) {
      play('click');
      vibrate(20);
    }
  }

  // ───── 流程 ─────
  function start(seed = (Math.random() * 2 ** 31) | 0, delay = mode === 'online' ? 3000 : 800, resume = null) {
    closeResult();
    pauseModal?.close('restart');
    machine = resume?.machine || createMachine({ seed, grip });
    used = resume?.used || 0;
    mine = resume?.mine || [[], []];
    theirs = { points: 0, prizes: 0, used: 0 };
    finishedMine = used >= perPlayer && mode === 'online';
    countdown = delay;
    idleLeft = IDLE_SECONDS;
    afterEnd = 0;
    paused = false;
    finished = false;
    matchId = mode === 'online' ? `online:${online.client.code}:${online.client.startedKey(gameNo)}` : randomId();
    startedAt = Date.now() + delay;
    lastResult = null;
    resultBtn.hidden = true;
    if (pauseBtn) pauseBtn.hidden = false;
    refresh();
    last = performance.now();
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(loop);
    if (finishedMine) sendDone();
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

  function onEvent(e) {
    if (e.type === 'grab') play(e.count ? 'capture' : 'lock');
    else if (e.type === 'slip') {
      play('lock');
      popup('掉了！', 'bad');
    } else if (e.type === 'prize') {
      play('win');
      vibrate([30, 40, 60]);
      popup(`夾到${KINDS[e.kind].name}！＋${KINDS[e.kind].points}`, 'good');
    } else if (e.type === 'end') endAttempt(e.won);
  }

  function endAttempt(won) {
    const who = current();
    mine[who].push(...won);
    used++;
    idleLeft = IDLE_SECONDS;
    if (!won.length) popup('差一點…', 'bad');
    if (mode === 'online') {
      online.client.send('claw', { kind: 'score', points: pointsOfPlayer(0), prizes: mine[0].length, used });
      sessionStorage.setItem(`arena-claw-${online.client.code}`, JSON.stringify({ gameNo, seed: machine.seed, machine, used, mine }));
    }
    if (used >= total || (mode === 'online' && used >= perPlayer)) {
      afterEnd = 1;
      scope.timeout(() => (mode === 'online' ? doneOnline() : finish()), 900);
    } else {
      afterEnd = 0.5;
      if (mode === 'local') scope.timeout(() => toast(`輪到${names[current()]}`), 600);
    }
    refresh();
  }

  function sendDone() {
    online.client.send('claw', { kind: 'done', points: pointsOfPlayer(0), prizes: mine[0].length });
  }

  function doneOnline() {
    finishedMine = true;
    sendDone();
    refresh();
  }

  function loop(now) {
    if (finished) return;
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    const halted = mode !== 'online' && (paused || modalOpen());
    if (!halted) {
      if (countdown > 0) countdown -= dt * 1000;
      else if (afterEnd > 0) afterEnd -= dt;
      else if (!finishedMine) {
        const input = {
          x: stick.x + (keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0),
          z: stick.z + (keys.has('down') ? 1 : 0) - (keys.has('up') ? 1 : 0),
        };
        const idle = machine.claw.phase === 'idle';
        update(machine, dt, input);
        for (const e of drain(machine)) onEvent(e);
        if (idle && machine.claw.phase === 'idle' && !finished) {
          idleLeft -= dt;
          if (idleLeft <= 0) drop();
        }
      } else update(machine, dt);
    }
    render(now / 1000);
    if (!finished) frame = requestAnimationFrame(loop);
  }

  function render(time) {
    if (!machine) return;
    g.setTransform(canvas.width / W, 0, 0, canvas.width / W, 0, 0);
    const left = Math.max(0, Math.ceil(idleLeft));
    const turn = Math.min(used + 1, total);
    drawScene(g, machine, time, {
      left: mode === 'online' ? `第 ${Math.min(used + 1, perPlayer)}／${perPlayer} 次` : `第 ${turn}／${total} 次`,
      right: machine.claw.phase === 'idle' && countdown <= 0 && !finishedMine ? `倒數 ${left} 秒` : '　',
    });
    overlay.textContent = countdown > 0 ? String(Math.ceil(countdown / 1000)) : '';
  }

  function refresh() {
    names.forEach((name, i) => {
      const own = mode === 'online' && i === 1 ? theirs : null;
      const points = own ? own.points : pointsOfPlayer(i);
      const prizes = own ? own.prizes : mine[i].length;
      const active = mode === 'local' && current() === i && !finished;
      cards[i].className = `claw-player ${active ? 'active' : ''}`;
      cards[i].replaceChildren(
        h('strong', {}, name),
        h('span', {}, `${prizes} 個・${points} 分`),
        mode !== 'solo' && h('small', {}, `已夾 ${own ? own.used : Math.min(mode === 'local' ? Math.ceil((used - i) / 2) : used, perPlayer)}／${perPlayer} 次`));
      trays[i].replaceChildren(...(own ? [] : mine[i].map((kind) => toyIcon(kind))));
      if (!own && !mine[i].length) trays[i].replaceChildren(h('span', { class: 'muted' }, mode === 'solo' ? '還沒有夾到娃娃' : `${name}還沒有夾到娃娃`));
      if (own) trays[i].replaceChildren(h('span', { class: 'muted' }, '對手夾到的娃娃只顯示數量'));
    });
    if (mode === 'solo') cards[0].replaceChildren(h('strong', {}, `剩餘 ${Math.max(0, total - used)} 次`), h('span', {}, `${mine[0].length} 個・${pointsOfPlayer(0)} 分`));
    status.textContent = finishedMine ? '你的次數用完了，等待對手完成…'
      : mode === 'local' ? `${names[current()]}：移動爪子，再按「放爪」` : `夾力${GRIP_NAMES[grip]}：移動爪子，再按「放爪」`;
  }

  function finish(winner) {
    if (finished) return;
    finished = true;
    cancelAnimationFrame(frame);
    pauseModal?.close('end');
    const durationMs = Math.max(0, Date.now() - startedAt);
    const points = [0, 1].map(pointsOfPlayer);
    let outcome = 'done';
    let title = '挑戰結束';
    if (mode === 'local') {
      const result = points[0] === points[1] ? (mine[0].length === mine[1].length ? 'draw' : mine[0].length > mine[1].length ? 0 : 1)
        : points[0] > points[1] ? 0 : 1;
      title = result === 'draw' ? '和局' : `${names[result]}獲勝`;
    } else if (mode === 'online') {
      outcome = winner === 'draw' ? 'draw' : winner === online.seat ? 'win' : 'loss';
      title = outcome === 'draw' ? '和局' : outcome === 'win' ? '你獲勝了！' : '你落敗了';
    } else title = mine[0].length ? `夾到 ${mine[0].length} 個娃娃！` : '這次沒有夾到…';
    const saved = recordResult({
      id: matchId, game: 'claw', mode, difficulty: grip, outcome, durationMs,
      score: points[0], prizes: mine[0].length, opponent: mode === 'online' ? names[1] : undefined,
    });
    play(outcome === 'loss' ? 'lose' : 'win');
    const summary = (i) => (mine[i].length ? `${mine[i].length} 個（${mine[i].map((k) => KINDS[k].name).join('、')}）` : '0 個');
    lastResult = {
      game: 'claw', title, tone: outcome, saved,
      rows: mode === 'local'
        ? [[names[0], `${points[0]} 分・${summary(0)}`], [names[1], `${points[1]} 分・${summary(1)}`], ['夾力', GRIP_NAMES[grip]]]
        : [
          ['夾到', summary(0)], ['分數', `${points[0]} 分`],
          ...(mode === 'online' ? [['對手', `${theirs.points} 分・${theirs.prizes} 個`]] : []),
          ['夾力', GRIP_NAMES[grip]], ['次數', `${perPlayer} 次`], ['時間', formatDuration(durationMs)],
        ],
      note: mode === 'online' ? '分數相同時，夾到個數多者勝。' : '小熊、兔兔、小鴨 1 分，小貓 2 分，熊貓 3 分。',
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
    refresh();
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
  const KEYMAP = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right' };
  scope.on(window, 'keydown', (e) => {
    if (e.target.closest?.('input, textarea') || modalOpen()) return;
    if (e.code === 'Escape' || e.code === 'KeyP') {
      e.preventDefault();
      togglePause();
    } else if (KEYMAP[e.code]) {
      e.preventDefault();
      keys.add(KEYMAP[e.code]);
    } else if (e.code === 'Space' || e.code === 'Enter') {
      if (e.target.closest?.('button') && e.code === 'Enter') return;
      e.preventDefault();
      if (!e.repeat) drop();
    }
  });
  scope.on(window, 'keyup', (e) => keys.delete(KEYMAP[e.code]));
  scope.on(window, 'blur', () => keys.clear());
  scope.on(document, 'visibilitychange', () => { if (document.hidden) togglePause(true); });

  // ───── 線上 ─────
  if (mode === 'online') {
    const onStart = (msg) => {
      if (msg.gameNo === gameNo && !finished) return;
      gameNo = msg.gameNo;
      let resume = null;
      if (msg.resumed) {
        const saved = JSON.parse(sessionStorage.getItem(`arena-claw-${online.client.code}`) || 'null');
        if (saved?.gameNo === msg.gameNo && saved.seed === msg.seed >>> 0) resume = saved;
      }
      start(msg.seed, msg.resumed ? 800 : msg.startsIn, resume);
    };
    scope.add(online.client.on('start', onStart));
    scope.add(online.client.on('claw', ({ payload }) => {
      theirs = { points: payload.points, prizes: payload.prizes, used: payload.used };
      refresh();
    }));
    scope.add(online.client.on('result', (msg) => finish(msg.winnerSeat)));
    scope.add(online.client.on('room', (room) => {
      if (room.offer?.kind === 'rematch' && room.offer.from !== online.seat) toast('對手想再戰一局');
    }));
    if (online.client.lastStart) onStart(online.client.lastStart);
  } else start();

  return {
    title: '夾娃娃機',
    destroy() {
      finished = true;
      cancelAnimationFrame(frame);
      pauseModal?.close('navigate');
      closeResult();
      scope.dispose();
    },
  };
}
