/** 遊戲登錄表：新增遊戲只需在此加一筆並提供模組 */
export const GAMES = [
  {
    id: 'tetris', name: '俄羅斯方塊', desc: '旋轉堆疊消行，挑戰高分或與好友對攻',
    modes: ['solo', 'ai', 'local', 'online'], difficulties: ['easy', 'normal', 'hard'], rulesVersion: 2,
    load: () => import('../games/tetris/index.js'),
  },
  {
    id: 'xiangqi', name: '一般象棋', desc: '楚河漢界，運籌帷幄將死對手',
    modes: ['ai', 'local', 'online'], difficulties: ['easy', 'normal', 'hard', 'expert'], rulesVersion: 2,
    load: () => import('../games/boards/session.js'),
  },
  {
    id: 'darkchess', name: '暗棋', desc: '翻棋比大小，運氣與心機的對決',
    modes: ['ai', 'local', 'online'], difficulties: ['easy', 'normal', 'hard'], rulesVersion: 2,
    load: () => import('../games/boards/session.js'),
  },
  {
    id: 'gomoku', name: '五子棋', desc: '黑白交鋒，先連成五子者勝',
    modes: ['ai', 'local', 'online'], difficulties: ['easy', 'normal', 'hard'], rulesVersion: 2,
    load: () => import('../games/boards/session.js'),
  },
  {
    id: 'othello', name: '黑白棋', desc: '夾住翻面，終局子多者勝',
    modes: ['ai', 'local', 'online'], difficulties: ['easy', 'normal', 'hard', 'expert'], rulesVersion: 2,
    load: () => import('../games/boards/session.js'),
  },
  {
    id: 'go', name: '圍棋', desc: '圍地爭勝，方寸之間的大局觀',
    modes: ['ai', 'local', 'online'], difficulties: ['easy', 'normal', 'hard'], rulesVersion: 1,
    load: () => import('../games/boards/session.js'),
  },
  {
    id: 'snake', name: '貪食蛇', desc: '吃果實愈長愈快，別撞到自己',
    modes: ['solo', 'ai', 'local', 'online'], difficulties: ['easy', 'normal', 'hard'], rulesVersion: 1,
    load: () => import('../games/snake/index.js'),
  },
  {
    id: 'claw', name: '夾娃娃機', desc: '移動爪子、瞄準、放爪，把娃娃夾進出口',
    modes: ['solo', 'local', 'online'], difficulties: ['easy', 'normal', 'hard'], rulesVersion: 1,
    load: () => import('../games/claw/index.js'),
  },
  {
    id: 'bowling', name: '保齡球', desc: '調整站位、方向與旋轉，打出全倒與補中',
    modes: ['solo', 'ai', 'local', 'online'], difficulties: ['easy', 'normal', 'hard'], rulesVersion: 1,
    load: () => import('../games/bowling/index.js'),
  },
  {
    id: 'minesweeper', name: '踩地雷', desc: '單人掃雷，或和對手搶地雷',
    modes: ['solo', 'ai', 'local', 'online'], difficulties: ['easy', 'medium', 'hard', 'custom', 'daily'],
    aiDifficulties: ['easy', 'normal', 'hard'], rulesVersion: 2,
    // 單人是掃雷，其他模式是回合制的搶地雷
    load: (mode) => (mode && mode !== 'solo' ? import('../games/boards/session.js') : import('../games/minesweeper/index.js')),
  },
];

export const getGame = (id) => GAMES.find((g) => g.id === id) || null;

/** 兩人要同時操作的遊戲，手機螢幕太窄，不提供同機雙人（平板與電腦保留） */
const NEEDS_ROOM_FOR_TWO = ['tetris', 'snake'];
const isPhone = () => globalThis.matchMedia?.('(pointer: coarse) and (max-width: 599px), (pointer: coarse) and (max-height: 599px)').matches === true;

/** 這台裝置實際可玩的模式 */
export const modesFor = (game) => (NEEDS_ROOM_FOR_TWO.includes(game.id) && isPhone() ? game.modes.filter((m) => m !== 'local') : game.modes);

