/** 好友房間：建立或加入、等待室、邀請、快捷訊息與重連提示 */
import { h } from '../components/dom.js';
import { button, emptyState, loading, toast, modal, confirmDialog } from '../components/ui.js';
import { avatar, icon } from '../components/icons.js';
import { getGame } from '../core/registry.js';
import { store } from '../core/storage.js';
import { play, vibrate } from '../core/audio.js';
import { RoomClient } from '../multiplayer/client.js';
import { GAME_NAMES, QUICK_MESSAGES, REALTIME_GAMES, isRoomCode } from '../../shared/protocol.js';
import { setHeader, navigate } from '../app.js';

const RULE_NAMES = { free: '自由規則', standard: '標準五連', renju: '禁手規則' };

export const inviteLink = (game, code) => `${location.origin}${location.pathname}?game=${game}&room=${code}`;

async function copy(text, done) {
  try {
    await navigator.clipboard.writeText(text);
    toast(done);
  } catch {
    // 非安全環境（區網 http）無剪貼簿權限：顯示內容讓使用者手動複製
    const input = h('input', { type: 'text', readonly: true, value: text, 'aria-label': '請手動複製' });
    modal({ title: '請手動複製', body: input, actions: [{ label: '完成', variant: 'primary' }] });
    input.select();
  }
}

