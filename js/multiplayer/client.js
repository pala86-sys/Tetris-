/** 房間 WebSocket 用戶端：單一連線、指數退避重連、以憑證恢復座位 */
import { PROTOCOL_VERSION } from '../../shared/protocol.js';

/** 判斷 WebSocket 位址（本機 Node 3001、wrangler dev 8787、其他本機前端埠、正式站同網域） */
export function getWsBase(override = '') {
  const custom = override?.trim();
  if (custom) return custom.replace(/\/+$/, '');
  const { protocol, hostname, host, port } = location;
  if (protocol === 'https:') return `wss://${host}`;
  // 前端由其他靜態開發伺服器提供時，WebSocket 走本機預設的 3001
  if (['3000', '3456', '5173', '5500', '8080'].includes(port)) return `ws://${hostname}:3001`;
  return `ws://${host}`;
}

const key = (code) => `arena-room-${code}`;
export const savedSession = (code) => {
  try {
    return JSON.parse(sessionStorage.getItem(key(code)) || 'null');
  } catch {
    return null;
  }
};

const RETRY_LIMIT_MS = 60_000;
const PING_MS = 25_000;

export class RoomClient {
  constructor({ serverUrl = '' } = {}) {
    this.base = getWsBase(serverUrl);
    this.handlers = new Map();
    this.ws = null;
    this.code = null;
    this.token = null;
    this.room = null;
    this.seat = null;
    this.lastState = null;
    this.lastStart = null;
    this.status = 'idle';
    this.attempt = 0;
    this.lostAt = null;
    this.timers = {};
    this.closed = false;
    this.onVisible = () => {
      if (!document.hidden && this.status === 'reconnecting') this.open(this.resumeMessage());
    };
    document.addEventListener('visibilitychange', this.onVisible);
    addEventListener('online', this.onVisible);
  }

  on(type, fn) {
    if (!this.handlers.has(type)) this.handlers.set(type, new Set());
    this.handlers.get(type).add(fn);
    return () => this.handlers.get(type)?.delete(fn);
  }

  emit(type, data) {
    for (const fn of [...(this.handlers.get(type) || [])]) fn(data);
  }

  setStatus(status) {
    this.status = status;
    this.emit('status', status);
  }

  create(game, settings, profile) {
    this.open({ type: 'create', payload: { game, settings, name: profile.name, avatar: profile.avatar } }, '?create=1');
  }

  join(code, game, profile) {
    this.code = code;
    const saved = savedSession(code);
    if (saved) {
      this.token = saved.token;
      this.fallback = { type: 'join', payload: { game, name: profile.name, avatar: profile.avatar } };
      this.open(this.resumeMessage());
    } else {
      this.open({ type: 'join', payload: { game, name: profile.name, avatar: profile.avatar } });
    }
  }

  resumeMessage() {
    return { type: 'resume', payload: { token: this.token } };
  }

  /** 對局識別：房號 + 局數 + 本次憑證，重新整理後仍相同（避免重複結算） */
  startedKey(gameNo) {
    return `${gameNo}:${String(this.token).slice(0, 8)}`;
  }

  dropSocket() {
    const ws = this.ws;
    if (!ws) return;
    this.ws = null;
    ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null;
    try {
      ws.close();
    } catch {
      // 尚未建立完成
    }
  }

  open(hello, query = `?room=${this.code}`) {
    if (this.closed) return;
    clearTimeout(this.timers.retry);
    this.dropSocket();
    if (this.status !== 'reconnecting') this.setStatus('connecting');
    let ws;
    try {
      ws = new WebSocket(`${this.base}/ws${query}`);
    } catch {
      this.fail('伺服器位址無法使用');
      return;
    }
    this.ws = ws;
    ws.onopen = () => {
      ws.send(JSON.stringify({ v: PROTOCOL_VERSION, ...hello }));
      clearInterval(this.timers.ping);
      this.timers.ping = setInterval(() => this.ping(), PING_MS);
    };
    ws.onmessage = (e) => {
      let msg;
      try {
        msg = JSON.parse(e.data);
      } catch {
        return;
      }
      this.receive(msg);
    };
    ws.onclose = (e) => this.onClose(e);
    ws.onerror = () => {};
  }

  ping() {
    if (this.ws?.readyState !== 1) return;
    this.ws.send('{"type":"ping"}');
    clearTimeout(this.timers.pong);
    // 半開連線：10 秒沒回應就重連
    this.timers.pong = setTimeout(() => {
      this.dropSocket();
      this.onClose({ code: 1006 });
    }, 10_000);
  }

  receive(msg) {
    clearTimeout(this.timers.pong);
    switch (msg.type) {
      case 'pong':
        return;
      case 'joined':
        this.token = msg.token;
        this.seat = msg.seat;
        this.code = msg.room.code;
        this.room = msg.room;
        this.attempt = 0;
        this.lostAt = null;
        sessionStorage.setItem(key(this.code), JSON.stringify({ token: msg.token, game: msg.room.game }));
        this.setStatus('open');
        this.emit('joined', msg);
        this.emit('room', msg.room);
        return;
      case 'room':
        this.room = msg.room;
        this.seat = msg.room.you;
        this.emit('room', msg.room);
        return;
      case 'state':
        this.lastState = msg;
        break;
      case 'start':
        this.lastStart = msg;
        break;
      case 'error':
        if (msg.code === 'session-expired' && this.fallback) {
          sessionStorage.removeItem(key(this.code));
          const hello = this.fallback;
          this.fallback = null;
          this.token = null;
          this.open(hello);
          return;
        }
        if (msg.fatal) sessionStorage.removeItem(key(this.code));
        this.emit('error', msg);
        if (msg.fatal || !this.token) this.close(false);
        return;
      case 'closed':
        sessionStorage.removeItem(key(this.code));
        this.emit('error', { message: msg.message, fatal: true });
        this.close(false);
        return;
      default:
    }
    this.emit(msg.type, msg);
  }

  onClose(e) {
    clearInterval(this.timers.ping);
    clearTimeout(this.timers.pong);
    this.ws = null;
    if (this.closed) return;
    if (e.code === 4000) {
      this.fail('已在另一個分頁或裝置接手此座位');
      return;
    }
    if (!this.token) {
      this.fail('無法連線到伺服器，請檢查網路後再試');
      return;
    }
    this.lostAt ??= Date.now();
    if (Date.now() - this.lostAt > RETRY_LIMIT_MS) {
      sessionStorage.removeItem(key(this.code));
      this.fail('重新連線逾時，對局已結束');
      return;
    }
    this.setStatus('reconnecting');
    const delay = Math.min(8000, 500 * 2 ** this.attempt++) * (0.7 + Math.random() * 0.6);
    this.timers.retry = setTimeout(() => this.open(this.resumeMessage()), delay);
  }

  fail(message) {
    this.emit('error', { message, fatal: true });
    this.close(false);
  }

  /** 回傳是否已送出 */
  send(type, payload = {}) {
    if (this.ws?.readyState !== 1 || this.status !== 'open') return false;
    this.ws.send(JSON.stringify({ type, payload }));
    return true;
  }

  /** leave=true：主動離開並放棄座位 */
  close(leave = true) {
    if (this.closed) return;
    if (leave) {
      this.send('leave');
      if (this.code) sessionStorage.removeItem(key(this.code));
    }
    this.closed = true;
    clearTimeout(this.timers.retry);
    clearTimeout(this.timers.pong);
    clearInterval(this.timers.ping);
    document.removeEventListener('visibilitychange', this.onVisible);
    removeEventListener('online', this.onVisible);
    this.dropSocket();
    this.setStatus('closed');
  }
}
