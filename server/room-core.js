/**
 * 房間狀態機（Node 與 Cloudflare Workers 共用，不依賴任何傳輸層）。
 * 每個方法回傳要送出的訊息清單：[{ to: 0 | 1 | 'all', msg }]。
 * 狀態全部放在 this.data，可直接序列化保存。
 */
import { RULESETS } from '../shared/rules/index.js';
import { scoreCard, isComplete } from '../shared/rules/bowling.js';
import {
  GAME_NAMES, PROTOCOL_VERSION, QUICK_MESSAGES, RECONNECT_GRACE_MS, ROOM_IDLE_MS, REALTIME_GAMES,
  sanitizeAvatar, sanitizeName, sanitizeSettings,
} from '../shared/protocol.js';

const OFFERS = ['draw', 'undo', 'rematch'];
const HISTORY_LIMIT = 6;
const TETRIS_BOARD = /^[.IOTSZJLG]{220}$/;
const PIECES = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];
const SNAKE_CELLS = 17 * 17;
const DIRECTIONS = ['up', 'down', 'left', 'right'];

const error = (code, message, extra = {}) => ({ type: 'error', code, message, ...extra });
const int = (v, min, max) => (Number.isInteger(v) && v >= min && v <= max ? v : null);

function cleanTetrisState(p) {
  if (!TETRIS_BOARD.test(p.board)) return null;
  const a = p.active;
  const active = a && PIECES.includes(a.type) && int(a.rotation, 0, 3) !== null && int(a.x, -4, 12) !== null && int(a.y, -4, 24) !== null
    ? { type: a.type, rotation: a.rotation, x: a.x, y: a.y }
    : null;
  return {
    kind: 'state',
    board: p.board,
    active,
    hold: PIECES.includes(p.hold) ? p.hold : null,
    next: Array.isArray(p.next) ? p.next.filter((t) => PIECES.includes(t)).slice(0, 5) : [],
    score: int(p.score, 0, 1e9) ?? 0,
    lines: int(p.lines, 0, 1e6) ?? 0,
  };
}

function cleanSnakeState(p) {
  const cell = (v) => int(v, 0, SNAKE_CELLS - 1) !== null;
  if (!Array.isArray(p.body) || !p.body.length || p.body.length > SNAKE_CELLS || !p.body.every(cell) || !DIRECTIONS.includes(p.dir)) return null;
  return { kind: 'state', body: p.body, dir: p.dir, food: cell(p.food) ? p.food : -1, score: int(p.score, 0, SNAKE_CELLS) ?? 0, alive: p.alive !== false };
}

export class Room {
  constructor(data = null, { now = Date.now, random = Math.random, token } = {}) {
    this.data = data;
    this.now = now;
    this.random = random;
    this.token = token || (() => crypto.randomUUID());
    this.dirty = false;
  }

  get rules() {
    return RULESETS[this.data.game];
  }

  seatColor(seat) {
    return this.rules?.SEATS[seat] ?? null;
  }

  touch() {
    this.data.updatedAt = this.now();
    this.dirty = true;
  }

  snapshot(seat) {
    const d = this.data;
    return {
      code: d.code,
      game: d.game,
      settings: d.settings,
      status: d.status,
      gameNo: d.gameNo,
      hostSeat: d.hostSeat,
      protocol: PROTOCOL_VERSION,
      you: seat,
      players: d.players.map((p) => p && { name: p.name, avatar: p.avatar, ready: p.ready, connected: p.connected }),
      offer: d.offer,
    };
  }

  stateMessage(seat, change = 'sync') {
    const d = this.data;
    return {
      type: 'state',
      change,
      color: this.seatColor(seat),
      gameNo: d.gameNo,
      state: this.rules.view(d.state, this.seatColor(seat)),
      turnMsLeft: d.turnDeadline ? Math.max(0, d.turnDeadline - this.now()) : null,
    };
  }

  roomUpdates() {
    return [0, 1].filter((s) => this.data.players[s]).map((s) => ({ to: s, msg: { type: 'room', room: this.snapshot(s) } }));
  }

  stateUpdates(change) {
    if (!this.data.state) return [];
    return [0, 1].filter((s) => this.data.players[s]).map((s) => ({ to: s, msg: this.stateMessage(s, change) }));
  }

  makePlayer(msg, fallback) {
    return {
      token: this.token(),
      name: sanitizeName(msg.payload?.name, fallback),
      avatar: sanitizeAvatar(msg.payload?.avatar),
      ready: false,
      connected: true,
      lostAt: null,
    };
  }

