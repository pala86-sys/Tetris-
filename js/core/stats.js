/** 戰績統計、個人最佳、成就與每日挑戰（純函式） */
import { seededRandom } from '../../shared/rules/util.js';

export const MODE_NAMES = { solo: '單人挑戰', ai: '對戰 AI', local: '同機雙人', online: '好友連線' };
export const DIFF_NAMES = {
  easy: '簡單', normal: '普通', hard: '困難', expert: '專家', medium: '中級', custom: '自訂', daily: '每日盤面',
};
export const OUTCOME_NAMES = { win: '勝利', loss: '落敗', draw: '和局', done: '完成' };

/** 勝率 = 勝 ÷（勝＋負＋和），只計對戰 AI 與好友連線 */
export function summarize(records) {
  const out = { total: records.length, win: 0, loss: 0, draw: 0, durationMs: 0, winRate: null, byGame: {}, favorite: null };
  for (const r of records) {
    out.durationMs += r.durationMs || 0;
    if ((r.mode === 'ai' || r.mode === 'online') && ['win', 'loss', 'draw'].includes(r.outcome)) out[r.outcome]++;
    out.byGame[r.game] = (out.byGame[r.game] || 0) + 1;
  }
  const decided = out.win + out.loss + out.draw;
  if (decided) out.winRate = out.win / decided;
  out.favorite = Object.entries(out.byGame).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  return out;
}

/** 個人最佳的鍵值與比較方式；null 表示此紀錄不列最佳 */
export function bestEntry(r) {
  if (r.game === 'tetris') {
    if (r.mode !== 'solo') return null;
    if (r.variant === 'sprint') return r.outcome === 'win' ? { key: 'tetris:sprint', value: r.durationMs, lower: true, type: 'time' } : null;
    return { key: `tetris:${r.variant || 'marathon'}`, value: r.score || 0, lower: false, type: 'score' };
  }
  if (r.game === 'snake') {
    if (r.mode !== 'solo') return null;
    return { key: `snake:${r.variant || 'classic'}-${r.difficulty || 'normal'}`, value: r.score || 0, lower: false, type: 'score' };
  }
  if (r.game === 'claw') {
    if (r.mode !== 'solo') return null;
    return { key: `claw:${r.difficulty || 'normal'}`, value: r.score || 0, lower: false, type: 'score' };
  }
  if (r.game === 'bowling') {
    if (r.mode !== 'solo') return null;
    return { key: `bowling:${r.difficulty || 'normal'}`, value: r.score || 0, lower: false, type: 'score' };
  }
  if (r.game === 'breakout') {
    if (r.mode !== 'solo') return null;
    return { key: `breakout:${r.difficulty || 'normal'}`, value: r.score || 0, lower: false, type: 'score' };
  }
  if (r.game === 'minesweeper') {
    if (r.mode && r.mode !== 'solo') return null;
    return r.outcome === 'win' && r.difficulty !== 'custom' && r.difficulty !== 'daily'
      ? { key: `minesweeper:${r.difficulty}`, value: r.durationMs, lower: true, type: 'time' }
      : null;
  }
  if (r.outcome === 'win' && r.mode === 'ai') {
    return { key: `${r.game}:${r.difficulty}`, value: r.moves, lower: true, type: 'moves' };
  }
  return null;
}

export function updateBest(best, record) {
  const entry = bestEntry(record);
  if (!entry || !Number.isFinite(entry.value)) return false;
  const current = best[entry.key];
  if (current && (entry.lower ? entry.value >= current.value : entry.value <= current.value)) return false;
  best[entry.key] = { value: entry.value, type: entry.type, ts: record.ts };
  return true;
}

const count = (records, fn) => records.filter(fn).length;
const max = (records, game, field) => records.reduce((m, r) => (r.game === game ? Math.max(m, r[field] || 0) : m), 0);
const flag = (ok) => [ok ? 1 : 0, 1];

export const ACHIEVEMENTS = [
  { id: 'first', name: '初次見面', desc: '完成第一場遊戲', progress: (rs) => [rs.length, 1] },
  { id: 'friend', name: '好友開戰', desc: '完成第一場好友對戰', progress: (rs) => [count(rs, (r) => r.mode === 'online'), 1] },
  { id: 'veteran', name: '百戰勇士', desc: '完成 100 場遊戲', progress: (rs) => [rs.length, 100] },
  { id: 'tetris-master', name: '方塊大師', desc: '俄羅斯方塊單局 20,000 分', progress: (rs) => [max(rs, 'tetris', 'score'), 20000] },
  { id: 'combo', name: '連擊高手', desc: '俄羅斯方塊達成 5 連擊', progress: (rs) => [max(rs, 'tetris', 'combo'), 5] },
  { id: 'xiangqi', name: '象棋高手', desc: '象棋擊敗困難以上的 AI', progress: (rs) => flag(rs.some((r) => r.game === 'xiangqi' && r.mode === 'ai' && r.outcome === 'win' && ['hard', 'expert'].includes(r.difficulty))) },
  { id: 'gomoku', name: '五子達人', desc: '五子棋擊敗 AI 3 次', progress: (rs) => [count(rs, (r) => r.game === 'gomoku' && r.mode === 'ai' && r.outcome === 'win'), 3] },
  { id: 'comeback', name: '翻盤高手', desc: '黑白棋以 40 子以上獲勝（AI 或好友）', progress: (rs) => flag(rs.some((r) => r.game === 'othello' && r.mode !== 'local' && r.outcome === 'win' && r.score >= 40)) },
  { id: 'mines', name: '排雷專家', desc: '完成高級踩地雷', progress: (rs) => flag(rs.some((r) => r.game === 'minesweeper' && (!r.mode || r.mode === 'solo') && r.difficulty === 'hard' && r.outcome === 'win')) },
  { id: 'all', name: '全能玩家', desc: '十一款遊戲各完成一場', progress: (rs) => [new Set(rs.map((r) => r.game)).size, 11] },
];

