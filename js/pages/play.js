/** 本機對局（單人、AI、同機）：延遲載入遊戲模組並管理生命週期 */
import { button, emptyState, loading } from '../components/ui.js';
import { getGame, modesFor } from '../core/registry.js';
import { store } from '../core/storage.js';
import { sanitizeSettings } from '../../shared/protocol.js';
import { setHeader, navigate } from '../app.js';

export function playPage(view, { id, params }) {
  const game = getGame(id);
  const mode = params.get('mode');
  if (!modesFor(game).includes(mode) || mode === 'online') {
    navigate(`#/g/${id}`);
    return undefined;
  }
  const asked = params.get('difficulty');
  const levels = mode === 'ai' ? game.aiDifficulties || game.difficulties : game.difficulties;
  const difficulty = levels.includes(asked) ? asked : id === 'minesweeper' && mode === 'solo' ? 'easy' : 'normal';
  const options = {
    ...sanitizeSettings(id, { size: id === 'go' && mode === 'ai' ? Math.min(13, Number(params.get('size'))) : Number(params.get('size')), turnSeconds: Number(params.get('turn')), rule: params.get('rule'), allowUndo: params.get('undo') !== '0' }),
    variant: ['marathon', 'sprint', 'timed', 'classic', 'wrap', 'maze'].includes(params.get('variant')) ? params.get('variant') : id === 'snake' ? 'classic' : 'marathon',
    bounce: params.get('bounce') === '1',
    grip: ['easy', 'normal', 'hard'].includes(params.get('grip')) ? params.get('grip') : 'normal',
    lane: ['easy', 'normal', 'hard'].includes(params.get('lane')) ? params.get('lane') : 'normal',
    diff: ['easy', 'normal', 'hard'].includes(params.get('diff')) ? params.get('diff') : 'normal',
    rows: Number(params.get('rows')), cols: Number(params.get('cols')), mines: Number(params.get('mines')),
  };

  setHeader({ title: game.name, back: `#/g/${id}`, help: id, playing: true });
  view.className = `page-play page-${id}`;
  view.append(loading('遊戲載入中…'));

  let instance = null;
  let disposed = false;
  game.load(mode).then((module) => {
    if (disposed) return;
    view.replaceChildren();
    instance = module.mount(view, {
      game: id, mode, difficulty, options,
      exit: () => navigate('#/'),
    });
    store.addRecent({
      game: id, mode, difficulty: mode === 'ai' || id === 'minesweeper' ? difficulty : undefined,
      href: `#/play/${id}?${params}`,
    });
  }).catch((error) => {
    console.error(error);
    if (disposed) return;
    view.replaceChildren(emptyState('遊戲載入失敗', '請檢查網路後再試一次',
      button('重試', { variant: 'primary', onClick: () => location.reload() })));
  });

  return () => {
    disposed = true;
    instance?.destroy();
    document.body.removeAttribute('data-playing');
  };
}
