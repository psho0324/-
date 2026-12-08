// 엔진의 순수 로직 검사: 판정·타이머·등록·난이도·진행·모드·저장·진동·효과음·결과 문구

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  cueDuration,
  gameDuration,
  levelRatio,
  MAX_LEVEL,
  TIMES
} from '../../games/swipe5/js/engine/difficulty.js';
import { createHaptics, PATTERNS } from '../../games/swipe5/js/engine/haptics.js';
import { createJudge } from '../../games/swipe5/js/engine/judge.js';
import { dateSeed, MODES } from '../../games/swipe5/js/engine/modes.js';
import { createProgress } from '../../games/swipe5/js/engine/progress.js';
import { createSeededRandom, shuffle } from '../../games/swipe5/js/engine/random.js';
import {
  createRegistry,
  normalizeGame,
  validateGame
} from '../../games/swipe5/js/engine/registry.js';
import { overMessage, shareText } from '../../games/swipe5/js/engine/result.js';
import { createSound, SOUNDS } from '../../games/swipe5/js/engine/sound.js';
import {
  MAX_SPEED,
  scaledScheduler,
  SPEED,
  speedOf,
  stepsOf
} from '../../games/swipe5/js/engine/speed.js';
import { createStore, DEFAULT_SETTINGS } from '../../games/swipe5/js/engine/storage.js';
import { createCountdown } from '../../games/swipe5/js/engine/timer.js';
import { inGamut, oklchToHex, sameHue } from '../../games/swipe5/js/lib/color.js';
import { colorDistance } from './helpers/color-vision.mjs';
import { createFakeScheduler } from './helpers/fake-scheduler.mjs';

const okGame = (extra = {}) => ({ id: 'ok', word: '해!', type: 'tap', start() {}, ...extra });

describe('판정(judge)', () => {
  test('처음 결과 하나만 인정한다', async () => {
    const judge = createJudge();
    assert.equal(judge.win('딱'), true);
    assert.equal(judge.lose('늦음'), false);
    assert.deepEqual(await judge.promise, { result: 'win', detail: '딱', reason: 'win' });
  });

  test('시간 초과는 timeoutResult를 따른다(버티기 게임은 성공)', () => {
    const lose = createJudge();
    lose.timeout();
    assert.equal(lose.verdict.result, 'lose');
    assert.equal(lose.verdict.reason, 'timeout');
    const survive = createJudge({ timeoutResult: 'win' });
    survive.timeout();
    assert.deepEqual(survive.verdict, { result: 'win', detail: '버텼다!', reason: 'timeout' });
    assert.throws(() => createJudge({ timeoutResult: 'draw' }));
  });
});

describe('타이머', () => {
  test('남은 시간·비율·만료', () => {
    let now = 0;
    const countdown = createCountdown(1000, () => now);
    countdown.start();
    now = 250;
    assert.equal(countdown.remaining(), 750);
    assert.equal(countdown.ratio(), 0.75);
    now = 1200;
    assert.equal(countdown.expired(), true);
    assert.equal(countdown.remaining(), 0);
  });
});

describe('미니게임 등록', () => {
  test('형식이 맞으면 기본값을 채운다', () => {
    const game = normalizeGame(okGame());
    assert.equal(game.timeoutResult, 'lose');
    assert.deepEqual(game.time, { base: 3000, min: 2000 });
    assert.equal(game.speedCap, MAX_SPEED, '최고 배속을 정하지 않으면 엔진 최대 배속');
    assert.equal(normalizeGame(okGame({ speedCap: 1.4 })).speedCap, 1.4);
    assert.equal(Object.isFrozen(game), true);
  });

  test('틀린 형식은 이유와 함께 거절한다', () => {
    const cases = [
      [{ id: 'Bad Id' }, 'id'],
      [{ word: '' }, 'word'],
      [{ word: '일곱글자입니다' }, '6자'],
      [{ hint: '스물다섯 글자가 넘는 아주 길고 긴 힌트 문장입니다' }, '24자'],
      [{ type: 'shake' }, 'type'],
      [{ start: null }, 'start'],
      [{ time: { base: 6000, min: 2000 } }, 'time'],
      [{ time: { base: 2000, min: 700 } }, 'time'],
      [{ time: { base: 2000, min: 2500 } }, 'time'],
      [{ timeoutResult: 'draw' }, 'timeoutResult'],
      [{ styles: 3 }, 'styles'],
      [{ speedCap: 0.9 }, 'speedCap'],
      [{ speedCap: 3 }, 'speedCap'],
      [{ speedCap: '1.2' }, 'speedCap']
    ];
    for (const [extra, word] of cases) {
      const errors = validateGame(okGame(extra));
      assert.ok(
        errors.some((e) => e.includes(word)),
        `${JSON.stringify(extra)} → ${errors}`
      );
    }
  });

  test('같은 id는 두 번 등록할 수 없다', () => {
    const registry = createRegistry([okGame()]);
    assert.throws(() => registry.register(okGame()), /두 번/);
    assert.deepEqual(registry.ids(), ['ok']);
    assert.equal(registry.has('ok'), true);
  });
});

