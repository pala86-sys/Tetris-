/**
 * Cloudflare Workers 版伺服器：靜態網頁 + 線上對戰 WebSocket。
 * 訊息格式與 server/index.js（Node 版）相同，前端不需區分。
 */
import { DurableObject } from 'cloudflare:workers';

const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export default {
  async fetch(request, env) {
    if (request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      // 所有房間都在同一個 Durable Object，房間代碼才能跨連線找到彼此
      return env.LOBBY.get(env.LOBBY.idFromName('lobby')).fetch(request);
    }
    if (new URL(request.url).pathname === '/health') {
      return Response.json({ ok: true });
    }
    return env.ASSETS.fetch(request);
  },
};

function send(ws, type, payload = {}) {
  try {
    ws.send(JSON.stringify({ type, ...payload }));
  } catch {
    // 連線已關閉
  }
}

/**
 * 使用 WebSocket Hibernation：閒置時物件可從記憶體卸載，
 * 因此房間資訊不放在記憶體變數，而是附在每條連線上。
 * attachment: { roomId, playerIndex, ready }
 */
export class Lobby extends DurableObject {
  async fetch() {
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  members(roomId) {
    return this.ctx
      .getWebSockets()
      .filter((ws) => ws.deserializeAttachment()?.roomId === roomId);
  }

  peerOf(ws, roomId) {
    return this.members(roomId).find((other) => other !== ws) || null;
  }

  createRoomId() {
    let id;
    do {
      id = '';
      for (let i = 0; i < 6; i++) {
        id += ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)];
      }
    } while (this.members(id).length);
    return id;
  }

  /** 離開目前房間；房間隨之解散並通知對手。 */
  leaveRoom(ws) {
    const meta = ws.deserializeAttachment();
    if (!meta) return;
    ws.serializeAttachment(null);
    for (const other of this.members(meta.roomId)) {
      if (other === ws) continue;
      other.serializeAttachment(null);
      send(other, 'opponentLeft', { message: '對手已離開對戰' });
    }
  }

  webSocketMessage(ws, raw) {
    let msg;
    try {
      msg = JSON.parse(typeof raw === 'string' ? raw : new TextDecoder().decode(raw));
    } catch {
      send(ws, 'error', { message: '無效的訊息格式' });
      return;
    }

    const meta = ws.deserializeAttachment();

    switch (msg?.type) {
      case 'create': {
        this.leaveRoom(ws);
        const roomId = this.createRoomId();
        ws.serializeAttachment({ roomId, playerIndex: 0, ready: false });
        send(ws, 'created', { roomId, playerIndex: 0 });
        break;
      }

      case 'join': {
        this.leaveRoom(ws);
        const roomId = String(msg.roomId || '').toUpperCase().trim();
        const members = roomId ? this.members(roomId) : [];
        if (!members.length) {
          send(ws, 'error', { message: '找不到房間，請確認房間代碼' });
          return;
        }
        if (members.length >= 2) {
          send(ws, 'error', { message: '房間已滿' });
          return;
        }
        ws.serializeAttachment({ roomId, playerIndex: 1, ready: false });
        send(ws, 'joined', { roomId, playerIndex: 1 });
        send(members[0], 'opponentJoined', { message: '對手已加入！' });
        break;
      }

      case 'ready': {
        const peer = meta && this.peerOf(ws, meta.roomId);
        if (!peer) {
          send(ws, 'error', { message: '尚無對手加入' });
          return;
        }
        const peerMeta = peer.deserializeAttachment();
        if (peerMeta.ready) {
          const startAt = Date.now() + 3500;
          ws.serializeAttachment({ ...meta, ready: false });
          peer.serializeAttachment({ ...peerMeta, ready: false });
          send(ws, 'gameStart', { startAt });
          send(peer, 'gameStart', { startAt });
        } else {
          ws.serializeAttachment({ ...meta, ready: true });
          send(peer, 'opponentReady');
        }
        break;
      }

      case 'game':
      case 'gameOver': {
        const peer = meta && this.peerOf(ws, meta.roomId);
        if (!peer) return;
        const body = msg.type === 'game' ? { payload: msg.payload } : { reason: msg.reason };
        send(peer, msg.type, { from: meta.playerIndex, ...body });
        break;
      }

      default:
        send(ws, 'error', { message: '未知的訊息類型' });
    }
  }

  webSocketClose(ws) {
    this.leaveRoom(ws);
    try {
      ws.close(1000);
    } catch {
      // 已經關閉
    }
  }

  webSocketError(ws) {
    this.leaveRoom(ws);
  }
}
