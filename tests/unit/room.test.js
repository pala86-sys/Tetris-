import test from 'node:test';
import assert from 'node:assert/strict';
import { Room } from '../../server/room-core.js';
import {
  RECONNECT_GRACE_MS, ROOM_IDLE_MS, sanitizeName, parseMessage, createBucket, isRoomCode, randomRoomCode,
} from '../../shared/protocol.js';

let tokens = 0;
function setup(game = 'gomoku', settings = {}) {
  const clock = { t: 1_000_000 };
  const room = new Room(null, { now: () => clock.t, token: () => `tok${++tokens}` });
  room.enter({ v: 2, type: 'create', payload: { game, settings, name: 'A' } }, 'ABC234');
  return { room, clock };
}
const join = (room, game) => room.enter({ v: 2, type: 'join', payload: { game, name: 'B' } }, 'ABC234');
const say = (room, seat, type, payload) => room.handle(seat, { type, payload });
const start = (room) => { say(room, 1, 'ready'); return say(room, 0, 'start'); };
const errorOf = (out) => out.map((o) => o.msg).find((m) => m.type === 'error')?.code;

test('房間代碼與訊息驗證', () => {
  for (let i = 0; i < 200; i++) assert.ok(isRoomCode(randomRoomCode()));
  assert.equal(isRoomCode('ABCDE0'), false);
  assert.equal(sanitizeName('<img src=x>\u0000超長暱稱超長暱稱超長暱稱'), 'img src=x超長暱');
  assert.equal(sanitizeName('   '), '玩家');
  for (const bad of ['null', '[]', '1', '{', '{"type":5}', '{"type":"a","payload":1}', 'x'.repeat(9000)]) assert.equal(parseMessage(bad), null);
  const allow = createBucket(1, 3, 0);
  assert.deepEqual([allow(0), allow(0), allow(0), allow(0), allow(2000)], [true, true, true, false, true]);
});

test('不同遊戲不可加入；房滿；不存在的房間', () => {
  const { room } = setup('xiangqi');
  assert.equal(errorOf(join(room, 'gomoku').out), 'wrong-game');
  assert.equal(join(room, 'xiangqi').seat, 1);
  assert.equal(errorOf(join(room, 'xiangqi').out), 'room-full');
  assert.equal(errorOf(new Room().enter({ v: 2, type: 'join', payload: {} }, 'ZZZZZZ').out), 'not-found');
});

test('條件不足不可開始；只有房主可以開始', () => {
  const { room } = setup();
  assert.equal(errorOf(say(room, 0, 'start')), 'not-ready');
  join(room, 'gomoku');
  assert.equal(errorOf(say(room, 0, 'start')), 'not-ready');
  say(room, 1, 'ready');
  assert.equal(errorOf(say(room, 1, 'start')), 'not-host');
  say(room, 0, 'start');
  assert.equal(room.data.status, 'playing');
});

test('非當前玩家、非法走步與過期操作被拒', () => {
  const { room } = setup();
  join(room, 'gomoku');
  start(room);
  assert.equal(errorOf(say(room, 1, 'move', { move: { r: 0, c: 0 }, ply: 0 })), 'not-your-turn');
  assert.equal(errorOf(say(room, 0, 'move', { move: { r: 99, c: 0 }, ply: 0 })), 'illegal-move');
  say(room, 0, 'move', { move: { r: 7, c: 7 }, ply: 0 });
  say(room, 1, 'move', { move: { r: 0, c: 0 }, ply: 1 });
  const stale = say(room, 0, 'move', { move: { r: 5, c: 5 }, ply: 0 });
  assert.equal(stale[0].msg.change, 'sync');
  assert.equal(room.data.state.ply, 2);
});

test('暗棋：任何送出的訊息都不含未翻開棋子的身分', () => {
  const { room } = setup('darkchess');
  join(room, 'darkchess');
  const out = [...start(room), ...say(room, 0, 'move', { move: { fr: 0, fc: 0, tr: 0, tc: 0 }, ply: 0 })];
  for (const { msg } of out.filter((o) => o.msg.type === 'state')) {
    for (const cell of msg.state.board.flat()) if (cell && !cell.revealed) assert.deepEqual(cell, { revealed: false });
    assert.equal(msg.state.captured.length, 0);
  }
});