describe('난이도', () => {
  test('단계가 오르면 제한 시간이 base에서 min으로 줄고 5초를 넘지 않는다', () => {
    const game = normalizeGame(okGame({ time: { base: 3000, min: 2000 } }));
    assert.equal(gameDuration(game, 1), 3000);
    assert.equal(gameDuration(game, MAX_LEVEL), 2000);
    assert.ok(gameDuration(game, 3) < 3000 && gameDuration(game, 3) > 2000);
    assert.equal(levelRatio(1), 0);
    assert.equal(levelRatio(MAX_LEVEL + 5), 1);
  });

  test('지시 단어는 1초 안에 보여 주고 단계가 오르면 더 짧다', () => {
    assert.ok(TIMES.slide + cueDuration(1) <= 1000);
    assert.ok(cueDuration(MAX_LEVEL) < cueDuration(1));
  });
});

describe('진행(목숨·점수·단계)', () => {
  const ids = ['a', 'b', 'c', 'd', 'e'];

  test('성공 +1점, 실패 목숨 -1, 목숨 3개를 잃으면 끝', () => {
    const progress = createProgress(ids, { random: createSeededRandom(1) });
    progress.nextGameId();
    progress.record('win');
    for (let i = 0; i < 2; i += 1) {
      progress.nextGameId();
      assert.equal(progress.record('lose').gameOver, false);
    }
    progress.nextGameId();
    assert.equal(progress.record('lose').gameOver, true);
    assert.equal(progress.isOver(), true);
    assert.deepEqual(
      { score: progress.snapshot().score, lives: progress.snapshot().lives },
      { score: 1, lives: 0 }
    );
    assert.throws(() => progress.nextGameId());
  });

  test('levelEvery판마다 단계가 오르고 최고 단계에서 멈춘다', () => {
    const progress = createProgress(ids, {
      random: createSeededRandom(2),
      levelEvery: 2,
      lives: 99
    });
    const levelUps = [];
    for (let i = 0; i < 20; i += 1) {
      progress.nextGameId();
      if (progress.record('win').levelUp) levelUps.push(progress.snapshot().round);
    }
    assert.deepEqual(levelUps, [2, 4, 6, 8, 10]);
    assert.equal(progress.snapshot().level, MAX_LEVEL);
  });

  test('한 바퀴 안에 모든 게임이 한 번씩, 같은 게임이 연달아 나오지 않는다', () => {
    const progress = createProgress(ids, { random: createSeededRandom(3), lives: 99 });
    const order = [];
    for (let i = 0; i < ids.length * 6; i += 1) {
      order.push(progress.nextGameId());
      progress.record('win');
    }
    for (let i = 0; i < order.length; i += ids.length)
      assert.deepEqual([...order.slice(i, i + ids.length)].sort(), ids);
    for (let i = 1; i < order.length; i += 1) assert.notEqual(order[i], order[i - 1]);
  });

  test('같은 씨앗이면 같은 순서(오늘의 도전 대비)', () => {
    const run = (seed) => {
      const progress = createProgress(ids, { random: createSeededRandom(seed), lives: 99 });
      return Array.from({ length: 10 }, () => {
        const id = progress.nextGameId();
        progress.record('win');
        return id;
      });
    };
    assert.deepEqual(run(42), run(42));
    assert.notDeepEqual(run(42), run(43));
  });

  test('기록(history)에 게임·결과·문구·단계가 남는다', () => {
    const progress = createProgress(['a'], { random: createSeededRandom(1) });
    progress.nextGameId();
    progress.record('lose', '늦었어요');
    assert.deepEqual(progress.history(), [
      { id: 'a', result: 'lose', detail: '늦었어요', level: 1 }
    ]);
  });
});

