// 미니게임 4차(쏴·뽑아·그려·받아): 성공과 실패 판정

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import catchGame from '../../games/swipe5/js/games/catch.js';
import circle from '../../games/swipe5/js/games/circle.js';
import dart from '../../games/swipe5/js/games/dart.js';
import pull from '../../games/swipe5/js/games/pull.js';
import { setupGame } from './helpers/harness.mjs';

describe('쏴!', () => {
  test('다트가 닿을 때 과녁이 가운데 오도록 쏘면 명중', () => {
    for (const level of [1, 6]) {
      for (const seed of [1, 2, 3]) {
        const h = setupGame(dart, { level, seed });
        h.go();
        h.until(() => Math.abs(h.state().arrivalX - h.state().centerX) < h.state().target.r * 0.4);
        h.tap();
        h.advance(h.state().flight + 50);
        assert.deepEqual(
          h.judge.verdict,
          { result: 'win', detail: '명중!', reason: 'win' },
          `L${level} seed${seed}`
        );
      }
    }
  });

  test('과녁이 멀리 있을 때 쏘면 빗나감, 한 발만', () => {
    const h = setupGame(dart, { level: 1, seed: 1 });
    h.go();
    h.until(() => Math.abs(h.state().arrivalX - h.state().centerX) > h.state().target.r * 2.5);
    h.key(' ');
    h.key(' ');
    h.advance(h.state().flight + 50);
    assert.deepEqual(h.judge.verdict, { result: 'lose', detail: '빗나갔어요', reason: 'lose' });
  });

  test('단계가 오르면 과녁이 작고 빨라진다', () => {
    const easy = setupGame(dart, { level: 1 }).state();
    const hard = setupGame(dart, { level: 6 }).state();
    assert.ok(hard.target.r < easy.target.r && hard.speed > easy.speed);
  });
});

