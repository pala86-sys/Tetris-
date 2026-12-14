/**
 * 回合制對局控制器：棋類與搶地雷共用。
 * 同機與 AI 由本機套用規則；好友連線以伺服器狀態為準。
 */
import { h, createScope } from '../../components/dom.js';
import { button, confirmDialog, modal, toast } from '../../components/ui.js';
import { avatar, icon } from '../../components/icons.js';
import { play, vibrate } from '../../core/audio.js';
import { store, randomId } from '../../core/storage.js';
import { recordResult } from '../../core/results.js';
import { showResult, closeResult } from '../../components/result.js';
import { DIFF_NAMES, formatDuration } from '../../core/stats.js';
import { GAME_NAMES } from '../../../shared/protocol.js';
import { RULESETS } from '../../../shared/rules/index.js';
import { count as countDiscs } from '../../../shared/rules/othello.js';
import { forbidden } from '../../../shared/rules/gomoku.js';
import { areaScore, tryPlay } from '../../../shared/rules/go.js';
import { LABEL } from '../../../shared/rules/xiangqi.js';
import { PIECE_SET } from '../../../shared/rules/darkchess.js';
import { createView, coord, SPECS } from './view.js';

const SIDE = {
  xiangqi: { red: '紅方', black: '黑方' },
  darkchess: { red: '紅方', black: '黑方' },
  gomoku: { black: '黑方', white: '白方' },
  othello: { black: '黑方', white: '白方' },
  go: { black: '黑方', white: '白方' },
  minesweeper: { red: '紅方', blue: '藍方' },
};

const REASONS = {
  checkmate: '將死', stalemate: '無子可動', general: '將帥被吃', eliminated: '棋子全滅', five: '五子連線',
  full: '棋盤下滿', 'no-move': '無可落子處', count: '終局數子', resign: '認輸', agreement: '雙方同意和棋',
  timeout: '超過走棋時限', score: '點目結果', majority: '找到過半地雷', left: '對手離開', disconnect: '對手斷線逾時',
};

