/** 四款棋類共用的格狀盤面：按鈕只建立一次，之後僅更新有變化的格子 */
import { h, svg } from '../../components/dom.js';
import { LABEL } from '../../../shared/rules/xiangqi.js';
import { FILES as GO_FILES } from '../../../shared/rules/go.js';

const COLOR = { red: '紅', black: '黑', white: '白', blue: '藍' };
const FILES = 'ABCDEFGHIJKLMNOP';
export const coord = (r, c, rows, files = FILES) => `${files[c]}${rows - r}`;

/** 圍棋星位 */
function isStar(size, r, c) {
  const edge = size === 9 ? 2 : 3;
  const line = [edge, size - 1 - edge, ...(size === 19 ? [9] : [])];
  return (line.includes(r) && line.includes(c)) || (r === (size - 1) / 2 && c === r);
}

export const SPECS = {
  xiangqi: {
    rows: 10, cols: 9,
    cell(state, r, c) {
      const p = state.board[r][c];
      return p
        ? { key: p.color + p.type, classes: ['has-piece', p.color], text: LABEL[p.color][p.type], label: `${COLOR[p.color]}${LABEL[p.color][p.type]}` }
        : { key: '', classes: [], label: '空' };
    },
  },
  darkchess: {
    rows: 4, cols: 8,
    cell(state, r, c) {
      const p = state.board[r][c];
      if (!p) return { key: '', classes: [], label: '空' };
      if (!p.revealed) return { key: 'back', classes: ['has-piece', 'facedown'], label: '未翻開' };
      return { key: p.color + p.type, classes: ['has-piece', p.color], text: LABEL[p.color][p.type], label: `${COLOR[p.color]}${LABEL[p.color][p.type]}` };
    },
  },
  gomoku: {
    rows: 15, cols: 15,
    cell(state, r, c) {
      const color = state.board[r][c];
      const winning = state.line?.some(([y, x]) => y === r && x === c);
      return {
        key: color || '',
        classes: color ? ['has-stone', color, winning && 'winning'] : [],
        label: color ? `${COLOR[color]}子` : '空',
      };
    },
  },
  go: {
    rows: 9, cols: 9, files: GO_FILES,
    cell(state, r, c) {
      const color = state.board[r][c];
      const i = r * state.size + c;
      const dead = color && state.phase === 'score' && state.dead.includes(i);
      const owner = state.owner?.[i];
      const territory = owner && (!color || dead) ? `terr-${owner}` : '';
      const name = color ? `${COLOR[color]}子` : '空';
      return {
        key: color || '',
        classes: [color && 'has-stone', color, dead && 'dead', territory, isStar(state.size, r, c) && 'star'],
        label: `${name}${dead ? '（死子）' : ''}${owner && !color ? `，${COLOR[owner]}方地` : ''}`,
      };
    },
  },
  minesweeper: {
    rows: 12, cols: 12,
    cell(state, r, c) {
      const i = r * state.size + c;
      const v = state.cells[i];
      if (typeof v === 'string') return { key: v, classes: ['found', v], text: '✹', label: `${COLOR[v]}方找到的地雷` };
      if (v !== null) return { key: `n${v}`, classes: ['open', `n${v}`], text: v ? String(v) : '', label: v ? `周圍 ${v} 顆雷` : '空地' };
      // 地雷位置只在對局結束後才會拿到或顯示
      if (state.winner && state.mines?.includes(i)) return { key: 'mine', classes: ['missed'], text: '✹', label: '沒被找到的地雷' };
      return { key: '', classes: ['covered'], label: '未翻開' };
    },
  },
  othello: {
    rows: 8, cols: 8,
    cell(state, r, c) {
      const color = state.board[r][c];
      return { key: color || '', classes: color ? ['has-stone', color] : [], label: color ? `${COLOR[color]}子` : '空' };
    },
  },
};

