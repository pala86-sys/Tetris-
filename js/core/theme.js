import { store } from './storage.js';

export const THEMES = { dark: '深色電競', light: '極簡淺色', arcade: '經典街機', eyecare: '護眼', system: '跟隨系統' };

const dark = globalThis.matchMedia?.('(prefers-color-scheme: dark)');
const motion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');

export function applyTheme() {
  const s = store.data.settings;
  const root = document.documentElement;
  root.dataset.theme = s.theme === 'system' ? (dark?.matches ? 'dark' : 'light') : s.theme;
  root.dataset.contrast = s.contrast ? 'high' : '';
  root.dataset.motion = s.reduceMotion || motion?.matches ? 'reduce' : '';
  root.dataset.text = s.textSize;
  document.querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', getComputedStyle(root).getPropertyValue('--bg').trim() || '#080D18');
}

export function initTheme() {
  applyTheme();
  store.subscribe(applyTheme);
  dark?.addEventListener('change', applyTheme);
  motion?.addEventListener('change', applyTheme);
}
