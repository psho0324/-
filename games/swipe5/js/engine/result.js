// 결과 문구: 게임오버 화면의 "최고 기록까지 N점"과, 나중에 붙일 결과 카드 복사·공유용 글

/** 게임오버 화면 문구 */
export function overMessage(score, previousBest) {
  if (score > previousBest)
    return previousBest > 0 ? `새 기록! (이전 ${previousBest}점)` : '첫 기록!';
  if (score === previousBest) return score > 0 ? '최고 기록과 같아요!' : '1점부터 시작해 봐요!';
  return `최고 기록까지 ${previousBest - score}점`;
}

/**
 * 결과 카드 글(구조만 준비: 공유 버튼을 붙일 때 navigator.share 또는 클립보드에 넣습니다).
 * @param {{ score: number, level: number, history: {result: string}[], url?: string, title?: string }} o
 */
export function shareText({ score, level, history, url = '', title = '넘기는 5초 게임' }) {
  const marks = history.map((item) => (item.result === 'win' ? '🟩' : '🟥')).join('');
  return [`${title} ${score}점 · 속도 ${level}단계`, marks, url].filter(Boolean).join('\n');
}
