/** Service Worker 註冊、安裝提示、更新與離線提示 */
import { toast } from '../components/ui.js';

let installEvent = null;

export const canInstall = () => !!installEvent;
export const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export async function promptInstall() {
  if (!installEvent) return false;
  installEvent.prompt();
  const { outcome } = await installEvent.userChoice;
  installEvent = null;
  return outcome === 'accepted';
}

function offerUpdate(worker) {
  toast('有新版本可用', {
    action: '更新',
    onAction: () => {
      // 只在使用者按下更新後重新載入，避免對局中被打斷
      navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
      worker.postMessage('skip-waiting');
    },
  });
}

export function initPwa() {
  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installEvent = e;
  });
  addEventListener('offline', () => toast('目前離線：單人與同機遊戲仍可使用', { duration: 4000 }));
  addEventListener('online', () => toast('已恢復連線'));
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('sw.js').then((registration) => {
    if (registration.waiting && navigator.serviceWorker.controller) offerUpdate(registration.waiting);
    registration.addEventListener('updatefound', () => {
      const worker = registration.installing;
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) offerUpdate(worker);
      });
    });
  }).catch(() => {
    // 非安全環境（區網 http）不支援，不影響遊玩
  });
}
