// 效能量測（模擬手機）：node tests/load/perf.mjs http://localhost:3001
import { chromium } from '@playwright/test';
const base = process.argv[2] || 'http://localhost:3001';
const browser = await chromium.launch({ channel: 'msedge' });
const context = await browser.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
await cdp.send('Network.enable');
await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 });
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
await page.addInitScript(() => {
  window.__m = { lcp: 0, cls: 0, event: 0, long: 0 };
  new PerformanceObserver((l) => l.getEntries().forEach((e) => { window.__m.lcp = e.startTime; })).observe({ type: 'largest-contentful-paint', buffered: true });
  new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (!e.hadRecentInput) window.__m.cls += e.value; })).observe({ type: 'layout-shift', buffered: true });
  new PerformanceObserver((l) => l.getEntries().forEach((e) => { window.__m.event = Math.max(window.__m.event, e.duration); })).observe({ type: 'event', durationThreshold: 16, buffered: true });
  new PerformanceObserver((l) => l.getEntries().forEach((e) => { window.__m.long = Math.max(window.__m.long, e.duration); })).observe({ type: 'longtask', buffered: true });
});
await page.goto(base, { waitUntil: 'load' });
await page.waitForTimeout(1500);
const bytes = await page.evaluate(() => performance.getEntriesByType('resource').reduce((s, e) => s + e.encodedBodySize, 0) + performance.getEntriesByType('navigation')[0].encodedBodySize);
await page.getByRole('radio', { name: '單人挑戰' }).tap();
await page.getByRole('radio', { name: '全部' }).tap();
await page.waitForTimeout(500);
const home = await page.evaluate(() => ({ ...window.__m }));
console.log('首頁 LCP(ms)', Math.round(home.lcp), 'CLS', home.cls.toFixed(3), '最長互動(ms)', home.event, '傳輸量(KB，未壓縮)', Math.round(bytes / 1024));

await page.goto(`${base}/#/play/tetris?mode=ai&difficulty=hard`);
await page.waitForTimeout(3800);
const fps = await page.evaluate(() => new Promise((resolve) => {
  const gaps = [];
  let last = performance.now();
  const tick = (now) => {
    gaps.push(now - last);
    last = now;
    if (gaps.length < 240) requestAnimationFrame(tick);
    else {
      gaps.sort((a, b) => a - b);
      resolve({ avg: 1000 / (gaps.reduce((a, b) => a + b, 0) / gaps.length), p95: gaps[Math.floor(gaps.length * 0.95)] });
    }
  };
  requestAnimationFrame(tick);
}));
console.log('俄羅斯方塊對 AI：平均 FPS', fps.avg.toFixed(1), '影格間隔 p95(ms)', fps.p95.toFixed(1));

await page.goto(`${base}/#/play/xiangqi?mode=ai&difficulty=expert`);
await page.evaluate(() => { window.__m.long = 0; });
await page.locator('.cell[data-r="7"][data-c="1"]').tap();
await page.locator('.cell[data-r="7"][data-c="4"]').tap();
const began = Date.now();
await page.waitForFunction(() => document.querySelector('.status-line').textContent.includes('輪到你了'), null, { timeout: 60000 });
const after = await page.evaluate(() => window.__m.long);
console.log('象棋專家 AI 思考(ms)', Date.now() - began, '期間主執行緒最長任務(ms)', Math.round(after));
await browser.close();
