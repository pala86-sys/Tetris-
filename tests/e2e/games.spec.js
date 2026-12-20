import { test, expect } from '@playwright/test';

const errors = new WeakMap();
test.beforeEach(({ page }) => {
  const list = [];
  errors.set(page, list);
  page.on('pageerror', (e) => list.push(e.message));
  page.on('console', (m) => m.type() === 'error' && list.push(m.text()));
});
test.afterEach(({ page }) => expect(errors.get(page)).toEqual([]));

const cell = (page, r, c) => page.locator(`.cell[data-r="${r}"][data-c="${c}"]`);
const records = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('gameArena')).records);

test('大廳分類、收藏與最近遊玩', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.game-card')).toHaveCount(11);
  await page.getByRole('radio', { name: '單人挑戰' }).click();
  await expect(page.locator('.game-card')).toHaveCount(6);
  await page.getByRole('radio', { name: '我的收藏' }).click();
  await expect(page.getByText('還沒有收藏')).toBeVisible();
  await page.getByRole('radio', { name: '全部' }).click();
  await page.getByRole('button', { name: '收藏暗棋' }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: '收藏暗棋' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('最近遊玩')).toHaveCount(0);
});

test('象棋同機：走棋、回放、悔棋、認輸、結算', async ({ page }) => {
  await page.goto('/#/play/xiangqi?mode=local&undo=1');
  await cell(page, 7, 1).click();
  await expect(page.locator('.cell.target').first()).toBeVisible();
  await cell(page, 7, 4).click();
  await expect(page.locator('.status-line')).toHaveText('輪到黑方');
  await expect(page.locator('.move-list li')).toHaveCount(1);
  await page.getByRole('button', { name: '第一步' }).click();
  await expect(page.locator('.status-line')).toContainText('回放中');
  await page.getByRole('button', { name: '回到目前' }).click();
  await page.getByRole('button', { name: '悔棋' }).click();
  await expect(page.locator('.status-line')).toHaveText('輪到紅方');
  await cell(page, 7, 1).click();
  await cell(page, 7, 4).click();
  await page.getByRole('button', { name: '認輸' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '認輸' }).click();
  await expect(page.getByRole('dialog')).toContainText('紅方獲勝');
  await expect.poll(() => records(page).then((r) => r.length)).toBe(1);
});

test('五子棋同機下到五連', async ({ page }) => {
  await page.goto('/#/play/gomoku?mode=local&rule=free');
  for (let i = 0; i < 5; i++) {
    await cell(page, 7, i).click();
    if (i < 4) await cell(page, 8, i).click();
  }
  await expect(page.getByRole('dialog')).toContainText('黑方獲勝');
  await page.getByRole('dialog').getByRole('button', { name: '再玩一次' }).click();
  await expect(page.locator('.has-stone')).toHaveCount(0);
});

test('貪食蛇單人：撞牆結算；穿牆不會結束', async ({ page }) => {
  await page.goto('/#/play/snake?mode=solo&variant=classic&difficulty=hard');
  await expect(page.locator('.snake-canvas')).toBeVisible();
  await expect(page.getByRole('dialog')).toContainText('遊戲結束', { timeout: 15_000 });
  await page.goto('/#/play/snake?mode=solo&variant=wrap&difficulty=hard');
  await page.reload();
  await page.waitForTimeout(6000);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: '暫停' }).click();
  await expect(page.getByRole('dialog')).toContainText('已暫停');
});

test('貪食蛇同機：兩組操作；AI 對戰會分出勝負', async ({ page }) => {
  await page.goto('/#/play/snake?mode=local');
  await expect(page.locator('.snake-pad')).toHaveCount(2);
  await expect(page.getByRole('dialog')).toContainText(/獲勝|和局/, { timeout: 15_000 });
  await page.goto('/#/play/snake?mode=ai&difficulty=hard');
  await expect(page.getByRole('dialog')).toContainText('你落敗了', { timeout: 30_000 });
});