export function mount(container, ctx) {
  const { game, mode, difficulty = 'normal', options = {}, online = null } = ctx;
  const rules = RULESETS[game];
  const scope = createScope();
  const [first, second] = rules.SEATS;
  const settings = online ? online.room.settings : options;
  const size = game === 'go' ? settings.size || 9 : game === 'minesweeper' ? settings.size || 12 : undefined;
  const needsConfirm = ['gomoku', 'go'].includes(game) && store.data.settings.confirmPlacement && matchMedia('(pointer: coarse)').matches;

  let state = null;
  let snapshots = [];
  let replayAt = null;
  let selected = null;
  let preview = null;
  let pending = false;
  let myColor = mode === 'ai' ? first : null;
  let matchId = '';
  let startedAt = 0;
  let recorded = false;
  let turnDeadline = null;
  let thinking = false;
  let worker = null;
  let aiSeq = 0;
  let view = null;
  let viewFlip = null;
  let offerModal = null;
  let shownOffer = '';
  // 手機上格子較密的棋盤可放大到可舒適點選的尺寸
  const zoomable = (['xiangqi', 'gomoku'].includes(game) || (game === 'go' && size > 9) || size === 16) && matchMedia('(pointer: coarse)').matches;
  let zoomed = false;

  const statusEl = h('p', { class: 'status-line', role: 'status', 'aria-live': 'polite' });
  const cards = [first, second].map(() => h('div', { class: 'player-card' }));
  const boardWrap = h('div', { class: 'board-wrap' });
  const actionsEl = h('div', { class: 'action-bar' });
  const replayEl = h('div', { class: 'replay-bar' });
  const sideEl = h('div', { class: 'side-info' });
  container.replaceChildren(h('div', { class: `session session-${game}` },
    h('div', { class: 'session-main' }, h('div', { class: 'player-row' }, cards), statusEl, boardWrap, actionsEl, replayEl),
    sideEl));

  const humanTurn = () => {
    if (!state || state.winner || replayAt !== null) return false;
    if (mode === 'ai') return state.turn === myColor;
    if (mode === 'online') return state.turn === myColor && !pending && online.room.status === 'playing';
    return true;
  };

  function ensureView() {
    const flip = game === 'xiangqi' && mode === 'online' && myColor === 'black';
    if (view && flip === viewFlip) return;
    viewFlip = flip;
    view = createView(boardWrap, game, { onCell, flip, size });
  }

  // ───── 開局 ─────
  function startLocal() {
    closeResult();
    stopWorker();
    state = rules.create(settings);
    snapshots = [state];
    replayAt = null;
    selected = preview = null;
    matchId = randomId();
    startedAt = Date.now();
    recorded = false;
    resetClock();
    ensureView();
    render();
    maybeAi();
  }

  function resetClock() {
    turnDeadline = settings.turnSeconds && !state?.winner && state?.phase !== 'score' ? Date.now() + settings.turnSeconds * 1000 : null;
  }

  // ───── 狀態更新 ─────
  function soundFor(prev, next) {
    if (next.lastMove === prev.lastMove && next.ply === prev.ply) return;
    if (game === 'xiangqi') play(next.check ? 'check' : next.captured.length > prev.captured.length ? 'capture' : 'place');
    else if (game === 'darkchess') play(next.event === 'flip' ? 'flip' : next.event === 'capture' ? 'capture' : 'place');
    else if (game === 'othello') play(next.flipped.length > 2 ? 'capture' : 'place');
    else if (game === 'minesweeper') play(next.turn === prev.turn ? 'capture' : 'flip');
    else play('place');
    vibrate(12);
    if (game === 'othello' && next.passed && !next.winner) toast(`${SIDE[game][next.passed]}無棋可下，跳過回合`);
  }

  const scoring = () => game === 'go' && state?.phase === 'score' && !state.winner;

  /** 點目操作：本機直接套用，連線交給伺服器 */
  function scoreAction(action, data = {}) {
    if (!scoring() || replayAt !== null) return;
    if (mode === 'online') {
      online.client.send('score', { action, rev: state.rev, ...data });
      return;
    }
    let next = null;
    if (action === 'toggle') next = rules.toggleDead(state, data.r, data.c);
    else if (action === 'set') next = rules.setDead(state, data.dead);
    else if (action === 'resume') next = rules.resume(state);
    else next = rules.confirm(rules.confirm(state, first), second);
    if (!next) return;
    setState(next, 'score');
    if (action === 'resume') {
      resetClock();
      maybeAi();
    }
  }

  /** 在背景估計死子，結果仍可手動調整 */
  function suggestDead(manual) {
    if (!scoring()) return;
    const rev = state.rev;
    const helper = new Worker(new URL('../../ai/ai-worker.js', import.meta.url), { type: 'module' });
    const stop = scope.add(() => helper.terminate());
    helper.onmessage = ({ data }) => {
      stop();
      if (!scoring() || state.rev !== rev || !data.dead) return;
      if (data.dead.length) scoreAction('set', { dead: data.dead });
      else if (manual) toast('沒有明顯的死子');
    };
    helper.postMessage({ task: 'dead', game, state: { ...state, moves: undefined } });
  }

  function setState(next, change) {
    const prev = state;
    state = next;
    selected = preview = null;
    if (change === 'undo') {
      const index = snapshots.findIndex((s) => s.ply === next.ply);
      snapshots = index >= 0 ? [...snapshots.slice(0, index), next] : [next];
    } else if (!snapshots.length || snapshots[snapshots.length - 1].ply !== next.ply) {
      snapshots = [...snapshots, next];
    } else {
      snapshots = [...snapshots.slice(0, -1), next];
    }
    if (prev && change !== 'undo' && next.ply > prev.ply) soundFor(prev, next);
    render();
    if (game === 'go' && next.phase === 'score' && prev?.phase === 'play') {
      toast('雙方虛手，進入點目');
      resetClock();
      if (mode !== 'online') suggestDead();
    }
    if (next.winner && !prev?.winner) finish();
  }

  function applyLocal(move) {
    const next = rules.apply(state, move);
    if (!next) return false;
    if (game === 'go' && move.pass && next.phase === 'play') toast(`${SIDE[game][state.turn]}虛手`);
    setState(next, 'move');
    resetClock();
    maybeAi();
    return true;
  }

  function submit(move) {
    if (!humanTurn()) return;
    if (mode === 'online') {
      pending = online.client.send('move', { move, ply: state.ply });
      selected = preview = null;
      render();
    } else {
      applyLocal(move);
    }
  }

  // ───── AI ─────
  function stopWorker() {
    aiSeq++;
    worker?.terminate();
    worker = null;
    thinking = false;
  }

  function maybeAi() {
    if (mode !== 'ai' || !state || state.winner || state.turn === myColor || state.phase === 'score') return;
    thinking = true;
    render();
    const id = ++aiSeq;
    const asked = state;
    const began = Date.now();
    if (!worker) {
      worker = new Worker(new URL('../../ai/ai-worker.js', import.meta.url), { type: 'module' });
      worker.onerror = () => {
        thinking = false;
        toast('AI 載入失敗，請重新整理頁面');
        render();
      };
    }
    worker.onmessage = ({ data }) => {
      if (data.id !== id) return;
      scope.timeout(() => {
        if (id !== aiSeq || state !== asked || state.winner) return;
        thinking = false;
        if (data.move) applyLocal(data.move);
      }, Math.max(0, 450 - (Date.now() - began)));
    };
    // 只傳 AI 看得到的資訊
    const visible = rules.view(asked, asked.turn);
    worker.postMessage({ id, game, state: { ...visible, moves: undefined }, difficulty });
  }

  // ───── 點擊盤面 ─────
  function onCell(r, c) {
    if (scoring()) {
      scoreAction('toggle', { r, c });
      return;
    }
    if (!humanTurn()) return;
    if (game === 'minesweeper') {
      if (state.cells[r * state.size + c] === null) submit({ r, c });
    } else if (game === 'gomoku' || game === 'go') {
      if (state.board[r][c]) return;
      if (game === 'go') {
        const { error } = tryPlay(state, r, c);
        if (error) {
          toast(error === 'ko' ? '打劫：不能立刻提回' : '禁著點：這手棋沒有氣');
          return;
        }
      }
      if (state.rule === 'renju' && state.turn === 'black') {
        const why = forbidden(state.board.map((row) => row.slice()), r, c);
        if (why) {
          toast(`禁手點：${{ overline: '長連', 'double-four': '雙四', 'double-three': '雙活三' }[why]}`);
          return;
        }
      }
      if (needsConfirm && !(preview?.r === r && preview?.c === c)) {
        preview = { r, c };
        play('click');
        render();
        return;
      }
      submit({ r, c });
    } else if (game === 'othello') {
      if (rules.legalMoves(state).some((m) => m.r === r && m.c === c)) submit({ r, c });
    } else {
      const cell = state.board[r][c];
      const moves = rules.legalMoves(state);
      const move = selected && moves.find((m) => m.fr === selected.r && m.fc === selected.c && m.tr === r && m.tc === c);
      if (move) {
        submit(move);
        return;
      }
      const flippable = game === 'darkchess' && cell && !cell.revealed;
      const own = cell && cell.color === state.turn && (game !== 'darkchess' || cell.revealed);
      selected = flippable || own ? { r, c } : null;
      if (selected) play('click');
      render();
    }
  }

  // ───── 結束 ─────
  const outcomeFor = (winner) => (winner === 'draw' ? 'draw' : mode === 'local' ? 'done' : winner === myColor ? 'win' : 'loss');

  function finish() {
    turnDeadline = null;
    stopWorker();
    const outcome = outcomeFor(state.winner);
    const durationMs = Date.now() - startedAt;
    const discs = game === 'othello' ? countDiscs(state.board) : null;
    if (mode === 'online' && game === 'go') render();
    const mySide = myColor || (state.winner === 'draw' ? first : state.winner);
    const score = discs ? discs[mySide] : game === 'minesweeper' ? state.scores[mySide] : undefined;
    let saved = null;
    if (!recorded && state.ply > 0) {
      recorded = true;
      saved = recordResult({
        id: matchId, game, mode, difficulty: mode === 'ai' ? difficulty : undefined, outcome, durationMs, score,
        moves: state.ply, opponent: opponentName(),
      });
    }
    play(outcome === 'loss' ? 'lose' : 'win');
    showEnd(outcome, durationMs, discs, saved);
  }

  let endInfo = null;
  function showEnd(outcome, durationMs, discs, saved) {
    endInfo = { outcome, durationMs, discs, saved: saved ?? endInfo?.saved };
    const winnerText = state.winner === 'draw' ? '和局'
      : mode === 'local' ? `${SIDE[game][state.winner]}獲勝` : outcome === 'win' ? '你獲勝了！' : '你落敗了';
    const rows = [
      ['結果', `${state.winner === 'draw' ? '平手' : `${SIDE[game][state.winner]}勝`}（${REASONS[state.reason] || '對局結束'}）`],
      discs && ['子數', `黑 ${discs.black}｜白 ${discs.white}`],
      state.score && ['點目', `黑 ${state.score.black}｜白 ${state.score.white}（含貼 ${state.komi}）`],
      game === 'minesweeper' && ['找到地雷', `紅 ${state.scores.red}｜藍 ${state.scores.blue}（共 ${state.total} 顆）`],
      ['手數', String(state.ply)],
      ['時間', formatDuration(durationMs)],
      mode === 'ai' && ['AI 難度', DIFF_NAMES[difficulty]],
      mode !== 'local' && ['對手', opponentName()],
    ].filter(Boolean);
    const actions = mode === 'online'
      ? [
        { label: online.room.offer?.kind === 'rematch' && online.room.offer.from !== online.seat ? '接受再戰' : '再戰一局', variant: 'primary', keepOpen: true, onClick: rematch },
        { label: '返回房間', onClick: () => online.client.send('tolobby') },
        { label: '返回大廳', onClick: ctx.exit },
      ]
      : [
        { label: '再玩一次', variant: 'primary', onClick: startLocal },
        { label: '返回大廳', onClick: ctx.exit },
      ];
    showResult({
      game,
      title: winnerText,
      tone: outcome,
      rows,
      actions,
      saved: endInfo.saved,
    });
  }

  function rematch() {
    const offer = online.room.offer;
    if (offer?.kind === 'rematch' && offer.from !== online.seat) online.client.send('answer', { kind: 'rematch', accept: true });
    else {
      online.client.send('offer', { kind: 'rematch' });
      toast('已邀請對手再戰，等待回覆…');
    }
  }

  // ───── 操作 ─────
  async function resign() {
    const who = mode === 'local' ? SIDE[game][state.turn] : '你';
    if (!await confirmDialog('認輸', `確定要讓${who}認輸嗎？`, '認輸')) return;
    if (!state || state.winner) return;
    if (mode === 'online') online.client.send('resign');
    else setState({ ...state, winner: (mode === 'ai' ? myColor : state.turn) === first ? second : first, reason: 'resign' }, 'end');
  }

  function undo() {
    if (mode === 'online') {
      online.client.send('offer', { kind: 'undo' });
      return;
    }
    stopWorker();
    let index = snapshots.length - 2;
    while (mode === 'ai' && index >= 0 && snapshots[index].turn !== myColor) index--;
    if (index < 0) {
      maybeAi();
      return;
    }
    setState(snapshots[index], 'undo');
    resetClock();
    closeResult();
  }

  async function offerDraw() {
    if (mode === 'online') {
      online.client.send('offer', { kind: 'draw' });
      return;
    }
    if (await confirmDialog('提和', '雙方都同意以和局結束嗎？', '同意和局') && state && !state.winner) {
      setState({ ...state, winner: 'draw', reason: 'agreement' }, 'end');
    }
  }

  async function restart() {
    if (state.ply > 0 && !state.winner && !await confirmDialog('重新開始', '目前的對局將會放棄，確定重開嗎？', '重開')) return;
    startLocal();
  }

  // ───── 畫面 ─────
  function opponentName() {
    if (mode === 'ai') return `AI（${DIFF_NAMES[difficulty]}）`;
    if (mode === 'online') return online.room.players[1 - online.seat]?.name || '好友';
    return '同機玩家';
  }

  function playerInfo(color) {
    const me = store.data.profile;
    if (mode === 'online') {
      const seat = color === first ? 0 : 1;
      const p = online.room.players[seat];
      return { name: p?.name || '等待中', avatar: p?.avatar ?? 0, you: seat === online.seat, offline: p && !p.connected };
    }
    if (mode === 'ai') {
      return color === myColor ? { name: me.name, avatar: me.avatar, you: true } : { name: `AI・${DIFF_NAMES[difficulty]}`, avatar: 7 };
    }
    return color === first ? { name: '玩家 1', avatar: me.avatar } : { name: '玩家 2', avatar: (me.avatar + 5) % 12 };
  }

  function extraFor(color, shown) {
    if (game === 'othello') return `${countDiscs(shown.board)[color]} 子`;
    if (game === 'go') return `提 ${shown.captures[color]} 子`;
    if (game === 'minesweeper') return `${shown.scores[color]} 顆雷`;
    if (game === 'darkchess') {
      return `剩 ${PIECE_SET.length - shown.captured.filter((p) => p.color === color).length} 子`;
    }
    if (game === 'xiangqi') {
      const taken = shown.captured.filter((p) => p.color !== color).map((p) => LABEL[p.color][p.type]).join('');
      return taken ? `吃：${taken}` : '';
    }
    return '';
  }

  function renderCards(shown) {
    [first, second].forEach((color, i) => {
      const info = playerInfo(color);
      const active = !shown.winner && shown.turn === color;
      cards[i].className = `player-card side-${color} ${active ? 'active' : ''}`;
      cards[i].replaceChildren(
        avatar(info.avatar),
        h('div', { class: 'player-meta' },
          h('strong', {}, info.name, info.you && h('em', { class: 'tag' }, '你')),
          h('span', {}, h('i', { class: `side-dot ${color}` }), SIDE[game][color], info.offline && '・斷線中', ' ', extraFor(color, shown))),
        h('span', { class: 'turn-clock', dataset: { color } }),
      );
    });
  }

  function statusText(shown) {
    if (replayAt !== null) return `回放中：第 ${shown.ply} 手（按「回到目前」繼續）`;
    if (shown.winner) return shown.winner === 'draw' ? `和局（${REASONS[shown.reason] || ''}）` : `${SIDE[game][shown.winner]}獲勝（${REASONS[shown.reason] || ''}）`;
    if (mode === 'online' && online.room.offer && online.room.offer.from === online.seat) return '等待對手回覆…';
    if (game === 'go' && shown.phase === 'score') {
      const { black, white } = areaScore(shown.board, shown.size, shown.komi, shown.dead);
      const other = mode === 'online' && shown.agreed[myColor === first ? second : first] ? '・對手已確認' : '';
      return `點目：黑 ${black}｜白 ${white}。點棋子可標記死子${other}`;
    }
    const prefix = shown.check ? '將軍！' : '';
    if (thinking) return `${prefix}AI 思考中…`;
    const turn = mode === 'local' ? `輪到${SIDE[game][shown.turn]}` : shown.turn === myColor ? '輪到你了' : '等待對手';
    let hint = '';
    if (game === 'darkchess' && selected && !shown.board[selected.r][selected.c]?.revealed) hint = '・再點一次翻開';
    if (game === 'gomoku' && preview) hint = '・按「確認落子」';
    if (game === 'othello' && shown.passed) hint = `・${SIDE[game][shown.passed]}無棋可下`;
    if (game === 'minesweeper') hint = `・還有 ${shown.total - shown.scores.red - shown.scores.blue} 顆雷`;
    return `${prefix}${turn}${hint}`;
  }

  function renderActions() {
    const live = state && !state.winner;
    const items = [];
    if (needsConfirm && live) {
      items.push(button('確認落子', { variant: 'primary', disabled: !preview, onClick: () => preview && submit(preview), class: 'btn-confirm' }));
    }
    const canUndo = !['darkchess', 'minesweeper'].includes(game) && !scoring() && settings.allowUndo !== false && state.ply > 0
      && (mode === 'online' ? live && online.room.status === 'playing' : true);
    if (canUndo) items.push(button('悔棋', { iconName: 'undo', onClick: undo, disabled: thinking && mode === 'ai' && state.ply < 1 }));
    if (live && mode !== 'ai' && !['go', 'minesweeper'].includes(game)) items.push(button('提和', { iconName: 'draw', onClick: offerDraw }));
    if (game === 'go' && live && !scoring()) {
      items.push(button('虛手', { onClick: () => submit({ pass: true }), disabled: !humanTurn() }));
    }
    if (scoring() && replayAt === null) {
      const done = mode === 'online' && state.agreed[myColor];
      items.push(
        button(done ? '等待對手確認' : '確認結果', { variant: 'primary', iconName: 'trophy', disabled: done, onClick: () => scoreAction('confirm') }),
        button('自動判斷死子', { onClick: () => suggestDead(true) }),
        button('繼續對局', { iconName: 'play', onClick: () => scoreAction('resume') }),
      );
    }
    if (live) items.push(button('認輸', { iconName: 'flag', onClick: resign }));
    if (mode !== 'online') items.push(button('重開', { iconName: 'restart', onClick: restart }));
    if (!live) items.push(button('顯示結果', { variant: 'primary', iconName: 'trophy', onClick: () => endInfo && showEnd(endInfo.outcome, endInfo.durationMs, endInfo.discs) }));
    if (zoomable) {
      items.push(button(zoomed ? '縮小棋盤' : '放大棋盤', {
        iconName: zoomed ? 'zoomOut' : 'zoomIn',
        onClick: () => {
          zoomed = !zoomed;
          boardWrap.classList.toggle('zoomed', zoomed);
          render();
        },
      }));
    }
    actionsEl.replaceChildren(...items);
  }

  function replayTo(index) {
    replayAt = index >= snapshots.length - 1 ? null : Math.max(0, index);
    selected = preview = null;
    render();
  }

  function renderReplay() {
    if (snapshots.length < 2) {
      replayEl.replaceChildren();
      return;
    }
    const at = replayAt ?? snapshots.length - 1;
    const nav = (name, label, to, disabled) => h('button', {
      type: 'button', class: 'btn btn-icon', 'aria-label': label, disabled, onClick: () => replayTo(to),
    }, icon(name));
    replayEl.replaceChildren(
      nav('first', '第一步', 0, at === 0),
      nav('prev', '上一步', at - 1, at === 0),
      h('span', { class: 'replay-pos' }, `回放 ${at}/${snapshots.length - 1}`),
      nav('next', '下一步', at + 1, replayAt === null),
      nav('last', '回到目前', snapshots.length - 1, replayAt === null),
    );
  }

  function renderSide(shown) {
    const blocks = [];
    if (game === 'darkchess') {
      for (const color of rules.SEATS) {
        const left = [...PIECE_SET];
        for (const p of shown.captured) if (p.color === color) left.splice(left.indexOf(p.type), 1);
        blocks.push(h('div', { class: 'remain' }, h('strong', {}, `${SIDE[game][color]}剩餘`),
          h('span', { class: `remain-list ${color}` }, left.map((t) => LABEL[color][t]).join(' '))));
      }
    } else if (game === 'minesweeper') {
      blocks.push(h('p', { class: 'muted' }, `點到地雷得分並繼續；先找到 ${Math.ceil(shown.total / 2)} 顆者勝`));
    } else {
      const moves = game === 'xiangqi' || game === 'go'
        ? shown.moves || []
        : snapshots.slice(1, (replayAt ?? snapshots.length - 1) + 1)
          .map((s) => (s.lastMove ? coord(s.lastMove.r, s.lastMove.c, SPECS[game].rows) : ''));
      const list = h('ol', { class: 'move-list' }, moves.map((m) => h('li', {}, m)));
      blocks.push(h('div', {}, h('strong', {}, '棋譜'), moves.length ? list : h('p', { class: 'muted' }, '尚未走子')));
      queueMicrotask(() => { list.scrollTop = list.scrollHeight; });
    }
    if (settings.turnSeconds) blocks.push(h('p', { class: 'muted' }, `每步限時 ${settings.turnSeconds} 秒`));
    if (game === 'gomoku') blocks.push(h('p', { class: 'muted' }, `規則：${{ free: '自由規則', standard: '標準五連', renju: '禁手規則' }[shown.rule]}`));
    sideEl.replaceChildren(...blocks);
  }

  function render() {
    if (!state || !view) return;
    const shown = replayAt === null ? state : snapshots[replayAt];
    let targets = [];
    if (replayAt === null && humanTurn()) {
      if (game === 'othello') targets = rules.legalMoves(shown);
      else if (selected && (game === 'xiangqi' || game === 'darkchess')) {
        targets = rules.legalMoves(shown)
          .filter((m) => m.fr === selected.r && m.fc === selected.c && !m.flip)
          .map((m) => ({ r: m.tr, c: m.tc }));
      }
    }
    const lm = shown.lastMove;
    const last = !lm ? [] : lm.fr !== undefined ? [{ r: lm.fr, c: lm.fc }, { r: lm.tr, c: lm.tc }] : [lm];
    let checkAt = null;
    if (game === 'xiangqi' && shown.check) {
      shown.board.forEach((row, r) => row.forEach((p, c) => {
        if (p?.type === 'K' && p.color === shown.turn) checkAt = { r, c };
      }));
    }
    // 點目階段與終局顯示雙方地盤
    const owner = game === 'go' && shown.phase === 'score' ? areaScore(shown.board, shown.size, shown.komi, shown.dead).owner : null;
    view.update(owner ? { ...shown, owner } : shown, { selected, targets, preview, previewColor: shown.turn, last, checkAt, animate: replayAt === null });
    renderCards(shown);
    statusEl.textContent = statusText(shown);
    statusEl.classList.toggle('alert', !!shown.check && !shown.winner);
    renderActions();
    renderReplay();
    renderSide(shown);
    renderClocks();
  }

  function renderClocks() {
    const left = turnDeadline ? Math.max(0, Math.ceil((turnDeadline - Date.now()) / 1000)) : null;
    for (const el of container.querySelectorAll('.turn-clock')) {
      const mine = state && !state.winner && el.dataset.color === state.turn;
      el.textContent = mine && left !== null ? `${left}s` : '';
      el.classList.toggle('urgent', mine && left !== null && left <= 10);
    }
  }

  scope.interval(() => {
    if (!turnDeadline || !state || state.winner) return;
    renderClocks();
    // 線上逾時由伺服器裁定
    if (mode !== 'online' && Date.now() >= turnDeadline) {
      setState({ ...state, winner: state.turn === first ? second : first, reason: 'timeout' }, 'end');
    }
  }, 500);

  // ───── 線上事件 ─────
  function onServerState(msg) {
    pending = false;
    myColor = msg.color;
    turnDeadline = msg.turnMsLeft !== null ? Date.now() + msg.turnMsLeft : null;
    const id = `online:${online.client.code}:${online.client.startedKey(msg.gameNo)}`;
    if (id !== matchId) {
      matchId = id;
      startedAt = Date.now();
      recorded = false;
      endInfo = null;
      state = null;
      snapshots = [];
      replayAt = null;
      closeResult();
    }
    ensureView();
    if (msg.change === 'undo') toast('已悔棋');
    if (!state) {
      state = msg.state;
      snapshots = [state];
      render();
      if (state.winner) finish();
    } else {
      setState(msg.state, msg.change);
    }
  }

  function onRoom(room) {
    const offer = room.offer;
    const key = offer ? `${offer.kind}:${offer.from}:${room.gameNo}` : '';
    if (key !== shownOffer) {
      shownOffer = key;
      offerModal?.close('replaced');
      offerModal = null;
      if (offer && offer.from !== online.seat) {
        if (offer.kind === 'rematch') {
          toast('對手想再戰一局');
          if (state?.winner && endInfo) showEnd(endInfo.outcome, endInfo.durationMs, endInfo.discs);
        } else {
          offerModal = modal({
            title: offer.kind === 'draw' ? '對手提和' : '對手想悔棋',
            body: h('p', {}, offer.kind === 'draw' ? '是否同意以和局結束？' : '是否同意讓對手收回上一手？'),
            dismissible: false,
            actions: [
              { label: '拒絕', onClick: () => online.client.send('answer', { kind: offer.kind, accept: false }) },
              { label: '同意', variant: 'primary', onClick: () => online.client.send('answer', { kind: offer.kind, accept: true }) },
            ],
          });
        }
      }
    }
    pending = false;
    render();
  }

  if (mode === 'online') {
    scope.add(online.client.on('state', onServerState));
    scope.add(online.client.on('room', onRoom));
    scope.add(online.client.on('declined', (m) => toast(m.kind === 'draw' ? '對手拒絕和局' : m.kind === 'undo' ? '對手拒絕悔棋' : '對手婉拒再戰')));
    scope.add(online.client.on('error', () => { pending = false; render(); }));
    if (online.client.lastState) onServerState(online.client.lastState);
  } else {
    startLocal();
  }

  return {
    title: GAME_NAMES[game],
    destroy() {
      stopWorker();
      offerModal?.close('navigate');
      closeResult();
      scope.dispose();
    },
  };
}
