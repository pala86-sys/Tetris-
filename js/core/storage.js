/** 玩家本機資料（版本化）。可被使用者清除或修改，不代表伺服器驗證。 */
export const STORAGE_KEY = 'gameArena';
export const DATA_VERSION = 1;
const RECORD_LIMIT = 500;

export function defaultData() {
  return {
    version: DATA_VERSION,
    profile: { id: '', name: '', avatar: 0 },
    settings: {
      sfx: true, sfxVolume: 0.7, music: false, musicVolume: 0.35, vibrate: true,
      theme: 'dark', contrast: false, reduceMotion: false, textSize: 'normal',
      das: 140, arr: 45, softDrop: 35, touchMode: 'buttons', swipeStep: 26,
      confirmPlacement: true, serverUrl: '',
    },
    favorites: [],
    recent: [],
    records: [],
    achievements: {},
    daily: {},
    best: {},
  };
}

export function migrate(raw) {
  const base = defaultData();
  if (!raw || typeof raw !== 'object') return base;
  const data = { ...base, ...raw, version: DATA_VERSION };
  data.profile = { ...base.profile, ...raw.profile };
  data.settings = { ...base.settings, ...raw.settings };
  for (const key of ['favorites', 'recent', 'records']) if (!Array.isArray(data[key])) data[key] = [];
  for (const key of ['achievements', 'daily', 'best']) if (!data[key] || typeof data[key] !== 'object') data[key] = {};
  return data;
}

export const randomId = () => globalThis.crypto?.randomUUID?.()
  ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

const ADJECTIVES = ['閃亮', '勇敢', '沉著', '機靈', '悠閒', '飛快', '神秘', '快樂'];
const NOUNS = ['棋手', '玩家', '高手', '旅人', '貓咪', '海豚', '狐狸', '熊貓'];
export const randomName = (random = Math.random) =>
  ADJECTIVES[Math.floor(random() * ADJECTIVES.length)] + NOUNS[Math.floor(random() * NOUNS.length)];

export function createStore(backend) {
  let data;
  const listeners = new Set();
  try {
    data = migrate(JSON.parse(backend?.getItem(STORAGE_KEY) ?? 'null'));
  } catch {
    data = defaultData();
  }
  if (!data.profile.id) {
    data.profile.id = randomId();
    data.profile.name = randomName();
    data.profile.avatar = Math.floor(Math.random() * 12);
  }
  const save = () => {
    try {
      backend?.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // 隱私模式或容量不足：僅保留於記憶體
    }
  };
  save();

  const store = {
    get data() { return data; },
    update(mutate) {
      mutate(data);
      save();
      listeners.forEach((fn) => fn(data));
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    toggleFavorite(game) {
      store.update((d) => {
        d.favorites = d.favorites.includes(game) ? d.favorites.filter((g) => g !== game) : [...d.favorites, game];
      });
    },
    addRecent(entry) {
      store.update((d) => {
        d.recent = [{ ...entry, ts: Date.now() }, ...d.recent.filter((r) => r.game !== entry.game || r.mode !== entry.mode)].slice(0, 6);
      });
    },
    /** 以紀錄 id 去重，避免同一局重複結算。回傳是否新增。 */
    addRecord(record) {
      if (data.records.some((r) => r.id === record.id)) return false;
      store.update((d) => { d.records = [record, ...d.records].slice(0, RECORD_LIMIT); });
      return true;
    },
    reset() {
      data = defaultData();
      data.profile = { id: randomId(), name: randomName(), avatar: 0 };
      save();
      listeners.forEach((fn) => fn(data));
    },
  };
  return store;
}

let backend = null;
try {
  backend = globalThis.localStorage ?? null;
} catch {
  backend = null;
}
export const store = createStore(backend);
