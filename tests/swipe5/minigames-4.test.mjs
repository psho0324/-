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

  test('찌그러진 모양·덜 그린 원·너무 작은 원은 실패, 점 하나는 다시 그리기', () => {
    const squashed = setupGame(circle, { level: 1 });
    squashed.go();
    squashed.drag(ring(180, 300, 120, 1, 48, 0.5));
    assert.equal(squashed.judge.verdict.result, 'lose');
    assert.match(squashed.judge.verdict.detail, /^정확도 \d+%$/);

    const half = setupGame(circle, { level: 1 });
    half.go();
    half.drag(ring(180, 300, 110, 0.5));
    assert.equal(half.judge.verdict.detail, '한 바퀴 다 그려요');

    const tiny = setupGame(circle, { level: 1 });
    tiny.go();
    tiny.drag(ring(180, 300, 20));
    assert.equal(tiny.judge.verdict.detail, '더 크게 그려요');

    const dot = setupGame(circle, { level: 1 });
    dot.go();
    dot.drag([
      { x: 100, y: 100 },
      { x: 102, y: 101 }
    ]);
    assert.equal(dot.judge.done, false);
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

  test('모든 과일은 제한 시간 안에 떨어진다', () => {
    for (let seed = 1; seed <= 10; seed += 1)
      for (const level of [1, 6]) {
        const h = setupGame(catchGame, { level, seed });
        assert.ok(h.state().fruits.every((f) => f.landAt < h.duration - 100));
      }
  });
});
