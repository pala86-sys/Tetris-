import * as xiangqi from './xiangqi.js';
import * as darkchess from './darkchess.js';
import * as gomoku from './gomoku.js';
import * as othello from './othello.js';
import * as go from './go.js';
import * as minesweeper from './minesweeper.js';

/** 回合制遊戲規則表 */
export const RULESETS = { xiangqi, darkchess, gomoku, othello, go, minesweeper };
