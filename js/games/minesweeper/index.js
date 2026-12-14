/** 踩地雷畫面：滑鼠、觸控（長按插旗）、鍵盤與縮放 */
import { h, createScope } from '../../components/dom.js';
import { button, iconButton } from '../../components/ui.js';
import { icon } from '../../components/icons.js';
import { play, vibrate } from '../../core/audio.js';
import { randomId } from '../../core/storage.js';
import { recordResult } from '../../core/results.js';
import { showResult, closeResult } from '../../components/result.js';
import { DIFF_NAMES, formatTime, taipeiDate, dateSeed } from '../../core/stats.js';
import { PRESETS, LAYOUT_VERSION, createGame, sanitizeCustom, reveal, chord, toggleFlag } from './engine.js';

const SIZES = [24, 30, 36, 44, 52];
const LONG_PRESS = 380;

export function mount(container, ctx) {
  const difficulty = ctx.difficulty || 'easy';
  const scope = createScope();
  const coarse = matchMedia('(pointer: coarse)').matches;
  const date = taipeiDate();
  let preset = difficulty === 'custom' ? sanitizeCustom(ctx.options) : PRESETS[difficulty] || PRESETS.easy;
  // 直向手機上高級盤面轉置為 30 列 × 16 欄，減少左右捲動
  if (difficulty === 'hard' && innerWidth < 640 && innerHeight > innerWidth) {
    preset = { rows: preset.cols, cols: preset.rows, mines: preset.mines };
  }

  let game;
  let cells = [];
  let focusAt = 0;
  let startedAt = 0;
  let elapsed = 0;
  let flagMode = false;
  let size = 0;
  let matchId = '';
  let lastResult = null;
  let pointerType = 'mouse';
  let press = null;

  const minesEl = h('strong', {}, '0');
  const timeEl = h('strong', {}, '0:00.0');
  const statusEl = h('p', { class: 'status-line', role: 'status', 'aria-live': 'polite' });
  const grid = h('div', { class: 'mine-grid', role: 'grid', 'aria-label': '踩地雷盤面' });
  const scroller = h('div', { class: 'mine-scroller' }, grid);
  const flagBtn = button('插旗模式', { iconName: 'flag', onClick: () => setFlagMode(!flagMode), 'aria-pressed': 'false' });
  const resultBtn = button('顯示結果', { iconName: 'trophy', onClick: () => lastResult && showResult(lastResult) });

  container.replaceChildren(h('div', { class: 'mines' },
    h('div', { class: 'mine-hud' },
      h('div', { class: 'mine-stat' }, h('span', {}, '剩餘地雷'), minesEl),
      h('div', { class: 'mine-stat' }, h('span', {}, '時間'), timeEl)),
    statusEl,
    scroller,
    h('div', { class: 'action-bar' },
      flagBtn,
      button('重新開始', { iconName: 'restart', onClick: () => start() }),
      iconButton('zoomOut', '縮小盤面', () => zoom(-1)),
      iconButton('zoomIn', '放大盤面', () => zoom(1)),
      resultBtn),
    h('p', { class: 'muted keyboard-hint' }, coarse
      ? '點一下翻開、長按插旗；點已翻開的數字可快速展開。'
      : '左鍵翻開、右鍵插旗、點數字快速展開。鍵盤：方向鍵移動、Enter 翻開、F 插旗。'),
  ));

  function setFlagMode(on) {
    flagMode = on;
    flagBtn.classList.toggle('active', on);
    flagBtn.setAttribute('aria-pressed', String(on));
  }

  function applySize() {
    grid.style.setProperty('--cell', `${size}px`);
  }

  function zoom(dir) {
    const next = dir > 0 ? SIZES.find((s) => s > size) : [...SIZES].reverse().find((s) => s < size);
    if (next) {
      size = next;
      applySize();
    }
  }

  function start() {
    closeResult();
    const seed = difficulty === 'daily' ? dateSeed(date, LAYOUT_VERSION) : undefined;
    game = createGame({ ...preset, seed });
    matchId = randomId();
    startedAt = 0;
    elapsed = 0;
    lastResult = null;
    focusAt = 0;
    resultBtn.hidden = true;
    grid.style.setProperty('--cols', game.cols);
    cells = game.cells.map((_, i) => h('button', { type: 'button', class: 'mine-cell', tabindex: i === 0 ? '0' : '-1', dataset: { i: String(i) } }));
    grid.replaceChildren(...Array.from({ length: game.rows }, (_, r) =>
      h('div', { class: 'mine-row', role: 'row' }, cells.slice(r * game.cols, (r + 1) * game.cols))));
    cells.forEach((_, i) => paint(i));
    statusEl.textContent = difficulty === 'daily' ? `每日盤面 ${date}，中央起點已翻開` : '翻開任一格開始（第一步必定安全）';
    timeEl.textContent = formatTime(0);
    updateMines();
    if (difficulty === 'daily') {
      act(Math.floor(game.rows / 2) * game.cols + Math.floor(game.cols / 2), 'reveal', true);
    }
  }

  function paint(i) {
    const cell = game.cells[i];
    const el = cells[i];
    const lost = game.status === 'lost';
    let cls = 'mine-cell';
    let label = '未翻開';
    let content = null;
    if (cell.open) {
      cls += ' open';
      if (cell.mine) {
        cls += ' mine';
        content = icon('mine');
        label = '地雷';
      } else {
        if (cell.n) content = String(cell.n);
        cls += ` n${cell.n}`;
        label = cell.n ? `周圍 ${cell.n} 顆地雷` : '空白';
      }
      if (i === game.exploded) cls += ' exploded';
    } else if (cell.flag) {
      cls += lost && !cell.mine ? ' flag wrong' : ' flag';
      content = icon('flag');
      label = lost && !cell.mine ? '插錯旗' : '已插旗';
    } else if (lost && cell.mine) {
      cls += ' mine';
      content = icon('mine');
      label = '地雷';
    }
    el.className = cls;
    el.replaceChildren(...(content === null ? [] : [content]));
    el.setAttribute('aria-label', `第 ${Math.floor(i / game.cols) + 1} 列第 ${(i % game.cols) + 1} 欄，${label}`);
  }

  function updateMines() {
    minesEl.textContent = String(game.mines - game.flags);
  }

  function act(i, type, silent) {
    if (!game || game.status === 'won' || game.status === 'lost') return;
    let changed;
    if (type === 'flag') {
      changed = toggleFlag(game, i);
      if (changed.length) play('move');
    } else if (game.cells[i].open) changed = chord(game, i);
    else changed = reveal(game, i);
    if (!changed.length) return;
    if (!startedAt && game.status !== 'ready') startedAt = performance.now();
    changed.forEach(paint);
    updateMines();
    if (type !== 'flag' && !silent) play('place');
    if (game.status === 'won' || game.status === 'lost') finish();
  }

  function finish() {
    const won = game.status === 'won';
    elapsed = Math.round(performance.now() - startedAt);
    timeEl.textContent = formatTime(elapsed);
    statusEl.textContent = won ? '成功排除所有地雷！' : '踩到地雷了';
    play(won ? 'win' : 'explode');
    vibrate(won ? [30, 40, 30] : 120);
    grid.classList.toggle('boom', !won);
    const saved = recordResult({
      id: matchId, game: 'minesweeper', mode: 'solo', difficulty, outcome: won ? 'win' : 'loss',
      durationMs: elapsed, moves: game.revealed, score: game.revealed,
    });
    lastResult = {
      game: 'minesweeper', title: won ? '通關成功！' : '挑戰失敗', tone: won ? 'win' : 'loss', saved,
      rows: [
        ['難度', `${DIFF_NAMES[difficulty]}（${game.cols}×${game.rows}・${game.mines} 雷）`],
        ['時間', formatTime(elapsed)],
        ['已翻開', `${game.revealed} / ${game.cells.length - game.mines} 格`],
        difficulty === 'daily' && ['日期', date],
      ].filter(Boolean),
      actions: [
        { label: '再玩一次', variant: 'primary', onClick: () => start() },
        { label: '返回大廳', onClick: ctx.exit },
      ],
    };
    resultBtn.hidden = false;
    // 稍等一下讓玩家看到盤面
    scope.timeout(() => lastResult && showResult(lastResult), 600);
  }

  const indexOf = (e) => {
    const el = e.target.closest('.mine-cell');
    return el ? Number(el.dataset.i) : null;
  };
  const cancelPress = () => {
    if (press) clearTimeout(press.timer);
  };
  scope.add(cancelPress);

  scope.on(grid, 'pointerdown', (e) => {
    pointerType = e.pointerType;
    cancelPress();
    const i = indexOf(e);
    press = i === null ? null : { i, x: e.clientX, y: e.clientY, long: false, timer: 0 };
    if (press && pointerType !== 'mouse') {
      press.timer = setTimeout(() => {
        if (!game.cells[i].open) {
          press.long = true;
          act(i, 'flag');
          vibrate(35);
        }
      }, LONG_PRESS);
    }
  });
  scope.on(grid, 'pointermove', (e) => {
    if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) cancelPress();
  });
  scope.on(grid, 'pointerup', cancelPress);
  scope.on(grid, 'pointercancel', cancelPress);
  scope.on(grid, 'click', (e) => {
    const i = indexOf(e);
    if (i === null) return;
    // 長按已插旗，忽略隨後的 click
    if (press?.long && press.i === i) {
      press = null;
      return;
    }
    act(i, flagMode && !game.cells[i].open ? 'flag' : 'reveal');
  });
  scope.on(grid, 'contextmenu', (e) => {
    e.preventDefault();
    const i = indexOf(e);
    if (i !== null && pointerType === 'mouse') act(i, 'flag');
  });
  scope.on(grid, 'keydown', (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -game.cols, ArrowDown: game.cols }[e.key];
    if (step) {
      e.preventDefault();
      const next = focusAt + step;
      const sameRow = Math.abs(step) !== 1 || Math.floor(next / game.cols) === Math.floor(focusAt / game.cols);
      if (next >= 0 && next < cells.length && sameRow) cells[next].focus();
    } else if (e.code === 'KeyF') {
      e.preventDefault();
      act(focusAt, 'flag');
    }
  });
  scope.on(grid, 'focusin', (e) => {
    const i = indexOf(e);
    if (i === null) return;
    cells[focusAt].tabIndex = -1;
    focusAt = i;
    cells[i].tabIndex = 0;
  });
  scope.interval(() => {
    if (game.status === 'playing') timeEl.textContent = formatTime(performance.now() - startedAt);
  }, 100);

  start();
  const min = coarse ? 36 : 24;
  const fit = Math.floor((scroller.clientWidth - 16) / game.cols);
  size = Math.min(coarse ? 44 : 36, Math.max(min, fit || min));
  applySize();

  return {
    title: '踩地雷',
    destroy() {
      closeResult();
      scope.dispose();
    },
  };
}
