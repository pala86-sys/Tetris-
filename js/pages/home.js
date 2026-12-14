/** 遊戲大廳 */
import { h, svg, createScope } from '../components/dom.js';
import { button, segmented, emptyState } from '../components/ui.js';
import { icon, cover } from '../components/icons.js';
import { GAMES, modesFor, getGame } from '../core/registry.js';
import { store } from '../core/storage.js';
import { DIFF_NAMES, MODE_NAMES, formatBest } from '../core/stats.js';
import { setHeader, navigate } from '../app.js';

const FILTERS = [['all', '全部'], ['solo', '單人挑戰'], ['ai', 'AI 對戰'], ['online', '好友連線'], ['local', '同機雙人'], ['fav', '我的收藏']];
let filter = 'all';

export function bestText(id) {
  const entries = Object.entries(store.data.best).filter(([key]) => key.startsWith(`${id}:`));
  if (!entries.length) return null;
  const order = ['marathon', 'timed', 'sprint', 'hard', 'medium', 'easy', 'expert', 'normal'];
  const [key, best] = entries.sort((a, b) => order.indexOf(a[0].split(':')[1]) - order.indexOf(b[0].split(':')[1]))[0];
  const variant = key.split(':')[1];
  const label = { marathon: '馬拉松', sprint: '40 行', timed: '限時' }[variant] || DIFF_NAMES[variant] || '';
  return `${label} ${formatBest(best)}`;
}

const decor = () => svg(`<svg viewBox="0 0 240 180" aria-hidden="true" class="hero-art">
<g class="float-a"><rect x="20" y="96" width="34" height="34" rx="7" fill="var(--accent)"/><rect x="56" y="96" width="34" height="34" rx="7" fill="var(--accent)"/><rect x="56" y="60" width="34" height="34" rx="7" fill="var(--accent)"/></g>
<g class="float-b"><circle cx="160" cy="54" r="30" fill="#0b0f14" stroke="var(--line)" stroke-width="2"/><circle cx="194" cy="104" r="30" fill="#f8fafc"/></g>
<g class="float-c"><circle cx="124" cy="136" r="26" fill="#f3dcae" stroke="#b91c1c" stroke-width="3"/><text x="124" y="145" text-anchor="middle" font-size="26" font-weight="700" fill="#b91c1c" font-family="serif">帥</text></g>
</svg>`);

function card(game) {
  const favorite = store.data.favorites.includes(game.id);
  const best = bestText(game.id);
  const fav = h('button', {
    type: 'button', class: `fav ${favorite ? 'on' : ''}`,
    'aria-pressed': String(favorite), 'aria-label': `收藏${game.name}`,
    onClick: () => {
      store.toggleFavorite(game.id);
    },
  }, icon('star'));
  return h('article', { class: `game-card game-${game.id}`, dataset: { game: game.id } },
    h('a', { class: 'game-cover', href: `#/g/${game.id}`, tabindex: '-1', 'aria-hidden': 'true' }, cover(game.id)),
    fav,
    h('div', { class: 'game-info' },
      h('h3', {}, game.name),
      h('p', { class: 'game-desc' }, game.desc),
      h('ul', { class: 'tags', 'aria-label': '支援模式' }, modesFor(game).map((m) => h('li', {}, MODE_NAMES[m]))),
      best && h('p', { class: 'game-best' }, icon('trophy'), best),
      h('a', { class: 'btn btn-primary', href: `#/g/${game.id}`, 'aria-label': `開始${game.name}` }, '開始')));
}

function recentList() {
  const recent = store.data.recent.filter((r) => getGame(r.game));
  if (!recent.length) return null;
  return h('section', { class: 'section' },
    h('h2', {}, '最近遊玩'),
    h('div', { class: 'recent-row' }, recent.slice(0, 4).map((r) => h('a', { class: 'recent-item', href: r.href || `#/g/${r.game}` },
      cover(r.game),
      h('span', {}, h('strong', {}, getGame(r.game).name),
        h('small', {}, [MODE_NAMES[r.mode], r.difficulty && DIFF_NAMES[r.difficulty]].filter(Boolean).join('・')))))));
}

export function homePage(view, { section }) {
  const scope = createScope();
  setHeader();
  const grid = h('div', { class: 'game-grid' });
  const renderGrid = () => {
    const list = GAMES.filter((g) => filter === 'all' || (filter === 'fav' ? store.data.favorites.includes(g.id) : modesFor(g).includes(filter)));
    grid.replaceChildren(...(list.length ? list.map(card)
      : [emptyState('還沒有收藏', '點遊戲卡右上角的星星即可加入收藏')]));
  };
  const gamesSection = h('section', { class: 'section', id: 'games' },
    h('h2', {}, '遊戲'),
    segmented('遊戲分類', FILTERS, filter, (value) => { filter = value; renderGrid(); }),
    grid);
  const toGames = () => gamesSection.scrollIntoView({ behavior: document.documentElement.dataset.motion ? 'auto' : 'smooth' });

  view.className = 'page-home';
  view.append(...[
    h('section', { class: 'hero' },
      h('div', {},
        h('h1', {}, '經典遊戲，好友開戰！'),
        h('p', {}, '隨時隨地享受經典遊戲，挑戰 AI 或邀請好友一起對戰。'),
        h('div', { class: 'hero-actions' },
          button('開始遊戲', { variant: 'primary', iconName: 'play', onClick: toGames }),
          button('加入好友房間', { iconName: 'users', onClick: () => navigate('#/friends') }))),
      decor()),
    recentList(),
    gamesSection,
  ].filter(Boolean));
  renderGrid();
  scope.add(store.subscribe(() => {
    renderGrid();
  }));
  if (section === 'games') requestAnimationFrame(() => gamesSection.scrollIntoView());
  return () => scope.dispose();
}
