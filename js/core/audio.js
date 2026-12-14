/** 音效與背景音樂皆以 Web Audio 即時合成（自製，無外部音檔） */
import { store } from './storage.js';

// [頻率, 起始秒, 長度, 音量, 波形]
const SFX = {
  click: [[660, 0, 0.04, 0.05, 'sine']],
  move: [[300, 0, 0.03, 0.04, 'square']],
  rotate: [[440, 0, 0.04, 0.04, 'triangle']],
  lock: [[150, 0, 0.07, 0.09, 'triangle']],
  place: [[520, 0, 0.05, 0.1, 'sine'], [780, 0.03, 0.04, 0.06, 'triangle']],
  capture: [[220, 0, 0.07, 0.12, 'triangle'], [180, 0.05, 0.09, 0.1, 'sine']],
  flip: [[660, 0, 0.06, 0.08, 'sine'], [880, 0.04, 0.04, 0.05, 'triangle']],
  clear: [[523, 0, 0.09, 0.1, 'triangle'], [659, 0.07, 0.12, 0.1, 'triangle']],
  tetris: [[523, 0, 0.07, 0.1, 'square'], [659, 0.06, 0.07, 0.1, 'square'], [784, 0.12, 0.07, 0.1, 'square'], [1047, 0.18, 0.2, 0.12, 'square']],
  combo: [[880, 0, 0.06, 0.08, 'triangle'], [1175, 0.05, 0.1, 0.08, 'triangle']],
  check: [[740, 0, 0.1, 0.12, 'sawtooth'], [555, 0.1, 0.14, 0.1, 'sawtooth']],
  win: [[523, 0, 0.12, 0.12, 'triangle'], [659, 0.1, 0.12, 0.12, 'triangle'], [784, 0.2, 0.3, 0.12, 'triangle']],
  lose: [[392, 0, 0.18, 0.1, 'sine'], [311, 0.16, 0.18, 0.1, 'sine'], [262, 0.32, 0.35, 0.1, 'sine']],
  join: [[494, 0, 0.08, 0.1, 'sine'], [740, 0.08, 0.14, 0.1, 'sine']],
  ready: [[880, 0, 0.1, 0.08, 'sine']],
  boom: [[90, 0, 0.35, 0.2, 'sawtooth'], [55, 0.02, 0.5, 0.2, 'square']],
};

// 自製和弦琶音（Am–F–C–G）
const MUSIC = [[220, 262, 330], [175, 220, 262], [131, 165, 196], [147, 196, 247]];

let ctx = null;
let musicTimer = null;
let step = 0;
let unlocked = false;

function context() {
  const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!Ctx) return null;
  ctx ??= new Ctx();
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

function tone(freq, start, duration, peak, type) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration + 0.05);
}

export function play(name) {
  const { sfx, sfxVolume } = store.data.settings;
  if (!unlocked || !sfx || !sfxVolume || !SFX[name] || !context()) return;
  const at = ctx.currentTime + 0.01;
  for (const [f, s, d, v, type] of SFX[name]) tone(f, at + s, d, v * sfxVolume * 1.4, type);
}

export function vibrate(pattern = 15) {
  if (unlocked && store.data.settings.vibrate) navigator.vibrate?.(pattern);
}

export function syncMusic() {
  const should = unlocked && store.data.settings.music && !document.hidden;
  if (!should) {
    clearInterval(musicTimer);
    musicTimer = null;
    return;
  }
  if (musicTimer || !context()) return;
  musicTimer = setInterval(() => {
    const chord = MUSIC[Math.floor(step / 8) % MUSIC.length];
    const note = chord[step % chord.length] * (step % 8 > 4 ? 2 : 1);
    step++;
    tone(note, ctx.currentTime + 0.01, 0.5, Math.max(0.0002, 0.05 * store.data.settings.musicVolume), 'sine');
  }, 280);
}

/** 瀏覽器要求使用者互動後才能發聲 */
export function initAudio() {
  const unlock = () => {
    unlocked = true;
    context();
    syncMusic();
  };
  addEventListener('pointerdown', unlock, { once: true, capture: true });
  addEventListener('keydown', unlock, { once: true, capture: true });
  document.addEventListener('visibilitychange', syncMusic);
  store.subscribe(syncMusic);
}