/** 回傳本次新解鎖的成就 */
export function unlockAchievements(achievements, records, now = Date.now()) {
  const fresh = [];
  for (const a of ACHIEVEMENTS) {
    if (achievements[a.id]) continue;
    const [value, target] = a.progress(records);
    if (value >= target) {
      achievements[a.id] = now;
      fresh.push(a);
    }
  }
  return fresh;
}

/** Asia/Taipei 日期鍵 YYYY-MM-DD */
export function taipeiDate(time = Date.now()) {
  return new Date(time + 8 * 3600_000).toISOString().slice(0, 10);
}

export function dateSeed(dateKey, salt = '') {
  let hash = 2166136261;
  for (const ch of dateKey + salt) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619);
  return hash >>> 0;
}

export function dailyChallenges(dateKey) {
  const random = seededRandom(dateSeed(dateKey, 'daily-v1'));
  const pick = (list) => list[Math.floor(random() * list.length)];
  const lines = pick([20, 30, 40]);
  const discs = pick([34, 36, 40]);
  const gomokuDiff = pick(['easy', 'normal']);
  const fruit = pick([10, 15, 20]);
  const prizes = pick([3, 4, 5]);
  const pins = pick([100, 130, 160]);
  const stage = pick([2, 3, 4]);
  const make = (id, game, text, test) => ({
    id, game, text,
    done: (records) => records.some((r) => r.game === game && taipeiDate(r.ts) === dateKey && test(r)),
  });
  return [
    make('tetris', 'tetris', `單局消除 ${lines} 行`, (r) => r.lines >= lines),
    make('xiangqi', 'xiangqi', '擊敗普通以上的象棋 AI', (r) => r.mode === 'ai' && r.outcome === 'win' && r.difficulty !== 'easy'),
    make('darkchess', 'darkchess', '完成一場暗棋', () => true),
    make('gomoku', 'gomoku', `擊敗${DIFF_NAMES[gomokuDiff]}以上的五子棋 AI`, (r) => r.mode === 'ai' && r.outcome === 'win' && (gomokuDiff === 'easy' || r.difficulty !== 'easy')),
    make('othello', 'othello', `黑白棋以 ${discs} 子以上獲勝（AI 或好友）`, (r) => r.mode !== 'local' && r.outcome === 'win' && r.score >= discs),
    make('go', 'go', '完成一場圍棋', () => true),
    make('snake', 'snake', `單局吃到 ${fruit} 顆果實`, (r) => r.food >= fruit),
    make('claw', 'claw', `單局夾到 ${prizes} 個以上的娃娃（單人）`, (r) => r.mode === 'solo' && r.prizes >= prizes),
    make('bowling', 'bowling', `單人打出 ${pins} 分以上`, (r) => r.mode === 'solo' && r.score >= pins),
    make('breakout', 'breakout', `單人打磚塊闖到第 ${stage} 關`, (r) => r.mode === 'solo' && r.level >= stage),
    make('minesweeper', 'minesweeper', '完成今日踩地雷固定盤', (r) => r.difficulty === 'daily' && r.outcome === 'win'),
  ];
}

export function formatDuration(ms) {
  const s = Math.max(0, Math.round((ms || 0) / 1000));
  const m = Math.floor(s / 60);
  if (m >= 60) return `${Math.floor(m / 60)} 時 ${m % 60} 分`;
  return m ? `${m} 分 ${s % 60} 秒` : `${s} 秒`;
}

export const formatTime = (ms) => {
  const t = Math.max(0, ms);
  return `${Math.floor(t / 60000)}:${String(Math.floor(t / 1000) % 60).padStart(2, '0')}.${Math.floor((t % 1000) / 100)}`;
};

export function formatBest(best) {
  if (!best) return null;
  if (best.type === 'time') return formatTime(best.value);
  if (best.type === 'moves') return `${best.value} 手取勝`;
  return `${best.value.toLocaleString('zh-TW')} 分`;
}