describe('진행: 배속(최고 단계 뒤에도 계속 빨라지기)', () => {
  const ids = ['a', 'b', 'c', 'd', 'e'];

  test('최고 단계에 닿은 뒤 speedEvery판마다 0.1배씩, 화면 속도 숫자는 단계 + 배속 칸 수', () => {
    const progress = createProgress(ids, {
      random: createSeededRandom(1),
      levelEvery: 2,
      speedEvery: 3,
      lives: 99
    });
    assert.deepEqual(
      (({ speed, speedSteps, display, top }) => ({ speed, speedSteps, display, top }))(
        progress.snapshot()
      ),
      { speed: 1, speedSteps: 0, display: 1, top: false }
    );
    const ups = [];
    for (let i = 0; i < 20; i += 1) {
      progress.nextGameId();
      const { speedUp, levelUp } = progress.record('win');
      assert.ok(!(speedUp && levelUp), '단계와 배속이 한 번에 같이 오르지 않음');
      if (speedUp) ups.push([progress.snapshot().round, progress.snapshot().speed]);
    }
    // 2·4·6·8·10판 뒤 단계가 올라 10판 뒤 6단계 → 그 뒤 3판마다
    assert.deepEqual(ups, [
      [13, 1.1],
      [16, 1.2],
      [19, 1.3]
    ]);
    const s = progress.snapshot();
    assert.equal(s.level, MAX_LEVEL);
    assert.equal(s.speedSteps, 3);
    assert.equal(s.display, MAX_LEVEL + 3);
    assert.equal(s.top, false);
  });

  test('빨라질 때 그 배속을 감당 못 하는 게임은 졸업(빠짐), 남은 게임이 minPool보다 적어지면 그 배속에서 멈춤', () => {
    const progress = createProgress(ids, {
      random: createSeededRandom(4),
      startLevel: MAX_LEVEL,
      speedEvery: 1,
      minPool: 3,
      speedCaps: { a: 1.1, b: 1.2, c: 1.5, d: 2.5, e: 2.5 },
      lives: 999
    });
    const events = [];
    const played = new Map(); // 배속 → 나온 게임들
    for (let i = 0; i < 80; i += 1) {
      const id = progress.nextGameId();
      const { speed } = progress.snapshot();
      if (!played.has(speed)) played.set(speed, new Set());
      played.get(speed).add(id);
      const r = progress.record('win');
      if (r.speedUp || r.graduated.length > 0 || r.top)
        events.push([progress.snapshot().speed, r.graduated, r.top]);
    }
    assert.deepEqual(events, [
      [1.1, [], false],
      [1.2, ['a'], false],
      [1.3, ['b'], false],
      [1.4, [], false],
      [1.5, [], true] // 1.6배가 되면 c가 빠져 2개만 남으므로 1.5배에서 멈춤
    ]);
    assert.equal(progress.snapshot().top, true);
    assert.equal(progress.snapshot().pool, 3);
    for (const [speed, seen] of played) {
      if (speed >= 1.2) assert.ok(!seen.has('a'), `${speed}배에 a`);
      if (speed >= 1.3) assert.ok(!seen.has('b'), `${speed}배에 b`);
    }
    assert.deepEqual([...played.get(1.5)].sort(), ['c', 'd', 'e']);
  });

  test('게임 하나(개별 게임)는 자기 최고 배속까지 빨라지고 거기 머문다', () => {
    const progress = createProgress(['a'], {
      random: createSeededRandom(1),
      startLevel: MAX_LEVEL,
      speedEvery: 1,
      speedCaps: { a: 1.2 },
      lives: 99
    });
    const speeds = [];
    for (let i = 0; i < 6; i += 1) {
      assert.equal(progress.nextGameId(), 'a');
      speeds.push(progress.snapshot().speed);
      progress.record('win');
    }
    assert.deepEqual(speeds, [1, 1.1, 1.2, 1.2, 1.2, 1.2]);
    assert.equal(progress.snapshot().top, true);
  });

  test('최고 배속이 1배인 게임은 최고 단계에 닿는 순간 최고 속도', () => {
    const progress = createProgress(['a'], {
      random: createSeededRandom(1),
      levelEvery: 1,
      speedCaps: { a: 1 },
      lives: 99
    });
    let topAt = null;
    for (let i = 0; i < 9; i += 1) {
      progress.nextGameId();
      if (progress.record('win').top) topAt = progress.snapshot().round;
    }
    assert.equal(topAt, MAX_LEVEL - 1);
    assert.equal(progress.snapshot().speed, 1);
  });

  test('확인용 시작 배속(?speed=)은 최고 단계에서 그 배속으로 시작(최고 배속과 상관없이)', () => {
    const progress = createProgress(['a'], { startSpeedSteps: 3, speedCaps: { a: 1.1 } });
    assert.equal(progress.snapshot().level, MAX_LEVEL);
    assert.equal(progress.snapshot().speed, 1.3);
    assert.equal(progress.snapshot().display, MAX_LEVEL + 3);
  });
});