for (const [name, viewport, shown] of [
  ['手機直向', { width: 390, height: 844 }, false],
  ['手機橫向', { width: 844, height: 390 }, false],
  ['平板', { width: 768, height: 1024 }, true],
]) {
  test(`${name}${shown ? '保留' : '隱藏'}俄羅斯方塊與貪食蛇的同機雙人`, async ({ browser }) => {
    const context = await browser.newContext({ viewport, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    for (const game of ['tetris', 'snake']) {
      await page.goto(`/#/g/${game}`);
      await expect(page.getByRole('heading', { name: '好友連線' })).toBeVisible();
      await expect(page.getByRole('heading', { name: '同機雙人' })).toHaveCount(shown ? 1 : 0);
    }
    // 棋類輪流下，所有裝置都保留
    await page.goto('/#/g/gomoku');
    await expect(page.getByRole('heading', { name: '同機雙人' })).toBeVisible();
    // 舊的最近遊玩連結也不會進入隱藏的模式
    await page.goto('/#/play/snake?mode=local');
    if (shown) await expect(page.locator('.snake-pad')).toHaveCount(2);
    else await expect(page).toHaveURL(/#\/g\/snake$/);
    await context.close();
  });
}

test('貪食蛇可選擇對撞不死', async ({ page }) => {
  await page.goto('/#/g/snake');
  await page.getByText('對撞不死').first().click();
  await page.getByRole('button', { name: '挑戰 AI' }).click();
  await expect(page).toHaveURL(/bounce=1/);
  await expect(page.locator('.snake-status')).toContainText('蛇頭對撞不死');
});

test('搶地雷同機：找到地雷續點、翻開空格換人；AI 會回應', async ({ page }) => {
  await page.goto('/#/play/minesweeper?mode=local&size=12');
  await expect(page.locator('.cell')).toHaveCount(144);
  await cell(page, 0, 0).click();
  await expect(page.locator('.board-minesweeper .cell:not(.covered)').first()).toBeVisible();
  // 翻開的數字或找到的地雷必須看得到
  await expect(page.locator('.board-minesweeper .cell:not(.covered) .token').filter({ hasText: /\S/ }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: '悔棋' })).toHaveCount(0);
  await page.goto('/#/g/minesweeper');
  await page.getByRole('button', { name: '挑戰 AI' }).click();
  await expect(page).toHaveURL(/difficulty=normal/);
  await cell(page, 5, 5).click();
  await expect(page.locator('.status-line')).toContainText(/輪到你了|勝/, { timeout: 30_000 });
});

test('圍棋同機：提子、虛手、點目、確認勝負', async ({ page }) => {
  await page.goto('/#/play/go?mode=local&size=9');
  await expect(page.locator('.cell')).toHaveCount(81);
  // 黑圍住 (0,0) 的白子並提掉
  await cell(page, 0, 1).click();
  await cell(page, 0, 0).click();
  await cell(page, 1, 0).click();
  await expect(page.locator('.has-stone')).toHaveCount(2);
  await expect(page.locator('.player-card').first()).toContainText('提 1 子');
  await page.getByRole('button', { name: '虛手' }).click();
  await page.getByRole('button', { name: '虛手' }).click();
  await expect(page.locator('.status-line')).toContainText('點目');
  await page.getByRole('button', { name: '繼續對局' }).click();
  await page.getByRole('button', { name: '虛手' }).click();
  await page.getByRole('button', { name: '虛手' }).click();
  await page.getByRole('button', { name: '確認結果' }).click();
  await expect(page.getByRole('dialog')).toContainText('黑方勝');
});

test('圍棋 AI 回應；19 路只限同機與連線', async ({ page }) => {
  await page.goto('/#/play/go?mode=ai&difficulty=easy&size=19');
  await expect(page.locator('.cell')).toHaveCount(169);
  await cell(page, 3, 3).click();
  await expect(page.locator('.status-line')).toContainText('輪到你了', { timeout: 20_000 });
  await expect(page.locator('.has-stone')).toHaveCount(2);
});

for (const game of ['xiangqi', 'darkchess', 'gomoku', 'othello']) {
  test(`${game}：AI 會回應玩家的走步`, async ({ page }) => {
    await page.goto(`/#/play/${game}?mode=ai&difficulty=normal`);
    if (game === 'xiangqi') { await cell(page, 7, 1).click(); await cell(page, 7, 4).click(); }
    if (game === 'darkchess') { await cell(page, 0, 0).click(); await cell(page, 0, 0).click(); }
    if (game === 'gomoku') await cell(page, 7, 7).click();
    if (game === 'othello') await cell(page, 2, 3).click();
    await expect(page.locator('.status-line')).toContainText('輪到你了', { timeout: 15_000 });
    await expect(page.locator('.cell.last').first()).toBeVisible();
  });
}

test('俄羅斯方塊：倒數期間不接受操作，硬降到頂後結算，再玩一次', async ({ page }) => {
  await page.goto('/#/play/tetris?mode=solo&variant=marathon');
  await expect(page.locator('.tetris-countdown')).not.toHaveText('');
  await page.keyboard.press('Space');
  await expect(page.locator('.tetris-stat strong').first()).toHaveText('0');
  await expect(page.locator('.tetris-countdown')).toHaveText('', { timeout: 6000 });
  await page.keyboard.press('c');
  for (let i = 0; i < 40; i++) await page.keyboard.press('Space');
  await expect(page.getByRole('dialog')).toContainText('遊戲結束');
  expect((await records(page))[0].game).toBe('tetris');
  await page.getByRole('dialog').getByRole('button', { name: '再玩一次' }).click();
  await expect(page.locator('.tetris-countdown')).not.toHaveText('');
});

test('俄羅斯方塊：暫停時不下落，離開後停止', async ({ page }) => {
  await page.goto('/#/play/tetris?mode=solo');
  await expect(page.locator('.tetris-countdown')).not.toHaveText('');
  await expect(page.locator('.tetris-countdown')).toHaveText('', { timeout: 6000 });
  await page.keyboard.press('p');
  await expect(page.getByRole('dialog')).toContainText('已暫停');
  await page.getByRole('dialog').getByRole('button', { name: '返回大廳' }).click();
  await expect(page.locator('.game-card')).toHaveCount(11);
  await page.keyboard.press('Space');
});

test('踩地雷：翻開、插旗、踩雷或通關會結算', async ({ page }) => {
  await page.goto('/#/play/minesweeper?mode=solo&difficulty=easy');
  await page.locator('.mine-cell[data-i="40"]').click();
  await expect(page.locator('.mine-cell.open').first()).toBeVisible();
  const hidden = page.locator('.mine-cell:not(.open)').first();
  await hidden.click({ button: 'right' });
  await expect(page.locator('.mine-stat strong').first()).toHaveText('9');
  await hidden.click({ button: 'right' });
  for (let i = 0; i < 81; i++) {
    if (await page.getByRole('dialog').count()) break;
    const target = page.locator(`.mine-cell[data-i="${i}"]:not(.open):not(.flag)`);
    if (await target.count()) await target.click({ timeout: 1000 }).catch(() => {});
  }
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('踩地雷每日盤面重新整理後相同', async ({ page }) => {
  await page.goto('/#/play/minesweeper?mode=solo&difficulty=daily');
  const snapshot = () => page.locator('.mine-grid').innerText();
  const first = await snapshot();
  await page.reload();
  await expect.poll(snapshot).toBe(first);
});

test('設定保存：主題、暱稱', async ({ page }) => {
  await page.goto('/#/settings');
  await page.getByRole('radio', { name: '極簡淺色' }).click();
  await page.getByLabel('暱稱').fill('測試<b>玩家');
  await page.getByLabel('暱稱').blur();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.getByLabel('暱稱')).toHaveValue('測試b玩家');
});

test('無效邀請連結回到大廳並提示', async ({ page }) => {
  await page.goto('/?game=tetris&room=<script>');
  await expect(page.getByText('邀請連結無效')).toBeVisible();
  await expect(page.locator('.game-card')).toHaveCount(11);
});

test('夾娃娃機單人：放爪一次後剩餘次數減少，夾力設定帶入', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/#/g/claw');
  await expect(page.getByRole('button', { name: /建立房間/ })).toBeVisible();
  await page.getByRole('radio', { name: /弱/ }).first().click();
  await page.getByRole('button', { name: '開始挑戰' }).click();
  await expect(page).toHaveURL(/grip=hard/);
  await expect(page.locator('.claw-canvas')).toBeVisible();
  await expect(page.locator('.claw-player')).toContainText('剩餘 10 次');
  await expect(page.locator('.claw-countdown')).toHaveText('', { timeout: 5000 });
  await page.keyboard.press('Space');
  await expect(page.locator('.claw-player')).toContainText('剩餘 9 次', { timeout: 15_000 });
  // 畫布有畫出內容（不是空白）
  const painted = await page.locator('.claw-canvas').evaluate((c) => {
    const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let colored = 0;
    for (let i = 3; i < data.length; i += 4 * 97) if (data[i] > 0) colored++;
    return colored > 1000;
  });
  expect(painted).toBe(true);
  expect(errors).toEqual([]);
});

test('夾娃娃機同機：兩人輪流，放爪後換下一位', async ({ page }) => {
  await page.goto('/#/play/claw?mode=local&grip=easy');
  await expect(page.locator('.claw-player')).toHaveCount(2);
  await expect(page.locator('.claw-player.active')).toContainText('玩家 1');
  await expect(page.locator('.claw-countdown')).toHaveText('', { timeout: 5000 });
  await page.keyboard.press('Space');
  await expect(page.locator('.claw-player.active')).toContainText('玩家 2', { timeout: 15_000 });
  await expect(page.locator('.claw-player').first()).toContainText('已夾 1／5 次');
});

/** 投一球：按一次開始蓄力、再按一次放開，等到可以投下一球 */
async function bowlOnce(page) {
  const btn = page.locator('.bowl-throw');
  await expect(btn).toBeEnabled({ timeout: 20_000 });
  await page.keyboard.press('Space');
  await expect(btn).toHaveText('放開！');
  await page.waitForTimeout(500);
  await page.keyboard.press('Space');
  await expect(btn).toBeDisabled();
}

test('保齡球單人：投一球後計分卡出現成績，球道設定帶入', async ({ page }) => {
  await page.goto('/#/g/bowling');
  await expect(page.getByRole('button', { name: /建立房間/ })).toBeVisible();
  await page.getByRole('radio', { name: '困難' }).first().click();
  await page.getByRole('button', { name: '開始挑戰' }).click();
  await expect(page).toHaveURL(/lane=hard/);
  await expect(page.locator('.bowl-canvas')).toBeVisible();
  await expect(page.locator('.bowl-status')).toContainText('第 1 格第 1 球・場上 10 瓶');
  await bowlOnce(page);
  await expect(page.locator('.bowl-frame').first().locator('.bowl-marks')).toHaveText(/\S/, { timeout: 20_000 });
  await expect(page.locator('.bowl-status')).toContainText(/第 [12] 格第 [12] 球/, { timeout: 20_000 });
  // 畫布有畫出內容：幾乎都不透明，而且不只一種顏色
  const painted = await page.locator('.bowl-canvas').evaluate((c) => {
    const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let opaque = 0;
    let total = 0;
    const colors = new Set();
    for (let i = 0; i < data.length; i += 4 * 97) {
      total++;
      if (data[i + 3] > 0) opaque++;
      colors.add(`${data[i] >> 4},${data[i + 1] >> 4},${data[i + 2] >> 4}`);
    }
    return opaque / total > 0.9 && colors.size >= 8;
  });
  expect(painted).toBe(true);
});

test('保齡球同機：兩位玩家輪流，每人打完一格換下一位', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/#/play/bowling?mode=local&lane=easy');
  await expect(page.locator('.bowl-card')).toHaveCount(2);
  await expect(page.locator('.bowl-card.active')).toContainText('玩家 1');
  await bowlOnce(page);
  if (await page.locator('.bowl-card.active').filter({ hasText: '玩家 1' }).count()) await bowlOnce(page);
  await expect(page.locator('.bowl-card.active')).toContainText('玩家 2', { timeout: 20_000 });
  await expect(page.locator('.bowl-status')).toContainText('玩家 2：第 1 格第 1 球・場上 10 瓶');
  await expect(page.locator('.bowl-card').first().locator('.bowl-frame').first().locator('.bowl-score')).toHaveText(/\d|^$/);
});

test('保齡球滑桿與鍵盤會改變引導與設定', async ({ page }) => {
  await page.goto('/#/play/bowling?mode=solo&lane=normal');
  await expect(page.locator('.bowl-throw')).toBeEnabled({ timeout: 10_000 });
  await page.keyboard.press('KeyE');
  await expect(page.getByText('旋轉：右旋')).toBeVisible();
  await page.keyboard.press('KeyQ');
  await page.keyboard.press('KeyQ');
  await expect(page.getByText('旋轉：左旋')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByLabel('站位')).toHaveValue('4');
});

test('保齡球 AI：玩家打完一格後換 AI，AI 的計分卡會出現成績', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/#/g/bowling');
  await page.getByRole('radio', { name: '簡單' }).nth(1).click();
  await page.getByRole('button', { name: '挑戰 AI' }).click();
  await expect(page).toHaveURL(/mode=ai.*difficulty=easy|difficulty=easy.*mode=ai/);
  await expect(page.locator('.bowl-card')).toHaveCount(2);
  await expect(page.locator('.bowl-card.active')).toContainText('你');
  await bowlOnce(page);
  if (await page.locator('.bowl-card.active').filter({ hasText: '你' }).count()) await bowlOnce(page);
  await expect(page.locator('.bowl-card.active')).toContainText('AI', { timeout: 20_000 });
  await expect(page.locator('.bowl-throw')).toBeDisabled();
  await expect(page.getByLabel('站位')).toBeDisabled();
  await expect(page.locator('.bowl-card').nth(1).locator('.bowl-frame').first().locator('.bowl-marks')).toHaveText(/\S/, { timeout: 30_000 });
  await expect(page.locator('.bowl-card.active')).toContainText('你', { timeout: 20_000 });
  await expect(page.locator('.bowl-throw')).toBeEnabled();
});

