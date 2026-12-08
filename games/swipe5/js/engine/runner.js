// 한 판의 흐름: [카드 넘김 → 지시 단어 → 시작 → 판정 → 성공/실패] 반복 → 게임오버
// 진행·타이머·판정·전환·효과음을 이어 붙이는 곳입니다. 미니게임은 이 파일을 몰라도 됩니다.
//
// 배속: 판마다 게임 시계(scaledScheduler)를 speed배로 흘려 모든 게임이 똑같이 빨라집니다.
// 카드 넘김·지시 단어·결과 표시는 √speed배만 빨라져 읽을 틈은 남깁니다.

import { createGameContext, defaultScheduler, ensureGameStyles } from './context.js';
import { cueDuration, gameDuration, MAX_LEVEL, TIMES } from './difficulty.js';
import { createJudge } from './judge.js';
import { createProgress } from './progress.js';
import { createSeededRandom, randomSeed } from './random.js';
import { scaledScheduler } from './speed.js';
import { createCountdown } from './timer.js';

/**
 * @param {object} o
 * @param {object} o.registry
 * @param {ReturnType<import('./transition.js').createFeed>} o.feed
 * @param {{ play(name: string): unknown }} o.sound
 * @param {{ vibrate(name: string): unknown }} o.haptics
 * @param {{ update(snapshot: object): void, timer(ratio: number): void }} o.hud
 * @param {Document} o.doc
 * @param {object} [o.scheduler]
 * @param {object} [o.times] TIMES 바꾸기(테스트용)
 * @param {(error: unknown) => void} [o.onError]
 */