describe('배속', () => {
  test('한 칸에 0.1배, 최대 2.5배', () => {
    assert.equal(SPEED.step, 0.1);
    assert.equal(speedOf(0), 1);
    assert.equal(speedOf(3), 1.3);
    assert.equal(stepsOf(1.3), 3);
    assert.equal(stepsOf(0.5), 0);
    assert.equal(MAX_SPEED, 2.5);
    assert.equal(stepsOf(9), SPEED.maxSteps);
  });

  test('배속 시계: 게임 시간이 speed배로 흐르고, 타이머는 그만큼 빨리 울린다', () => {
    const base = createFakeScheduler();
    base.advance(96);
    assert.equal(scaledScheduler(base, 1), base, '1배는 그대로');
    const clock = scaledScheduler(base, 1.5);
    const start = clock.now();
    const fired = [];
    clock.setTimeout(() => fired.push(['after', base.now()]), 300);
    const every = clock.setInterval(() => fired.push(['every', base.now()]), 240);
    base.advance(320);
    clock.clearInterval(every);
    assert.equal(clock.now() - start, 480, '실제 320ms = 게임 시간 480ms');
    // 가짜 시계는 16ms씩 움직이므로 200ms 뒤(296) 타이머는 그다음 칸(304)에 울립니다.
    assert.deepEqual(fired, [
      ['every', 96 + 160],
      ['after', 96 + 208],
      ['every', 96 + 320]
    ]);
  });
});

describe('모드', () => {
  test('도전은 목숨 3개, 개별 게임(예전 이름 연습)은 세 판마다 어려워진다', () => {
    assert.equal(MODES.endless.lives, 3);
    assert.equal(MODES.endless.label, '도전');
    assert.equal(MODES.practice.label, '개별 게임');
    assert.equal(MODES.practice.lives, 3);
    assert.equal(MODES.practice.levelEvery, 3);
  });

  test('도전: 5판마다 단계, 6단계 뒤 5판마다 0.1배, 남은 게임이 8개면 더 빨라지지 않음', () => {
    assert.equal(MODES.endless.levelEvery, 5);
    assert.equal(MODES.endless.speedEvery, 5);
    assert.equal(MODES.endless.minPool, 8);
  });

  test('개별 게임: 6단계 뒤 3판마다 0.1배, 그 게임의 최고 배속에서 머묾', () => {
    assert.equal(MODES.practice.speedEvery, 3);
    assert.equal(MODES.practice.minPool, 1);
  });

  test('날짜 씨앗', () => {
    assert.equal(dateSeed(new Date(2026, 11, 6)), 20261206);
  });
});

