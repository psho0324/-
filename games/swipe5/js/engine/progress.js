// 진행: 목숨·점수·속도 단계·다음 게임 고르기
// 화면을 모르는 순수 로직이라 Node 테스트로 바로 검사합니다.

import { MAX_LEVEL } from './difficulty.js';
import { shuffle } from './random.js';

export const PROGRESS_DEFAULTS = Object.freeze({
  lives: 3,
  levelEvery: 7, // 몇 판마다 단계가 오르는지(modes.js에서 모드별로 정함)
  maxLevel: MAX_LEVEL,
  startLevel: 1
});

/**
 * @param {string[]} gameIds
 * @param {object} [options] PROGRESS_DEFAULTS + random(난수 함수)
 */
export function createProgress(gameIds, options = {}) {
  if (!Array.isArray(gameIds) || gameIds.length === 0)
    throw new Error('진행할 미니게임이 하나 이상 있어야 합니다.');
  const settings = { ...PROGRESS_DEFAULTS, ...options };
  const random = options.random ?? Math.random;
  if (!(settings.lives >= 1) || !(settings.levelEvery >= 1) || !(settings.maxLevel >= 1))
    throw new Error('lives, levelEvery, maxLevel은 1 이상이어야 합니다.');

  const state = {
    round: 0,
    score: 0,
    lives: settings.lives,
    level: Math.min(settings.maxLevel, Math.max(1, Math.floor(settings.startLevel))),
    lastId: null
  };
  const history = []; // 판마다 { id, result, detail, level } — 나중에 결과 카드에 씁니다.
  let bag = [];

  // "주머니" 방식: 전체를 섞어 하나씩 꺼내고, 다 꺼내면(한 바퀴) 다시 섞습니다.
  function refill() {
    bag = shuffle(random, gameIds);
    if (bag.length > 1 && bag[0] === state.lastId) [bag[0], bag[1]] = [bag[1], bag[0]];
  }

  const isOver = () => state.lives <= 0;

  return {
    nextGameId() {
      if (isOver()) throw new Error('게임이 끝나 더 진행할 수 없습니다.');
      if (bag.length === 0) refill();
      state.lastId = bag.shift();
      return state.lastId;
    },

    /**
     * @param {'win'|'lose'} result
     * @param {string} [detail]
     * @returns {{ levelUp: boolean, gameOver: boolean }}
     */
    record(result, detail = '') {
      if (result !== 'win' && result !== 'lose')
        throw new Error(`결과는 'win' 또는 'lose'여야 합니다: ${result}`);
      if (isOver()) throw new Error('이미 끝난 게임입니다.');
      history.push(Object.freeze({ id: state.lastId, result, detail, level: state.level }));
      state.round += 1;
      if (result === 'win') state.score += 1;
      else state.lives -= 1;
      const gameOver = isOver();
      const levelUp =
        !gameOver && state.round % settings.levelEvery === 0 && state.level < settings.maxLevel;
      if (levelUp) state.level += 1;
      return { levelUp, gameOver };
    },

    isOver,
    history: () => [...history],
    snapshot() {
      return Object.freeze({
        round: state.round,
        score: state.score,
        lives: state.lives,
        maxLives: settings.lives,
        level: state.level,
        maxLevel: settings.maxLevel
      });
    }
  };
}
