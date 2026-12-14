/** 六款遊戲共用的結算面板與戰績圖卡 */
import { h } from './dom.js';
import { modal, button, toast } from './ui.js';
import { store } from '../core/storage.js';
import { GAMES } from '../core/registry.js';

let current = null;

export function closeResult() {
  current?.close('replaced');
  current = null;
}

export function showResult({ game, title, tone = 'done', rows, actions, note, saved }) {
  closeResult();
  const body = h('div', { class: `result tone-${tone}` },
    saved?.isBest && h('p', { class: 'badge' }, '刷新個人最佳！'),
    h('dl', { class: 'result-rows' }, rows.map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v)))),
    note && h('p', { class: 'muted' }, note),
    button('分享戰績', { variant: 'ghost', iconName: 'share', onClick: () => shareCard(game, title, rows) }),
  );
  current = modal({ title, body, actions, className: 'result-modal', focusPrimary: false });
  return current;
}

function drawCard(game, title, rows) {
  const canvas = h('canvas', { width: 1080, height: 1080 });
  const g = canvas.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 1080, 1080);
  grad.addColorStop(0, '#080D18');
  grad.addColorStop(1, '#1E293B');
  g.fillStyle = grad;
  g.fillRect(0, 0, 1080, 1080);
  g.fillStyle = '#22D3EE';
  g.fillRect(80, 90, 120, 10);
  const font = (size, weight = 400) => `${weight} ${size}px "Noto Sans TC","Microsoft JhengHei",system-ui,sans-serif`;
  g.fillStyle = '#94A3B8';
  g.font = font(40, 700);
  g.fillText('Game Arena 2.0・經典遊戲競技場', 80, 170);
  g.fillStyle = '#F8FAFC';
  g.font = font(64, 700);
  g.fillText(GAMES.find((x) => x.id === game)?.name || '', 80, 290);
  g.fillStyle = '#22D3EE';
  g.font = font(88, 800);
  g.fillText(title, 80, 420, 920);
  rows.slice(0, 6).forEach(([k, v], i) => {
    const y = 540 + i * 74;
    g.font = font(38);
    g.fillStyle = '#94A3B8';
    g.fillText(k, 80, y);
    g.fillStyle = '#F8FAFC';
    g.fillText(String(v), 360, y, 640);
  });
  g.font = font(34);
  g.fillStyle = '#8B5CF6';
  g.fillText(`${store.data.profile.name}　經典遊戲，好友開戰！`, 80, 1010, 920);
  return canvas;
}

async function shareCard(game, title, rows) {
  const canvas = drawCard(game, title, rows);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) return toast('無法產生圖卡');
  const file = new File([blob], 'game-arena.png', { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Game Arena 戰績' });
      return;
    } catch (e) {
      if (e.name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(blob);
  h('a', { href: url, download: 'game-arena.png' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('已儲存戰績圖卡');
}
