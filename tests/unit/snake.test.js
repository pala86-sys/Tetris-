import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, turn, step, TARGET, SIZE } from '../../js/games/snake/engine.js';
import { chooseDir } from '../../js/games/snake/ai.js';
import { Room } from '../../server/room-core.js';

const at = (x, y) => y * SIZE + x;

test('貪食蛇：吃果實加長，果實不落在蛇身或牆上', () => {
  const g = createGame({ seed: 7, variant: 'maze' });
  g.food = at(6, 8);
  assert.deepEqual(step(g), [{ type: 'eat', snake: 0 }]);
  assert.equal(g.snakes[0].body.length, 4);
  assert.ok(!g.snakes[0].body.includes(g.food) && !g.walls.includes(g.food));
});

test('貪食蛇：不能回頭；撞牆結束，穿牆模式從另一側出現', () => {
  for (const [variant, over] of [['classic', true], ['wrap', false]]) {
    const g = createGame({ seed: 1, variant });
    assert.equal(turn(g, 0, 'left'), false);
    g.food = at(0, 0);
    for (let i = 0; i < SIZE - 5; i++) step(g);
    assert.equal(g.over, over, variant);
    if (!over) assert.equal(g.snakes[0].body[0], at(0, 8));
  }
});

test('貪食蛇對戰：正面相撞比果實數；先達目標者勝', () => {
  const head = createGame({ seed: 1, players: 2 });
  head.food = at(0, 0);
  head.snakes[0].body = [at(6, 5), at(5, 5), at(4, 5)];
  head.snakes[1].body = [at(8, 5), at(9, 5), at(10, 5)];
  const behind = structuredClone(head);
  step(head);
  assert.equal(head.winner, 'draw');
  // 落後方對撞不能逼和
  behind.snakes[0].food = 3;
  behind.snakes[1].food = 10;
  step(behind);
  assert.equal(behind.winner, 1);
  const race = createGame({ seed: 1, players: 2 });
  race.snakes[0].food = TARGET - 1;
  race.food = at(5, 6);
  step(race);
  assert.equal(race.winner, 0);
});

test('貪食蛇對撞不死：頭對頭雙方停住，AI 會自行繞開', () => {
  for (const gap of [2, 1]) {
    const g = createGame({ seed: 1, players: 2, bounce: true });
    g.food = at(0, 0);
    g.snakes[0].body = [at(6, 5), at(5, 5), at(4, 5)];
    g.snakes[1].body = [at(6 + gap, 5), at(7 + gap, 5), at(8 + gap, 5)];
    assert.deepEqual(step(g).map((e) => e.type), ['bump', 'bump']);
    assert.ok(!g.over && g.snakes[0].body[0] === at(6, 5));
    turn(g, 1, chooseDir(g, 1, 'normal', () => 0.99));
    assert.deepEqual(step(g).filter((e) => e.type === 'crash' && e.snake === 1), []);
  }
});

test('貪食蛇 AI：單獨練習能持續吃到果實', () => {
  const g = createGame({ seed: 5 });
  for (let i = 0; i < 600 && !g.over; i++) {
    turn(g, 0, chooseDir(g, 0, 'hard'));
    step(g);
  }
  assert.ok(g.snakes[0].food >= 20, `只吃到 ${g.snakes[0].food}`);
});

test('房間：貪食蛇只轉送合法盤面，撞到與達標由先回報者成立', () => {
  const room = new Room(null, { now: () => 1000, token: () => 't', random: () => 0.5 });
  room.enter({ v: 2, type: 'create', payload: { game: 'snake', settings: { speed: 'hard' } } }, 'ABC234');
  room.enter({ v: 2, type: 'join', payload: { game: 'snake' } }, 'ABC234');
  assert.deepEqual(room.data.settings, { speed: 'hard' });
  const say = (seat, type, payload) => room.handle(seat, { type, payload });
  say(1, 'ready');
  assert.ok(say(0, 'start').some((o) => o.msg.type === 'start'));
  const [relay] = say(0, 'snake', { kind: 'state', body: [1, 2], dir: 'up', food: 3, score: 1 });
  assert.equal(relay.to, 1);
  assert.equal(say(0, 'snake', { kind: 'state', body: [999], dir: 'up' })[0].msg.code, 'bad-message');
  assert.equal(say(0, 'move', { move: {} })[0].msg.code, 'bad-state');
  assert.equal(say(1, 'snake', { kind: 'win' }).find((o) => o.msg.type === 'result').msg.winnerSeat, 1);
  assert.equal(room.data.status, 'ended');
});
