/** 好友、戰績與設定頁面 */
import { h, createScope } from '../components/dom.js';
import { button, segmented, field, toggle, slider, toast, confirmDialog, emptyState } from '../components/ui.js';
import { avatar, cover, icon } from '../components/icons.js';
import { GAMES, getGame } from '../core/registry.js';
import { store, randomName } from '../core/storage.js';
import { THEMES } from '../core/theme.js';
import { play, vibrate } from '../core/audio.js';
import { canInstall, promptInstall, isStandalone, isIos } from '../core/pwa.js';
import {
  ACHIEVEMENTS, MODE_NAMES, DIFF_NAMES, OUTCOME_NAMES,
  summarize, taipeiDate, dailyChallenges, formatDuration, formatTime, formatBest,
} from '../core/stats.js';
import { sanitizeName, isRoomCode, normalizeRoomCode, AVATAR_COUNT } from '../../shared/protocol.js';
import { setHeader, navigate } from '../app.js';

export function friendsPage(view) {
  setHeader({ title: '好友連線' });
  const input = h('input', { type: 'text', maxlength: '6', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', placeholder: '例如 ABC234', 'aria-label': '房間代碼' });
  const join = () => {
    const code = normalizeRoomCode(input.value);
    if (!isRoomCode(code)) return toast('房間代碼為 6 個英數字，請再確認');
    if (!navigator.onLine) return toast('目前離線，無法加入房間');
    return navigate(`#/room/${code}`);
  };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') join(); });
  view.className = 'page-friends';
  view.append(
    h('section', { class: 'panel' },
      h('h2', {}, '加入好友房間'),
      h('p', { class: 'muted' }, '輸入好友給你的 6 碼房間代碼，或直接開啟邀請連結。'),
      h('div', { class: 'join-row' }, input, button('加入', { variant: 'primary', onClick: join }))),
    h('section', { class: 'panel' },
      h('h2', {}, '建立房間邀請好友'),
      h('div', { class: 'pick-grid' }, GAMES.filter((g) => g.modes.includes('online')).map((g) =>
        h('a', { class: 'pick', href: `#/g/${g.id}` }, cover(g.id), h('span', {}, g.name))))));
}

const bestLabel = (key) => {
  const [game, variant] = key.split(':');
  const [shape, speed] = (variant || '').split('-');
  const name = speed
    ? `${{ classic: '經典', wrap: '穿牆', maze: '障礙' }[shape]}・${DIFF_NAMES[speed]}速度`
    : { marathon: '經典馬拉松', sprint: '40 行競速', timed: '兩分鐘限時' }[variant] || DIFF_NAMES[variant];
  return `${getGame(game)?.name}・${name}`;
};

export function statsPage(view) {
  setHeader({ title: '戰績中心' });
  const { records, best, achievements } = store.data;
  let mode = 'all';
  let game = 'all';
  const body = h('div', {});

  const tile = (label, value) => h('div', { class: 'stat-tile' }, h('span', {}, label), h('strong', {}, value));

  function renderStats() {
    const list = records.filter((r) => (mode === 'all' || r.mode === mode) && (game === 'all' || r.game === game));
    const sum = summarize(list);
    const ranking = game !== 'all'
      ? list.filter((r) => (game === 'minesweeper' ? r.mode === 'solo' && r.outcome === 'win' : r.score > 0))
        .sort((a, b) => (game === 'minesweeper' ? a.durationMs - b.durationMs : b.score - a.score)).slice(0, 5)
      : [];
    body.replaceChildren(
      h('div', { class: 'stat-grid' },
        tile('總場次', sum.total),
        tile('勝／負／和', `${sum.win}／${sum.loss}／${sum.draw}`),
        tile('勝率', sum.winRate === null ? '—' : `${Math.round(sum.winRate * 100)}%`),
        tile('總遊戲時間', formatDuration(sum.durationMs)),
        tile('最常玩', sum.favorite ? getGame(sum.favorite)?.name : '—')),
      h('p', { class: 'muted' }, '勝率＝勝 ÷（勝＋負＋和），只計算對戰 AI 與好友連線。'),
      ...(ranking.length && ['tetris', 'snake', 'claw', 'bowling', 'breakout', 'othello', 'minesweeper'].includes(game) ? [
        h('h3', {}, '本機排行'),
        h('ol', { class: 'ranking' }, ranking.map((r) => h('li', {},
          h('span', {}, game === 'minesweeper' ? `${DIFF_NAMES[r.difficulty]}・${formatTime(r.durationMs)}` : `${r.score.toLocaleString('zh-TW')} ${game === 'othello' ? '子' : '分'}`),
          h('small', {}, taipeiDate(r.ts))))),
      ] : []),
      h('h3', {}, '最近紀錄'),
      list.length ? h('ul', { class: 'record-list' }, list.slice(0, 20).map((r) => h('li', { class: `tone-${r.outcome}` },
        h('div', {}, h('strong', {}, getGame(r.game)?.name || r.game),
          h('small', {}, [MODE_NAMES[r.mode], r.difficulty && DIFF_NAMES[r.difficulty], r.opponent].filter(Boolean).join('・'))),
        h('div', {}, h('strong', {}, OUTCOME_NAMES[r.outcome] || ''),
          h('small', {}, `${taipeiDate(r.ts)}・${formatDuration(r.durationMs)}`)))))
        : emptyState('還沒有紀錄', '玩完一局就會出現在這裡', button('去玩一場', { variant: 'primary', onClick: () => navigate('#/games') })),
    );
  }

  const today = taipeiDate();
  const done = new Set(store.data.daily[today] || []);
  view.className = 'page-stats';
  view.append(
    h('p', { class: 'notice' }, '紀錄只儲存在這台裝置，清除瀏覽器資料會一併刪除；內容可被修改，不代表經伺服器驗證的成績。'),
    h('section', { class: 'panel' },
      h('h2', {}, `每日挑戰・${today}`),
      h('ul', { class: 'daily-list' }, dailyChallenges(today).map((c) => h('li', { class: done.has(c.id) ? 'done' : '' },
        h('span', {}, h('strong', {}, getGame(c.game).name), h('small', {}, c.text)),
        done.has(c.id) ? h('em', { class: 'tag' }, '已完成')
          : h('a', { class: 'btn btn-secondary', href: c.game === 'minesweeper' ? '#/play/minesweeper?mode=solo&difficulty=daily' : `#/g/${c.game}` }, '前往'))))),
    Object.keys(best).length > 0 && h('section', { class: 'panel' },
      h('h2', {}, '個人最佳'),
      h('dl', { class: 'result-rows' }, Object.entries(best).map(([key, value]) =>
        h('div', {}, h('dt', {}, bestLabel(key)), h('dd', {}, formatBest(value)))))),
    h('section', { class: 'panel' },
      h('h2', {}, '戰績'),
      segmented('模式篩選', [['all', '全部'], ...Object.entries(MODE_NAMES)], mode, (v) => { mode = v; renderStats(); }),
      segmented('遊戲篩選', [['all', '全部遊戲'], ...GAMES.map((g) => [g.id, g.name])], game, (v) => { game = v; renderStats(); }),
      body),
    h('section', { class: 'panel' },
      h('h2', {}, `成就 ${Object.keys(achievements).length}/${ACHIEVEMENTS.length}`),
      h('ul', { class: 'achievements' }, ACHIEVEMENTS.map((a) => {
        const [value, target] = a.progress(records);
        const at = achievements[a.id];
        return h('li', { class: at ? 'unlocked' : '' },
          icon(at ? 'trophy' : 'star'),
          h('div', {}, h('strong', {}, a.name), h('small', {}, a.desc),
            at ? h('small', {}, `${taipeiDate(at)} 解鎖`)
              : h('progress', { max: String(target), value: String(Math.min(value, target)), 'aria-label': `${a.name}進度` })),
          h('span', {}, `${at ? target : Math.min(value, target).toLocaleString('zh-TW')}/${target.toLocaleString('zh-TW')}`));
      }))),
  );
  view.querySelectorAll('.segmented').forEach((el) => el.classList.add('scrollable'));
  renderStats();
}

export function settingsPage(view) {
  setHeader({ title: '設定' });
  const scope = createScope();
  const s = () => store.data.settings;
  const set = (key, value) => store.update((d) => { d.settings[key] = value; });
  const percent = (v) => `${Math.round(v * 100)}%`;
  const ms = (v) => `${v} ms`;

  const panel = (title, ...children) => h('section', { class: 'panel' }, h('h2', {}, title), children);
  const flag = (label, key) => toggle(label, s()[key], (v) => set(key, v));

  const avatarRow = h('div', { class: 'avatar-row', role: 'radiogroup', 'aria-label': '頭像' });
  const renderAvatars = () => avatarRow.replaceChildren(...Array.from({ length: AVATAR_COUNT }, (_, i) => h('button', {
    type: 'button', role: 'radio', 'aria-checked': String(store.data.profile.avatar === i), 'aria-label': `頭像 ${i + 1}`,
    class: store.data.profile.avatar === i ? 'active' : '',
    onClick: () => { store.update((d) => { d.profile.avatar = i; }); renderAvatars(); },
  }, avatar(i))));
  renderAvatars();

  const name = h('input', { type: 'text', maxlength: '12', value: store.data.profile.name, 'aria-label': '暱稱' });
  name.addEventListener('change', () => {
    name.value = sanitizeName(name.value, randomName());
    store.update((d) => { d.profile.name = name.value; });
    toast('暱稱已更新');
  });

  const install = canInstall()
    ? button('安裝到這台裝置', { variant: 'primary', onClick: async () => { if (await promptInstall()) toast('已開始安裝'); } })
    : h('p', { class: 'muted' }, isStandalone() ? '目前已用應用程式模式執行。'
      : isIos() ? '在 Safari 點「分享」按鈕，再選「加入主畫面」即可安裝。'
        : '可從瀏覽器選單選「安裝應用程式」或「加到主畫面」。');

  view.className = 'page-settings';
  view.append(
    panel('個人資料',
      field('暱稱', h('div', { class: 'join-row' }, name, button('隨機', {
        onClick: () => {
          name.value = randomName();
          store.update((d) => { d.profile.name = name.value; });
        },
      }))),
      field('頭像', avatarRow)),
    panel('聲音與震動',
      flag('音效', 'sfx'),
      slider('音效音量', { min: 0, max: 1, step: 0.05, value: s().sfxVolume, format: percent }, (v) => { set('sfxVolume', v); play('place'); }),
      flag('背景音樂', 'music'),
      slider('音樂音量', { min: 0, max: 1, step: 0.05, value: s().musicVolume, format: percent }, (v) => set('musicVolume', v)),
      button('全部靜音', { iconName: 'mute', onClick: () => { store.update((d) => { d.settings.sfx = false; d.settings.music = false; }); navigate('#/settings'); } }),
      toggle('震動回饋', s().vibrate, (v) => { set('vibrate', v); vibrate(30); })),
    panel('外觀與無障礙',
      field('主題', segmented('主題', Object.entries(THEMES), s().theme, (v) => set('theme', v))),
      field('文字大小', segmented('文字大小', [['normal', '標準'], ['large', '大'], ['xlarge', '特大']], s().textSize, (v) => set('textSize', v))),
      flag('高對比', 'contrast'),
      flag('減少動畫', 'reduceMotion')),
    panel('俄羅斯方塊操作',
      field('手機操作方式', segmented('手機操作方式', [['buttons', '虛擬按鍵'], ['gesture', '手勢']], s().touchMode, (v) => set('touchMode', v))),
      slider('長按起始延遲（DAS）', { min: 60, max: 300, step: 10, value: s().das, format: ms }, (v) => set('das', v)),
      slider('連續移動間隔（ARR）', { min: 0, max: 120, step: 5, value: s().arr, format: ms }, (v) => set('arr', v)),
      slider('軟降間隔', { min: 10, max: 100, step: 5, value: s().softDrop, format: ms }, (v) => set('softDrop', v)),
      slider('手勢靈敏度（滑動距離）', { min: 16, max: 48, step: 2, value: s().swipeStep, format: (v) => `${v} px` }, (v) => set('swipeStep', v))),
    panel('棋類操作',
      flag('手機五子棋落子前先確認', 'confirmPlacement')),
    panel('安裝與離線', install, h('p', { class: 'muted' }, '載入過一次後，單人、AI 與同機模式可離線遊玩；好友連線需要網路。')),
    panel('進階',
      h('details', {}, h('summary', {}, '自訂連線伺服器'),
        h('input', {
          type: 'url', placeholder: '留空使用預設（例如 ws://192.168.1.10:3001）', value: s().serverUrl, 'aria-label': '伺服器位址',
          onChange: (e) => {
            const value = e.target.value.trim();
            if (value && !/^wss?:\/\/[^\s]+$/.test(value)) return toast('位址需以 ws:// 或 wss:// 開頭');
            set('serverUrl', value);
            return toast('已更新');
          },
        })),
      button('清除本機資料', {
        variant: 'ghost',
        onClick: async () => {
          if (!await confirmDialog('清除本機資料', '暱稱、收藏、戰績、成就與設定都會刪除，無法復原。確定嗎？', '清除')) return;
          store.reset();
          toast('已清除');
          navigate('#/settings');
        },
      })),
  );
  view.querySelectorAll('.segmented').forEach((el) => el.classList.add('scrollable'));
  return () => scope.dispose();
}