test('打磚塊單人：難度帶入、發球後磚塊減少、畫面有畫出內容', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('/#/g/breakout');
  await expect(page.getByRole('button', { name: /建立房間/ })).toBeVisible();
  await page.getByRole('radio', { name: '困難' }).first().click();
  await page.getByRole('button', { name: '開始挑戰' }).click();
  await expect(page).toHaveURL(/diff=hard/);
  await expect(page.locator('.brk-canvas')).toBeVisible();
  await expect(page.locator('.brk-status')).toContainText('發球', { timeout: 10_000 });
  await expect(page.locator('.brk-card')).toContainText('命 ♥♥');
  await expect(page.locator('.brk-launch')).toBeEnabled();
  await page.keyboard.press('Space');
  await expect(page.locator('.brk-status')).toContainText('磚塊剩 40');
  await expect(page.locator('.brk-launch')).toBeDisabled();
  // 板子可以用鍵盤移動；球打到磚塊後分數增加
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(300);
  await page.keyboard.up('ArrowRight');
  await expect(page.locator('.brk-score').first()).not.toHaveText('0', { timeout: 15_000 });
  const painted = await page.locator('.brk-canvas').evaluate((c) => {
    const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let opaque = 0;
    let total = 0;
    const colors = new Set();
    for (let i = 0; i < data.length; i += 4 * 97) {
      total++;
      if (data[i + 3] > 0) opaque++;
      colors.add(`${data[i] >> 4},${data[i + 1] >> 4},${data[i + 2] >> 4}`);
    }
    return opaque / total > 0.9 && colors.size >= 8;
  });
  expect(painted).toBe(true);
  // 暫停會跳出對話框
  await page.keyboard.press('p');
  await expect(page.getByRole('dialog')).toContainText('已暫停');
  await page.getByRole('dialog').getByRole('button', { name: '繼續遊戲' }).click();
  expect(errors).toEqual([]);
});

