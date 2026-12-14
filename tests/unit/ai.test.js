import test from 'node:test';
import assert from 'node:assert/strict';
import { RULESETS } from '../../shared/rules/index.js';
import { seededRandom } from '../../shared/rules/util.js';

const play = (rules, state, moves) => moves.reduce((s, [r, c]) => rules.apply(s, { r, c }), state);

test('五子棋：困難與普通 AI 都會擋住對手的活三（回歸）', async () => {
  const { chooseMove } = await import('../../js/ai/gomoku.js');
  const rules = RULESETS.gomoku;
  const state = play(rules, rules.create(), '7,7 7,8 7,6 6,7 6,5 5,4 5,5 7,5 8,8 9,9 4,4 6,6 8,6 8,9'.split(' ').map((m) => m.split(',').map(Number)));
  for (const level of ['normal', 'hard']) {
    const { r, c } = chooseMove(state, level, () => 0.9);
    assert.ok(['5,6', '9,10'].includes(`${r},${c}`), `${level} 走了 ${r},${c}`);
  }
});

for (const game of ['xiangqi', 'darkchess', 'gomoku', 'othello']) {
  test(`${game}：各難度都回傳合法步`, async () => {
    const { chooseMove } = await import(`../../js/ai/${game}.js`);
    const rules = RULESETS[game];
    const state = rules.create({}, seededRandom(5));
    for (const level of ['easy', 'normal', 'hard']) {
      assert.ok(rules.apply(state, chooseMove({ ...rules.view(state, state.turn) }, level)), level);
    }
  });
}
