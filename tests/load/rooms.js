// 本機負載測試：node tests/load/rooms.js（只連 localhost，不得用於正式站）
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const root = fileURLToPath(new URL('../../', import.meta.url));
let base = process.env.WS_URL;
if (base && !/^ws:\/\/(localhost|127\.0\.0\.1)[:/]/.test(`${base}/`)) throw new Error('負載測試只允許本機位址');
let server;
if (!base) {
  server = spawn(process.execPath, ['server/index.js'], { cwd: root, env: { ...process.env, PORT: '3959' } });
  await new Promise((resolve, reject) => { server.stdout.once('data', resolve); server.once('exit', reject); });
  base = 'ws://localhost:3959';
}

function open(query) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${base}/ws${query}`);
    const queue = [];
    let waiter = null;
    ws.on('message', (raw) => { queue.push(JSON.parse(raw.toString())); waiter?.(); });
    ws.until = (test) => new Promise((res, rej) => {
      const timer = setTimeout(() => rej(new Error('timeout')), 8000);
      const scan = () => {
        while (queue.length) {
          const msg = queue.shift();
          if (test(msg)) { clearTimeout(timer); waiter = null; res(msg); return; }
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

async function room(latencies) {
  const host = await open('?create=1');
  host.say('create', { game: 'gomoku' });
  const { room: info } = await host.until((m) => m.type === 'joined');
  const guest = await open(`?room=${info.code}`);
  guest.say('join', { game: 'gomoku' });
  await guest.until((m) => m.type === 'joined');
  guest.say('ready');
  await host.until((m) => m.type === 'room' && m.room.players[1]?.ready);
  host.say('start');
  await guest.until((m) => m.type === 'state');
  const seats = [host, guest];
  // 黑棋走第 0 列與第 2 列、白棋走第 1 列，雙方都不成五
  for (let ply = 0; ply < 8; ply++) {
    const mover = seats[ply % 2];
    const began = performance.now();
    mover.say('move', { move: { r: ply % 2, c: Math.floor(ply / 2) * 2 }, ply });
    await seats[1 - (ply % 2)].until((m) => m.type === 'state' && m.state.ply === ply + 1);
    latencies.push(performance.now() - began);
  }
  host.say('leave');
  guest.say('leave');
  host.close();
  guest.close();
}

const pct = (list, p) => list[Math.min(list.length - 1, Math.floor(list.length * p))]?.toFixed(1);
console.log(`目標 ${base}`);
console.log('房間數 | 成功 | 失敗 | 走步延遲 p50 / p95 / 最大 (ms) | 耗時 (ms)');
for (const count of [5, 10, 25, 50]) {
  const latencies = [];
  const began = performance.now();
  const results = await Promise.allSettled(Array.from({ length: count }, () => room(latencies)));
  const failed = results.filter((r) => r.status === 'rejected');
  latencies.sort((a, b) => a - b);
  console.log(`${count} | ${count - failed.length} | ${failed.length} | ${pct(latencies, 0.5)} / ${pct(latencies, 0.95)} / ${pct(latencies, 1)} | ${Math.round(performance.now() - began)}`);
  if (failed.length) console.log('  首個錯誤:', failed[0].reason.message);
}
server?.kill();
process.exit(0);
