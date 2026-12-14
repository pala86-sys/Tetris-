// 快速巡檢：node tests/e2e/smoke.mjs [baseUrl] [截圖資料夾]
import { chromium } from '@playwright/test';
const base = process.argv[2] || 'http://localhost:3001';
const shots = process.argv[3];
const routes = ['#/', '#/g/tetris', '#/g/minesweeper', '#/g/gomoku', '#/friends', '#/stats', '#/settings',
  '#/play/tetris?mode=solo', '#/play/tetris?mode=ai&difficulty=hard', '#/play/tetris?mode=local',
  '#/play/xiangqi?mode=local', '#/play/darkchess?mode=ai', '#/play/gomoku?mode=ai', '#/play/othello?mode=local',
  '#/play/go?mode=ai&size=9', '#/play/go?mode=local&size=19', '#/g/go',
  '#/play/minesweeper?mode=local&size=12', '#/play/minesweeper?mode=ai&size=16', '#/g/minesweeper', '#/play/snake?mode=solo', '#/play/snake?mode=local', '#/play/snake?mode=ai', '#/g/snake',
  '#/play/minesweeper?mode=solo&difficulty=easy', '#/play/minesweeper?mode=solo&difficulty=hard'];
const sizes = [[320, 640], [360, 780], [412, 915], [768, 1024], [1440, 900]];
const browser = await chromium.launch({ channel: 'msedge' });
let problems = 0;
for (const [width, height] of sizes) {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: width < 800, isMobile: width < 800 });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  for (const route of routes) {
    await page.goto(`${base}/${route}`);
    await page.waitForTimeout(400);
    const info = await page.evaluate(() => {
      const w = document.documentElement.clientWidth;
      const over = [...document.querySelectorAll('#view *, #topbar *')].filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width && r.right > w + 1 && !el.closest('.mine-scroller,.board-wrap.zoomed,.recent-row,.quick-row,.scrollable');
      }).slice(0, 3).map((el) => `${el.tagName}.${el.getAttribute('class')}`);
      const small = [...document.querySelectorAll('button,a.btn,#bottom-nav a')].filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width && !el.closest('.board,.mine-grid') && (r.width < 43.5 || r.height < 43.5);
      }).slice(0, 3).map((el) => `${el.className}:${Math.round(el.getBoundingClientRect().width)}x${Math.round(el.getBoundingClientRect().height)}`);
      const canvas = document.querySelector('.tetris-canvas, .board, .mine-grid');
      const box = canvas?.getBoundingClientRect();
      const pad = document.querySelector('.tetris-pads')?.getBoundingClientRect();
      return { scroll: document.documentElement.scrollWidth - w, over, small, game: box && `${Math.round(box.width)}x${Math.round(box.height)}`, padBottom: pad?.height ? Math.round(pad.bottom) : null, docH: document.documentElement.scrollHeight };
    });
    const bad = info.scroll > 0 || info.over.length || info.small.length || errors.length;
    if (bad) problems++;
    console.log(width, route, info.game || '', info.padBottom ? `pad=${info.padBottom}/${height}` : '', route.includes('play') ? `doc=${info.docH}` : '',
      bad ? JSON.stringify({ scroll: info.scroll, over: info.over, small: info.small, errors: errors.splice(0).slice(0, 3) }) : 'ok');
    if (shots) await page.screenshot({ path: `${shots}/${width}-${route.replace(/[^a-z]+/gi, '_')}.png` });
  }
  await context.close();
}
await browser.close();
console.log('problems:', problems);
