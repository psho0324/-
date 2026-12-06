// 난이도: 단계(level)가 오르면 제한 시간이 줄고 판정이 엄격해집니다.
// 미니게임은 ctx.tune(쉬울 때 값, 어려울 때 값)으로 단계에 맞는 값을 받습니다.

import { TIME_LIMITS } from './registry.js';

export const MAX_LEVEL = 6;

/** 전환 시간(ms). 지시 단어는 단계가 오를수록 짧게 보여 줍니다. */
export const TIMES = Object.freeze({
  slide: 280, // 아래→위 넘김
  cueEasy: 650, // 지시 단어·힌트(1단계)
  cueHard: 420, // 지시 단어·힌트(최고 단계)
  resultWin: 450,
  resultLose: 650
});

/** 단계를 0(가장 쉬움) ~ 1(가장 어려움)로 바꿉니다. */
export function levelRatio(level, maxLevel = MAX_LEVEL) {
  if (maxLevel <= 1) return 0;
  return Math.min(1, Math.max(0, (level - 1) / (maxLevel - 1)));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

/** 이번 판 제한 시간(ms): 게임의 base(1단계)에서 min(최고 단계)까지 줄어듭니다. 최대 5초. */
export function gameDuration(game, level, maxLevel = MAX_LEVEL) {
  const ms = Math.round(lerp(game.time.base, game.time.min, levelRatio(level, maxLevel)));
  return Math.min(TIME_LIMITS.max, Math.max(TIME_LIMITS.min, ms));
}

/** 지시 단어·힌트를 보여 주는 시간(ms) */
export function cueDuration(level, maxLevel = MAX_LEVEL) {
  return Math.round(lerp(TIMES.cueEasy, TIMES.cueHard, levelRatio(level, maxLevel)));
}