describe('기기 저장', () => {
  function memoryStorage() {
    const map = new Map();
    return {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => map.set(k, String(v)),
      map
    };
  }

  test('최고 기록은 더 높을 때만 저장한다', () => {
    const storage = memoryStorage();
    const store = createStore(storage);
    assert.equal(store.getBest(), 0);
    assert.equal(store.saveBest(5), true);
    assert.equal(store.saveBest(3), false);
    assert.equal(store.getBest(), 5);
    assert.equal(storage.map.get('swipe5:best'), '5');
    assert.equal(createStore(storage).getBest(), 5, '다시 열어도 남아 있음');
  });

  test('개별 게임 기록은 게임마다 따로, 예전 연습 기록 자리를 그대로 쓴다', () => {
    const storage = memoryStorage();
    storage.setItem('swipe5:practice:pump', '7'); // 이름을 바꾸기 전에 저장된 기록
    const store = createStore(storage);
    assert.equal(store.getPracticeBest('pump'), 7, '예전 기록이 남아 있음');
    store.savePracticeBest('cut', 4);
    assert.equal(store.getPracticeBest('cut'), 4);
    assert.equal(storage.map.get('swipe5:practice:cut'), '4');
    assert.equal(store.getPracticeBest('pour'), 0);
  });

  test('설정 저장과 기본값, 깨진 값', () => {
    const storage = memoryStorage();
    const store = createStore(storage);
    assert.deepEqual(store.getSettings(), DEFAULT_SETTINGS);
    assert.deepEqual(store.saveSettings({ sound: false }), { sound: false, vibrate: true });
    storage.setItem('swipe5:settings', '{broken');
    assert.deepEqual(store.getSettings(), DEFAULT_SETTINGS);
  });

  test('저장이 막힌 브라우저에서도 이번 방문 동안은 기억한다', () => {
    const broken = {
      getItem() {
        throw new Error('blocked');
      },
      setItem() {
        throw new Error('blocked');
      }
    };
    const store = createStore(broken);
    store.saveBest(7);
    assert.equal(store.getBest(), 7);
    const none = createStore(null);
    none.saveBest(2);
    assert.equal(none.getBest(), 2);
  });
});

describe('진동', () => {
  test('지원하면 패턴대로, 끄면 울리지 않는다', () => {
    const calls = [];
    const haptics = createHaptics({ navigatorRef: { vibrate: (p) => calls.push(p) } });
    assert.equal(haptics.supported, true);
    haptics.vibrate('lose');
    haptics.enabled = false;
    haptics.vibrate('win');
    assert.deepEqual(calls, [PATTERNS.lose]);
  });

  test('지원하지 않는 기기(아이폰 사파리 등)에서도 오류가 없다', () => {
    const haptics = createHaptics({ navigatorRef: {} });
    assert.equal(haptics.supported, false);
    assert.doesNotThrow(() => haptics.vibrate('win'));
  });
});

describe('효과음', () => {
  function fakeAudio() {
    const started = [];
    const instances = [];
    class FakeAudioContext {
      constructor() {
        instances.push(this);
        this.state = 'suspended';
        this.currentTime = 0;
        this.destination = {};
      }
      resume() {
        this.state = 'running';
        return Promise.resolve();
      }
      createOscillator() {
        const param = () => ({
          setValueAtTime() {},
          linearRampToValueAtTime() {},
          exponentialRampToValueAtTime() {}
        });
        return {
          frequency: param(),
          connect() {},
          start: () => started.push('osc'),
          stop() {},
          set type(v) {
            this._type = v;
          }
        };
      }
      createGain() {
        return {
          gain: {
            setValueAtTime() {},
            linearRampToValueAtTime() {},
            exponentialRampToValueAtTime() {}
          },
          connect() {}
        };
      }
    }
    return { FakeAudioContext, started, instances };
  }

  test('첫 탭(unlock) 전에는 소리를 내지 않고, 뒤에는 음표 수만큼 낸다', () => {
    const { FakeAudioContext, started } = fakeAudio();
    const sound = createSound({ AudioContextClass: FakeAudioContext });
    sound.play('win');
    assert.equal(started.length, 0);
    assert.equal(sound.unlock(), true);
    sound.play('win');
    assert.equal(started.length, SOUNDS.win.length);
    sound.enabled = false;
    sound.play('lose');
    assert.equal(started.length, SOUNDS.win.length);
  });

  test('빨라지면 소리도 높아진다(pitch), 빨라진다 소리가 있다', () => {
    const freqs = [];
    class PitchAudio {
      constructor() {
        this.state = 'running';
        this.currentTime = 0;
        this.destination = {};
      }
      resume() {
        return Promise.resolve();
      }
      createOscillator() {
        const param = { setValueAtTime: (v) => freqs.push(v), exponentialRampToValueAtTime() {} };
        return { frequency: param, connect() {}, start() {}, stop() {} };
      }
      createGain() {
        return {
          gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
          connect() {}
        };
      }
    }
    const sound = createSound({ AudioContextClass: PitchAudio });
    sound.unlock();
    assert.equal(sound.pitch, 1);
    sound.play('tap');
    sound.pitch = 1.5;
    sound.play('tap');
    assert.deepEqual(freqs, [SOUNDS.tap[0].freq, SOUNDS.tap[0].freq * 1.5]);
    sound.pitch = 0;
    assert.equal(sound.pitch, 1, '잘못된 값은 1배');
    assert.ok(SOUNDS.speedup.length >= 2);
  });

  test('앱을 나갔다 와서 소리가 끊겨도(아이폰 interrupted·다른 브라우저 suspended) 다시 켜진다', () => {
    const { FakeAudioContext, instances } = fakeAudio();
    const sound = createSound({ AudioContextClass: FakeAudioContext });
    sound.unlock();
    for (const state of ['interrupted', 'suspended']) {
      instances[0].state = state;
      assert.equal(sound.unlock(), true);
      assert.equal(instances[0].state, 'running', state);
    }
    instances[0].state = 'closed'; // 닫혀 버렸으면 새로 만든다
    sound.unlock();
    assert.equal(instances.length, 2);
    assert.equal(instances[1].state, 'running');
  });

  test('Web Audio가 없는 브라우저에서도 오류가 없다', () => {
    const sound = createSound({ AudioContextClass: undefined });
    assert.equal(sound.unlock(), false);
    assert.doesNotThrow(() => sound.play('win'));
    assert.doesNotThrow(() => sound.play('없는소리'));
  });
});

