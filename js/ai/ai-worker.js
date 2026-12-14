/** AI 在背景執行緒計算，避免阻塞畫面 */
import * as xiangqi from './xiangqi.js';
import * as darkchess from './darkchess.js';
import * as gomoku from './gomoku.js';
import * as othello from './othello.js';
import * as go from './go.js';
import * as minesweeper from './minesweeper.js';

const AI = { xiangqi, darkchess, gomoku, othello, go, minesweeper };

self.onmessage = ({ data }) => {
  const { id, game, state, difficulty, task } = data;
  try {
    if (task === 'dead') {
      self.postMessage({ id, dead: go.estimateDead(state) });
      return;
    }
    self.postMessage({ id, move: AI[game].chooseMove(state, difficulty) });
  } catch (error) {
    self.postMessage({ id, error: String(error?.message || error) });
  }
};
