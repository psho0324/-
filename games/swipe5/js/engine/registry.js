// 미니게임 등록·형식 검사
// 미니게임 파일이 약속한 모양을 지켰는지 확인하고, 빠진 값은 기본값으로 채웁니다.

import { MAX_SPEED } from './speed.js';

/** 개별 게임 목록에서 묶는 조작 종류 */
export const GAME_TYPES = Object.freeze({
  tap: '탭',
  press: '누르기·떼기·연타',
  drag: '드래그·돌리기',
  swipe: '스와이프'
});

export const TIME_LIMITS = Object.freeze({ min: 800, max: 5000 });

export const GAME_DEFAULTS = Object.freeze({
  hint: '',
  time: Object.freeze({ base: 3000, min: 2000 }),
  timeoutResult: 'lose',
  styles: '',
  // 사람이 풀 수 있는 최고 배속. 도전에서 배속이 이보다 높아지면 이 게임은 빠지고("졸업"),
  // 개별 게임에서는 이 배속에서 더 빨라지지 않습니다. 정하는 방법은 README "최고 배속" 참고.
  speedCap: MAX_SPEED
});

const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const text = (value) => typeof value === 'string' && value.trim().length > 0;

/**
 * 미니게임 정의를 검사해 문제 목록을 돌려줍니다(문제가 없으면 빈 배열).
 * @param {object} game
 */
export function validateGame(game) {
  if (!game || typeof game !== 'object')
    return ['미니게임은 객체여야 합니다(export default { ... }).'];
  const name = text(game.id) ? `'${game.id}'` : '(id 없음)';
  const errors = [];
  if (!text(game.id) || !ID_PATTERN.test(game.id))
    errors.push(`${name}: id는 영문 소문자·숫자·하이픈(-)만 씁니다. 예: 'cut'`);
  if (!text(game.word)) errors.push(`${name}: word(지시 단어, 예: '잘라!')가 필요합니다.`);
  else if (game.word.length > 6) errors.push(`${name}: word는 한눈에 읽히게 6자 이하로 씁니다.`);
  if (game.hint !== undefined && typeof game.hint !== 'string')
    errors.push(`${name}: hint는 문자열이어야 합니다.`);
  if (typeof game.hint === 'string' && game.hint.length > 24)
    errors.push(`${name}: hint는 한 줄(24자 이하)로 씁니다.`);
  if (!Object.hasOwn(GAME_TYPES, game.type))
    errors.push(`${name}: type은 ${Object.keys(GAME_TYPES).join(', ')} 중 하나여야 합니다.`);
  if (typeof game.start !== 'function') errors.push(`${name}: start(ctx) 함수가 필요합니다.`);
  if (game.time !== undefined) {
    const { base, min } = game.time ?? {};
    const ok =
      Number.isFinite(base) &&
      Number.isFinite(min) &&
      min >= TIME_LIMITS.min &&
      base <= TIME_LIMITS.max &&
      min <= base;
    if (!ok)
      errors.push(
        `${name}: time은 { base, min } 이고 ${TIME_LIMITS.min} ≤ min ≤ base ≤ ${TIME_LIMITS.max}(ms)여야 합니다.`
      );
  }
  if (game.timeoutResult !== undefined && !['win', 'lose'].includes(game.timeoutResult))
    errors.push(`${name}: timeoutResult는 'win' 또는 'lose'여야 합니다.`);
  if (game.styles !== undefined && typeof game.styles !== 'string')
    errors.push(`${name}: styles는 CSS 문자열이어야 합니다.`);
  if (
    game.speedCap !== undefined &&
    !(Number.isFinite(game.speedCap) && game.speedCap >= 1 && game.speedCap <= MAX_SPEED)
  )
    errors.push(`${name}: speedCap(최고 배속)은 1 ~ ${MAX_SPEED} 사이 숫자여야 합니다.`);
  return errors;
}

export function normalizeGame(game) {
  const errors = validateGame(game);
  if (errors.length > 0) throw new Error(`미니게임 형식 오류\n- ${errors.join('\n- ')}`);
  return Object.freeze({
    ...GAME_DEFAULTS,
    ...game,
    time: Object.freeze({ ...(game.time ?? GAME_DEFAULTS.time) })
  });
}

export function createRegistry(games = []) {
  const byId = new Map();
  function register(game) {
    const normalized = normalizeGame(game);
    if (byId.has(normalized.id))
      throw new Error(`미니게임 id '${normalized.id}'가 두 번 등록되었습니다.`);
    byId.set(normalized.id, normalized);
    return normalized;
  }
  games.forEach(register);
  return {
    register,
    get(id) {
      const game = byId.get(id);
      if (!game) throw new Error(`등록되지 않은 미니게임입니다: '${id}'`);
      return game;
    },
    has: (id) => byId.has(id),
    list: () => [...byId.values()],
    ids: () => [...byId.keys()]
  };
}