  welcome(seat) {
    return { to: seat, msg: { type: 'joined', seat, token: this.data.players[seat].token, room: this.snapshot(seat) } };
  }

  /** 建立、加入或重連。回傳 { seat, out }；失敗時 seat 為 null。 */
  enter(msg, code) {
    const fail = (e) => ({ seat: null, out: [{ to: null, msg: e }] });
    const payload = msg.payload || {};

    if (msg.v !== PROTOCOL_VERSION) return fail(error('bad-version', '頁面版本過舊，請重新整理後再試', { fatal: true }));

    if (msg.type === 'create') {
      if (this.data) return fail(error('code-taken', '房號已被使用'));
      if (!Object.hasOwn(GAME_NAMES, payload.game)) return fail(error('bad-game', '不支援的遊戲'));
      const t = this.now();
      this.data = {
        code,
        game: payload.game,
        settings: sanitizeSettings(payload.game, payload.settings),
        status: 'waiting',
        hostSeat: 0,
        players: [null, null],
        state: null,
        history: [],
        offer: null,
        turnDeadline: null,
        turnLeft: null,
        gameNo: 0,
        createdAt: t,
        updatedAt: t,
      };
      this.data.players[0] = this.makePlayer(msg, '房主');
      this.dirty = true;
      return { seat: 0, out: [this.welcome(0)] };
    }

    if (!this.data) return fail(error('not-found', '找不到房間，請確認房間代碼或邀請連結是否已過期', { fatal: true }));
    const d = this.data;

    if (msg.type === 'resume') {
      const seat = d.players.findIndex((p) => p && p.token === payload.token);
      if (seat < 0) return fail(error('session-expired', '重連憑證已失效', { fatal: true }));
      d.players[seat].connected = true;
      d.players[seat].lostAt = null;
      if (d.turnLeft !== null && d.players.every((p) => p?.connected)) {
        d.turnDeadline = this.now() + d.turnLeft;
        d.turnLeft = null;
      }
      this.touch();
      const restart = REALTIME_GAMES.includes(d.game) && d.status === 'playing'
        ? [{ to: seat, msg: { type: 'start', gameNo: d.gameNo, seed: d.seed, startsIn: 0, resumed: true } }]
        : [];
      return { seat, out: [this.welcome(seat), ...this.roomUpdates(), ...restart, ...this.stateUpdates('sync')] };
    }

    if (msg.type === 'join') {
      if (payload.game && payload.game !== d.game) {
        return fail(error('wrong-game', `這個房間是「${GAME_NAMES[d.game]}」`, { game: d.game }));
      }
      const seat = d.players.findIndex((p) => !p);
      if (seat < 0) return fail(error('room-full', '房間已滿', { fatal: true }));
      d.players[seat] = this.makePlayer(msg, '挑戰者');
      d.status = 'waiting';
      d.state = null;
      d.history = [];
      this.touch();
      return { seat, out: [this.welcome(seat), ...this.roomUpdates()] };
    }
    return fail(error('not-in-room', '尚未加入房間'));
  }

  startGame() {
    const d = this.data;
    d.status = 'playing';
    d.gameNo += 1;
    d.clawDone = null;
    d.bowl = null;
    d.brk = null;
    d.offer = null;
    d.history = [];
    d.players.forEach((p) => { p.ready = false; });
    this.touch();
    if (REALTIME_GAMES.includes(d.game)) {
      d.seed = Math.floor(this.random() * 2 ** 31);
      return [...this.roomUpdates(), { to: 'all', msg: { type: 'start', gameNo: d.gameNo, seed: d.seed, startsIn: 3000 } }];
    }
    d.state = this.rules.create(d.settings, this.random);
    this.resetClock();
    return [...this.roomUpdates(), ...this.stateUpdates('start')];
  }

  resetClock() {
    const d = this.data;
    d.turnLeft = null;
    d.turnDeadline = d.settings.turnSeconds && !d.state?.winner && d.state?.phase !== 'score' ? this.now() + d.settings.turnSeconds * 1000 : null;
  }

  finish(winner, reason, change = 'end') {
    const d = this.data;
    d.status = 'ended';
    d.offer = null;
    d.turnDeadline = null;
    d.turnLeft = null;
    this.touch();
    if (REALTIME_GAMES.includes(d.game)) {
      return [...this.roomUpdates(), { to: 'all', msg: { type: 'result', winnerSeat: winner, reason } }];
    }
    d.state = { ...d.state, winner: winner === 'draw' ? 'draw' : this.seatColor(winner), reason };
    return [...this.roomUpdates(), ...this.stateUpdates(change)];
  }