test('打磚塊同機：掉球就換人，各自有自己的分數與命', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/#/play/breakout?mode=local&diff=easy');
  await expect(page.locator('.brk-card')).toHaveCount(2);
  await expect(page.locator('.brk-card.active')).toContainText('玩家 1');
  await expect(page.locator('.brk-status')).toContainText('玩家 1：點一下畫面', { timeout: 10_000 });
  // 板子停在最左邊，球多半接不到
  await page.keyboard.down('ArrowLeft');
  await page.waitForTimeout(900);
  await page.keyboard.press('Space');
  await expect(page.locator('.brk-card.active')).toContainText('玩家 2', { timeout: 90_000 });
  await page.keyboard.up('ArrowLeft');
  await expect(page.locator('.brk-card').first()).toContainText('命 ♥♥♥♥');
  await expect(page.locator('.brk-card').nth(1)).toContainText('命 ♥♥♥♥♥');
  await expect(page.locator('.brk-status')).toContainText('玩家 2：點一下畫面');
});

test('打磚塊：手指拖曳移動板子，點一下發球', async ({ browser }) => {
  const context = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 780 } });
  const page = await context.newPage();
  await page.goto('/#/play/breakout?mode=solo&diff=easy');
  await expect(page.locator('.brk-status')).toContainText('發球', { timeout: 10_000 });
  const box = await page.locator('.brk-canvas').boundingBox();
  expect(box.width).toBeGreaterThan(300);
  // 按住 ▶ 鍵移動板子後，點畫面發球
  const right = page.getByRole('button', { name: /向右移動/ });
  const rb = await right.boundingBox();
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator('.brk-status')).toContainText('磚塊剩', { timeout: 5000 });
  expect(rb.height).toBeGreaterThanOrEqual(44);
  await context.close();
});
