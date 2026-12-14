import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, reveal, chord, toggleFlag, neighbors, sanitizeCustom, PRESETS } from '../../js/games/minesweeper/engine.js';
import { dateSeed, taipeiDate } from '../../js/core/stats.js';

const layout = (g) => g.cells.map((c) => (c.mine ? 1 : 0)).join('');

test('首擊安全且展開，雷數正確', () => {
  for (let seed = 0; seed < 100; seed++) {
    const g = createGame({ ...PRESETS.easy, seed });
    reveal(g, 40);
    assert.notEqual(g.status, 'lost');
    assert.equal(g.cells[40].n, 0);
    assert.equal(g.cells.filter((c) => c.mine).length, 10);
  }
});

test('相同種子與起點得到相同盤面（每日挑戰）', () => {
  const seed = dateSeed('2026-12-14', 'ms-v1');
  const a = createGame({ ...PRESETS.daily, seed });
  const b = createGame({ ...PRESETS.daily, seed });
  reveal(a, 136);
  reveal(b, 136);
  assert.equal(layout(a), layout(b));
});

test('台灣時間換日', () => {
  assert.equal(taipeiDate(Date.UTC(2026, 11, 13, 15, 59)), '2026-12-13');
  assert.equal(taipeiDate(Date.UTC(2026, 11, 13, 16, 0)), '2026-12-14');
});

test('插旗保護、快速展開與踩雷', () => {
  const g = createGame({ rows: 9, cols: 9, mines: 10, seed: 3 });
  reveal(g, 40);
  const i = g.cells.findIndex((c, j) => c.open && c.n > 0 && neighbors(g, j).some((k) => !g.cells[k].open && !g.cells[k].mine));
  const mines = neighbors(g, i).filter((k) => g.cells[k].mine);
  mines.forEach((k) => toggleFlag(g, k));
  assert.deepEqual(reveal(g, mines[0]), []);
  assert.ok(chord(g, i).length > 0);
  assert.notEqual(g.status, 'lost');
  toggleFlag(g, mines[0]);
  reveal(g, mines[0]);
  assert.equal(g.status, 'lost');
});

test('翻完所有安全格即獲勝', () => {
  const g = createGame({ rows: 5, cols: 5, mines: 3, seed: 9 });
  reveal(g, 0);
  g.cells.forEach((c, i) => { if (!c.mine) reveal(g, i); });
  assert.equal(g.status, 'won');
  assert.equal(g.flags, 3);
});

test('自訂尺寸與雷數限制', () => {
  assert.deepEqual(sanitizeCustom({ rows: 2, cols: 99, mines: 9999 }), { rows: 5, cols: 30, mines: 141 });
  assert.deepEqual(sanitizeCustom({}), { rows: 5, cols: 5, mines: 1 });
});