const s = (title, ...items) => [title, items];

export const RULES_TEXT = {
  tetris: [
    s('目標', '控制落下的方塊，排滿整行即消除得分；堆到頂端即結束。'),
    s('模式', '經典馬拉松：每消 10 行升一級。', '40 行競速：以最短時間消除 40 行。', '兩分鐘限時：120 秒內取得最高分。', '對戰：一次消 2、3、4 行分別送出 1、2、4 行垃圾行，先堆到頂者敗。'),
    s('操作（玩家 1）', '← → 移動、↑ 或 X 順時針、Z 逆時針、↓ 軟降、空白鍵硬降、C 保留、P 或 Esc 暫停。'),
    s('操作（同機玩家 2）', 'A D 移動、W 順時針、Q 逆時針、S 軟降、F 硬降、E 保留。', '同機雙人限平板與電腦，手機不提供。'),
    s('系統', '7-Bag 出塊、SRS 旋轉與踢牆；落地後 0.5 秒鎖定，移動或旋轉可重置（最多 15 次）。'),
  ],
  xiangqi: [
    s('目標', '將死對方；無子可動者判負。'),
    s('走法', '車直走；炮直走，吃子須剛好隔一子；馬走日且會蹩腿；相走田、不過河、會塞象眼；仕與帥限九宮；兵過河後可橫走。', '將帥不可直接照面；任何讓己方被將軍的走法都不允許。'),
    s('其他', '可提和、認輸；好友對戰的悔棋需對方同意。'),
  ],
  darkchess: [
    s('目標', '吃掉對方的將（帥）、吃光對方棋子，或使對方無棋可走。'),
    s('回合', '紅方先行。每回合翻開任一暗棋，或移動一枚己方明棋。', '走向暗棋會先翻開：若是己方棋子，原棋不動；若是敵棋則比大小。'),
    s('比大小', '帥（將）＞仕（士）＞相（象）＞車＞馬＞炮＞兵（卒），兵可吃將。攻方大於或等於守方即可吃；走向暗棋而比不過時，攻方被移除。'),
    s('走法（本站版本）', '車直走任意格、炮隔一子吃、馬走日、相走田、仕斜走一步、帥走一步、兵只能向前一步。'),
  ],
  gomoku: [
    s('目標', '在 15×15 棋盤上先連成五子。黑方先行。'),
    s('自由規則', '連成五子或更多都算勝。'),
    s('標準五連', '必須恰好五子；六子以上（長連）不算勝。'),
    s('禁手規則', '黑方不可下長連、雙四、雙活三（恰好成五除外），禁手點無法落子；白方不受限，長連也算勝。'),
  ],
  othello: [
    s('目標', '終局時棋子較多者勝。黑方先行。'),
    s('落子', '必須能夾住對手棋子（八個方向），被夾住的棋子翻成己方顏色。'),
    s('跳過與結束', '無合法步時自動跳過；雙方皆無步可走即結束，不論棋盤是否下滿。'),
  ],
  go: [
    s('目標', '以棋子圍住空點，終局時地盤加活子較多者勝。黑方先行。'),
    s('落子與提子', '棋子下在交叉點；一塊棋的氣（相鄰空點）全被堵住就被提走。', '不能下出沒有氣的棋（能提掉對方時除外）。'),
    s('打劫', '不可讓盤面回到出現過的樣子，提劫後須先在別處下一手。'),
    s('虛手與點目', '沒有好點可下時按「虛手」，雙方連續虛手後進入點目。', '點棋子可標記死子，雙方確認後計算勝負；對死活有爭議可選「繼續對局」下到提掉為止。'),
    s('本站計分', '中國數子法（活子加圍住的空點），白方貼 7.5 目。提供 9、13、19 路；AI 支援 9 與 13 路。'),
  ],
  snake: [
    s('目標', '操控蛇吃果實，每吃一顆身體加長；撞到牆、障礙或任何蛇身即結束。'),
    s('單人玩法', '經典：撞牆即結束。', '穿牆：從另一側出現。', '障礙：場上有固定短牆。', '每吃 5 顆加快一些。'),
    s('對戰', '先吃到 15 顆者勝，撞到即落敗。', '兩蛇同時撞到時，果實多者勝，相同才和局。', 'AI 與同機可開啟「對撞不死」：蛇頭相撞時雙方停住，轉向後繼續；撞身體仍算落敗。', 'AI 與同機雙人共用一個盤面；好友連線各自一個盤面即時比賽。'),
    s('操作', '方向鍵或 W A S D、畫面方向鈕，或在盤面上滑動。不能直接回頭。同機雙人時玩家 2 用 W A S D。', '同機雙人限平板與電腦，手機不提供。'),
  ],
  claw: [
    s('目標', '操控爪子夾起娃娃，送到左前角的出口。單人有 10 次機會，同機與好友對戰各 5 次。'),
    s('操作', '用搖桿或方向鍵、W A S D 移動爪子，瞄準後按「放爪」或空白鍵；爪子會下降、夾起、搬到出口。15 秒沒有操作會自動放爪。'),
    s('夾力', '強、中、弱三種：夾力越弱，娃娃越容易在夾起或搬運途中掉下來；夾得越準、娃娃越小越容易夾牢。'),
    s('計分', '小熊、兔兔、小鴨 1 分，小貓 2 分，熊貓 3 分。一次可能夾起兩隻。'),
    s('對戰', '同機輪流使用同一台機器。好友連線是兩人拿到相同的娃娃佈置、各自操作，用完次數後比分數，同分比個數。', '好友連線的成績由各自的裝置回報，無法防止改過的程式作弊。'),
  ],
  bowling: [
    s('目標', '打滿十格，每格最多兩球，把十支瓶打倒越多越好；總分最高 300。'),
    s('操作', '用「站位」「方向」「旋轉」三個滑桿決定球的路線，虛線是預測的路徑（困難球道不顯示）。按「投球」開始蓄力，力道條來回擺動，再按一次放開；超過 85% 太用力，準度會變差。電腦：方向鍵調站位、A D 調方向、Q E 調旋轉、空白鍵投球。'),
    s('計分', '一格內兩球打完十瓶是補中，下一球的瓶數加到該格；第一球全倒是全倒，下兩球的瓶數加到該格。第 10 格全倒或補中可以多打一球（最多三球）。'),
    s('球道', '簡單：瓶容易倒、出手誤差小；普通；困難：瓶比較穩、誤差大，而且不顯示引導線。'),
    s('對戰', 'AI 對戰與同機一樣輪流，每人打完一格換下一位；AI 會在心裡模擬許多種投球再挑最好的，難度越高模擬越多、出手越穩。好友連線各自打完十格後比總分，同分為和局。成績由伺服器依你的投球序列重新計分，但瓶數仍由各自的裝置回報，無法完全防止改過的程式作弊。連線時瞄準超過 25 秒會自動出手。', '同機雙人手機也能玩，因為是輪流操作。'),
  ],
  minesweeper: [
    s('目標', '翻開所有沒有地雷的格子。數字表示周圍八格的地雷數。'),
    s('操作', '點擊翻開；右鍵、長按或插旗模式可插旗。點已翻開的數字且周圍旗數相符，會翻開其餘鄰格。', '鍵盤：方向鍵移動、Enter 翻開、F 插旗。'),
    s('首擊與每日挑戰', '一般模式首擊保證安全。每日盤面依台灣日期產生，起始區域自動翻開，同一天所有人拿到相同盤面。'),
    s('搶地雷（AI、同機、好友）', '兩人輪流點同一個盤面，目標是找出地雷。', '點到地雷得 1 分並繼續；點到安全格翻開數字、換對手。', '先找到過半地雷者勝：12×12 有 31 顆、16×16 有 51 顆。'),
  ],
};