test('斷線保留座位，可用憑證恢復；偽造憑證被拒', () => {
  const { room, clock } = setup();
  join(room, 'gomoku');
  start(room);
  const token = room.data.players[1].token;
  room.disconnect(1);
  clock.t += 30_000;
  assert.equal(errorOf(room.enter({ v: 2, type: 'resume', payload: { token: 'nope' } }, 'ABC234').out), 'session-expired');
  const back = room.enter({ v: 2, type: 'resume', payload: { token } }, 'ABC234');
  assert.equal(back.seat, 1);
  assert.ok(back.out.some((o) => o.msg.type === 'state'));
});

test('舊版協議被拒並提示重新整理', () => {
  assert.equal(errorOf(new Room().enter({ type: 'create', payload: { game: 'gomoku' } }, 'ABC234').out), 'bad-version');
});

test('斷線逾時判離開，對手獲勝', () => {
  const { room, clock } = setup();
  join(room, 'gomoku');
  start(room);
  room.disconnect(1);
  clock.t += RECONNECT_GRACE_MS;
  const out = room.tick();
  assert.ok(out.some((o) => o.msg.type === 'peer-left'));
  assert.ok(out.some((o) => o.msg.type === 'state' && o.msg.state.winner === 'black'));
  assert.equal(room.data.players[1], null);
});

test('走棋逾時與閒置關房', () => {
  const { room, clock } = setup('gomoku', { turnSeconds: 30 });
  join(room, 'gomoku');
  start(room);
  clock.t += 30_000;
  assert.ok(room.tick().some((o) => o.msg.state?.reason === 'timeout'));
  clock.t += ROOM_IDLE_MS;
  assert.ok(room.tick().some((o) => o.msg.type === 'closed'));
  assert.equal(room.data, null);
});

test('悔棋需對方同意；雙方同意即再戰', () => {
  const { room } = setup();
  join(room, 'gomoku');
  start(room);
  say(room, 0, 'move', { move: { r: 7, c: 7 }, ply: 0 });
  say(room, 0, 'offer', { kind: 'undo' });
  assert.equal(room.data.state.ply, 1);
  say(room, 1, 'answer', { kind: 'undo', accept: true });
  assert.equal(room.data.state.ply, 0);
  say(room, 1, 'resign');
  say(room, 0, 'offer', { kind: 'rematch' });
  say(room, 1, 'offer', { kind: 'rematch' });
  assert.equal(room.data.status, 'playing');
  assert.equal(room.data.gameNo, 2);
});

test('方塊：伺服器只轉送格式正確的盤面與攻擊', () => {
  const { room } = setup('tetris');
  join(room, 'tetris');
  start(room);
  const ok = say(room, 0, 'tetris', { kind: 'state', board: '.'.repeat(220), score: '<b>', lines: 1 });
  assert.equal(ok[0].to, 1);
  assert.equal(ok[0].msg.payload.score, 0);
  assert.equal(errorOf(say(room, 0, 'tetris', { kind: 'state', board: '<img>' })), 'bad-message');
  assert.deepEqual(say(room, 0, 'tetris', { kind: 'attack', lines: 999 }), []);
  assert.ok(say(room, 0, 'tetris', { kind: 'over' }).some((o) => o.msg.type === 'result' && o.msg.winnerSeat === 1));
});

