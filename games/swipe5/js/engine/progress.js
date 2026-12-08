// 진행: 목숨·점수·속도 단계·배속·다음 게임 고르기
// 화면을 모르는 순수 로직이라 Node 테스트로 바로 검사합니다.
//
// 속도는 두 겹입니다.
//  1) 단계(1~6): levelEvery판마다 오르며 게임 내용이 어려워집니다(ctx.tune).
//  2) 배속: 최고 단계에 닿은 뒤 speedEvery판마다 0.1배씩 게임 시계가 빨라집니다(speed.js).
// 빨라질 때 그 배속을 감당 못 하는 게임(speedCaps)은 빠집니다("졸업").
// 남은 게임이 minPool보다 적어지게 되면 더 빨라지지 않고 그 배속에 머뭅니다("최고 속도").

import { MAX_LEVEL } from './difficulty.js';
import { shuffle } from './random.js';
import { MAX_SPEED, SPEED, speedOf } from './speed.js';

export const PROGRESS_DEFAULTS = Object.freeze({
  lives: 3,
  levelEvery: 7, // 몇 판마다 단계가 오르는지(modes.js에서 모드별로 정함)
  maxLevel: MAX_LEVEL,
  startLevel: 1,
  speedEvery: null, // 최고 단계 뒤 몇 판마다 0.1배씩(null이면 levelEvery와 같음)
  minPool: 1, // 졸업으로 이보다 적게 남게 되면 더 빨라지지 않음
  speedCaps: {}, // 게임 id → 최고 배속(없으면 MAX_SPEED)
  startSpeedSteps: 0 // 확인용(?speed=): 최고 단계·이 배속 칸에서 시작
});

/**
 * @param {string[]} gameIds
 * @param {object} [options] PROGRESS_DEFAULTS + random(난수 함수)
 */
export function createProgress(gameIds, options = {}) {
  if (!Array.isArray(gameIds) || gameIds.length === 0)
    throw new Error('진행할 미니게임이 하나 이상 있어야 합니다.');
  const settings = { ...PROGRESS_DEFAULTS, ...options };
  settings.speedEvery ??= settings.levelEvery;
  const random = options.random ?? Math.random;
  if (
    !(settings.lives >= 1) ||
    !(settings.levelEvery >= 1) ||
    !(settings.maxLevel >= 1) ||
    !(settings.speedEvery >= 1)
  )
    throw new Error('lives, levelEvery, maxLevel, speedEvery는 1 이상이어야 합니다.');

  const startSpeedSteps = Math.max(
    0,
    Math.min(SPEED.maxSteps, Math.floor(settings.startSpeedSteps) || 0)
  );
  const state = {
    round: 0,
    score: 0,
    lives: settings.lives,
    level:
      startSpeedSteps > 0
        ? settings.maxLevel
        : Math.min(settings.maxLevel, Math.max(1, Math.floor(settings.startLevel))),
    lastId: null,
    speedSteps: startSpeedSteps,
    roundsAtMax: 0 // 최고 단계에서 한 판 수(배속은 이것으로 셈)
  };
  const history = []; // 판마다 { id, result, detail, level } — 나중에 결과 카드에 씁니다.
  let pool = [...gameIds]; // 아직 졸업하지 않은 게임
  let bag = [];
  const minPool = Math.min(settings.minPool, gameIds.length);
  const capOf = (id) => settings.speedCaps[id] ?? MAX_SPEED;
  const EPS = 1e-9;

  // "주머니" 방식: 전체를 섞어 하나씩 꺼내고, 다 꺼내면(한 바퀴) 다시 섞습니다.
  function refill() {
    bag = shuffle(random, pool);
    if (bag.length > 1 && bag[0] === state.lastId) [bag[0], bag[1]] = [bag[1], bag[0]];
  }

  /** 한 칸 더 빨라지면 남을 게임들. 더 빨라질 수 없으면 null */
  function nextPool() {
    if (state.speedSteps >= SPEED.maxSteps) return null;
    const next = speedOf(state.speedSteps + 1);
    const stay = pool.filter((id) => capOf(id) >= next - EPS);
    return stay.length >= minPool ? stay : null;
  }

  /** 최고 단계이고 더 빨라질 수 없으면 "최고 속도" */
  const isTop = () => state.level >= settings.maxLevel && nextPool() === null;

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
     * @returns {{ levelUp: boolean, speedUp: boolean, graduated: string[], top: boolean,
     *   gameOver: boolean }} top: 이번 판으로 처음 최고 속도가 됨
     */
    record(result, detail = '') {
      if (result !== 'win' && result !== 'lose')
        throw new Error(`결과는 'win' 또는 'lose'여야 합니다: ${result}`);
      if (isOver()) throw new Error('이미 끝난 게임입니다.');
      history.push(Object.freeze({ id: state.lastId, result, detail, level: state.level }));
      const wasTop = isTop();
      const wasMax = state.level >= settings.maxLevel;
      state.round += 1;
      if (result === 'win') state.score += 1;
      else state.lives -= 1;
      const gameOver = isOver();
      const levelUp =
        !gameOver && state.round % settings.levelEvery === 0 && state.level < settings.maxLevel;
      if (levelUp) state.level += 1;

      let speedUp = false;
      let graduated = [];
      if (!gameOver && wasMax) {
        state.roundsAtMax += 1;
        const stay = state.roundsAtMax % settings.speedEvery === 0 ? nextPool() : null;
        if (stay) {
          graduated = pool.filter((id) => !stay.includes(id));
          pool = stay;
          bag = bag.filter((id) => stay.includes(id));
          state.speedSteps += 1;
          speedUp = true;
        }
      }
      const top = !gameOver && !wasTop && isTop();
      return { levelUp, speedUp, graduated, top, gameOver };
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
        maxLevel: settings.maxLevel,
        speedSteps: state.speedSteps,
        speed: speedOf(state.speedSteps),
        display: state.level + state.speedSteps, // 화면의 "속도" 숫자: 6단계 뒤 7, 8, 9…
        top: isTop(),
        pool: pool.length
      });
    }
  };
}
