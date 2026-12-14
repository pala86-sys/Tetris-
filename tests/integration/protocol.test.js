// 協議 v2 整合測試。預設啟動 Node 版；設定 WS_URL（例如 ws://localhost:8787）可改測 wrangler dev。
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const root = fileURLToPath(new URL('../../', import.meta.url));
let base = process.env.WS_URL;
let server;

before(async () => {
  if (base) return;
  const port = 3900 + Math.floor(Math.random() * 90);
  server = spawn(process.execPath, ['server/index.js'], { cwd: root, env: { ...process.env, PORT: String(port) } });
  await new Promise((resolve, reject) => {
    server.stdout.once('data', resolve);
    server.once('exit', reject);
  });
  base = `ws://localhost:${port}`;
});
after(() => server?.kill());

function open(query, options) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${base}/ws${query}`, options);
    const queue = [];
    let waiter = null;
    ws.on('message', (raw) => {
      queue.push(JSON.parse(raw.toString()));
      waiter?.();
    });
    /** 取得下一個指定類型的訊息（略過其他） */
    ws.until = (type, match = () => true) => new Promise((res, rej) => {
      const timer = setTimeout(() => rej(new Error(`逾時未收到 ${type}`)), 4000);
      const scan = () => {
        while (queue.length) {
          const msg = queue.shift();
          if (msg.type === type && match(msg)) {
            clearTimeout(timer);
            waiter = null;
            res(msg);
            return;
          }
        }
        waiter = scan;
      };
      scan();
    });
    ws.say = (type, payload) => ws.send(JSON.stringify({ v: 2, type, payload }));
    ws.on('open', () => resolve(ws));
    ws.on('error', reject);
  });
}

async function createRoom(game, settings) {
  const host = await open('?create=1');
  host.say('create', { game, settings, name: '房主' });
  const joined = await host.until('joined');
  return { host, code: joined.room.code, token: joined.token };
}

async function joinRoom(code, game) {
  const ws = await open(`?room=${code}`);
  ws.say('join', { game, name: '客人' });
  return ws;
}

async function pair(game, settings) {
  const room = await createRoom(game, settings);
  const guest = await joinRoom(room.code, game);
  const joined = await guest.until('joined');
  guest.say('ready');
  await room.host.until('room', (m) => m.room.players[1]?.ready);
  return { ...room, guest, guestToken: joined.token };
}

const closeAll = (...sockets) => sockets.forEach((ws) => ws.close());

test('建房、加入、準備、開戰、走棋同步', async () => {
  const { host, guest, code } = await pair('gomoku');
  assert.match(code, /^[A-Z2-9]{6}$/);
  host.say('start');
  const a = await host.until('state');
  const b = await guest.until('state');
  assert.equal(a.color, 'black');
  assert.equal(b.color, 'white');
  host.say('move', { move: { r: 7, c: 7 }, ply: 0 });
  const seen = await guest.until('state', (m) => m.state.ply === 1);
  assert.equal(seen.state.board[7][7], 'black');
  closeAll(host, guest);
});

test('房滿、不存在、遊戲不符', async () => {
  const { host, guest, code } = await pair('xiangqi');
  const third = await joinRoom(code, 'xiangqi');
  assert.equal((await third.until('error')).code, 'room-full');
  const missing = await joinRoom('ZZZZZZ', 'xiangqi');
  assert.equal((await missing.until('error')).code, 'not-found');
  const other = await createRoom('xiangqi');
  const wrong = await joinRoom(other.code, 'gomoku');
  const error = await wrong.until('error');
  assert.equal(error.code, 'wrong-game');
  assert.equal(error.game, 'xiangqi');
  closeAll(host, guest, third, missing, other.host, wrong);
});

test('房間彼此隔離', async () => {
  const one = await pair('othello');
  const two = await pair('othello');
  one.host.say('start');
  await one.guest.until('state');
  one.host.say('quick', { id: 0 });
  await one.guest.until('quick');
  await assert.rejects(Promise.race([two.guest.until('quick'), new Promise((_, reject) => setTimeout(() => reject(new Error('沒有串房')), 500))]), /沒有串房/);
  closeAll(one.host, one.guest, two.host, two.guest);
});

test('重複送出的走步只執行一次', async () => {
  const { host, guest } = await pair('gomoku');
  host.say('start');
  await host.until('state');
  host.say('move', { move: { r: 1, c: 1 }, ply: 0 });
  host.say('move', { move: { r: 2, c: 2 }, ply: 0 });
  const next = await guest.until('state', (m) => m.state.ply === 1);
  assert.equal(next.state.board[2][2], null);
  assert.equal((await host.until('error')).code, 'not-your-turn');
  closeAll(host, guest);
});

test('斷線後以憑證恢復座位', async () => {
  const { host, guest, code, guestToken } = await pair('gomoku');
  host.say('start');
  await guest.until('state');
  guest.terminate();
  await host.until('room', (m) => m.room.players[1]?.connected === false);
  const back = await open(`?room=${code}`);
  back.say('resume', { token: guestToken });
  assert.equal((await back.until('joined')).seat, 1);
  assert.equal((await back.until('state')).color, 'white');
  await host.until('room', (m) => m.room.players[1]?.connected === true);
  closeAll(host, back);
});

test('房主離開：對手接任房主並獲通知', async () => {
  const { host, guest } = await pair('gomoku');
  host.say('start');
  await guest.until('state');
  host.say('leave');
  assert.equal((await guest.until('peer-left')).reason, 'left');
  const room = await guest.until('room', (m) => m.room.hostSeat === 1);
  assert.equal(room.room.status, 'waiting');
  closeAll(host, guest);
});

test('結束後雙方同意再戰', async () => {
  const { host, guest } = await pair('othello');
  host.say('start');
  await guest.until('state');
  guest.say('resign');
  await host.until('state', (m) => m.state.winner === 'black');
  host.say('offer', { kind: 'rematch' });
  await guest.until('room', (m) => m.room.offer?.kind === 'rematch');
  guest.say('answer', { kind: 'rematch', accept: true });
  const again = await host.until('state', (m) => m.gameNo === 2);
  assert.equal(again.state.ply, 0);
  closeAll(host, guest);
});

test('壞訊息不使伺服器當掉；跨網域 Origin 被拒', async () => {
  const a = await open('?create=1');
  for (const bad of ['null', '{', '[1]', '{"type":1}']) a.send(bad);
  await new Promise((r) => setTimeout(r, 200));
  a.close();
  const b = await createRoom('gomoku');
  b.host.close();
  await assert.rejects(open('?create=1', { origin: 'https://evil.example' }));
});

test('訊息洪水會被限速或斷線，伺服器仍可用', async () => {
  const { host, guest } = await pair('gomoku');
  for (let i = 0; i < 300; i++) host.say('quick', { id: 0 });
  await new Promise((r) => setTimeout(r, 600));
  let received = 0;
  guest.on('message', () => received++);
  assert.ok(received < 300);
  const again = await createRoom('gomoku');
  closeAll(host, guest, again.host);
});