test('夾娃娃機：同種子、各自回報、雙方完成後比分數；同分比個數，再戰會重置', () => {
  const { room } = setup('claw', { grip: 'hard' });
  assert.equal(room.data.settings.grip, 'hard');
  assert.equal(room.data.settings.turnSeconds, undefined);
  join(room, 'claw');
  const out = start(room);
  const begin = out.map((o) => o.msg).find((m) => m.type === 'start');
  assert.ok(Number.isInteger(begin.seed) && begin.startsIn === 3000);
  // 中途分數轉給對手；不合理的數字被拒絕
  const mid = say(room, 0, 'claw', { kind: 'score', points: 3, prizes: 2, used: 2 });
  assert.deepEqual(mid, [{ to: 1, msg: { type: 'claw', from: 0, payload: { kind: 'score', points: 3, prizes: 2, used: 2 } } }]);
  assert.equal(errorOf(say(room, 0, 'claw', { kind: 'score', points: 999, prizes: 1 })), 'bad-message');
  assert.equal(errorOf(say(room, 0, 'claw', { kind: 'win', points: 1, prizes: 1 })), 'bad-message');
  assert.equal(errorOf(say(room, 0, 'ready', {}) ?? []), 'bad-state');
  // 一方完成不會結束；重複回報被忽略
  assert.equal(say(room, 0, 'claw', { kind: 'done', points: 5, prizes: 3 }).some((o) => o.msg.type === 'result'), false);
  assert.deepEqual(say(room, 0, 'claw', { kind: 'done', points: 40, prizes: 9 }), []);
  const end = say(room, 1, 'claw', { kind: 'done', points: 4, prizes: 4 });
  assert.equal(end.find((o) => o.msg.type === 'result').msg.winnerSeat, 0);
  assert.equal(room.data.status, 'ended');
  // 同分比個數；個數也相同為和局
  say(room, 0, 'offer', { kind: 'rematch' });
  assert.equal(say(room, 1, 'offer', { kind: 'rematch' }).some((o) => o.msg.type === 'start'), true);
  assert.equal(room.data.clawDone, null);
  say(room, 0, 'claw', { kind: 'done', points: 4, prizes: 2 });
  assert.equal(say(room, 1, 'claw', { kind: 'done', points: 4, prizes: 3 }).find((o) => o.msg.type === 'result').msg.winnerSeat, 1);
  say(room, 0, 'offer', { kind: 'rematch' });
  say(room, 1, 'offer', { kind: 'rematch' });
  say(room, 0, 'claw', { kind: 'done', points: 0, prizes: 0 });
  assert.equal(say(room, 1, 'claw', { kind: 'done', points: 0, prizes: 0 }).find((o) => o.msg.type === 'result').msg.winnerSeat, 'draw');
});

test('保齡球：伺服器依投球序列計分，序列不合規則會被拒絕', () => {
  const { room } = setup('bowling', { lane: 'hard' });
  assert.equal(room.data.settings.lane, 'hard');
  assert.equal(room.data.settings.turnSeconds, undefined);
  join(room, 'bowling');
  const begin = start(room).map((o) => o.msg).find((m) => m.type === 'start');
  assert.ok(Number.isInteger(begin.seed) && begin.startsIn === 3000);
  const perfect = Array(12).fill(10);
  const gutters = Array(20).fill(0);
  // 中途回報會轉給對手，並附上伺服器算的總分
  const mid = say(room, 0, 'bowling', { kind: 'roll', rolls: [10, 10] });
  assert.deepEqual(mid, [{ to: 1, msg: { type: 'bowling', from: 0, payload: { kind: 'score', rolls: [10, 10], total: 0 } } }]);
  // 不合規則：同一格超過十瓶、負數、改寫已回報的球、未打完就說完成、型別錯誤
  assert.equal(errorOf(say(room, 0, 'bowling', { kind: 'roll', rolls: [10, 10, 7, 6] })), 'bad-message');
  assert.equal(errorOf(say(room, 0, 'bowling', { kind: 'roll', rolls: [10, -1] })), 'bad-message');
  assert.equal(errorOf(say(room, 0, 'bowling', { kind: 'roll', rolls: [9, 1] })), 'bad-message');
  assert.equal(errorOf(say(room, 0, 'bowling', { kind: 'roll', rolls: [10] })), 'bad-message');
  assert.equal(errorOf(say(room, 0, 'bowling', { kind: 'done', rolls: [10, 10, 2] })), 'bad-message');
  assert.equal(errorOf(say(room, 0, 'bowling', { kind: 'roll', rolls: 'abc' })), 'bad-message');
  assert.equal(errorOf(say(room, 0, 'bowling', { kind: 'win', rolls: [10, 10, 2] })), 'bad-message');
  assert.equal(errorOf(say(room, 0, 'bowling', { kind: 'roll', rolls: Array(30).fill(0) })), 'bad-message');
  // 一方打完不會結束；之後再傳同樣的內容被忽略
  const first = say(room, 0, 'bowling', { kind: 'done', rolls: perfect });
  assert.deepEqual(first.map((o) => o.msg.type), ['bowling']);
  assert.deepEqual(say(room, 0, 'bowling', { kind: 'done', rolls: perfect }), []);
  const end = say(room, 1, 'bowling', { kind: 'done', rolls: gutters });
  assert.equal(end.find((o) => o.msg.type === 'result').msg.winnerSeat, 0);
  assert.equal(room.data.status, 'ended');
  // 再戰會重置；同分為和局，分高者勝（不看誰先打完）
  say(room, 0, 'offer', { kind: 'rematch' });
  assert.equal(say(room, 1, 'offer', { kind: 'rematch' }).some((o) => o.msg.type === 'start'), true);
  assert.equal(room.data.bowl, null);
  say(room, 1, 'bowling', { kind: 'done', rolls: [...Array(18).fill(1), 5, 5, 5] });
  assert.equal(say(room, 0, 'bowling', { kind: 'done', rolls: [...Array(18).fill(1), 4, 4] }).find((o) => o.msg.type === 'result').msg.winnerSeat, 1);
  say(room, 0, 'offer', { kind: 'rematch' });
  say(room, 1, 'offer', { kind: 'rematch' });
  say(room, 1, 'bowling', { kind: 'done', rolls: gutters });
  assert.equal(say(room, 0, 'bowling', { kind: 'done', rolls: gutters }).find((o) => o.msg.type === 'result').msg.winnerSeat, 'draw');
});

