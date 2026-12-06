// 판정: 성공/실패를 한 번만 확정합니다. 먼저 부른 결과 하나만 인정합니다.
// detail은 결과 화면에 작게 보여 줄 문구입니다(예: '212ms', '49 : 51', '부러졌어요').

/**
 * @param {object} [options]
 * @param {'win'|'lose'} [options.timeoutResult] 시간이 다 됐을 때 결과(버티기 게임은 'win')
 */
export function createJudge({ timeoutResult = 'lose' } = {}) {
  if (timeoutResult !== 'win' && timeoutResult !== 'lose') {
    throw new Error(`timeoutResult는 'win' 또는 'lose'여야 합니다: ${timeoutResult}`);
  }
  let verdict = null;
  let resolvePromise;
  const promise = new Promise((resolve) => (resolvePromise = resolve));

  function settle(result, detail, reason) {
    if (verdict) return false;
    verdict = Object.freeze({ result, detail: detail ?? '', reason });
    resolvePromise(verdict);
    return true;
  }

  return {
    win: (detail) => settle('win', detail, 'win'),
    lose: (detail) => settle('lose', detail, 'lose'),
    timeout: () =>
      settle(timeoutResult, timeoutResult === 'win' ? '버텼다!' : '시간 초과', 'timeout'),
    abort: () => settle('abort', '', 'abort'),
    get done() {
      return verdict !== null;
    },
    get verdict() {
      return verdict;
    },
    promise
  };
}
