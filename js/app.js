/** 進入點：hash 路由、頂部列、底部導覽與邀請連結 */
import { h } from './components/dom.js';
import { closeAllModals, modal, button, iconButton, toast, emptyState } from './components/ui.js';
import { icon, avatar } from './components/icons.js';
import { store } from './core/storage.js';
import { initTheme } from './core/theme.js';
import { initAudio, play } from './core/audio.js';
import { getGame, RULES_TEXT } from './core/registry.js';
import { isRoomCode, normalizeRoomCode } from '../shared/protocol.js';
import { homePage } from './pages/home.js';
import { modesPage } from './pages/modes.js';
import { playPage } from './pages/play.js';
import { roomPage } from './pages/room.js';
import { friendsPage, statsPage, settingsPage } from './pages/user.js';
import { initPwa } from './core/pwa.js';

const view = document.getElementById('view');
const header = document.getElementById('topbar');
const nav = document.getElementById('bottom-nav');

const NAV = [
  ['#/', 'home', '首頁'],
  ['#/games', 'grid', '遊戲'],
  ['#/friends', 'users', '好友'],
  ['#/stats', 'chart', '戰績'],
  ['#/settings', 'settings', '設定'],
];

let cleanup = null;

export function showRules(game) {
  modal({
    title: `${getGame(game).name}規則`,
    body: h('div', { class: 'rules' }, RULES_TEXT[game].map(([title, items]) =>
      h('section', {}, h('h3', {}, title), items.map((t) => h('p', {}, t))))),
    actions: [{ label: '了解', variant: 'primary' }],
  });
}

export function navigate(hash) {
  if (location.hash === hash) render();
  else location.hash = hash;
}

function soundButton() {
  const on = store.data.settings.sfx;
  const el = iconButton(on ? 'volume' : 'mute', on ? '關閉音效' : '開啟音效', () => {
    store.update((d) => { d.settings.sfx = !d.settings.sfx; });
    el.replaceWith(soundButton());
    toast(store.data.settings.sfx ? '音效已開啟' : '音效已關閉', { duration: 1200 });
  }, { 'aria-pressed': String(!on) });
  return el;
}

/** 頂部列：大廳顯示品牌；其他頁面顯示返回與標題 */
export function setHeader({ title, back, help, playing = false, onBack } = {}) {
  document.body.toggleAttribute('data-playing', playing);
  const profile = store.data.profile;
  header.replaceChildren(
    title
      ? h('div', { class: 'topbar-left' },
        iconButton('back', '返回', onBack || (() => navigate(back || '#/'))),
        h('h1', { class: 'topbar-title' }, title))
      : h('a', { class: 'brand', href: '#/' },
        h('img', { src: 'assets/icons/icon.svg', alt: '', width: 36, height: 36 }),
        h('span', {}, h('strong', {}, '經典遊戲競技場'), h('small', {}, 'Game Arena 2.0'))),
    h('div', { class: 'topbar-right' },
      !title && h('a', { class: 'player-chip', href: '#/settings', 'aria-label': `玩家 ${profile.name}，編輯個人資料` },
        avatar(profile.avatar), h('span', {}, profile.name)),
      help && iconButton('help', '遊戲規則', () => showRules(help)),
      soundButton(),
      h('a', { class: 'btn btn-icon topbar-settings', href: '#/settings', 'aria-label': '設定' }, icon('settings'))),
  );
}

function setNav(active) {
  nav.replaceChildren(...NAV.map(([href, iconName, label]) =>
    h('a', { href, class: href === active ? 'active' : '', 'aria-current': href === active ? 'page' : undefined },
      icon(iconName), h('span', {}, label))));
}

function parse() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, query = ''] = raw.split('?');
  return { parts: path.split('/').filter(Boolean), params: new URLSearchParams(query) };
}

const ROUTES = {
  '': () => ({ page: homePage, nav: '#/' }),
  games: () => ({ page: homePage, nav: '#/games', args: { section: 'games' } }),
  g: (id) => getGame(id) && { page: modesPage, args: { id } },
  play: (id) => getGame(id) && { page: playPage, args: { id } },
  room: (code) => code && { page: roomPage, args: { code: code === 'new' ? 'new' : normalizeRoomCode(code) } },
  friends: () => ({ page: friendsPage, nav: '#/friends' }),
  stats: () => ({ page: statsPage, nav: '#/stats' }),
  settings: () => ({ page: settingsPage, nav: '#/settings' }),
};

function render() {
  closeAllModals();
  cleanup?.();
  cleanup = null;
  const { parts, params } = parse();
  const route = ROUTES[parts[0] || '']?.(parts[1]);
  view.replaceChildren();
  view.className = '';
  setNav(route?.nav);
  if (!route) {
    setHeader({ title: '找不到頁面' });
    view.append(emptyState('這個頁面不存在', '連結可能已失效', button('回到大廳', { variant: 'primary', onClick: () => navigate('#/') })));
    return;
  }
  try {
    cleanup = route.page(view, { ...route.args, params });
  } catch (error) {
    console.error(error);
    view.replaceChildren(emptyState('畫面載入失敗', '請重新整理頁面再試一次', button('重新整理', { variant: 'primary', onClick: () => location.reload() })));
  }
  if (route.args?.section !== 'games') window.scrollTo(0, 0);
}

/** 邀請網址 ?game=tetris&room=ABC123 → #/room/ABC123?game=tetris */
function readInvite() {
  const params = new URLSearchParams(location.search);
  if (!params.has('room') && !params.has('game')) return;
  const code = normalizeRoomCode(params.get('room'));
  const game = getGame(params.get('game'));
  const valid = isRoomCode(code) && (!params.has('game') || game?.modes.includes('online'));
  const hash = !params.has('room') && game ? `#/g/${game.id}`
    : valid ? `#/room/${code}${game ? `?game=${game.id}` : ''}` : '#/';
  history.replaceState(null, '', `${location.pathname}${hash}`);
  if (params.has('room') && !valid) toast('邀請連結無效，請向好友重新索取', { duration: 5000 });
}

initTheme();
initAudio();
readInvite();
addEventListener('hashchange', render);
document.addEventListener('click', (e) => {
  if (e.target.closest('.btn, .segmented button')) play('click');
});
render();
initPwa();