test('夾娃娃機：對手離開時留下的人獲勝', () => {
  const { room } = setup('claw');
  join(room, 'claw');
  start(room);
  const out = say(room, 1, 'leave');
  assert.equal(out.find((o) => o.msg.type === 'result').msg.winnerSeat, 0);
});

test('打磚塊：各自打完後比分數，同分比關卡；分數只能增加', () => {
  const { room } = setup('breakout', { diff: 'hard' });
  assert.equal(room.data.settings.diff, 'hard');
  assert.equal(room.data.settings.turnSeconds, undefined);
  join(room, 'breakout');
  const begin = start(room).map((o) => o.msg).find((m) => m.type === 'start');
  assert.ok(Number.isInteger(begin.seed) && begin.startsIn === 3000);
  const mid = say(room, 0, 'breakout', { kind: 'score', score: 120, level: 1 });
  assert.deepEqual(mid, [{ to: 1, msg: { type: 'breakout', from: 0, payload: { kind: 'score', score: 120, level: 1, done: false } } }]);
  // 不合規則：負數、小數、過大、未知類型、分數倒退
  for (const bad of [{ score: -1, level: 1 }, { score: 1.5, level: 1 }, { score: 9e9, level: 1 }, { score: 5, level: 0 }, { score: 'a', level: 1 }, { score: 5 }]) {
    assert.equal(errorOf(say(room, 0, 'breakout', { kind: 'score', ...bad })), 'bad-message');
  }
  assert.equal(errorOf(say(room, 0, 'breakout', { kind: 'win', score: 5, level: 1 })), 'bad-message');
  assert.equal(errorOf(say(room, 0, 'breakout', { kind: 'score', score: 100, level: 1 })), 'bad-message');
  assert.equal(errorOf(say(room, 0, 'breakout', { kind: 'score', score: 130, level: 1 })), undefined);
  // 一方打完不會結束；之後再傳被忽略
  const first = say(room, 0, 'breakout', { kind: 'done', score: 800, level: 2 });
  assert.deepEqual(first.map((o) => o.msg.type), ['breakout']);
  assert.deepEqual(say(room, 0, 'breakout', { kind: 'done', score: 9000, level: 5 }), []);
  const end = say(room, 1, 'breakout', { kind: 'done', score: 500, level: 3 });
  assert.equal(end.find((o) => o.msg.type === 'result').msg.winnerSeat, 0);
  assert.equal(room.data.status, 'ended');
  // 再戰：同分比關卡，關卡也相同才是和局
  say(room, 0, 'offer', { kind: 'rematch' }); say(room, 1, 'offer', { kind: 'rematch' });
  say(room, 0, 'breakout', { kind: 'done', score: 400, level: 2 });
  assert.equal(say(room, 1, 'breakout', { kind: 'done', score: 400, level: 3 }).find((o) => o.msg.type === 'result').msg.winnerSeat, 1);
  say(room, 0, 'offer', { kind: 'rematch' }); say(room, 1, 'offer', { kind: 'rematch' });
  say(room, 0, 'breakout', { kind: 'done', score: 400, level: 2 });
  assert.equal(say(room, 1, 'breakout', { kind: 'done', score: 400, level: 2 }).find((o) => o.msg.type === 'result').msg.winnerSeat, 'draw');
});
