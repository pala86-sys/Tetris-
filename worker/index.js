/**
 * Cloudflare Workers 版伺服器。
 * 一個房間一個 Durable Object 實例（以房號命名），房間邏輯與 Node 版共用。
 * 類別名稱沿用 Lobby，因此不需要新的 migration。
 */
import { DurableObject } from 'cloudflare:workers';
import { Room } from '../server/room-core.js';
import {
  createBucket, isRoomCode, normalizeRoomCode, parseMessage, randomRoomCode, MAX_MESSAGE_BYTES,
} from '../shared/protocol.js';

function originAllowed(request) {
  const origin = request.headers.get('Origin');
  if (!origin) return true;
  try {
    const url = new URL(origin);
    return url.host === new URL(request.url).host || ['localhost', '127.0.0.1'].includes(url.hostname);
  } catch {
    return false;
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      if (!originAllowed(request)) return new Response('Forbidden', { status: 403 });
      const creating = url.searchParams.get('create') === '1';
      let code = normalizeRoomCode(url.searchParams.get('room'));
      if (!creating && !isRoomCode(code)) return new Response('Bad room code', { status: 400 });
      // 建房時抽房號；撞到使用中的房間就重抽
      for (let attempt = 0; attempt < 5; attempt++) {
        if (creating) code = randomRoomCode();
        const target = new URL(url);
        target.searchParams.set('room', code);
        const response = await env.LOBBY.get(env.LOBBY.idFromName(code)).fetch(new Request(target, request));
        if (response.status !== 409 || !creating) return response;
      }
      return new Response('Busy', { status: 503 });
    }
    if (url.pathname === '/health') return Response.json({ ok: true });
    return env.ASSETS.fetch(request);
  },
};

const send = (ws, msg) => {
  try {
    ws.send(JSON.stringify(msg));
  } catch {
    // 連線已關閉
  }
};

/**
 * WebSocket Hibernation：閒置時物件會從記憶體卸載。
 * 房間狀態存於 storage，座位資訊附在各連線上。
 */
export class Lobby extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.room = null;
    this.buckets = new WeakMap();
    ctx.blockConcurrencyWhile(async () => {
      this.room = new Room((await ctx.storage.get('room')) || null);
    });
    // 心跳由執行環境自動回覆，不喚醒物件
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"type":"ping"}', '{"type":"pong"}'));
  }

  async fetch(request) {
    const params = new URL(request.url).searchParams;
    if (params.get('create') === '1' && this.room.data) return new Response('Code taken', { status: 409 });
    // 同一房間最多同時 6 條連線（含尚未入座）
    if (this.ctx.getWebSockets().length >= 6) return new Response('Too many connections', { status: 429 });
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ code: params.get('room'), seat: null, failures: 0 });
    return new Response(null, { status: 101, webSocket: client });
  }

  socketFor(seat) {
    return this.ctx.getWebSockets().find((ws) => ws.deserializeAttachment()?.seat === seat);
  }

  deliver(out, sender) {
    for (const { to, msg } of out) {
      if (to === null) send(sender, msg);
      else if (to === 'all') {
        for (const ws of this.ctx.getWebSockets()) {
          if (ws.deserializeAttachment()?.seat !== null) send(ws, msg);
        }
      } else {
        const ws = this.socketFor(to);
        if (ws) send(ws, msg);
      }
    }
  }

  /** 有變動才寫入，並設定下一次鬧鐘 */
  async persist() {
    if (!this.room.dirty) return;
    this.room.dirty = false;
    if (!this.room.data) {
      for (const ws of this.ctx.getWebSockets()) {
        const meta = ws.deserializeAttachment();
        if (meta) ws.serializeAttachment({ ...meta, seat: null });
      }
      await this.ctx.storage.deleteAlarm();
      await this.ctx.storage.deleteAll();
      return;
    }
    await this.ctx.storage.put('room', this.room.data);
    const next = this.room.nextDeadline();
    const current = await this.ctx.storage.getAlarm();
    // 較晚的期限留待鬧鐘觸發時再重設，減少寫入
    if (current === null || next < current) await this.ctx.storage.setAlarm(next);
  }

  async webSocketMessage(ws, raw) {
    const meta = ws.deserializeAttachment();
    if (!meta) return;
    let allow = this.buckets.get(ws);
    if (!allow) this.buckets.set(ws, (allow = createBucket()));
    if (!allow()) {
      send(ws, { type: 'error', code: 'rate-limit', message: '操作太頻繁，請稍候' });
      return;
    }
    const msg = typeof raw === 'string' && raw.length <= MAX_MESSAGE_BYTES ? parseMessage(raw) : null;
    if (!msg) {
      send(ws, { type: 'error', code: 'bad-message', message: '無效的訊息格式' });
      return;
    }

    if (meta.seat === null) {
      const { seat, out } = this.room.enter(msg, meta.code);
      if (seat === null) {
        this.deliver(out, ws);
        const failures = meta.failures + 1;
        ws.serializeAttachment({ ...meta, failures });
        if (failures >= 5) ws.close(1008, 'too many attempts');
        return;
      }
      const previous = this.socketFor(seat);
      if (previous && previous !== ws) {
        previous.serializeAttachment({ ...previous.deserializeAttachment(), seat: null });
        previous.close(4000, 'replaced');
      }
      ws.serializeAttachment({ ...meta, seat });
      this.deliver(out, ws);
    } else {
      const out = this.room.handle(meta.seat, msg);
      this.deliver(out, ws);
      if (msg.type === 'leave') ws.serializeAttachment({ ...meta, seat: null });
    }
    await this.persist();
  }

  async alarm() {
    this.deliver(this.room.tick());
    this.room.dirty = false;
    if (!this.room.data) {
      await this.ctx.storage.deleteAll();
      return;
    }
    await this.ctx.storage.put('room', this.room.data);
    await this.ctx.storage.setAlarm(Math.max(Date.now() + 1000, this.room.nextDeadline()));
  }

  async drop(ws) {
    const meta = ws.deserializeAttachment();
    if (!meta || meta.seat === null) return;
    ws.serializeAttachment({ ...meta, seat: null });
    this.deliver(this.room.disconnect(meta.seat));
    await this.persist();
  }

  async webSocketClose(ws) {
    await this.drop(ws);
    try {
      ws.close(1000);
    } catch {
      // 已經關閉
    }
  }

  async webSocketError(ws) {
    await this.drop(ws);
  }
}
