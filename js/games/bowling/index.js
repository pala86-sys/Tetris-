/** 保齡球畫面與操作：單人、同機輪流、好友連線（各自打完十格比總分） */
import { h, createScope } from '../../components/dom.js';
import { button, modal, modalOpen, toast } from '../../components/ui.js';
import { play, vibrate } from '../../core/audio.js';
import { randomId } from '../../core/storage.js';
import { recordResult } from '../../core/results.js';
import { showResult, closeResult } from '../../components/result.js';
import { formatDuration } from '../../core/stats.js';
import {
  LANES, LANE_NAMES, POS_MAX, AIM_MAX, createLane, launch, update, drain, prepareNext, previewPath,
} from './engine.js';
import { nextRoll, scoreCard, totalOf, strikesOf, sparesOf } from '../../../shared/rules/bowling.js';
import { drawScene, W, H } from './art.js';
import { chooseThrow } from '../../ai/bowling.js';

const METER_PERIOD = 1.5; // 力道條來回一次的秒數
const METER_LIMIT = 3; // 蓄力超過這個秒數會自動放開
const ONLINE_IDLE = 25; // 連線時瞄準超過這個秒數會自動出手
const AI_THINK = 0.9; // AI 想完後，停多久再出手（秒）
const HOOK_NAMES = { '-2': '強左旋', '-1': '左旋', 0: '直球', 1: '右旋', 2: '強右旋' };