describe('뽑아!', () => {
  function pullAt(h, inZone) {
    h.go();
    h.down();
    h.until(() => inZone(h.state()));
    h.up();
    return h.judge.verdict;
  }

  test('힘 게이지가 초록일 때 떼면 쑥!', () => {
    for (const level of [1, 6]) {
      for (const seed of [1, 2]) {
        const h = setupGame(pull, { level, seed });
        const v = pullAt(h, ({ power, zone }) => power > zone[0] + 0.02 && power < zone[1] - 0.02);
        assert.deepEqual(v, { result: 'win', detail: '쑥!', reason: 'win' });
      }
    }
  });

  test('약하면 꿈쩍도 안 해요, 세면 부러졌어요', () => {
    const weak = setupGame(pull, { level: 1, seed: 1 });
    weak.go();
    weak.key(' ');
    weak.advance(32);
    weak.key(' ', 'keyup');
    assert.equal(weak.judge.verdict.detail, '꿈쩍도 안 해요');

    const strong = setupGame(pull, { level: 1, seed: 1 });
    assert.equal(pullAt(strong, ({ power, zone }) => power > zone[1] + 0.03).detail, '부러졌어요');
  });

  test('초록 구간: 크기는 단계마다 그대로, 위치는 판마다 게이지 아래~위 어디든', () => {
    const sizeAt = {};
    for (const level of [1, 6]) {
      const zones = Array.from(
        { length: 40 },
        (_, i) => setupGame(pull, { level, seed: i + 1 }).state().zone
      );
      const sizes = zones.map(([a, b]) => b - a);
      for (const size of sizes)
        assert.ok(Math.abs(size - sizes[0]) < 1e-9, '같은 단계면 크기 같음');
      sizeAt[level] = sizes[0];
      const mids = zones.map(([a, b]) => (a + b) / 2);
      assert.ok(Math.min(...mids) < 0.4, `L${level} 아래쪽에도 나옴: ${Math.min(...mids)}`);
      assert.ok(Math.max(...mids) > 0.7, `L${level} 위쪽에도 나옴: ${Math.max(...mids)}`);
      assert.ok(new Set(mids.map((m) => m.toFixed(2))).size > 20, '매번 다른 위치');
      for (const [a, b] of zones) assert.ok(a >= 0.1 && b <= 0.97, '게이지 안');
    }
    assert.ok(sizeAt[1] > sizeAt[6], '단계가 오르면 초록이 좁아짐');
  });

  /** 누른 뒤 ms마다 게이지 값 */
  function powers(level, times) {
    const h = setupGame(pull, { level, seed: 1 });
    h.go();
    h.down();
    let at = 0;
    return times.map((t) => {
      h.advance(t - at);
      at = t;
      return h.state().power;
    });
  }

  test('게이지는 일정한 빠르기로 오르내린다(초록이 어디 있든 맞추기 어려움이 같게)', () => {
    for (const level of [1, 6]) {
      const [p1, p2, p3] = powers(level, [32, 96, 160]);
      const d1 = p2 - p1;
      const d2 = p3 - p2;
      assert.ok(d1 > 0 && d2 > 0, '오르는 중');
      assert.ok(Math.abs(d1 - d2) < 0.005, `L${level} 같은 시간에 같은 만큼: ${d1} vs ${d2}`);
    }
  });

  test('최고 단계에서도 게이지가 초록을 지나는 시간이 0.06초 이상', () => {
    const windowMs = (level) => {
      const [p1, p2] = powers(level, [32, 96]);
      const [z0, z1] = setupGame(pull, { level, seed: 1 }).state().zone;
      return (z1 - z0) / ((p2 - p1) / 64);
    };
    assert.ok(windowMs(6) >= 60, `6단계 ${windowMs(6).toFixed(0)}ms`);
    assert.ok(windowMs(1) >= 120, `1단계 ${windowMs(1).toFixed(0)}ms`);
    assert.ok(windowMs(6) < windowMs(1), '단계가 오르면 어려워짐');
  });

  test('누르고 있지 않으면 게이지가 움직이지 않고, 계속 누르고만 있으면 시간 초과', () => {
    const h = setupGame(pull, { level: 1, seed: 1 });
    h.go();
    h.advance(500);
    assert.equal(h.state().power, 0);
    h.down();
    h.advance(h.duration);
    assert.equal(h.judge.verdict.result, 'lose');
  });
});

describe('그려!', () => {
  const ring = (cx, cy, r, turns = 1, n = 48, squash = 1) =>
    Array.from({ length: n + 1 }, (_, i) => {
      const a = (i / n) * Math.PI * 2 * turns;
      return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r * squash };
    });

  test('한 번에 동그랗게 그리면 성공(정확도 표시)', () => {
    for (const level of [1, 6]) {
      const h = setupGame(circle, { level });
      h.go();
      h.drag(ring(180, 300, 110));
      assert.equal(h.judge.verdict?.result, 'win');
      assert.match(h.judge.verdict.detail, /^정확도 \d+%$/);
    }
  });

  /** 한 번 그려 보고, 시간이 다 될 때까지 기다린 판정 */
  const drawThenWait = (points) => {
    const h = setupGame(circle, { level: 1 });
    h.go();
    h.drag(points);
    assert.equal(h.judge.done, false, '시간 안이면 다시 그릴 수 있음');
    assert.equal(h.state().tries, 1);
    h.advance(h.duration);
    return h.judge.verdict;
  };

  test('찌그러진 모양·덜 그린 원·너무 작은 원은 다시 그리고, 시간이 다 되면 마지막 결과로 실패', () => {
    const squashed = drawThenWait(ring(180, 300, 120, 1, 48, 0.5));
    assert.equal(squashed.result, 'lose');
    assert.match(squashed.detail, /^정확도 \d+%$/);
    assert.equal(drawThenWait(ring(180, 300, 110, 0.5)).detail, '한 바퀴 다 그려요');
    assert.equal(drawThenWait(ring(180, 300, 20)).detail, '더 크게 그려요');

    const dot = setupGame(circle, { level: 1 });
    dot.go();
    dot.drag([
      { x: 100, y: 100 },
      { x: 102, y: 101 }
    ]);
    assert.equal(dot.state().tries, 0, '점 하나는 시도로 치지 않음');
    dot.advance(dot.duration);
    assert.equal(dot.judge.verdict.detail, '시간 초과');
  });

  test('실패하면 결과를 잠깐 보여 준 뒤 지우고, 다시 동그랗게 그리면 성공', () => {
    const h = setupGame(circle, { level: 1 });
    h.go();
    h.drag(ring(180, 300, 110, 0.5));
    assert.match(h.root.allText(), /한 바퀴 다 그려요/);
    h.drag(ring(180, 300, 110));
    assert.equal(h.state().tries, 1, '보여 주는 동안 그린 것은 무시');
    h.advance(600);
    assert.equal(h.state().retrying, false);
    h.drag(ring(180, 300, 110));
    assert.equal(h.judge.verdict?.result, 'win');
    assert.match(h.judge.verdict.detail, /^정확도 \d+%$/);
  });

  test('단계가 오르면 기준 정확도가 높아진다', () => {
    assert.ok(
      setupGame(circle, { level: 6 }).state().need > setupGame(circle, { level: 1 }).state().need
    );
  });
});

