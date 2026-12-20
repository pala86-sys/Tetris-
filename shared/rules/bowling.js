/**
 * 保齡球計分（標準 10 格制），純函式，用戶端與伺服器共用。
 * 一局以「每次投球倒的瓶數」序列表示，例如 [10, 7, 3, 9, 0, …]。
 */
export const FRAMES = 10;
export const MAX_ROLLS = 21;

/** 逐球走一遍規則；序列不合法回傳 null */
function walk(rolls) {
  if (!Array.isArray(rolls) || rolls.length > MAX_ROLLS) return null;
  const frames = Array.from({ length: FRAMES }, () => []);
  let f = 0; // 目前第幾格（0–9），10 表示整局結束
  let b = 0; // 這一格的第幾球
  let s = 10; // 目前站著的瓶數
  for (const r of rolls) {
    if (f >= FRAMES || !Number.isInteger(r) || r < 0 || r > s) return null;
    frames[f].push(r);
    s -= r;
    if (f < FRAMES - 1) {
      if (b === 1 || r === 10) { f++; b = 0; s = 10; } else b = 1;
    } else if (b === 0) {
      b = 1;
      if (s === 0) s = 10;
    } else if (b === 1) {
      const first = frames[f][0];
      if (first === 10 || first + r === 10) {
        b = 2;
        if (s === 0) s = 10;
      } else f = FRAMES;
    } else f = FRAMES;
  }
  return { frames, f, b, s };
}

export const validRolls = (rolls) => walk(rolls) !== null;
export const isComplete = (rolls) => walk(rolls)?.f === FRAMES;

/** 下一球的狀態：第幾格、第幾球、場上站著幾支瓶；整局結束回傳 null */
export function nextRoll(rolls) {
  const w = walk(rolls);
  if (!w || w.f >= FRAMES) return null;
  return { frame: w.f + 1, ball: w.b + 1, standing: w.s };
}

/** 每一球在畫面上的記號：X 全倒、/ 補中、- 洗溝或零分 */
export function marks(frameRolls, frameIndex) {
  const mark = (r, standing) => (r === 10 && standing === 10 ? 'X' : r === standing && standing < 10 ? '/' : r === 0 ? '-' : String(r));
  if (frameIndex < FRAMES - 1) {
    if (frameRolls[0] === 10) return ['', 'X'];
    return [frameRolls[0] === undefined ? '' : mark(frameRolls[0], 10), frameRolls[1] === undefined ? '' : mark(frameRolls[1], 10 - frameRolls[0])];
  }
  const out = [];
  let standing = 10;
  for (const r of frameRolls) {
    out.push(mark(r, standing));
    standing -= r;
    if (standing === 0) standing = 10;
  }
  while (out.length < 3) out.push('');
  return out;
}

/**
 * 計分卡：frames[i] = { rolls, marks, score }，score 為累計分數，
 * 還要等後面的球才能算出時為 null。total 是目前已確定的總分。
 */
export function scoreCard(rolls) {
  const w = walk(rolls);
  if (!w) return null;
  const frames = [];
  let at = 0;
  let running = 0;
  let known = true;
  for (let f = 0; f < FRAMES; f++) {
    const fr = w.frames[f];
    let score = null;
    if (f < FRAMES - 1) {
      if (fr[0] === 10) {
        if (rolls[at + 2] !== undefined) score = 10 + rolls[at + 1] + rolls[at + 2];
        at += 1;
      } else if (fr.length === 2) {
        if (fr[0] + fr[1] < 10) score = fr[0] + fr[1];
        else if (rolls[at + 2] !== undefined) score = 10 + rolls[at + 2];
        at += 2;
      } else at += fr.length;
    } else if (w.f === FRAMES) score = fr.reduce((a, b) => a + b, 0);
    if (score === null) known = false;
    if (known) running += score;
    frames.push({ rolls: fr.slice(), marks: marks(fr, f), score: known ? running : null });
  }
  return { frames, total: running, complete: w.f === FRAMES };
}

export const totalOf = (rolls) => scoreCard(rolls)?.total ?? 0;
export const strikesOf = (rolls) => {
  const card = scoreCard(rolls);
  return card ? card.frames.reduce((n, fr) => n + fr.marks.filter((m) => m === 'X').length, 0) : 0;
};
export const sparesOf = (rolls) => {
  const card = scoreCard(rolls);
  return card ? card.frames.reduce((n, fr) => n + fr.marks.filter((m) => m === '/').length, 0) : 0;
};
