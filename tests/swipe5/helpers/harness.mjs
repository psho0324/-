// 미니게임 하나를 가짜 DOM·가짜 시계에서 돌려 보는 도구
// 엔진(runner)과 같은 순서로 준비 → start(ctx) → go() → 시간 초과 타이머를 겁니다.

import { createGameContext } from '../../../games/swipe5/js/engine/context.js';
import { gameDuration } from '../../../games/swipe5/js/engine/difficulty.js';
import { createJudge } from '../../../games/swipe5/js/engine/judge.js';
import { createSeededRandom } from '../../../games/swipe5/js/engine/random.js';
import { normalizeGame } from '../../../games/swipe5/js/engine/registry.js';
import { scaledScheduler } from '../../../games/swipe5/js/engine/speed.js';
import { countAllListeners, createFakeDocument, pointer } from './fake-dom.mjs';
import { createFakeScheduler } from './fake-scheduler.mjs';

// speed: 배속(엔진처럼 게임 시계를 speed배로). advance(ms)·until은 실제(손가락) 시간입니다.
export function setupGame(rawGame, { level = 1, seed = 1, size, cssVars, speed = 1 } = {}) {
  const game = normalizeGame(rawGame);
  const doc = createFakeDocument({ cssVars }); // cssVars: ctx.color('--x')가 읽을 화면 색 변수
  if (size) doc.stageRect = size;
  const container = doc.createElement('div');
  doc.body.append(container);
  const scheduler = createFakeScheduler();
  const clock = scaledScheduler(scheduler, speed); // 게임이 쓰는 시계
  const judge = createJudge({ timeoutResult: game.timeoutResult });
  const errors = [];
  const sounds = [];
  const duration = gameDuration(game, level);
  const session = createGameContext({
    container,
    game,
    level,
    duration,
    judge,
    sound: { play: (name) => sounds.push(name) },
    haptics: { vibrate() {} },
    random: createSeededRandom(seed),
    scheduler: clock,
    speed,
    onError: (error) => errors.push(error)
  });
  const cleanup = game.start(session.ctx);
  if (typeof cleanup === 'function') session.ctx.onCleanup(cleanup);
  const root = session.root;

  return {
    game,
    doc,
    root,
    session,
    judge,
    scheduler,
    errors,
    sounds,
    duration,
    speed,
    go() {
      session.go();
      clock.setTimeout(() => session.timeout(), duration);
    },
    advance: (ms) => scheduler.advance(ms),
    /** 조건이 참이 될 때까지 16ms씩 진행. 걸린 시간(ms) */
    until(predicate, max = 6000) {
      for (let t = 0; t <= max; t += 16) {
        if (predicate()) return t;
        scheduler.advance(16);
      }
      throw new Error('조건이 맞지 않았습니다: ' + predicate);
    },
    state: () => session.state(),
    tap(x = 10, y = 10, id = 1) {
      root.dispatch('pointerdown', pointer(x, y, id));
      root.dispatch('pointerup', pointer(x, y, id));
    },
    down: (x = 10, y = 10, id = 1) => root.dispatch('pointerdown', pointer(x, y, id)),
    move: (x, y, id = 1) => root.dispatch('pointermove', pointer(x, y, id)),
    up: (x = 10, y = 10, id = 1) => root.dispatch('pointerup', pointer(x, y, id)),
    key: (key, type = 'keydown') => doc.dispatch(type, { key, code: key === ' ' ? 'Space' : key }),
    /** 드래그 한 번(시작 → 중간 점들 → 끝) */
    drag(points) {
      const [first, ...rest] = points;
      root.dispatch('pointerdown', pointer(first.x, first.y));
      for (const p of rest) root.dispatch('pointermove', pointer(p.x, p.y));
      const last = points.at(-1);
      root.dispatch('pointerup', pointer(last.x, last.y));
    },
    /** 판정 뒤 엔진처럼 정리하고, 남은 리스너·타이머·움직임 수를 돌려줍니다. */
    stop() {
      session.stop();
      return {
        listeners: countAllListeners(doc),
        frames: scheduler.pendingFrames()
      };
    }
  };
}

/** 판정 결과 { result, detail, reason } 또는 null */
export const verdictOf = (h) => h.judge.verdict;