export function createRunner({
  registry,
  feed,
  sound,
  haptics,
  hud,
  doc,
  scheduler = defaultScheduler(),
  times = {},
  onError = (error) => console.error(error)
}) {
  const T = { ...TIMES, ...times };
  let runCount = 0;
  let current = null; // { judge, session }
  let running = false;
  // 멈춤(앱을 잠깐 나감): 하던 판만 무효로 하고, 이어서 하기를 누를 때까지 다음 카드를 기다립니다.
  let paused = false;
  let wake = null;
  const untilResumed = () =>
    paused ? new Promise((resolve) => (wake = resolve)) : Promise.resolve();
  function wakeUp() {
    const fn = wake;
    wake = null;
    fn?.();
  }
  // 테스트·디버그용 현재 상태(?test 주소에서 window.__swipe5로 보입니다)
  const debug = {
    phase: 'idle',
    game: null,
    level: 1,
    speed: 1,
    verdict: null,
    session: null,
    history: []
  };
  const CUE_FLOOR = 300; // 배속이어도 지시 단어는 이만큼은 보여 줌(ms)

  /**
   * 카드 하나: 넘김 → 지시 단어 → 시작 → 판정까지. 판정 결과를 돌려줍니다.
   * @param {{ lines: string[], sound: string } | null} badge 지시 단어 위 알림과 그 효과음
   */
  async function playOne(game, { level, maxLevel, speed }, random, badge, alive) {
    const duration = gameDuration(game, level, maxLevel); // 게임 시간(ms). 실제로는 /speed
    const clock = scaledScheduler(scheduler, speed);
    const pace = Math.sqrt(speed);
    const judge = createJudge({ timeoutResult: game.timeoutResult });
    const { card, stage } = feed.mountCard(game, { badge: badge?.lines ?? [] });
    ensureGameStyles(game, doc);
    const session = createGameContext({
      container: stage,
      game,
      level,
      maxLevel,
      duration,
      judge,
      sound,
      haptics,
      random,
      scheduler: clock,
      speed,
      onError
    });
    current = { judge, session };
    Object.assign(debug, { game: game.id, level, speed, duration, verdict: null, session });

    try {
      const cleanup = game.start(session.ctx);
      if (typeof cleanup === 'function') session.ctx.onCleanup(cleanup);
    } catch (error) {
      onError(error);
      judge.lose('오류');
    }

    debug.phase = 'slide';
    sound.play('whoosh');
    if (badge) {
      sound.play(badge.sound);
      haptics.vibrate('levelup');
    }
    hud.timer(1);
    await feed.slideIn(card, Math.round(T.slide / pace));
    if (!alive() || paused) return { card, verdict: { result: 'abort' } };

    if (!judge.done) {
      debug.phase = 'cue';
      const cueMs = cueDuration(level, maxLevel) * (T.cueScale ?? 1);
      await feed.cue(card, Math.round(Math.max(Math.min(CUE_FLOOR, cueMs), cueMs / pace)));
      if (!alive() || paused) return { card, verdict: { result: 'abort' } };

      debug.phase = 'play';
      const countdown = createCountdown(duration, clock.now);
      countdown.start();
      session.go();
      const expireId = clock.setTimeout(() => session.timeout(), duration);
      let ticked = false;
      let rafId = null;
      const draw = () => {
        rafId = null;
        if (judge.done) return;
        hud.timer(countdown.ratio());
        if (!ticked && countdown.remaining() <= 1000) {
          ticked = true;
          sound.play('tick');
        }
        rafId = scheduler.requestAnimationFrame(draw);
      };
      rafId = scheduler.requestAnimationFrame(draw);
      await judge.promise;
      clock.clearTimeout(expireId);
      if (rafId !== null) scheduler.cancelAnimationFrame(rafId);
      hud.timer(judge.verdict.reason === 'timeout' ? 0 : countdown.ratio());
    }
    session.stop(); // 판정 즉시 입력·움직임을 멈추고 화면은 결과 표시 동안 그대로
    return { card, verdict: judge.verdict, pace };
  }

  /** 판 결과로 다음 카드 위에 띄울 알림. 없으면 null */
  function badgeFor({ levelUp, speedUp, graduated, top }, snapshot) {
    const lines = [];
    if (levelUp) lines.push(`속도 ${snapshot.level}단계!`);
    if (speedUp) lines.push(`빨라진다! 속도 ${snapshot.display}`);
    if (graduated.length > 0) {
      const words = graduated.map((id) => registry.get(id).word);
      const shown =
        words.length > 3
          ? `${words.slice(0, 3).join(' ')} 외 ${words.length - 3}개`
          : words.join(' ');
      lines.push(`${shown} 졸업`);
    }
    if (top) lines.push('최고 속도!');
    if (lines.length === 0) return null;
    return { lines, sound: speedUp ? 'speedup' : 'levelup' };
  }

  /**
   * @param {object} mode
   * @param {string[]} mode.gameIds
   * @param {number} mode.lives
   * @param {number} mode.levelEvery
   * @param {number} [mode.speedEvery] 최고 단계 뒤 몇 판마다 0.1배씩(기본: levelEvery)
   * @param {number} [mode.minPool] 졸업으로 이보다 적게 남게 되면 더 빨라지지 않음
   * @param {number} [mode.startLevel]
   * @param {number} [mode.startSpeedSteps] 확인용: 최고 단계·이 배속 칸에서 시작
   * @param {number} [mode.seed] 같은 씨앗 = 같은 순서·같은 문제(오늘의 도전 대비)
   */
  async function run({
    gameIds,
    lives,
    levelEvery,
    speedEvery,
    minPool = 1,
    startLevel = 1,
    startSpeedSteps = 0,
    seed = randomSeed()
  }) {
    stop();
    const myRun = ++runCount;
    const alive = () => myRun === runCount;
    running = true;
    const random = createSeededRandom(seed);
    const progress = createProgress(gameIds, {
      lives,
      levelEvery,
      speedEvery,
      minPool,
      startLevel,
      startSpeedSteps,
      speedCaps: Object.fromEntries(gameIds.map((id) => [id, registry.get(id).speedCap])),
      maxLevel: MAX_LEVEL,
      random
    });
    const summary = (aborted) => {
      if (alive()) {
        running = false;
        paused = false; // 마지막 결과를 보여 주다 멈췄어도 게임오버로 끝
        debug.phase = aborted ? 'idle' : 'over';
        sound.pitch = 1;
      }
      return { ...progress.snapshot(), seed, history: progress.history(), aborted };
    };
    hud.update(progress.snapshot());
    debug.history = [];
    let badge = null;
    let retryId = null; // 멈춰서 무효가 된 게임: 이어서 할 때 같은 게임을 처음부터(어려운 게임 건너뛰기 방지)

    while (!progress.isOver()) {
      await untilResumed();
      if (!alive()) return summary(true);
      const game = registry.get(retryId ?? progress.nextGameId());
      retryId = null;
      const snapshot = progress.snapshot();
      sound.pitch = 1 + (snapshot.speed - 1) / 2; // 2배 빠르면 소리는 1.5배 높게
      const { card, verdict, pace } = await playOne(game, snapshot, random, badge, alive);
      if (!alive()) return summary(true);
      if (verdict.result === 'abort') {
        if (!paused) return summary(true);
        retryId = game.id; // 단계 배지도 그대로 두어 다시 보여 줍니다
        continue;
      }
      badge = null;

      const outcome = progress.record(verdict.result, verdict.detail);
      debug.verdict = verdict;
      debug.history = progress.history();
      debug.phase = 'result';
      sound.play(verdict.result);
      haptics.vibrate(verdict.result);
      hud.update(progress.snapshot());
      const resultMs = verdict.result === 'win' ? T.resultWin : T.resultLose;
      await feed.result(card, verdict, Math.round(resultMs / pace));
      current = null;
      if (!alive()) return summary(true);
      badge = badgeFor(outcome, progress.snapshot());
    }

    sound.pitch = 1;
    sound.play('gameover');
    return summary(false);
  }

  /** 진행 중인 판을 그만둡니다(점수에 반영하지 않음). */
  function stop() {
    runCount += 1;
    running = false;
    paused = false;
    if (current) {
      current.judge.abort();
      current.session.stop();
      current = null;
    }
    feed.clear();
    debug.phase = 'idle';
    wakeUp(); // 멈춰 있던 진행도 끝내도록 깨움
  }

  /**
   * 멈춤(앱을 잠깐 나갔을 때): 하던 판은 무효(점수·목숨 그대로), 이어서 하기 전까지 다음 카드 없음.
   * 이미 판정이 나 결과를 보여 주는 중이었다면 그 결과는 남습니다. 멈췄으면 true.
   */
  function pause() {
    if (!running || paused) return false;
    paused = true;
    debug.phase = 'paused';
    if (current) {
      current.judge.abort();
      current.session.stop();
      current = null;
    }
    feed.cancel(); // 넘김·지시 단어·결과 표시를 기다리던 것을 바로 끝냄
    return true;
  }

  /** 이어서 하기: 멈춰서 무효가 된 게임부터 다시. 이어서 했으면 true */
  function resume() {
    if (!paused) return false;
    paused = false;
    wakeUp();
    return true;
  }

  return {
    run,
    stop,
    pause,
    resume,
    debug,
    get running() {
      return running;
    },
    get paused() {
      return paused;
    }
  };
}