/** 象棋盤線：畫在格子中心，子落於交叉點 */
function xiangqiLines() {
  const lines = [];
  for (let r = 0; r < 10; r++) lines.push(`M5 ${r * 10 + 5}H85`);
  for (let c = 0; c < 9; c++) {
    const x = c * 10 + 5;
    lines.push(c === 0 || c === 8 ? `M${x} 5V95` : `M${x} 5V45M${x} 55V95`);
  }
  lines.push('M35 5L55 25M55 5L35 25M35 75L55 95M55 75L35 95');
  return svg(`<svg viewBox="0 0 90 100" preserveAspectRatio="none" aria-hidden="true"><path d="${lines.join('')}" fill="none" vector-effect="non-scaling-stroke"/><text x="25" y="52" text-anchor="middle">楚河</text><text x="65" y="52" text-anchor="middle">漢界</text></svg>`, 'board-lines');
}

export function createView(container, game, { onCell, flip = false, size }) {
  const spec = size ? { ...SPECS[game], rows: size, cols: size } : SPECS[game];
  const { rows, cols } = spec;
  const board = h('div', {
    class: `board board-${game}`,
    role: 'grid',
    'aria-label': '棋盤',
    style: `--rows:${rows};--cols:${cols}`,
  });
  if (game === 'xiangqi') board.append(xiangqiLines());

  const cells = [];
  let cursor = { r: Math.floor(rows / 2), c: Math.floor(cols / 2) };
  for (let vr = 0; vr < rows; vr++) {
    const row = h('div', { class: 'board-row', role: 'row' });
    for (let vc = 0; vc < cols; vc++) {
      const r = flip ? rows - 1 - vr : vr;
      const c = flip ? cols - 1 - vc : vc;
      const el = h('button', {
        type: 'button', class: 'cell', role: 'gridcell', tabindex: '-1',
        dataset: { r, c },
        onClick: () => { setCursor(r, c); onCell(r, c); },
      });
      cells[r] ??= [];
      cells[r][c] = { el, key: null };
      row.append(el);
    }
    board.append(row);
  }

  function setCursor(r, c, focus) {
    cells[cursor.r][cursor.c].el.tabIndex = -1;
    cursor = { r, c };
    cells[r][c].el.tabIndex = 0;
    if (focus) cells[r][c].el.focus();
  }
  setCursor(cursor.r, cursor.c);

  board.addEventListener('keydown', (e) => {
    const step = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
    if (!step) return;
    e.preventDefault();
    const sign = flip ? -1 : 1;
    setCursor(
      Math.min(rows - 1, Math.max(0, cursor.r + step[0] * sign)),
      Math.min(cols - 1, Math.max(0, cursor.c + step[1] * sign)),
      true,
    );
  });

  container.replaceChildren(board);

  return {
    /** ui: { selected, targets, preview, previewColor, last, animate, checkAt } */
    update(state, ui = {}) {
      const targets = new Set((ui.targets || []).map((m) => `${m.r},${m.c}`));
      const lastCells = new Set((ui.last || []).map((m) => `${m.r},${m.c}`));
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const slot = cells[r][c];
          const info = spec.cell(state, r, c);
          if (slot.key !== info.key) {
            const changed = slot.key !== null && ui.animate;
            const anim = !changed || !info.key ? '' : game === 'darkchess' && slot.key === 'back' ? 'anim-flip'
              : game === 'othello' && slot.key ? 'anim-flip' : 'anim-drop';
            slot.el.replaceChildren(h('span', { class: `token ${anim}`, 'aria-hidden': 'true' }, info.text || ''));
            slot.key = info.key;
          }
          const key = `${r},${c}`;
          const classes = ['cell', ...info.classes.filter(Boolean)];
          if (targets.has(key)) classes.push('target');
          if (lastCells.has(key)) classes.push('last');
          if (ui.selected?.r === r && ui.selected?.c === c) classes.push('selected');
          if (ui.preview?.r === r && ui.preview?.c === c) classes.push('preview', `preview-${ui.previewColor}`);
          if (ui.checkAt?.r === r && ui.checkAt?.c === c) classes.push('in-check');
          slot.el.className = classes.join(' ');
          const extra = [
            targets.has(key) && '可走',
            lastCells.has(key) && '最後一步',
            ui.selected?.r === r && ui.selected?.c === c && '已選取',
          ].filter(Boolean).join('，');
          slot.el.setAttribute('aria-label', `${coord(r, c, rows, spec.files)} ${info.label}${extra ? `，${extra}` : ''}`);
        }
      }
    },
  };
}
