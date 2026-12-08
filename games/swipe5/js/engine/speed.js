// 배속: 최고 단계(6단계)에 닿은 뒤에도 계속 빨라지게 게임 시계를 빠르게 돌립니다.
// 미니게임의 모든 시간(타이머·움직임·제한 시간·누른 시간)은 엔진이 주는 시계 하나를 거치므로,
// 그 시계만 speed배로 돌리면 21개 게임이 고치지 않아도 같은 비율로 빨라집니다.
// 0.1배씩 "칸"으로 셉니다(소수 오차 없이 1.1, 1.2 … 로 맞추기 위해).

export const SPEED = Object.freeze({
  step: 0.1, // 한 칸에 0.1배
  maxSteps: 15 // 최대 2.5배(안전 한도). 실제로는 게임마다 최고 배속(speedCap)에서 멈춥니다.
});

/** 칸 수 → 배속(1, 1.1, 1.2 …) */
export const speedOf = (steps) => Math.round((1 + steps * SPEED.step) * 100) / 100;

/** 배속 → 칸 수(0 ~ maxSteps) */
export const stepsOf = (speed) =>
  Math.max(0, Math.min(SPEED.maxSteps, Math.round((Number(speed) - 1) / SPEED.step) || 0));

export const MAX_SPEED = speedOf(SPEED.maxSteps);

/**
 * 시계(scheduler)를 speed배로 돌리는 시계. 게임 시간 ms가 실제로는 ms/speed 만에 지나갑니다.
 * now()는 만든 순간부터 speed배로 흐릅니다. 1배면 원래 시계를 그대로 돌려줍니다.
 */
export function scaledScheduler(base, speed) {
  if (speed === 1) return base;
  const origin = base.now();
  return {
    now: () => origin + (base.now() - origin) * speed,
    setTimeout: (fn, ms) => base.setTimeout(fn, ms / speed),
    clearTimeout: (id) => base.clearTimeout(id),
    setInterval: (fn, ms) => base.setInterval(fn, ms / speed),
    clearInterval: (id) => base.clearInterval(id),
    requestAnimationFrame: (fn) => base.requestAnimationFrame(fn),
    cancelAnimationFrame: (id) => base.cancelAnimationFrame(id)
  };
}
