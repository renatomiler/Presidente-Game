// Persistência local (localStorage) com proteção contra erros (modo privado, cota cheia).
const KEYS = { prefs: 'presidente.prefs.v1', stats: 'presidente.stats.v1', save: 'presidente.save.v1', mp: 'presidente.mp.v1' };

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch { return fallback; }
}
function write(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}
function remove(key) { try { localStorage.removeItem(key); } catch { /* ignore */ } }

export const DEFAULT_PREFS = {
  name: 'Você', avatar: 0, sound: true, vibration: true, autoPass: true,
  speed: 'normal', difficulty: 'normal', players: 4, rounds: 5,
  revolution: false, quadClear: false, sortMode: 'asc', offlineReady: false,
};

export const loadPrefs = () => ({ ...DEFAULT_PREFS, ...read(KEYS.prefs, {}) });
export const savePrefs = (p) => write(KEYS.prefs, p);

export function emptyStats() {
  return {
    matches: 0, wins: 0, rounds: 0, president: 0, last: 0, streak: 0, bestStreak: 0,
    history: [], countedRounds: [], countedMatches: [],
  };
}
export const loadStats = () => ({ ...emptyStats(), ...read(KEYS.stats, {}) });
export const saveStats = (s) => write(KEYS.stats, s);

export const loadGame = () => read(KEYS.save, null);
export const saveGame = (g) => write(KEYS.save, g);
export const clearGame = () => remove(KEYS.save);

export const loadMp = () => read(KEYS.mp, null);
export const saveMp = (m) => write(KEYS.mp, m);
export const clearMp = () => remove(KEYS.mp);