export function mount(container, ctx) {
  const { mode, options = {}, online = null } = ctx;
  const level = LANES[options.lane] ? options.lane : 'normal';
  const config = LANES[level];
  const alternate = mode === 'local' || mode === 'ai'; // 兩人輪流（同機或對 AI）
  const count = alternate ? 2 : 1;
  const names = mode === 'local' ? ['玩家 1', '玩家 2'] : mode === 'ai' ? ['你', 'AI']
    : mode === 'online' ? ['你', online.room.players[1 - online.seat]?.name || '對手'] : ['你'];
  const slots = mode === 'online' ? 2 : count;
  const scope = createScope();
  const storageKey = mode === 'online' ? `arena-bowling-${online.client.code}` : '';

  let lane = null;
  let rolls = [[], []];
  let turn = 0;
  let stage = 'over'; // count 倒數、aim 瞄準、meter 蓄力、roll 滾動、after 結算、over 結束
  let finished = true;
  let paused = false;
  let countdown = 0;
  let meterClock = 0;
  let idleLeft = ONLINE_IDLE;
  let afterTimer = 0;
  let zoom = 0;
  let before = null;
  let guide = null;
  let startedAt = 0;
  let matchId = '';
  let gameNo = null;
  let last = 0;
  let frame = 0;
  let seedUsed = 0;
  let pauseModal = null;
  let lastResult = null;
  let lastPinSound = 0;
  let aiPlan = null;
  let aiWait = 0;
  const aim = { x: 0, angle: 0, hook: 0 };

  const thrower = () => (alternate ? turn : 0);
  const aiTurn = () => mode === 'ai' && turn === 1 && !finished;

  // ───── 畫面元件 ─────
  const canvas = h('canvas', { class: 'bowl-canvas', width: W * 2, height: H * 2, role: 'img', 'aria-label': '保齡球道，遠處有十支球瓶' });
  const overlay = h('div', { class: 'bowl-countdown', 'aria-hidden': 'true' });
  const popupEl = h('div', { class: 'bowl-popup', role: 'status', 'aria-live': 'polite' });
  const status = h('p', { class: 'bowl-status', role: 'status', 'aria-live': 'polite' });
  const cards = Array.from({ length: slots }, () => h('div', { class: 'bowl-card' }));

  const slider = (label, min, max, step, onInput) => {
    const input = h('input', { type: 'range', min, max, step, value: 0, 'aria-label': label });
    const text = h('span', { class: 'bowl-ctl-label' }, label);
    input.addEventListener('input', () => onInput(Number(input.value), text));
    return { input, text, row: h('label', { class: 'bowl-ctl' }, text, input) };
  };
  const posCtl = slider('站位', -100, 100, 1, (v) => { aim.x = (v / 100) * POS_MAX; refreshGuide(); });
  const aimCtl = slider('方向', -100, 100, 1, (v) => { aim.angle = (v / 100) * AIM_MAX; refreshGuide(); });
  const hookCtl = slider('旋轉', -2, 2, 1, (v, text) => { aim.hook = v; text.textContent = `旋轉：${HOOK_NAMES[v]}`; refreshGuide(); });
  hookCtl.text.textContent = `旋轉：${HOOK_NAMES[0]}`;
  const throwBtn = h('button', { type: 'button', class: 'bowl-throw', 'aria-label': '投球（空白鍵）：按一下開始蓄力，再按一下放開' }, h('span', {}, '投球'));
  const pauseBtn = mode !== 'online' && button('暫停', { iconName: 'pause', onClick: () => togglePause() });
  const resultBtn = button('顯示結果', { variant: 'primary', iconName: 'trophy', onClick: () => lastResult && showResult(lastResult) });
  resultBtn.hidden = true;

  container.replaceChildren(h('div', { class: `bowl bowl-${mode}` },
    h('div', { class: 'tetris-toolbar' }, pauseBtn, resultBtn),
    h('div', { class: 'bowl-cards' }, cards),
    h('div', { class: 'bowl-lane' }, canvas, overlay, popupEl),
    status,
    h('div', { class: 'bowl-panel' }, posCtl.row, aimCtl.row, hookCtl.row, throwBtn),
    h('p', { class: 'muted keyboard-hint' }, '方向鍵調站位、A D 調方向、Q E 調旋轉；空白鍵投球：按一次開始蓄力，再按一次放開。'),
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
    popupEl.className = `bowl-popup ${tone}`;
    void popupEl.offsetWidth;
    popupEl.classList.add('show');
  }

  function refreshGuide() {
    guide = config.guide ? previewPath({ ...aim, power: 0.8 }) : null;
  }

  function setSlider(ctl, value) {
    ctl.input.value = String(value);
    ctl.input.dispatchEvent(new Event('input'));
  }

  const meterPower = () => 0.5 - 0.5 * Math.cos((meterClock / METER_PERIOD) * Math.PI * 2);

  // ───── 流程 ─────
  function begin(seed = (Math.random() * 2 ** 31) | 0, delay = mode === 'online' ? 3000 : 800, resume = null) {
    closeResult();
    pauseModal?.close('restart');
    seedUsed = seed >>> 0;
    lane = createLane({ seed, lane: level });
    if (resume?.lane) Object.assign(lane, resume.lane, { ball: null, events: [], phase: 'idle' });
    rolls = [resume?.rolls ? resume.rolls.slice() : [], []];
    turn = 0;
    stage = 'count';
    countdown = delay;
    zoom = 0;
    meterClock = 0;
    idleLeft = ONLINE_IDLE;
    paused = false;
    finished = false;
    matchId = mode === 'online' ? `online:${online.client.code}:${online.client.startedKey(gameNo)}` : randomId();
    startedAt = Date.now() + delay;
    lastResult = null;
    resultBtn.hidden = true;
    if (pauseBtn) pauseBtn.hidden = false;
    refreshGuide();
    refresh();
    last = performance.now();
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(loop);
  }

  function enterAim() {
    stage = 'aim';
    idleLeft = ONLINE_IDLE;
    aiPlan = null;
    refreshGuide();
    refresh();
    if (aiTurn()) aiWait = AI_THINK;
  }

  /** AI 的回合：先想（模擬許多種投球），把選好的站位與方向顯示在畫面上，稍等再出手 */
  function aiStep(dt) {
    if (!aiPlan) {
      aiPlan = chooseThrow(lane, ctx.difficulty, (seedUsed ^ Math.imul(rolls[1].length + 1, 0x9e3779b1)) >>> 0);
      setSlider(posCtl, Math.round((aiPlan.x / POS_MAX) * 100));
      setSlider(aimCtl, Math.round((aiPlan.angle / AIM_MAX) * 100));
      setSlider(hookCtl, aiPlan.hook);
      status.textContent = 'AI 瞄準中…';
    }
    aiWait -= dt;
    if (aiWait <= 0) release(aiPlan.power);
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

  function onThrow() {
    if (finished || paused || modalOpen() || aiTurn()) return;
    if (stage === 'aim') {
      stage = 'meter';
      meterClock = 0;
      play('click');
      refresh();
    } else if (stage === 'meter') release(meterPower());
  }

  function release(power) {
    before = nextRoll(rolls[thrower()]);
    launch(lane, { x: aim.x, angle: aim.angle, power, hook: aim.hook });
    stage = 'roll';
    play('move');
    vibrate(15);
    refresh();
  }

  function onEvent(e) {
    if (e.type === 'pin') {
      const now = performance.now();
      if (now - lastPinSound > 70) { play('capture'); lastPinSound = now; }
    } else if (e.type === 'gutter') {
      play('lock');
      popup('進溝了…', 'bad');
    } else if (e.type === 'end') afterRoll(e.knocked.length, e.gutter);
  }

  function afterRoll(n, gutter) {
    const who = thrower();
    rolls[who].push(n);
    const strike = n === 10 && before.standing === 10;
    const spare = !strike && before.standing < 10 && n === before.standing;
    if (strike) {
      popup('全倒！', 'good');
      play('tetris');
      vibrate([30, 40, 60]);
    } else if (spare) {
      popup('補中！', 'good');
      play('clear');
    } else if (n === 0) popup(gutter ? '洗溝球' : '零瓶', 'bad');
    else popup(`${n} 瓶`);
    stage = 'after';
    afterTimer = strike ? 1.7 : 1.3;
    if (mode === 'online') {
      online.client.send('bowling', { kind: 'roll', rolls: rolls[0] });
      persist();
    }
    refresh();
  }

  function advance() {
    const who = thrower();
    const next = nextRoll(rolls[who]);
    const frameEnded = !next || next.frame !== before.frame;
    if (alternate && frameEnded && nextRoll(rolls[1 - who])) turn = 1 - who;
    const current = nextRoll(rolls[thrower()]);
    if (!current) {
      if (mode === 'online') doneOnline();
      else finish();
      return;
    }
    prepareNext(lane, current.standing === 10);
    zoom = Math.min(zoom, 1);
    enterAim();
    if (mode === 'local' && frameEnded) toast(`輪到${names[turn]}`);
    persist();
  }

  function doneOnline() {
    stage = 'over';
    online.client.send('bowling', { kind: 'done', rolls: rolls[0] });
    persist();
    refresh();
  }

  function persist() {
    if (mode !== 'online') return;
    sessionStorage.setItem(storageKey, JSON.stringify({
      gameNo, seed: seedUsed, rolls: rolls[0], lane: { ...lane, ball: null, events: [], phase: 'idle' },
    }));
  }

  function loop(now) {
    if (finished) return;
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    const halted = mode !== 'online' && (paused || modalOpen());
    if (!halted) tick(dt);
    render(now / 1000);
    if (!finished) frame = requestAnimationFrame(loop);
  }

  function tick(dt) {
    let target = 0;
    if (stage === 'count') {
      countdown -= dt * 1000;
      if (countdown <= 0) {
        if (!nextRoll(rolls[0]) && mode === 'online') doneOnline();
        else enterAim();
      }
    } else if (stage === 'aim') {
      if (aiTurn()) aiStep(dt);
      else if (mode === 'online') {
        idleLeft -= dt;
        if (idleLeft <= 0) release(0.7);
      }
    } else if (stage === 'meter') {
      meterClock += dt;
      if (meterClock >= METER_LIMIT) release(meterPower());
    } else if (stage === 'roll') {
      update(lane, dt);
      for (const e of drain(lane)) onEvent(e);
      const y = lane.ball?.y || 0;
      target = Math.min(1, Math.max(0, (y - 4) / 10));
    } else if (stage === 'after') {
      update(lane, dt);
      target = 1;
      afterTimer -= dt;
      if (afterTimer <= 0) advance();
    }
    zoom += (target - zoom) * (1 - Math.exp(-dt * (target > zoom ? 5 : 8)));
  }

  function render(time) {
    if (!lane) return;
    g.setTransform(canvas.width / W, 0, 0, canvas.width / W, 0, 0);
    const readying = stage === 'count' || stage === 'aim' || stage === 'meter';
    drawScene(g, {
      lane, zoom, time,
      ready: readying ? { x: aim.x } : null,
      guide: stage === 'aim' || stage === 'meter' ? guide : null,
      meter: stage === 'meter' ? meterPower() : null,
    });
    overlay.textContent = stage === 'count' && countdown > 0 ? String(Math.ceil(countdown / 1000)) : '';
  }

  function renderCard(i) {
    const list = rolls[i];
    const card = scoreCard(list);
    const next = nextRoll(list);
    const active = !finished && stage !== 'over' && (alternate ? turn === i : i === 0) && !!next;
    cards[i].className = `bowl-card ${active ? 'active' : ''}`;
    cards[i].replaceChildren(
      h('div', { class: 'bowl-head' }, h('strong', {}, names[i]), h('span', {}, `${card.total} 分`)),
      h('div', { class: 'bowl-frames' }, card.frames.map((fr, f) => h('div', {
        class: `bowl-frame ${f === 9 ? 'last' : ''} ${active && next.frame === f + 1 ? 'now' : ''}`,
        role: 'group',
        'aria-label': `第 ${f + 1} 格：${fr.marks.filter(Boolean).join(' ') || '尚未開始'}${fr.score === null ? '' : `，累計 ${fr.score} 分`}`,
      },
      h('div', { class: 'bowl-marks' }, fr.marks.map((m) => h('span', {}, m))),
      h('div', { class: 'bowl-score', 'data-n': String(f + 1) }, fr.score === null ? '' : String(fr.score))))),
    );
  }

  function refresh() {
    for (let i = 0; i < slots; i++) renderCard(i);
    const who = thrower();
    const next = nextRoll(rolls[who]);
    const label = alternate ? `${names[who]}：` : '';
    if (stage === 'over') status.textContent = mode === 'online' && !finished ? '你打完十格了，等待對手完成…' : '';
    else if (next) status.textContent = `${label}第 ${next.frame} 格第 ${next.ball} 球・場上 ${next.standing} 瓶${stage === 'meter' ? '・再按一次放開！' : ''}`;
    throwBtn.firstChild.textContent = stage === 'meter' ? '放開！' : '投球';
    throwBtn.classList.toggle('charging', stage === 'meter');
    const idle = stage === 'aim' || stage === 'meter';
    const mine = !aiTurn();
    [posCtl, aimCtl, hookCtl].forEach((c) => { c.input.disabled = !mine || !(stage === 'aim' || stage === 'meter' || stage === 'count'); });
    throwBtn.disabled = !idle || !mine;
  }

  function finish(winner) {
    if (finished) return;
    finished = true;
    stage = 'over';
    cancelAnimationFrame(frame);
    pauseModal?.close('end');
    const durationMs = Math.max(0, Date.now() - startedAt);
    const totals = [0, 1].map((i) => totalOf(rolls[i]));
    let outcome = 'done';
    let title = `${totals[0]} 分`;
    if (alternate) {
      const result = totals[0] === totals[1] ? 'draw' : totals[0] > totals[1] ? 0 : 1;
      if (mode === 'ai') {
        outcome = result === 'draw' ? 'draw' : result === 0 ? 'win' : 'loss';
        title = outcome === 'draw' ? '和局' : outcome === 'win' ? '你獲勝了！' : 'AI 獲勝';
      } else title = result === 'draw' ? '和局' : `${names[result]}獲勝`;
    } else if (mode === 'online') {
      outcome = winner === 'draw' ? 'draw' : winner === online.seat ? 'win' : 'loss';
      title = outcome === 'draw' ? '和局' : outcome === 'win' ? '你獲勝了！' : '你落敗了';
    } else if (totals[0] >= 200) title = `${totals[0]} 分，高手！`;
    const strikes = strikesOf(rolls[0]);
    const spares = sparesOf(rolls[0]);
    const saved = recordResult({
      id: matchId, game: 'bowling', mode, difficulty: mode === 'ai' ? ctx.difficulty : level, outcome, durationMs,
      score: totals[0], strikes, spares, opponent: mode === 'online' ? names[1] : undefined,
    });
    play(outcome === 'loss' ? 'lose' : 'win');
    lastResult = {
      game: 'bowling', title, tone: outcome, saved,
      rows: alternate
        ? [[names[0], `${totals[0]} 分（全倒 ${strikesOf(rolls[0])}、補中 ${sparesOf(rolls[0])}）`], [names[1], `${totals[1]} 分（全倒 ${strikesOf(rolls[1])}、補中 ${sparesOf(rolls[1])}）`], ...(mode === 'ai' ? [['AI 難度', LANE_NAMES[ctx.difficulty] || '普通']] : []), ['球道', LANE_NAMES[level]]]
        : [
          ['總分', `${totals[0]} 分`],
          ...(mode === 'online' ? [['對手', `${totals[1]} 分`]] : []),
          ['全倒', `${strikes} 次`], ['補中', `${spares} 次`], ['球道', LANE_NAMES[level]], ['時間', formatDuration(durationMs)],
        ],
      note: '全倒下兩球、補中下一球的瓶數會加到該格；第 10 格全倒或補中可多打球。',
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

  // ───── 輸入 ─────
  scope.on(throwBtn, 'pointerdown', (e) => { e.preventDefault(); onThrow(); });
  scope.on(throwBtn, 'click', (e) => { if (e.detail === 0) onThrow(); });

  const nudge = (ctl, delta, min, max) => setSlider(ctl, Math.min(max, Math.max(min, Number(ctl.input.value) + delta)));
  scope.on(window, 'keydown', (e) => {
    const field = e.target.closest?.('textarea, input:not([type=range])');
    if (field || modalOpen()) return;
    const onRange = e.target.type === 'range';
    if (e.code === 'Escape' || e.code === 'KeyP') {
      e.preventDefault();
      togglePause();
    } else if (e.code === 'Space' || (e.code === 'Enter' && !e.target.closest?.('button'))) {
      e.preventDefault();
      if (!e.repeat) onThrow();
    } else if ((stage === 'aim' || stage === 'meter') && !aiTurn()) {
      if (!onRange && e.code === 'ArrowLeft') nudge(posCtl, -4, -100, 100);
      else if (!onRange && e.code === 'ArrowRight') nudge(posCtl, 4, -100, 100);
      else if (e.code === 'KeyA') nudge(aimCtl, -4, -100, 100);
      else if (e.code === 'KeyD') nudge(aimCtl, 4, -100, 100);
      else if (e.code === 'KeyQ') nudge(hookCtl, -1, -2, 2);
      else if (e.code === 'KeyE') nudge(hookCtl, 1, -2, 2);
      else return;
      if (!onRange) e.preventDefault();
    }
  });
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
    scope.add(online.client.on('bowling', ({ payload }) => {
      if (Array.isArray(payload?.rolls) && scoreCard(payload.rolls)) {
        rolls[1] = payload.rolls;
        refresh();
      }
    }));
    scope.add(online.client.on('result', (msg) => finish(msg.winnerSeat)));
    scope.add(online.client.on('room', (room) => {
      if (room.offer?.kind === 'rematch' && room.offer.from !== online.seat) toast('對手想再戰一局');
    }));
    if (online.client.lastStart) onStart(online.client.lastStart);
  } else begin();

  return {
    title: '保齡球',
    destroy() {
      finished = true;
      cancelAnimationFrame(frame);
      pauseModal?.close('navigate');
      closeResult();
      scope.dispose();
    },
  };
}