  handle(seat, msg) {
    const d = this.data;
    if (!d || !d.players[seat]) return [{ to: seat, msg: error('not-in-room', '房間已結束', { fatal: true }) }];
    const payload = msg.payload || {};
    const reply = (code, message) => [{ to: seat, msg: error(code, message) }];
    const peer = 1 - seat;

    switch (msg.type) {
      case 'ping':
        return [{ to: seat, msg: { type: 'pong' } }];

      case 'ready':
        if (d.status !== 'waiting') return reply('bad-state', '目前無法變更準備狀態');
        d.players[seat].ready = payload.ready !== false;
        this.touch();
        return this.roomUpdates();

      case 'start': {
        if (seat !== d.hostSeat) return reply('not-host', '只有房主可以開始');
        if (d.status !== 'waiting') return reply('bad-state', '遊戲已經開始');
        const guest = d.players[peer];
        if (!guest || !guest.connected || !guest.ready) return reply('not-ready', '需等對手加入並按下準備');
        return this.startGame();
      }

      case 'move': {
        if (d.status !== 'playing' || REALTIME_GAMES.includes(d.game)) return reply('bad-state', '目前無法走棋');
        if (d.state.turn !== this.seatColor(seat)) return reply('not-your-turn', '還沒輪到你');
        // ply 不符代表重複或過期的操作：不執行，回送目前局面
        if (payload.ply !== d.state.ply) return [{ to: seat, msg: this.stateMessage(seat, 'sync') }];
        const next = this.rules.apply(d.state, payload.move);
        if (!next) return [{ to: seat, msg: error('illegal-move', '不合法的走步') }, { to: seat, msg: this.stateMessage(seat, 'sync') }];
        d.history = [...d.history, d.state].slice(-HISTORY_LIMIT);
        d.state = next;
        d.offer = null;
        this.resetClock();
        this.touch();
        if (next.winner) {
          d.status = 'ended';
          return [...this.roomUpdates(), ...this.stateUpdates('move')];
        }
        return this.stateUpdates('move');
      }

      // 圍棋點目：雙方都可標記死子；確認時需帶目前版本，避免確認到沒看過的結果
      case 'score': {
        if (d.game !== 'go' || d.status !== 'playing' || d.state.phase !== 'score') return reply('bad-state', '目前不在點目階段');
        const sync = [{ to: seat, msg: this.stateMessage(seat, 'sync') }];
        if (payload.rev !== d.state.rev) return sync;
        const actions = {
          toggle: () => this.rules.toggleDead(d.state, payload.r, payload.c),
          set: () => this.rules.setDead(d.state, payload.dead),
          confirm: () => this.rules.confirm(d.state, this.seatColor(seat)),
          resume: () => this.rules.resume(d.state),
        };
        const next = Object.hasOwn(actions, payload.action) ? actions[payload.action]() : null;
        if (!next) return [{ to: seat, msg: error('bad-message', '無效的點目操作') }, ...sync];
        d.state = next;
        d.offer = null;
        if (payload.action === 'resume') {
          d.history = [];
          this.resetClock();
        }
        this.touch();
        if (next.winner) {
          d.status = 'ended';
          return [...this.roomUpdates(), ...this.stateUpdates('end')];
        }
        return this.stateUpdates('score');
      }

      case 'resign':
        if (d.status !== 'playing') return reply('bad-state', '目前無法認輸');
        return this.finish(peer, 'resign');

      case 'offer': {
        const { kind } = payload;
        if (!OFFERS.includes(kind) || !d.players[peer]?.connected) return reply('bad-offer', '目前無法提出要求');
        if (kind === 'rematch') {
          if (d.status !== 'ended') return reply('bad-offer', '對局尚未結束');
          if (d.offer?.kind === 'rematch' && d.offer.from === peer) return this.startGame();
        } else {
          if (d.status !== 'playing' || REALTIME_GAMES.includes(d.game) || d.state.phase === 'score') return reply('bad-offer', '目前無法提出要求');
          if (kind === 'undo' && (!d.settings.allowUndo || !d.history.some((s) => s.turn === this.seatColor(seat)))) {
            return reply('bad-offer', '目前不能悔棋');
          }
          if (d.offer) return reply('bad-offer', '已有等待回覆的要求');
        }
        d.offer = { kind, from: seat };
        this.touch();
        return this.roomUpdates();
      }

      case 'answer': {
        const offer = d.offer;
        if (!offer || offer.from !== peer || offer.kind !== payload.kind) return reply('bad-offer', '要求已失效');
        d.offer = null;
        this.touch();
        if (!payload.accept) return [...this.roomUpdates(), { to: peer, msg: { type: 'declined', kind: offer.kind } }];
        if (offer.kind === 'rematch') return this.startGame();
        if (offer.kind === 'draw') return this.finish('draw', 'agreement');
        // 悔棋：退回到提出者最近一次走步之前
        const color = this.seatColor(offer.from);
        let index = d.history.length - 1;
        while (index >= 0 && d.history[index].turn !== color) index--;
        if (index < 0) return this.roomUpdates();
        d.state = d.history[index];
        d.history = d.history.slice(0, index);
        this.resetClock();
        return [...this.roomUpdates(), ...this.stateUpdates('undo')];
      }

      case 'tolobby':
        if (d.status !== 'ended') return reply('bad-state', '對局尚未結束');
        d.status = 'waiting';
        d.state = null;
        d.offer = null;
        d.history = [];
        this.touch();
        return this.roomUpdates();

      case 'quick': {
        const id = int(payload.id, 0, QUICK_MESSAGES.length - 1);
        if (id === null) return reply('bad-message', '無效的快捷訊息');
        return [{ to: 'all', msg: { type: 'quick', from: seat, id } }];
      }

      case 'tetris': {
        if (d.game !== 'tetris' || d.status !== 'playing') return [];
        if (payload.kind === 'state') {
          const clean = cleanTetrisState(payload);
          return clean ? [{ to: peer, msg: { type: 'tetris', from: seat, payload: clean } }] : reply('bad-message', '無效的盤面');
        }
        if (payload.kind === 'attack') {
          const lines = int(payload.lines, 1, 20);
          return lines ? [{ to: peer, msg: { type: 'tetris', from: seat, payload: { kind: 'attack', lines } } }] : [];
        }
        if (payload.kind === 'over') return this.finish(peer, 'topout');
        return reply('bad-message', '未知的訊息類型');
      }

      case 'snake': {
        if (d.game !== 'snake' || d.status !== 'playing') return [];
        if (payload.kind === 'state') {
          const clean = cleanSnakeState(payload);
          return clean ? [{ to: peer, msg: { type: 'snake', from: seat, payload: clean } }] : reply('bad-message', '無效的盤面');
        }
        // 先回報者成立：撞到判對手勝，吃滿目標判自己勝
        if (payload.kind === 'over') return this.finish(peer, 'crash');
        if (payload.kind === 'win') return this.finish(seat, 'target');
        return reply('bad-message', '未知的訊息類型');
      }

      case 'claw': {
        if (d.game !== 'claw' || d.status !== 'playing') return [];
        const points = int(payload.points, 0, 60);
        const prizes = int(payload.prizes, 0, 20);
        if (points === null || prizes === null || !['score', 'done'].includes(payload.kind)) return reply('bad-message', '無效的成績');
        const used = int(payload.used, 0, 10) ?? 0;
        if (payload.kind === 'score') return [{ to: peer, msg: { type: 'claw', from: seat, payload: { kind: 'score', points, prizes, used } } }];
        // 各自玩完才分勝負：分數高者勝，同分比夾到的個數
        d.clawDone = d.clawDone || [null, null];
        if (d.clawDone[seat]) return [];
        d.clawDone[seat] = { points, prizes };
        const out = [{ to: peer, msg: { type: 'claw', from: seat, payload: { kind: 'score', points, prizes, used } } }];
        const [a, b] = d.clawDone;
        if (!a || !b) return out;
        const winner = a.points !== b.points ? (a.points > b.points ? 0 : 1) : a.prizes !== b.prizes ? (a.prizes > b.prizes ? 0 : 1) : 'draw';
        return [...out, ...this.finish(winner, 'score')];
      }

      case 'bowling': {
        if (d.game !== 'bowling' || d.status !== 'playing') return [];
        // 伺服器自己用投球序列算分：序列必須符合規則，且只能接續自己已回報的投球
        const card = scoreCard(payload.rolls);
        if (!card || !['roll', 'done'].includes(payload.kind)) return reply('bad-message', '無效的成績');
        d.bowl = d.bowl || [[], []];
        const mine = d.bowl[seat];
        if (payload.rolls.length < mine.length || mine.some((v, i) => v !== payload.rolls[i])) return reply('bad-message', '無效的成績');
        if (payload.kind === 'done' && !card.complete) return reply('bad-message', '尚未打完');
        if (isComplete(mine)) return [];
        d.bowl[seat] = payload.rolls.slice();
        const out = [{ to: peer, msg: { type: 'bowling', from: seat, payload: { kind: 'score', rolls: d.bowl[seat], total: card.total } } }];
        if (!isComplete(d.bowl[0]) || !isComplete(d.bowl[1])) return out;
        const [a, b] = d.bowl.map((r) => scoreCard(r).total);
        return [...out, ...this.finish(a === b ? 'draw' : a > b ? 0 : 1, 'score')];
      }

      case 'breakout': {
        if (d.game !== 'breakout' || d.status !== 'playing') return [];
        const score = int(payload.score, 0, 300000);
        const level = int(payload.level, 1, 60);
        if (score === null || level === null || !['score', 'done'].includes(payload.kind)) return reply('bad-message', '無效的成績');
        // 各自玩完才分勝負：分數高者勝，同分比關卡；分數只會增加
        d.brk = d.brk || [null, null];
        const mine = d.brk[seat];
        if (mine?.done) return [];
        if (mine && (score < mine.score || level < mine.level)) return reply('bad-message', '無效的成績');
        d.brk[seat] = { score, level, done: payload.kind === 'done' };
        const out = [{ to: peer, msg: { type: 'breakout', from: seat, payload: { kind: 'score', score, level, done: payload.kind === 'done' } } }];
        const [a, b] = d.brk;
        if (!a?.done || !b?.done) return out;
        const winner = a.score !== b.score ? (a.score > b.score ? 0 : 1) : a.level !== b.level ? (a.level > b.level ? 0 : 1) : 'draw';
        return [...out, ...this.finish(winner, 'score')];
      }

      case 'leave':
        return this.remove(seat, 'left');

      default:
        return reply('bad-message', '未知的訊息類型');
    }
  }

