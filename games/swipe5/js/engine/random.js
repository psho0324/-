// 난수 도구
// 테스트에서 같은 결과를 다시 만들 수 있도록 "씨앗(seed)"으로 시작하는 난수기를 제공합니다.

/**
 * 씨앗 숫자로 항상 같은 순서의 난수(0 이상 1 미만)를 만드는 함수를 돌려줍니다(mulberry32 방식).
 * @param {number} seed
 * @returns {() => number}
 */
export function createSeededRandom(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** min 이상 max 미만의 실수 */
export function randomBetween(rng, min, max) {
  return min + rng() * (max - min);
}

/** min 이상 max 이하의 정수 */
export function randomInt(rng, min, max) {
  return Math.floor(min + rng() * (max - min + 1));
}

/** 목록에서 하나 고르기 */
export function pick(rng, list) {
  if (list.length === 0) throw new Error('빈 목록에서는 고를 수 없습니다.');
  return list[Math.floor(rng() * list.length)];
}

/** 순서를 섞은 새 배열(원본은 그대로) */
export function shuffle(rng, list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** 씨앗으로 쓸 무작위 정수(무한 모드 한 판마다 새로) */
export function randomSeed() {
  return Math.floor(Math.random() * 2 ** 31);
}