describe('게임오버 문구·결과 카드', () => {
  test('최고 기록까지 N점', () => {
    assert.equal(overMessage(3, 10), '최고 기록까지 7점');
    assert.equal(overMessage(10, 10), '최고 기록과 같아요!');
    assert.equal(overMessage(12, 10), '새 기록! (이전 10점)');
    assert.equal(overMessage(4, 0), '첫 기록!');
    assert.equal(overMessage(0, 0), '1점부터 시작해 봐요!');
  });

  test('결과 카드 글(나중에 공유 버튼에서 씀)', () => {
    const text = shareText({
      score: 2,
      level: 1,
      history: [
        { id: 'cut', result: 'win' },
        { id: 'pour', result: 'lose' },
        { id: 'stop', result: 'win' }
      ],
      url: 'https://example.com/game/'
    });
    assert.match(text, /넘기는 5초 게임 2점/);
    assert.match(text, /🟩🟥🟩/);
    assert.match(text, /https:\/\/example\.com\/game\//);
  });
});

describe('색 계산(OKLCH)', () => {
  test('알려진 색으로 바뀌고, sameHue는 화면에 표시되는 같은 색상의 밝기 차이만 만든다', () => {
    assert.equal(oklchToHex(0.627955, 0.257683, 29.2339), '#ff0000');
    assert.equal(oklchToHex(1, 0, 0), '#ffffff');
    assert.equal(oklchToHex(0, 0, 0), '#000000');
    assert.equal(inGamut(0.9, 0.3, 260), false, '아주 밝은 진한 파랑은 화면 밖');
    for (let hue = 0; hue < 360; hue += 15) {
      const [a, b] = sameHue([0.62, 0.69], hue, 0.11);
      const d = colorDistance(a, b);
      assert.ok(Math.abs(d - 0.07) < 0.01, `색상 ${hue}: ${a}/${b} 거리 ${d.toFixed(3)}`);
    }
  });
});

describe('난수', () => {
  test('씨앗이 같으면 같은 수, 섞기는 원본을 바꾸지 않는다', () => {
    const a = createSeededRandom(9);
    const b = createSeededRandom(9);
    assert.deepEqual([a(), a(), a()], [b(), b(), b()]);
    const list = [1, 2, 3, 4];
    const mixed = shuffle(createSeededRandom(1), list);
    assert.deepEqual(list, [1, 2, 3, 4]);
    assert.deepEqual([...mixed].sort(), list);
  });
});