export function roomPage(view, { code, params }) {
  const creating = code === 'new';
  let gameId = params.get('game');
  const wanted = getGame(gameId)?.modes.includes('online') ? getGame(gameId) : null;

  setHeader({ title: '好友連線', back: wanted ? `#/g/${wanted.id}` : '#/friends' });
  view.className = 'page-room';

  const banner = h('p', { class: 'net-banner', role: 'status', 'aria-live': 'polite' });
  banner.hidden = true;
  const stage = h('div', { class: 'room-stage' }, loading(creating ? '建立房間中…' : '加入房間中…'));
  const quick = h('div', { class: 'quick-row', 'aria-label': '快捷訊息' });
  quick.hidden = true;
  view.append(banner, stage, quick);

  let instance = null;
  let module = null;
  let client = null;
  let disposed = false;
  let failed = false;
  let playersSeen = 0;
  let readySeen = false;

  const showError = (title, text, action) => {
    failed = true;
    stop();
    quick.hidden = true;
    banner.hidden = true;
    stage.replaceChildren(emptyState(title, text, action
      || button('回到大廳', { variant: 'primary', onClick: () => navigate('#/') })));
  };

  function stop() {
    instance?.destroy();
    instance = null;
    document.body.removeAttribute('data-playing');
  }

  function exit() {
    navigate('#/');
  }

  async function leave() {
    const playing = client.room?.status === 'playing';
    if (playing && !await confirmDialog('離開房間', '對局進行中，離開將視為認輸。確定要離開嗎？', '離開')) return;
    navigate(wanted ? `#/g/${wanted.id}` : '#/friends');
  }

  if (!creating && !isRoomCode(code)) {
    showError('房間代碼不正確', '請確認代碼是否為 6 個英數字');
    return undefined;
  }
  if (creating && !wanted) {
    showError('這個遊戲不支援好友連線');
    return undefined;
  }

  function lobby(room) {
    stop();
    client.lastState = null;
    client.lastStart = null;
    const me = room.players[client.seat];
    const host = client.seat === room.hostSeat;
    const guest = room.players[1 - client.seat];
    const link = inviteLink(room.game, room.code);
    const s = room.settings;
    const settings = [
      s.rule && RULE_NAMES[s.rule],
      s.size && (room.game === 'minesweeper' ? `搶地雷 ${s.size}×${s.size}` : `${s.size} 路`),
      s.diff && `難度${{ easy: '簡單', normal: '普通', hard: '困難' }[s.diff]}`,
      s.lane && `球道${{ easy: '簡單', normal: '普通', hard: '困難' }[s.lane]}`,
      s.grip && `夾力${{ easy: '強', normal: '中', hard: '弱' }[s.grip]}`,
      s.speed && `速度${{ easy: '慢', normal: '中', hard: '快' }[s.speed]}`,
      s.turnSeconds !== undefined && (s.turnSeconds ? `每步 ${s.turnSeconds} 秒` : '不限時'),
      s.allowUndo !== undefined && (s.allowUndo ? '可悔棋' : '不可悔棋'),
    ].filter(Boolean);

    const seatCard = (player, seat) => h('div', { class: `seat ${player ? '' : 'empty-seat'}` },
      player ? avatar(player.avatar) : h('span', { class: 'avatar placeholder' }, icon('users')),
      h('div', {},
        h('strong', {}, player ? player.name : '等待好友加入…',
          seat === client.seat && h('em', { class: 'tag' }, '你'),
          seat === room.hostSeat && player && h('em', { class: 'tag' }, '房主')),
        h('span', { class: player?.connected && player.ready ? 'ok' : 'muted' },
          !player ? '把邀請連結傳給好友' : !player.connected ? '斷線中' : seat === room.hostSeat ? '已連線' : player.ready ? '已準備' : '尚未準備')));

    const canStart = host && guest?.connected && guest.ready;
    const primary = host
      ? button('開始遊戲', { variant: 'primary', iconName: 'play', disabled: !canStart, onClick: () => client.send('start') })
      : button(me.ready ? '取消準備' : '我準備好了', { variant: me.ready ? 'secondary' : 'primary', onClick: () => client.send('ready', { ready: !me.ready }) });

    stage.replaceChildren(h('div', { class: 'lobby-card' },
      h('h2', {}, GAME_NAMES[room.game]),
      h('p', { class: 'muted' }, '房間代碼'),
      h('p', { class: 'room-code', 'aria-label': `房間代碼 ${[...room.code].join(' ')}` }, room.code),
      h('div', { class: 'invite-row' },
        button('複製代碼', { iconName: 'copy', onClick: () => copy(room.code, '已複製房間代碼') }),
        button('複製邀請連結', { iconName: 'copy', onClick: () => copy(link, '已複製邀請連結') }),
        navigator.share && button('分享', {
          iconName: 'share',
          onClick: () => navigator.share({ title: 'Game Arena 邀請', text: `來玩${GAME_NAMES[room.game]}！房間代碼 ${room.code}`, url: link }).catch(() => {}),
        })),
      h('div', { class: 'seats' }, room.players.map(seatCard)),
      settings.length > 0 && h('ul', { class: 'tags' }, settings.map((t) => h('li', {}, t))),
      primary,
      host && !canStart && h('p', { class: 'muted' }, guest ? '等對手按下「我準備好了」即可開始' : '需要兩位玩家才能開始'),
      !host && me.ready && h('p', { class: 'muted' }, '等待房主開始…'),
      button('離開房間', { variant: 'ghost', onClick: leave })));
  }

  function game(room) {
    if (instance) return;
    if (room.status === 'ended' && REALTIME_GAMES.includes(room.game) && !client.lastStart) {
      stage.replaceChildren(emptyState('這一局已經結束', '回到房間即可再開一局',
        button('返回房間', { variant: 'primary', onClick: () => client.send('tolobby') })));
      return;
    }
    stage.replaceChildren();
    document.body.setAttribute('data-playing', '');
    const host = h('div', { class: `page-play page-${room.game}` });
    stage.append(host);
    const online = {
      client,
      get room() { return client.room; },
      get seat() { return client.seat; },
    };
    instance = module.mount(host, { game: room.game, mode: 'online', options: room.settings, online, exit });
  }

  function onRoom(room) {
    if (failed || !module) return;
    const players = room.players.filter(Boolean).length;
    if (players > playersSeen && playersSeen > 0) {
      play('join');
      toast('對手已加入房間');
    }
    playersSeen = players;
    const ready = !!room.players[1 - client.seat]?.ready;
    if (ready && !readySeen) play('ready');
    readySeen = ready;

    const peer = room.players[1 - client.seat];
    if (client.status === 'open') {
      banner.hidden = !(peer && !peer.connected);
      banner.textContent = '對手斷線，保留座位 60 秒等待重新連線…';
    }
    quick.hidden = !peer;
    if (room.status === 'waiting') lobby(room);
    else game(room);
  }

  async function connect() {
    client = new RoomClient({ serverUrl: store.data.settings.serverUrl });
    client.on('joined', async (msg) => {
      history.replaceState(null, '', `#/room/${msg.room.code}?game=${msg.room.game}`);
      gameId = msg.room.game;
      store.addRecent({ game: msg.room.game, mode: 'online' });
    });
    client.on('room', onRoom);
    client.on('status', (status) => {
      if (status === 'reconnecting') {
        banner.hidden = false;
        banner.textContent = '連線中斷，正在重新連線…';
      } else if (status === 'open') banner.hidden = true;
    });
    client.on('peer-left', (msg) => {
      toast(msg.message, { duration: 4000 });
      playersSeen = 1;
    });
    client.on('quick', ({ from, id }) => {
      const name = from === client.seat ? '你' : client.room?.players[from]?.name || '對手';
      toast(`${name}：${QUICK_MESSAGES[id]}`);
      if (from !== client.seat) vibrate(15);
    });
    client.on('error', (error) => {
      if (error.code === 'wrong-game') {
        const actual = error.game;
        const target = `#/room/${code}?game=${actual}`;
        // 由代碼加入（沒有指定遊戲）時直接帶到正確的遊戲
        if (!wanted) navigate(target);
        else {
          showError('遊戲不符', `${error.message}，不是「${wanted.name}」。`,
            button(`改加入${GAME_NAMES[actual]}`, { variant: 'primary', onClick: () => navigate(target) }));
        }
      } else if (error.fatal || !client.token) {
        showError('無法進入房間', error.message);
      } else toast(error.message);
    });

    const profile = store.data.profile;
    if (creating) {
      client.create(wanted.id, {
        turnSeconds: Number(params.get('turn')) || 0,
        rule: params.get('rule') || undefined,
        size: Number(params.get('size')) || undefined,
        speed: params.get('speed') || undefined,
        grip: params.get('grip') || undefined,
        lane: params.get('lane') || undefined,
        diff: params.get('diff') || undefined,
        allowUndo: params.get('undo') !== '0',
      }, profile);
    } else client.join(code, wanted?.id || 'tetris', profile);
  }

  quick.append(...QUICK_MESSAGES.map((text, id) => button(text, { variant: 'ghost', onClick: () => client.send('quick', { id }) })));

  // 先載入遊戲模組再連線，確保不會漏掉開局訊息
  Promise.all(['tetris', 'snake', 'claw', 'bowling', 'breakout', 'xiangqi'].map((id) => getGame(id).load())).then(([tetris, snake, claw, bowling, breakout, boards]) => {
    if (disposed) return;
    module = {
      mount: (host, ctx) => (({ tetris, snake, claw, bowling, breakout })[ctx.game] || boards).mount(host, ctx),
    };
    connect();
  }).catch((error) => {
    console.error(error);
    if (!disposed) showError('遊戲載入失敗', '請檢查網路後重新整理');
  });

  return () => {
    disposed = true;
    stop();
    // 重新整理不會執行到這裡，座位由伺服器保留；主動切換頁面才視為離開
    client?.close(true);
  };
}
