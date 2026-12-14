import test from 'node:test';
import assert from 'node:assert/strict';
import * as flags from '../../shared/rules/minesweeper.js';
import { chooseMove } from '../../js/ai/minesweeper.js';
import { seededRandom } from '../../shared/rules/util.js';
import { bestEntry } from '../../js/core/stats.js';
import { Room } from '../../server/room-core.js';

const rc = (state, i) => ({ r: Math.floor(i / state.size), c: i % state.size });

test('搶地雷：踩到雷得分續點，安全格換人，先過半者勝', () => {
  let s = flags.create({ size: 12 }, seededRandom(2));
  assert.equal(s.mines.length, 31);
  const safe = s.cells.findIndex((_, i) => !s.mines.includes(i));
  s = flags.apply(s, rc(s, safe));
  assert.equal(s.turn, 'blue');
  for (let k = 0; k < 16; k++) {
    s = flags.apply(s, rc(s, s.mines[k]));
    if (!s.winner) assert.equal(s.turn, 'blue');
  }
  assert.equal(s.winner, 'blue');
  assert.equal(s.scores.blue, 16);
  assert.equal(flags.apply(s, rc(s, s.mines[20])), null);
});

test('搶地雷：對局中不外流地雷位置', () => {
  const s = flags.create({ size: 16 }, seededRandom(1));
  assert.equal(s.total, 51);
  assert.equal(flags.view(s).mines, undefined);
  assert.equal(flags.view({ ...s, winner: 'red' }).mines.length, 51);
});

test('搶地雷 AI：只靠可見資訊，困難明顯勝過簡單', () => {
  let wins = 0;
  for (let game = 0; game < 20; game++) {
    let s = flags.create({ size: 12 }, seededRandom(100 + game));
    const random = seededRandom(500 + game);
    const hard = flags.SEATS[game % 2];
    while (!s.winner) {
      const next = flags.apply(s, chooseMove(flags.view(s), s.turn === hard ? 'hard' : 'easy', random));
      assert.ok(next, 'AI 必須回傳合法步');
      s = next;
    }
    if (s.winner === hard) wins++;
  }
  assert.ok(wins >= 15, `只贏 ${wins} 場`);
});

test('搶地雷戰績不寫進單人掃雷最佳時間', () => {
  assert.equal(bestEntry({ game: 'minesweeper', mode: 'ai', difficulty: 'hard', outcome: 'win', durationMs: 1, moves: 9 }), null);
});

test('房間：搶地雷由伺服器判定，訊息不含地雷', () => {
  const room = new Room(null, { now: () => 1000, token: () => 't', random: () => 0.3 });
  room.enter({ v: 2, type: 'create', payload: { game: 'minesweeper', settings: { size: 16, turnSeconds: 30 } } }, 'ABC234');
  room.enter({ v: 2, type: 'join', payload: { game: 'minesweeper' } }, 'ABC234');
  const say = (seat, type, payload) => room.handle(seat, { type, payload });
  say(1, 'ready');
  const started = say(0, 'start');
  assert.equal(room.data.state.size, 16);
  const out = [...started, ...say(0, 'move', { move: { r: 0, c: 0 }, ply: 0 })];
  assert.ok(out.some((o) => o.msg.type === 'state'));
  assert.ok(!JSON.stringify(out).includes('"mines"'));
  assert.equal(say(0, 'offer', { kind: 'undo' })[0].msg.code, 'bad-offer');
});
