/** 瀏覽器、Node、Workers 共用的協議常數與驗證 */
export const PROTOCOL_VERSION = 2;
export const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 6;
export const MAX_MESSAGE_BYTES = 8192;
export const RECONNECT_GRACE_MS = 60_000;
export const ROOM_IDLE_MS = 30 * 60_000;

export const GAME_NAMES = {
  tetris: '俄羅斯方塊',
  xiangqi: '一般象棋',
  darkchess: '暗棋',
  gomoku: '五子棋',
  othello: '黑白棋',
  go: '圍棋',
  snake: '貪食蛇',
  claw: '夾娃娃機',
  bowling: '保齡球',
  breakout: '打磚塊',
  minesweeper: '踩地雷',
};

/** 各自在用戶端即時運算、伺服器只轉送的遊戲 */
export const REALTIME_GAMES = ['tetris', 'snake', 'claw', 'bowling', 'breakout'];

export const QUICK_MESSAGES = ['你好！', '準備好了！', '好厲害！', '精彩的一局！', '再來一場！', '謝謝指教！'];
export const AVATAR_COUNT = 12;

export const isRoomCode = (code) =>
  typeof code === 'string' && code.length === ROOM_CODE_LENGTH && [...code].every((ch) => ROOM_CHARS.includes(ch));

export const normalizeRoomCode = (code) => String(code ?? '').trim().toUpperCase().slice(0, 12);

export function randomRoomCode(random = Math.random) {
  let code = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) code += ROOM_CHARS[Math.floor(random() * ROOM_CHARS.length)];
  return code;
}

/** 暱稱：移除控制字元與角括號，限 12 字 */
export function sanitizeName(name, fallback = '玩家') {
  const clean = [...String(name ?? '')]
    .filter((ch) => !/[\p{Cc}\p{Cf}<>]/u.test(ch))
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
  return [...clean].slice(0, 12).join('') || fallback;
}

export const sanitizeAvatar = (avatar) =>
  Number.isInteger(avatar) && avatar >= 0 && avatar < AVATAR_COUNT ? avatar : 0;

export function sanitizeSettings(game, settings) {
  const s = settings && typeof settings === 'object' ? settings : {};
  const out = {};
  if (game === 'breakout') out.diff = ['easy', 'normal', 'hard'].includes(s.diff) ? s.diff : 'normal';
  if (game === 'bowling') out.lane = ['easy', 'normal', 'hard'].includes(s.lane) ? s.lane : 'normal';
  if (game === 'claw') out.grip = ['easy', 'normal', 'hard'].includes(s.grip) ? s.grip : 'normal';
  if (game === 'snake') out.speed = ['easy', 'normal', 'hard'].includes(s.speed) ? s.speed : 'normal';
  if (!REALTIME_GAMES.includes(game)) out.turnSeconds = [0, 30, 60, 120].includes(s.turnSeconds) ? s.turnSeconds : 0;
  if (game === 'gomoku') out.rule = ['free', 'standard', 'renju'].includes(s.rule) ? s.rule : 'free';
  if (game === 'minesweeper') out.size = [12, 16].includes(s.size) ? s.size : 12;
  if (game === 'go') out.size = [9, 13, 19].includes(s.size) ? s.size : 9;
  if (['xiangqi', 'gomoku', 'othello', 'go'].includes(game)) out.allowUndo = s.allowUndo !== false;
  return out;
}

/** 解析客戶端訊息；不合法回傳 null */
export function parseMessage(raw) {
  if (typeof raw !== 'string' || raw.length > MAX_MESSAGE_BYTES) return null;
  let msg;
  try {
    msg = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!msg || typeof msg !== 'object' || Array.isArray(msg) || typeof msg.type !== 'string') return null;
  if (msg.payload !== undefined && (typeof msg.payload !== 'object' || msg.payload === null)) return null;
  return msg;
}

/** 簡易權杖桶：每秒補充 rate，最多累積 burst */
export function createBucket(rate = 20, burst = 40, now = Date.now()) {
  let tokens = burst;
  let last = now;
  return (at = Date.now()) => {
    tokens = Math.min(burst, tokens + ((at - last) / 1000) * rate);
    last = at;
    if (tokens < 1) return false;
    tokens -= 1;
    return true;
  };
}
