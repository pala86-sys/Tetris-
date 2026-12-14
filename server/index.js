/** 本機版伺服器：靜態網頁 + 線上對戰（房間邏輯與 Cloudflare 版共用 room-core.js） */
import { createServer } from 'http';
import { readFile } from 'fs/promises';
import { join, extname, normalize, sep } from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer } from 'ws';
import { Room } from './room-core.js';
import { renderServiceWorker } from '../scripts/precache.js';
import {
  MAX_MESSAGE_BYTES, createBucket, isRoomCode, normalizeRoomCode, parseMessage, randomRoomCode,
} from '../shared/protocol.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PORT = Number(process.env.PORT) || 3001;
/** 只公開前端檔案 */
const PUBLIC_FILES = new Set(['index.html', 'manifest.webmanifest', 'sw.js']);
const PUBLIC_DIRS = new Set(['css', 'js', 'shared', 'assets']);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

/** @type {Map<string, {room: Room, sockets: any[], timer: any}>} */
const rooms = new Map();

const send = (ws, msg) => {
  if (ws?.readyState === 1) ws.send(JSON.stringify(msg));
};

function deliver(entry, out, sender) {
  for (const { to, msg } of out) {
    if (to === null) send(sender, msg);
    else if (to === 'all') entry.sockets.forEach((ws) => send(ws, msg));
    else send(entry.sockets[to], msg);
  }
}

/** 房間有變動後：重排喚醒時間、清掉已關閉的房間 */
function settle(code, entry) {
  clearTimeout(entry.timer);
  const next = entry.room.nextDeadline();
  if (next === null) {
    rooms.delete(code);
    entry.sockets.forEach((ws) => { if (ws) ws.seat = null; });
    return;
  }
  entry.timer = setTimeout(() => {
    deliver(entry, entry.room.tick());
    settle(code, entry);
  }, Math.max(0, next - Date.now()) + 5);
  entry.timer.unref?.();
}

const httpServer = createServer(async (req, res) => {
  try {
    const urlPath = decodeURIComponent(req.url.split('?')[0]);
    if (urlPath === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    const rel = normalize(urlPath === '/' ? 'index.html' : urlPath.slice(1));
    const [top, ...rest] = rel.split(sep);
    const allowed = rest.length ? PUBLIC_DIRS.has(top) : PUBLIC_FILES.has(top);
    if (!allowed || rel.includes('..')) throw new Error('not public');
    const data = rel === 'sw.js' ? await renderServiceWorker(ROOT) : await readFile(join(ROOT, rel));
    res.writeHead(200, {
      'Content-Type': MIME[extname(rel)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end('Not Found');
  }
});

/** 接受同主機，以及本機開發用的其他連接埠 */
function originAllowed(req) {
  const { origin, host } = req.headers;
  if (!origin) return true;
  try {
    const url = new URL(origin);
    return url.host === host || ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  } catch {
    return false;
  }
}

const wss = new WebSocketServer({
  server: httpServer,
  maxPayload: MAX_MESSAGE_BYTES,
  verifyClient: ({ req }) => originAllowed(req),
});

wss.on('connection', (ws, req) => {
  const params = new URL(req.url, 'http://localhost').searchParams;
  const creating = params.get('create') === '1';
  let code = normalizeRoomCode(params.get('room'));
  if (creating) {
    do code = randomRoomCode(); while (rooms.has(code));
  }
  const allow = createBucket();
  let failures = 0;
  ws.seat = null;
  ws.on('error', () => {});

  ws.on('message', (raw, isBinary) => {
    if (!allow()) {
      send(ws, { type: 'error', code: 'rate-limit', message: '操作太頻繁，請稍候' });
      return;
    }
    const msg = isBinary ? null : parseMessage(raw.toString());
    if (!msg) {
      send(ws, { type: 'error', code: 'bad-message', message: '無效的訊息格式' });
      return;
    }
    if (ws.seat === null) {
      if (!isRoomCode(code)) {
        send(ws, { type: 'error', code: 'not-found', message: '房間代碼格式不正確', fatal: true });
        return;
      }
      const entry = rooms.get(code) || { room: new Room(), sockets: [null, null], timer: null };
      const { seat, out } = entry.room.enter(msg, code);
      if (seat === null) {
        deliver(entry, out, ws);
        if (++failures >= 5) ws.close(1008);
        return;
      }
      const previous = entry.sockets[seat];
      if (previous && previous !== ws) {
        previous.seat = null;
        previous.close(4000, 'replaced');
      }
      ws.seat = seat;
      entry.sockets[seat] = ws;
      rooms.set(code, entry);
      deliver(entry, out, ws);
      settle(code, entry);
      return;
    }
    const entry = rooms.get(code);
    if (!entry) return;
    const seat = ws.seat;
    const out = entry.room.handle(seat, msg);
    deliver(entry, out, ws);
    if (msg.type === 'leave') {
      entry.sockets[seat] = null;
      ws.seat = null;
    }
    settle(code, entry);
  });

  ws.on('close', () => {
    const entry = rooms.get(code);
    if (!entry || ws.seat === null || entry.sockets[ws.seat] !== ws) return;
    entry.sockets[ws.seat] = null;
    deliver(entry, entry.room.disconnect(ws.seat));
    settle(code, entry);
  });
});

httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`Game Arena server listening on port ${PORT}`);
});