describe('받아!', () => {
  /** 다음에 떨어질 과일 아래로 바구니를 옮기며 받기 */
  function play(h, { lazy = false } = {}) {
    let finger = 180;
    h.down(finger, 400);
    for (let t = 0; t < h.duration + 200 && !h.judge.done; t += 16) {
      const { basket, fruits } = h.state();
      const next = fruits
        .filter((f) => f.state === 'falling')
        .sort((a, b) => a.landAt - b.landAt)[0];
      if (next && !lazy) {
        finger += (next.x - basket.x) / 1.1;
        h.move(finger, 400);
      }
      h.advance(16);
    }
  }

  test('과일을 하나도 놓치지 않고 다 받으면 성공', () => {
    for (const level of [1, 6]) {
      for (const seed of [1, 2, 3]) {
        const h = setupGame(catchGame, { level, seed });
        h.go();
        const { fruits } = h.state();
        assert.ok(fruits.length >= 3);
        play(h);
        assert.deepEqual(
          h.judge.verdict,
          { result: 'win', detail: '다 받았다!', reason: 'win' },
          `L${level} seed${seed}`
        );
      }
    }
  });

  test('하나라도 놓치면 실패', () => {
    const h = setupGame(catchGame, { level: 1, seed: 2 });
    h.go();
    play(h, { lazy: true });
    assert.deepEqual(h.judge.verdict, { result: 'lose', detail: '놓쳤어요', reason: 'lose' });
  });

  test('최고 단계는 과일이 0.7초 안에 떨어지고 바구니가 좁다(1단계는 그대로)', () => {
    const measure = (level) => {
      const h = setupGame(catchGame, { level, seed: 1 });
      h.go();
      let shownAt = null;
      for (let t = 0; shownAt === null && t < 2000; t += 4) {
        if (h.state().fruits[0].y > -20) shownAt = t;
        else h.advance(4);
      }
      return { fall: h.state().fruits[0].landAt - shownAt, width: h.state().basket.w };
    };
    const easy = measure(1);
    const hard = measure(6);
    assert.ok(easy.fall >= 1100 && easy.width >= 120, `1단계 ${easy.fall}ms ${easy.width}px`);
    assert.ok(hard.fall <= 700 && hard.fall >= 600, `6단계 ${hard.fall}ms`);
    assert.ok(hard.width <= 82, `6단계 바구니 ${hard.width}px`);
  });

  test('모든 과일은 제한 시간 안에 떨어진다', () => {
    for (let seed = 1; seed <= 10; seed += 1)
      for (const level of [1, 6]) {
        const h = setupGame(catchGame, { level, seed });
        assert.ok(h.state().fruits.every((f) => f.landAt < h.duration - 100));
      }
  });
});
