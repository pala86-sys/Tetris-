// AI 難度對戰抽樣：node tests/load/ai-strength.mjs
import { RULESETS } from '../../shared/rules/index.js';
import { count } from '../../shared/rules/othello.js';
import { seededRandom } from '../../shared/rules/util.js';

const GAMES = [['xiangqi', 4, 160], ['darkchess', 20, 200], ['gomoku', 10, 225], ['othello', 10, 64]];
for (const [game, matches, limit] of GAMES) {
  const rules = RULESETS[game];
  const ai = await import(`../../js/ai/${game}.js`);
  let strong = 0;
  let weak = 0;
  let draw = 0;
  for (let i = 0; i < matches; i++) {
    let state = rules.create({ rule: 'free' }, seededRandom(i + 1));
    const hardSeat = rules.SEATS[i % 2];
    while (!state.winner && state.ply < limit) {
      const move = ai.chooseMove({ ...rules.view(state, state.turn), moves: undefined }, state.turn === hardSeat ? 'hard' : 'easy');
      state = rules.apply(state, move);
      if (!state) throw new Error(`${game} AI 走出不合法步`);
      state.moves &&= state.moves.slice(-1);
    }
    let winner = state.winner;
    if (!winner && game === 'xiangqi') {
      const value = { R: 9, C: 4.5, N: 4, A: 2, B: 2, P: 1, K: 0 };
      const score = state.board.flat().reduce((s, p) => s + (p ? value[p.type] * (p.color === hardSeat ? 1 : -1) : 0), 0);
      winner = score > 2 ? hardSeat : score < -2 ? 'other' : 'draw';
    }
    if (winner === hardSeat) strong++;
    else if (!winner || winner === 'draw') draw++;
    else weak++;
  }
  console.log(`${game}: 困難 ${strong} 勝／簡單 ${weak} 勝／和或未分 ${draw}（${matches} 局）`);
}
