import { test, expect } from '@playwright/test';

const ROUTES = ['#/', '#/g/gomoku', '#/g/minesweeper', '#/friends', '#/stats', '#/settings',
  '#/play/tetris?mode=solo', '#/play/xiangqi?mode=local', '#/play/minesweeper?mode=solo&difficulty=easy'];
const THEMES = ['dark', 'light', 'arcade', 'eyecare'];

test('每個可操作元件都有名稱', async ({ page }) => {
  for (const route of ROUTES) {
    await page.goto(`/${route}`);
    const unnamed = await page.evaluate(() => [...document.querySelectorAll('button, a[href], input, select')]
      .filter((el) => el.offsetParent && !el.closest('[aria-hidden="true"]'))
      .filter((el) => !(el.getAttribute('aria-label') || el.textContent.trim() || el.labels?.length || el.placeholder))
      .map((el) => el.outerHTML.slice(0, 80)));
    expect(unnamed, route).toEqual([]);
  }
});

for (const theme of THEMES) {
  test(`${theme} 主題文字對比符合 WCAG AA（4.5:1）`, async ({ page }) => {
    await page.goto('/');
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
    const ratios = await page.evaluate(() => {
      const css = getComputedStyle(document.documentElement);
      const rgb = (name) => {
        const hex = css.getPropertyValue(name).trim().slice(1);
        const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex;
        return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255);
      };
      const lum = (c) => c.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
        .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
      const ratio = (a, b) => {
        const [hi, lo] = [lum(rgb(a)), lum(rgb(b))].sort((x, y) => y - x);
        return (hi + 0.05) / (lo + 0.05);
      };
      return [['--text', '--bg'], ['--text', '--card'], ['--text', '--overlay'], ['--muted', '--bg'], ['--muted', '--card'],
        ['--accent', '--bg'], ['--accent', '--card'], ['--on-accent', '--accent'], ['--warn', '--card'], ['--ok', '--bg-2'], ['--error', '--bg']]
        .map(([a, b]) => ({ pair: `${a} on ${b}`, ratio: Math.round(ratio(a, b) * 100) / 100 }));
    });
    expect(ratios.filter((r) => r.ratio < 4.5)).toEqual([]);
  });
}

test('鍵盤可開始下棋；對話框限制焦點並可用 Esc 關閉', async ({ page }) => {
  await page.goto('/#/play/gomoku?mode=local');
  await page.locator('.cell[tabindex="0"]').focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(page.locator('.has-stone')).toHaveCount(1);
  await page.getByRole('button', { name: '遊戲規則' }).click();
  for (let i = 0; i < 6; i++) await page.keyboard.press('Tab');
  expect(await page.evaluate(() => !!document.activeElement.closest('[role="dialog"]'))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('減少動畫偏好會停用動畫', async ({ browser, baseURL }) => {
  const page = await (await browser.newContext({ reducedMotion: 'reduce' })).newPage();
  await page.goto(`${baseURL}/`);
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
});
