import { test, expect } from '@playwright/test';

async function player(browser, errors, options = {}) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  return page;
}

const cell = (page, r, c) => page.locator(`.cell[data-r="${r}"][data-c="${c}"]`);

/** 房主建房，客人用邀請連結加入並準備，房主開始 */
async function match(browser, game, errors, guestOptions) {
  const host = await player(browser, errors);
  const guest = await player(browser, errors, guestOptions);
  await host.goto(`/#/g/${game}`);
  await host.getByRole('button', { name: '建立房間' }).click();
  await expect(host.locator('.room-code')).toBeVisible();
  const code = (await host.locator('.room-code').innerText()).trim();
  await guest.goto(`/?game=${game}&room=${code}`);
  await expect(guest.locator('.room-code')).toHaveText(code);
  await expect(host.getByRole('button', { name: '開始遊戲' })).toBeDisabled();
  await guest.getByRole('button', { name: '我準備好了' }).click();
  await host.getByRole('button', { name: '開始遊戲' }).click();
  return { host, guest, code };
}

test('五子棋：雙方同步到結算（含獲勝的最後一手），再戰', async ({ browser }) => {
  const errors = [];
  const { host, guest } = await match(browser, 'gomoku', errors);
  for (let i = 0; i < 5; i++) {
    await expect(host.locator('.status-line')).toHaveText('輪到你了');
    await cell(host, 7, i).click();
    if (i < 4) {
      await expect(guest.locator('.status-line')).toHaveText('輪到你了');
      await cell(guest, 8, i).click();
    }
  }
  await expect(host.getByRole('dialog')).toContainText('你獲勝了');
  await expect(guest.getByRole('dialog')).toContainText('你落敗了');
  await expect(guest.locator('.has-stone')).toHaveCount(9);
  await host.getByRole('dialog').getByRole('button', { name: '再戰一局' }).click();
  await guest.getByRole('dialog').getByRole('button', { name: '接受再戰' }).click();
  await expect(host.locator('.has-stone')).toHaveCount(0);
  await expect(host.getByRole('dialog')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('暗棋：客人端收不到未翻開棋子的身分', async ({ browser }) => {
  const errors = [];
  const frames = [];
  const host = await player(browser, errors);
  host.on('websocket', (ws) => ws.on('framereceived', (f) => frames.push(f.payload)));
  await host.goto('/#/g/darkchess');
  await host.getByRole('button', { name: '建立房間' }).click();
  const code = (await host.locator('.room-code').innerText()).trim();
  const guest = await player(browser, errors);
  await guest.goto(`/#/room/${code}?game=darkchess`);
  await guest.getByRole('button', { name: '我準備好了' }).click();
  await host.getByRole('button', { name: '開始遊戲' }).click();
  await cell(host, 0, 0).click();
  await cell(host, 0, 0).click();
  await expect(guest.locator('.status-line')).toHaveText('輪到你了');
  const received = () => frames.map((f) => JSON.parse(f)).filter((m) => m.type === 'state');
  await expect.poll(() => received().length).toBeGreaterThan(1);
  const states = received();
  for (const { state } of states) {
    for (const piece of state.board.flat()) if (piece && !piece.revealed) expect(piece).toEqual({ revealed: false });
  }
  expect(errors).toEqual([]);
});

test('象棋：重新整理後恢復座位與盤面', async ({ browser }) => {
  const errors = [];
  const { host, guest } = await match(browser, 'xiangqi', errors);
  await cell(host, 7, 1).click();
  await cell(host, 7, 4).click();
  await expect(guest.locator('.status-line')).toHaveText('輪到你了');
  await guest.reload();
  await expect(guest.locator('.status-line')).toHaveText('輪到你了');
  await expect(guest.locator('.move-list, .board')).toHaveCount(2);
  await expect(guest.locator('.cell.last')).toHaveCount(2);
  expect(errors).toEqual([]);
});

test('黑白棋手機客人：快捷訊息、悔棋需同意、中途離開', async ({ browser }) => {
  const errors = [];
  const { host, guest } = await match(browser, 'othello', errors, { viewport: { width: 360, height: 780 }, hasTouch: true, isMobile: true });
  await cell(host, 2, 3).click();
  await expect(guest.locator('.status-line')).toHaveText('輪到你了');
  await guest.getByRole('button', { name: '你好！' }).click();
  await expect(host.getByText(/：你好！/)).toBeVisible();
  await host.getByRole('button', { name: '悔棋' }).click();
  await guest.getByRole('dialog').getByRole('button', { name: '同意' }).click();
  await expect(host.locator('.has-stone')).toHaveCount(4);
  await guest.getByRole('button', { name: '返回' }).click();
  await expect(host.getByRole('button', { name: '開始遊戲' })).toBeDisabled();
  expect(errors).toEqual([]);
});

test('圍棋：雙方虛手、標記死子、兩邊確認才結束', async ({ browser }) => {
  const errors = [];
  const { host, guest } = await match(browser, 'go', errors);
  await cell(host, 4, 4).click();
  await expect(guest.locator('.status-line')).toHaveText('輪到你了');
  await cell(guest, 2, 2).click();
  await host.getByRole('button', { name: '虛手' }).click();
  await guest.getByRole('button', { name: '虛手' }).click();
  await expect(host.locator('.status-line')).toContainText('點目');
  await cell(host, 2, 2).click();
  await expect(guest.locator('.cell.dead')).toHaveCount(1);
  await host.getByRole('button', { name: '確認結果' }).click();
  await expect(host.getByRole('button', { name: '等待對手確認' })).toBeDisabled();
  await expect(guest.locator('.status-line')).toContainText('對手已確認');
  await guest.getByRole('button', { name: '確認結果' }).click();
  await expect(host.getByRole('dialog')).toContainText('你獲勝了');
  await expect(guest.getByRole('dialog')).toContainText('你落敗了');
  expect(errors).toEqual([]);
});

test('搶地雷：雙方盤面同步，客人端拿不到地雷位置', async ({ browser }) => {
  const errors = [];
  const { host, guest } = await match(browser, 'minesweeper', errors);
  const frames = [];
  guest.on('websocket', (ws) => ws.on('framereceived', (f) => frames.push(f.payload)));
  await guest.reload();
  await expect(guest.locator('.board-minesweeper .cell')).toHaveCount(144);
  await cell(host, 0, 0).click();
  await expect(host.locator('.board-minesweeper .cell:not(.covered)').first()).toBeVisible();
  const opened = await host.locator('.board-minesweeper .cell:not(.covered)').count();
  await expect(guest.locator('.board-minesweeper .cell:not(.covered)')).toHaveCount(opened);
  await expect.poll(() => frames.some((f) => String(f).includes('"cells"'))).toBe(true);
  expect(frames.some((f) => String(f).includes('"mines"'))).toBe(false);
  await host.getByRole('button', { name: '認輸' }).click();
  await host.getByRole('dialog').getByRole('button', { name: '認輸' }).click();
  await expect(guest.getByRole('dialog')).toContainText('你獲勝了');
  await expect(guest.locator('.board-minesweeper .cell.missed').first()).toBeAttached();
  expect(errors).toEqual([]);
});

test('貪食蛇：雙方盤面同步、撞牆結算、再戰', async ({ browser }) => {
  const errors = [];
  const { host, guest } = await match(browser, 'snake', errors);
  await expect(guest.locator('.snake-rival canvas')).toBeVisible();
  await expect(host.locator('.snake-box .tetris-countdown')).not.toHaveText('');
  // 房主往上撞牆（9 格），客人直走較晚撞牆（12 格）
  await host.keyboard.press('ArrowUp');
  await expect(host.getByRole('dialog')).toContainText('你落敗了', { timeout: 15_000 });
  await expect(guest.getByRole('dialog')).toContainText('你獲勝了');
  await guest.getByRole('dialog').getByRole('button', { name: '再戰一局' }).click();
  await host.getByRole('dialog').getByRole('button', { name: '再戰一局' }).click();
  await expect(host.getByRole('dialog')).toHaveCount(0);
  await expect(guest.getByRole('dialog')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('俄羅斯方塊：雙方盤面同步、到頂結算、再戰', async ({ browser }) => {
  const errors = [];
  const { host, guest } = await match(browser, 'tetris', errors);
  for (const page of [host, guest]) await expect(page.locator('.tetris-countdown').first()).not.toHaveText('');
  for (const page of [host, guest]) await expect(page.locator('.tetris-countdown').first()).toHaveText('', { timeout: 8000 });
  for (let i = 0; i < 40; i++) await host.keyboard.press('Space');
  await expect(host.getByRole('dialog')).toContainText('你落敗了');
  await expect(guest.getByRole('dialog')).toContainText('你獲勝了');
  await guest.getByRole('dialog').getByRole('button', { name: '再戰一局' }).click();
  await host.getByRole('dialog').getByRole('button', { name: '再戰一局' }).click();
  await expect(host.getByRole('dialog')).toHaveCount(0);
  await expect(guest.getByRole('dialog')).toHaveCount(0);
  await expect(host.locator('.tetris-countdown').first()).not.toHaveText('');
  expect(errors).toEqual([]);
});

test('用代碼加入會導向正確遊戲；遊戲不符的邀請不會誤入', async ({ browser }) => {
  const errors = [];
  const host = await player(browser, errors);
  await host.goto('/#/g/xiangqi');
  await host.getByRole('button', { name: '建立房間' }).click();
  const code = (await host.locator('.room-code').innerText()).trim();
  const wrong = await player(browser, errors);
  await wrong.goto(`/#/room/${code}?game=gomoku`);
  await expect(wrong.getByText('遊戲不符')).toBeVisible();
  const byCode = await player(browser, errors);
  await byCode.goto('/#/friends');
  await byCode.getByLabel('房間代碼').fill(code.toLowerCase());
  await byCode.getByRole('button', { name: '加入' }).click();
  await expect(byCode.getByRole('heading', { name: '一般象棋' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('夾娃娃機：兩人相同佈置、各夾 5 次後比分數、再戰', async ({ browser }) => {
  test.setTimeout(120_000);
  const errors = [];
  const { host, guest } = await match(browser, 'claw', errors);
  for (const page of [host, guest]) await expect(page.locator('.claw-countdown')).toHaveText('', { timeout: 10_000 });
  // 上一次剛結束時短暫不接受放爪，所以按到計數增加為止
  const dropUntil = (page, i) => expect(async () => {
    await page.keyboard.press('Space');
    await expect(page.locator('.claw-player').first()).toContainText(`已夾 ${i}／5 次`, { timeout: 1500 });
  }).toPass({ timeout: 40_000, intervals: [300] });
  for (let i = 1; i <= 5; i++) await Promise.all([host, guest].map((page) => dropUntil(page, i)));
  const verdict = /你獲勝了|你落敗了|和局/;
  await expect(host.getByRole('dialog')).toContainText(verdict, { timeout: 15_000 });
  await expect(guest.getByRole('dialog')).toContainText(verdict);
  const outcome = async (page) => (await page.getByRole('dialog').innerText()).match(verdict)[0];
  const [a, b] = [await outcome(host), await outcome(guest)];
  expect(a === '和局' ? b === '和局' : (a === '你獲勝了') !== (b === '你獲勝了')).toBe(true);
  await guest.getByRole('dialog').getByRole('button', { name: '再戰一局' }).click();
  await host.getByRole('dialog').getByRole('button', { name: '再戰一局' }).click();
  await expect(host.getByRole('dialog')).toHaveCount(0);
  await expect(guest.getByRole('dialog')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('保齡球：兩人各自投球，對手的計分卡即時更新', async ({ browser }) => {
  test.setTimeout(120_000);
  const errors = [];
  const { host, guest } = await match(browser, 'bowling', errors);
  for (const page of [host, guest]) await expect(page.locator('.bowl-throw')).toBeEnabled({ timeout: 15_000 });
  await host.keyboard.press('Space');
  await expect(host.locator('.bowl-throw')).toHaveText('放開！');
  await host.waitForTimeout(500);
  await host.keyboard.press('Space');
  // 房主打完一球，房客畫面上的對手計分卡跟著出現成績
  await expect(guest.locator('.bowl-card').nth(1).locator('.bowl-frame').first().locator('.bowl-marks')).toHaveText(/\S/, { timeout: 30_000 });
  await expect(host.locator('.bowl-card').first().locator('.bowl-frame').first().locator('.bowl-marks')).toHaveText(/\S/, { timeout: 30_000 });
  expect(errors).toEqual([]);
});

test('打磚塊：兩人各自闖關，對手的分數即時更新', async ({ browser }) => {
  test.setTimeout(120_000);
  const errors = [];
  const { host, guest } = await match(browser, 'breakout', errors);
  for (const page of [host, guest]) {
    await expect(page.locator('.brk-canvas')).toBeVisible();
    await expect(page.locator('.brk-status')).toContainText('發球', { timeout: 15_000 });
    await expect(page.locator('.brk-card')).toHaveCount(2);
  }
  await host.keyboard.press('Space');
  await expect(host.locator('.brk-status')).toContainText('剩餘', { timeout: 5000 });
  // 房主打到磚塊後，房客畫面上的對手分數跟著增加
  await expect(guest.locator('.brk-card').nth(1).locator('.brk-score')).not.toHaveText('0', { timeout: 30_000 });
  // 房客沒有發球，3 秒後會自動發球
  await expect(guest.locator('.brk-status')).toContainText('剩餘', { timeout: 10_000 });
  expect(errors).toEqual([]);
});
