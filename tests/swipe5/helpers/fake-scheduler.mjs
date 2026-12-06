// Node 테스트용 가짜 시계·타이머
// 실제로 기다리지 않고 advance(ms)로 시간을 빨리 감습니다. 화면 갱신(rAF)은 16ms마다 일어납니다.

export function createFakeScheduler() {
  let time = 0;
  let nextId = 1;
  const timers = new Map(); // id → { at, fn, interval }
  const frames = new Map(); // id → fn

  function schedule(fn, ms, interval) {
    const id = nextId++;
    timers.set(id, { at: time + Math.max(0, ms || 0), fn, interval });
    return id;
  }

  function runDueTimers() {
    for (;;) {
      let dueId = null;
      let due = null;
      for (const [id, timer] of timers) {
        if (
          timer.at <= time &&
          (!due || timer.at < due.at || (timer.at === due.at && id < dueId))
        ) {
          dueId = id;
          due = timer;
        }
      }
      if (!due) return;
      if (due.interval) due.at += due.interval;
      else timers.delete(dueId);
      due.fn();
    }
  }

  function runFrames() {
    const callbacks = [...frames.values()];
    frames.clear();
    for (const fn of callbacks) fn(time);
  }

  return {
    now: () => time,
    setTimeout: (fn, ms) => schedule(fn, ms, null),
    clearTimeout: (id) => timers.delete(id),
    setInterval: (fn, ms) => schedule(fn, ms, Math.max(1, ms || 0)),
    clearInterval: (id) => timers.delete(id),
    requestAnimationFrame: (fn) => {
      const id = nextId++;
      frames.set(id, fn);
      return id;
    },
    cancelAnimationFrame: (id) => frames.delete(id),

    /** ms만큼 시간을 흘려보냅니다(16ms 단위로 타이머 → 화면 갱신 순서). */
    advance(ms) {
      const end = time + ms;
      while (time < end) {
        time = Math.min(end, time + 16);
        runDueTimers();
        runFrames();
      }
    },
    pendingTimers: () => timers.size,
    pendingFrames: () => frames.size
  };
}

/**
 * promise가 끝날 때까지 "Promise 처리 → 시간 16ms 진행"을 반복합니다.
 * runner처럼 await와 타이머가 섞인 코드를 가짜 시계로 끝까지 돌릴 때 씁니다.
 */
export async function drive(promise, scheduler, { step = 16, maxMs = 10 * 60 * 1000 } = {}) {
  let settled = false;
  promise.then(
    () => (settled = true),
    () => (settled = true)
  );
  let elapsed = 0;
  while (!settled) {
    await new Promise((resolve) => setImmediate(resolve));
    if (settled) break;
    if (elapsed >= maxMs) throw new Error(`가짜 시간 ${maxMs}ms 안에 끝나지 않았습니다.`);
    scheduler.advance(step);
    elapsed += step;
  }
  return promise;
}
