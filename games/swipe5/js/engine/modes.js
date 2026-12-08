// 게임 모드 설정
// 규칙 숫자는 여기 한 곳에서 바꿉니다. 나중에 "오늘의 도전"은 아래 daily처럼 하나 추가하면 됩니다.

export const MODES = Object.freeze({
  endless: Object.freeze({
    id: 'endless',
    label: '도전',
    lives: 3,
    // 미니게임 순서는 한 바퀴씩 섞어 돌고, 속도 단계(1~6)는 5판마다 오릅니다.
    levelEvery: 5,
    // 6단계 뒤에는 5판마다 0.1배씩 빨라집니다(화면 속도 7, 8, 9…).
    // 빨라질 때 그 배속을 감당 못 하는 게임은 빠지고(졸업), 8개보다 적게 남게 되면 더 빨라지지 않습니다.
    speedEvery: 5,
    minPool: 8
  }),
  practice: Object.freeze({
    id: 'practice',
    label: '개별 게임', // 예전 이름 "연습". id·저장 자리는 그대로(기록 보존)
    lives: 3,
    levelEvery: 3, // 개별 게임은 세 판마다 어려워짐
    speedEvery: 3, // 6단계 뒤 세 판마다 0.1배, 그 게임의 최고 배속(speedCap)에서 머묾
    minPool: 1
  })
  // daily: { id: 'daily', label: '오늘의 도전', lives: 3, levelEvery: 5 } + seed: dateSeed(오늘)
  //   → 같은 씨앗이면 모두 같은 순서·같은 문제가 나옵니다. 하루 한 번 제한은 storage에 날짜 기록.
});

/** 날짜 → 씨앗 숫자(예: 2026-12-06 → 20261206). 오늘의 도전용으로 미리 둡니다. */
export function dateSeed(date = new Date()) {
  return date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
}