  /** 玩家永久離開（主動離開或重連逾時） */
  remove(seat, reason) {
    const d = this.data;
    const peer = 1 - seat;
    let out = [];
    if (d.status === 'playing' && d.players[peer]) out = this.finish(peer, reason);
    d.players[seat] = null;
    d.offer = null;
    this.touch();
    if (!d.players[peer]) {
      this.data = null;
      return out;
    }
    d.hostSeat = peer;
    d.status = 'waiting';
    d.players[peer].ready = false;
    const message = reason === 'disconnect' ? '對手斷線逾時' : '對手已離開';
    // 先送最終局面與離開通知，再送新的房間狀態
    return [
      ...out.filter((o) => o.to !== seat && o.msg.type !== 'room'),
      { to: peer, msg: { type: 'peer-left', reason, message } },
      ...this.roomUpdates(),
    ];
  }

  disconnect(seat) {
    const p = this.data?.players[seat];
    if (!p) return [];
    p.connected = false;
    p.ready = false;
    p.lostAt = this.now();
    if (this.data.turnDeadline) {
      this.data.turnLeft = Math.max(1000, this.data.turnDeadline - this.now());
      this.data.turnDeadline = null;
    }
    this.touch();
    return this.roomUpdates();
  }

  /** 下次需要被喚醒的時間（毫秒時間戳） */
  nextDeadline() {
    const d = this.data;
    if (!d) return null;
    const times = [d.updatedAt + ROOM_IDLE_MS];
    if (d.turnDeadline) times.push(d.turnDeadline);
    for (const p of d.players) if (p && !p.connected) times.push(p.lostAt + RECONNECT_GRACE_MS);
    return Math.min(...times);
  }

  tick() {
    const d = this.data;
    if (!d) return [];
    const t = this.now();
    const out = [];
    for (const seat of [0, 1]) {
      const p = this.data?.players[seat];
      if (p && !p.connected && t >= p.lostAt + RECONNECT_GRACE_MS) out.push(...this.remove(seat, 'disconnect'));
    }
    if (!this.data) return out;
    if (d.turnDeadline && t >= d.turnDeadline && d.status === 'playing') {
      const loser = d.state.turn === this.seatColor(0) ? 0 : 1;
      out.push(...this.finish(1 - loser, 'timeout'));
    }
    if (t >= d.updatedAt + ROOM_IDLE_MS) {
      out.push({ to: 'all', msg: { type: 'closed', message: '房間閒置過久已關閉' } });
      this.data = null;
      this.dirty = true;
    }
    return out;
  }
}
