// 진동: 안드로이드 크롬 등 navigator.vibrate를 지원하는 기기에서만 울립니다.
// 아이폰 Safari는 진동 기능을 웹에 열어 두지 않아 조용히 넘어갑니다.

/** 진동 패턴(ms): [울림, 쉼, 울림, ...] */
export const PATTERNS = Object.freeze({
  tap: [6],
  win: [18],
  lose: [60, 40, 60],
  levelup: [15, 30, 15]
});

export function createHaptics({ navigatorRef = globalThis.navigator } = {}) {
  let enabled = true;
  const supported = typeof navigatorRef?.vibrate === 'function';
  return {
    supported,
    /** 울렸으면 true */
    vibrate(name) {
      const pattern = PATTERNS[name];
      if (!pattern || !enabled || !supported) return false;
      try {
        return navigatorRef.vibrate(pattern) !== false;
      } catch {
        return false;
      }
    },
    get enabled() {
      return enabled;
    },
    set enabled(value) {
      enabled = Boolean(value);
    }
  };
}
