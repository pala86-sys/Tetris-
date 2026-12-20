import { test, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import { cp, rm, mkdir, appendFile, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

test('載入一次後離線仍可開啟單人與 AI 對局，好友連線停用', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('.game-card')).toHaveCount(11);
  await page.goto('/#/play/minesweeper?mode=solo&difficulty=easy');
  await page.locator('.mine-cell[data-i="40"]').click();
  await expect(page.locator('.mine-cell.open').first()).toBeVisible();
  await page.goto('/#/play/othello?mode=ai&difficulty=easy');
  await page.locator('.cell[data-r="2"][data-c="3"]').click();
  await expect(page.locator('.status-line')).toContainText('輪到你了', { timeout: 15_000 });
  await page.goto('/#/g/gomoku');
  await page.getByRole('button', { name: '建立房間' }).click();
  await expect(page.getByText('目前離線，無法建立房間')).toBeVisible();
});

test('快取不含房間連線與伺服器程式', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  const urls = await page.evaluate(async () => {
    const out = [];
    for (const key of await caches.keys()) for (const r of await (await caches.open(key)).keys()) out.push(new URL(r.url).pathname);
    return out;
  });
  expect(urls.length).toBeGreaterThan(30);
  expect(urls.filter((u) => /^\/(ws|health|server|worker)/.test(u))).toEqual([]);
});

test('新版本只提示，按下更新才重新載入', async ({ page }) => {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const copy = fileURLToPath(new URL('../../test-results/pwa-app/', import.meta.url));
  await rm(copy, { recursive: true, force: true });
  await mkdir(copy, { recursive: true });
  for (const name of ['index.html', 'manifest.webmanifest', 'sw.js', 'css', 'js', 'shared', 'assets', 'server', 'scripts', 'package.json']) {
    await cp(`${root}${name}`, `${copy}${name}`, { recursive: true });
  }
  const server = spawn(process.execPath, ['server/index.js'], { cwd: copy, env: { ...process.env, PORT: '3957' } });
  try {
    await new Promise((resolve, reject) => { server.stdout.once('data', resolve); server.once('exit', reject); });
    await page.goto('http://localhost:3957/#/play/gomoku?mode=local');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await page.locator('.cell[data-r="7"][data-c="7"]').click();
    await appendFile(`${copy}css/base.css`, '\nbody { --updated: 1; }\n');
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
    await expect(page.getByText('有新版本可用')).toBeVisible();
    // 對局不受影響
    await expect(page.locator('.has-stone')).toHaveCount(1);
    const reloaded = page.waitForEvent('load');
    await page.getByRole('button', { name: '更新' }).click();
    await reloaded;
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.body).getPropertyValue('--updated').trim())).toBe('1');
    const names = await page.evaluate(() => caches.keys());
    expect(names).toHaveLength(1);
    expect(await readFile(`${copy}css/base.css`, 'utf8')).toContain('--updated');
  } finally {
    server.kill();
  }
});
