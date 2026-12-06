// 타이머: 제한 시간 계산
// "지금 시각"을 알려 주는 함수(now)를 바깥에서 받기 때문에, 테스트에서는 가짜 시계로 검사할 수 있습니다.

/**
 * 제한 시간 카운트다운을 만듭니다. 스스로 움직이지 않고, 물어볼 때마다 남은 시간을 계산합니다.
 * @param {number} durationMs 제한 시간(ms)
 * @param {() => number} [now] 현재 시각(ms)을 돌려주는 함수
 */
export function createCountdown(durationMs, now = () => performance.now()) {
  if (!(durationMs > 0)) throw new Error('제한 시간은 0보다 커야 합니다.');

  let startedAt = null;
  let pausedAt = null;
  let pausedTotal = 0;

  function elapsed() {
    if (startedAt === null) return 0;
    const end = pausedAt ?? now();
    return Math.min(durationMs, Math.max(0, end - startedAt - pausedTotal));
  }

  return {
    duration: durationMs,
    start() {
      startedAt = now();
      pausedAt = null;
      pausedTotal = 0;
    },
    pause() {
      if (startedAt !== null && pausedAt === null) pausedAt = now();
    },
    resume() {
      if (pausedAt !== null) {
        pausedTotal += now() - pausedAt;
        pausedAt = null;
      }
    },
    get running() {
      return startedAt !== null && pausedAt === null && elapsed() < durationMs;
    },
    elapsed,
    /** 남은 시간(ms) */
    remaining() {
      return durationMs - elapsed();
    },
    /** 남은 비율: 1(가득) → 0(끝) */
    ratio() {
      return 1 - elapsed() / durationMs;
    },
    expired() {
      return startedAt !== null && elapsed() >= durationMs;
    }
  };
}
