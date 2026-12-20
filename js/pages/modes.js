/** 模式選擇：依遊戲實際支援的模式列出，單頁完成設定 */
import { h } from '../components/dom.js';
import { button, segmented, field, toggle, toast } from '../components/ui.js';
import { cover, icon } from '../components/icons.js';
import { getGame, modesFor } from '../core/registry.js';
import { DIFF_NAMES } from '../core/stats.js';
import { isRoomCode, normalizeRoomCode } from '../../shared/protocol.js';
import { setHeader, navigate, showRules } from '../app.js';

const memory = {};

const BOARD_GAMES = ['xiangqi', 'darkchess', 'gomoku', 'othello', 'go', 'minesweeper'];
const UNDO_GAMES = ['xiangqi', 'gomoku', 'othello', 'go'];
const RULE_HINTS = { free: '五子以上皆勝', standard: '恰好五子才勝', renju: '黑方禁長連、雙四、雙活三' };

export function modesPage(view, { id }) {
  const game = getGame(id);
  setHeader({ title: game.name, back: '#/', help: id });
  const opts = (memory[id] ??= {
    variant: 'marathon', difficulty: id === 'minesweeper' ? 'easy' : 'normal',
    rule: 'free', size: 9, aiSize: 9, turnSeconds: 0, allowUndo: true, snake: 'classic', speed: 'normal', aiBounce: false, localBounce: false, grip: 'normal', lane: 'normal', diff: 'normal', aiLevel: 'normal', mineSize: 12, rows: 12, cols: 12, mines: 20,
  });

  const query = (mode, extra = {}) => {
    const params = new URLSearchParams({ mode, ...extra });
    if (id === 'gomoku') params.set('rule', opts.rule);
    if (id === 'snake' && (mode === 'ai' || mode === 'local') && opts[`${mode}Bounce`]) params.set('bounce', '1');
    if (id === 'snake' && mode === 'online') params.set('speed', opts.speed);
    if (id === 'claw') params.set('grip', opts.grip);
    if (id === 'bowling') params.set('lane', opts.lane);
    if (id === 'breakout') params.set('diff', opts.diff);
    if (id === 'minesweeper' && mode !== 'solo') params.set('size', opts.mineSize);
    if (id === 'go') params.set('size', mode === 'ai' ? opts.aiSize : opts.size);
    if (BOARD_GAMES.includes(id)) params.set('turn', opts.turnSeconds);
    if (UNDO_GAMES.includes(id)) params.set('undo', opts.allowUndo ? '1' : '0');
    return params.toString();
  };

  const sizeField = (key, sizes) => field('棋盤', segmented('棋盤大小', sizes.map((n) => [n, `${n} 路`]), opts[key], (v) => { opts[key] = v; }));

  const boardOptions = (mode) => [
    id === 'gomoku' && ruleField(),
    id === 'minesweeper' && field('盤面', segmented('盤面大小', [[12, '12×12・31 雷'], [16, '16×16・51 雷']], opts.mineSize, (v) => { opts.mineSize = v; })),
    id === 'go' && (mode === 'ai' ? sizeField('aiSize', [9, 13]) : sizeField('size', [9, 13, 19])),
    BOARD_GAMES.includes(id) && field('每步限時', segmented('每步限時', [[0, '不限'], [30, '30 秒'], [60, '60 秒'], [120, '120 秒']], opts.turnSeconds, (v) => { opts.turnSeconds = v; })),
    UNDO_GAMES.includes(id) && toggle('允許悔棋', opts.allowUndo, (v) => { opts.allowUndo = v; }),
  ];

  function ruleField() {
    const hint = h('p', { class: 'muted' }, RULE_HINTS[opts.rule]);
    return h('div', {},
      field('勝負規則', segmented('勝負規則', [['free', '自由'], ['standard', '標準五連'], ['renju', '禁手']], opts.rule, (v) => {
        opts.rule = v;
        hint.textContent = RULE_HINTS[v];
      })),
      hint);
  }

  const card = (iconName, title, text, ...body) => h('section', { class: 'mode-card' },
    h('header', {}, icon(iconName), h('div', {}, h('h2', {}, title), h('p', { class: 'muted' }, text))),
    body);

  const start = (label, mode, extra) => button(label, {
    variant: 'primary', iconName: 'play', onClick: () => navigate(`#/play/${id}?${query(mode, extra?.())}`),
  });

  const speedField = () => field('速度', segmented('速度', [['easy', '慢'], ['normal', '中'], ['hard', '快']], opts.speed, (v) => { opts.speed = v; }));

  const gripField = () => field('夾力', segmented('夾力', [['easy', '強（容易）'], ['normal', '中'], ['hard', '弱（困難）']], opts.grip, (v) => { opts.grip = v; }));

  const laneField = () => field('球道', segmented('球道', [['easy', '簡單'], ['normal', '普通'], ['hard', '困難']], opts.lane, (v) => { opts.lane = v; }));

  const diffField = () => field('難度', segmented('難度', [['easy', '簡單'], ['normal', '普通'], ['hard', '困難']], opts.diff, (v) => { opts.diff = v; }));

  const bounceField = (key) => toggle('對撞不死（蛇頭相撞時雙方停住，轉向後繼續）', opts[key], (v) => { opts[key] = v; });

  function soloCard() {
    if (id === 'breakout') {
      return card('play', '單人闖關', '一關接一關，挑戰最高分',
        diffField(),
        start('開始挑戰', 'solo', () => ({ difficulty: opts.diff })));
    }
    if (id === 'bowling') {
      return card('play', '單人挑戰', '打滿十格，挑戰最高 300 分',
        laneField(),
        start('開始挑戰', 'solo', () => ({ difficulty: opts.lane })));
    }
    if (id === 'claw') {
      return card('play', '單人挑戰', '10 次機會，夾越多、越稀有分數越高',
        gripField(),
        start('開始挑戰', 'solo', () => ({ difficulty: opts.grip })));
    }
    if (id === 'snake') {
      return card('play', '單人挑戰', '吃得愈多愈快，挑戰自己的最佳紀錄',
        field('玩法', segmented('玩法', [['classic', '經典'], ['wrap', '穿牆'], ['maze', '障礙']], opts.snake, (v) => { opts.snake = v; })),
        speedField(),
        start('開始挑戰', 'solo', () => ({ variant: opts.snake, difficulty: opts.speed })));
    }
    if (id === 'tetris') {
      return card('play', '單人挑戰', '挑戰自己的最佳紀錄',
        field('玩法', segmented('玩法', [['marathon', '經典馬拉松'], ['sprint', '40 行競速'], ['timed', '兩分鐘限時']], opts.variant, (v) => { opts.variant = v; })),
        start('開始挑戰', 'solo', () => ({ variant: opts.variant })));
    }
    const custom = h('div', { class: 'custom-fields' }, [['rows', '高（列）', 5, 30], ['cols', '寬（欄）', 5, 30], ['mines', '地雷數', 1, 891]].map(([key, label, min, max]) =>
      h('label', {}, h('span', {}, label), h('input', {
        type: 'number', inputmode: 'numeric', min: String(min), max: String(max), value: String(opts[key]),
        onChange: (e) => { opts[key] = Number(e.target.value); },
      }))));
    const info = h('p', { class: 'muted' });
    const describe = () => {
      custom.hidden = opts.difficulty !== 'custom';
      info.textContent = {
        easy: '9×9，10 顆地雷', medium: '16×16，40 顆地雷', hard: '30×16，99 顆地雷',
        custom: '邊長 5–30 格；地雷數至多為格數減 9', daily: '16×16，40 顆地雷；每天（台灣時間）一組固定盤面',
      }[opts.difficulty];
    };
    describe();
    return card('play', '單人挑戰', '首擊安全，最快通關時間列入個人最佳',
      field('難度', segmented('難度', [['easy', '初級'], ['medium', '中級'], ['hard', '高級'], ['custom', '自訂'], ['daily', '每日挑戰']], opts.difficulty, (v) => { opts.difficulty = v; describe(); })),
      custom, info,
      start('開始掃雷', 'solo', () => ({
        difficulty: opts.difficulty,
        ...(opts.difficulty === 'custom' ? { rows: opts.rows, cols: opts.cols, mines: opts.mines } : {}),
      })));
  }

  function aiCard() {
    const levelKey = game.aiDifficulties ? 'aiLevel' : 'difficulty';
    return card('chart', '對戰 AI', id === 'snake' ? '同一盤面搶果實，難度越高 AI 越謹慎' : id === 'bowling' ? '輪流打十格，AI 會挑最好的投球，難度越高越穩' : '難度越高，AI 想得越深',
      id === 'minesweeper' && h('p', { class: 'muted' }, '搶地雷：輪流點格子，比誰先找到過半的地雷。'),
      field('難度', segmented('AI 難度', (game.aiDifficulties || game.difficulties).map((d) => [d, DIFF_NAMES[d]]), opts[levelKey], (v) => { opts[levelKey] = v; })),
      boardOptions('ai'),
      id === 'snake' && bounceField('aiBounce'),
      id === 'go' && h('p', { class: 'muted' }, 'AI 棋力約初學到入門，13 路較弱。'),
      id === 'bowling' && laneField(),
      start('挑戰 AI', 'ai', () => ({ difficulty: opts[levelKey] })));
  }

  function localCard() {
    return card('users', '同機雙人', { tetris: '一台裝置、兩人同場對攻', breakout: '各玩一份相同的關卡，掉球就換人', bowling: '同一個球道輪流打，每人一格換下一位', claw: '同一台機器輪流夾，各 5 次比分數', snake: '同一盤面、兩條蛇搶果實', minesweeper: '輪流點格子，搶先找出地雷' }[id] || '面對面輪流下棋',
      id === 'snake' && h('p', { class: 'muted' }, '玩家 1：方向鍵｜玩家 2：W A S D；手機各用一組方向鈕。'),
      id === 'tetris' && h('p', { class: 'muted' }, '玩家 1：方向鍵・Z/X・空白・C｜玩家 2：A D W S・Q・F・E'),
      boardOptions(),
      id === 'claw' && gripField(),
      id === 'bowling' && laneField(),
      id === 'breakout' && diffField(),
      id === 'snake' && bounceField('localBounce'),
      start('開始對戰', 'local'));
  }

  function onlineCard() {
    const input = h('input', { type: 'text', maxlength: '6', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', placeholder: '輸入 6 碼房間代碼', 'aria-label': '房間代碼' });
    const join = () => {
      const code = normalizeRoomCode(input.value);
      if (!isRoomCode(code)) return toast('房間代碼為 6 個英數字，請再確認');
      return navigate(`#/room/${code}?game=${id}`);
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') join(); });
    return card('share', '好友連線', id === 'minesweeper' ? '和好友輪流搶地雷' : '建立房間後把邀請連結傳給好友',
      boardOptions(),
      id === 'claw' && gripField(),
      id === 'claw' && h('p', { class: 'muted' }, '兩人拿到相同的娃娃佈置，各自夾 5 次，比分數。'),
      id === 'bowling' && laneField(),
      id === 'bowling' && h('p', { class: 'muted' }, '各自在自己的球道打完十格，比總分。'),
      id === 'breakout' && diffField(),
      id === 'breakout' && h('p', { class: 'muted' }, '兩人拿到相同的關卡，各自闖關；命用完或 4 分鐘到就結束，比分數。'),
      id === 'snake' && speedField(),
      button('建立房間', {
        variant: 'primary', iconName: 'users',
        onClick: () => {
          if (!navigator.onLine) return toast('目前離線，無法建立房間');
          return navigate(`#/room/new?${query('online', { game: id })}`);
        },
      }),
      h('div', { class: 'join-row' }, input, button('加入', { onClick: join })));
  }

  const CARDS = { solo: soloCard, ai: aiCard, local: localCard, online: onlineCard };
  view.className = 'page-modes';
  view.append(
    h('section', { class: 'mode-hero' }, cover(id), h('div', {}, h('p', {}, game.desc),
      button('遊戲規則', { variant: 'ghost', iconName: 'help', onClick: () => showRules(id) }))),
    h('div', { class: 'mode-grid' }, modesFor(game).map((mode) => CARDS[mode]())));
}
