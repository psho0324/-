// 기기 저장: 최고 기록, 연습 게임별 최고 기록, 설정(소리·진동)
// 브라우저 localStorage에 'swipe5:'로 시작하는 이름으로 저장합니다. 서버로 보내지 않습니다.

export const PREFIX = 'swipe5:';
export const DEFAULT_SETTINGS = Object.freeze({ sound: true, vibrate: true });

function safeLocalStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null; // 개인정보 보호 모드 등에서 막힐 수 있음
  }
}

/** @param {Storage|null} [storage] */
export function createStore(storage = safeLocalStorage()) {
  const memory = new Map(); // 저장이 막혀도 이번 방문 동안은 기억
  const read = (key) => {
    try {
      const value = storage?.getItem(PREFIX + key);
      if (value !== null && value !== undefined) return value;
    } catch {
      // 아래 memory 사용
    }
    return memory.get(key) ?? null;
  };
  const write = (key, value) => {
    memory.set(key, String(value));
    try {
      storage?.setItem(PREFIX + key, String(value));
    } catch {
      // 저장 공간이 막혀도 게임은 계속
    }
  };
  const readNumber = (key) => {
    const n = Number(read(key));
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  };

  return {
    getBest: () => readNumber('best'),
    /** 더 높을 때만 저장. 새 기록이면 true */
    saveBest(score) {
      if (score <= readNumber('best')) return false;
      write('best', score);
      return true;
    },
    getPracticeBest: (id) => readNumber(`practice:${id}`),
    savePracticeBest(id, score) {
      if (score <= readNumber(`practice:${id}`)) return false;
      write(`practice:${id}`, score);
      return true;
    },
    getSettings() {
      try {
        return { ...DEFAULT_SETTINGS, ...JSON.parse(read('settings') ?? '{}') };
      } catch {
        return { ...DEFAULT_SETTINGS };
      }
    },
    saveSettings(patch) {
      const next = { ...this.getSettings(), ...patch };
      write('settings', JSON.stringify(next));
      return next;
    }
  };
}
