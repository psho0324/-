// 미니게임 3차(색깔·따라 해·터뜨려·막아): 성공과 실패 판정

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import block from '../../games/swipe5/js/games/block.js';
import color, { COLORS } from '../../games/swipe5/js/games/color.js';
import memory from '../../games/swipe5/js/games/memory.js';
import pop from '../../games/swipe5/js/games/pop.js';
import { setupGame } from './helpers/harness.mjs';

const all = (h, selector) => h.root.querySelectorAll(selector);

describe('색깔!', () => {
  test('글자의 뜻이 아니라 글자 색 버튼을 탭하면 성공', () => {
    for (const level of [1, 3, 6]) {
      for (const seed of [1, 2, 3, 4]) {
        const h = setupGame(color, { level, seed });
        const { word, ink, options } = h.state();
        assert.notEqual(word, ink, '글자 뜻과 색은 항상 다름');
        assert.equal(options.length, 4);
        assert.ok(options.some((o) => o.name === ink) && options.some((o) => o.name === word));
        h.go();
        all(h, '[data-color]')
          .find((b) => b.dataset.color === ink)
          .dispatch('pointerdown');
        assert.deepEqual(h.judge.verdict, { result: 'win', detail: '정답!', reason: 'win' });
      }
    }
  });

  test('글자 뜻 색을 탭하면 실패(글자 색 알려 줌), 숫자키도 된다', () => {
    const h = setupGame(color, { level: 1, seed: 5 });
    h.go();
    const { word, ink } = h.state();
    all(h, '[data-color]')
      .find((b) => b.dataset.color === word)
      .dispatch('pointerdown');
    assert.deepEqual(h.judge.verdict, {
      result: 'lose',
      detail: `글자 색은 ${ink}`,
      reason: 'lose'
    });

    const k = setupGame(color, { level: 1, seed: 5 });
    k.go();
    k.key(String(k.state().options.findIndex((o) => o.name === k.state().ink) + 1));
    assert.equal(k.judge.verdict.result, 'win');
  });

  test('3단계부터 버튼에도 엉뚱한 색 이름이 적힌다', () => {
    const plain = setupGame(color, { level: 1 }).state().options;
    assert.ok(plain.every((o) => o.label === ''));
    for (let seed = 1; seed <= 10; seed += 1) {
      const tricky = setupGame(color, { level: 3, seed }).state().options;
      assert.ok(
        tricky.every((o) => o.label && o.label !== o.name && COLORS.some((c) => c.name === o.label))
      );
    }
  });
});

describe('따라 해!', () => {
  const cell = (h, i) => all(h, '[data-cell]')[i];

  test('반짝인 3칸을 같은 순서로 탭하면 성공', () => {
    for (const level of [1, 6]) {
      const h = setupGame(memory, { level, seed: 3 });
      h.go();
      const { sequence } = h.state();
      assert.equal(sequence.length, 3);
      assert.equal(new Set(sequence).size, 3);
      h.until(() => h.state().ready);
      for (const i of sequence) cell(h, i).dispatch('pointerdown');
      assert.equal(h.judge.verdict?.result, 'win', `L${level}`);
    }
  });

  test('순서가 틀리면 실패, 보여 주는 동안 누른 것은 무시', () => {
    const h = setupGame(memory, { level: 1, seed: 3 });
    h.go();
    const { sequence } = h.state();
    cell(h, sequence[1]).dispatch('pointerdown');
    assert.equal(h.judge.done, false);
    h.until(() => h.state().ready);
    cell(h, sequence[0]).dispatch('pointerdown');
    cell(h, sequence[2]).dispatch('pointerdown');
    assert.deepEqual(h.judge.verdict, { result: 'lose', detail: '순서가 달라요', reason: 'lose' });
  });

  test('단계가 오르면 보여 주는 속도만 빨라진다(길이는 3 그대로)', () => {
    const easy = setupGame(memory, { level: 1 }).state();
    const hard = setupGame(memory, { level: 6 }).state();
    assert.ok(hard.interval < easy.interval);
    assert.equal(hard.sequence.length, 3);
  });
});

describe('터뜨려!', () => {
  test('8개 이상, 전부 탭하면 성공', () => {
    for (const level of [1, 6]) {
      const h = setupGame(pop, { level, seed: 2 });
      h.go();
      const bubbles = all(h, '[data-bubble]');
      assert.ok(bubbles.length >= 8);
      for (const b of bubbles) b.dispatch('pointerdown');
      assert.deepEqual(h.judge.verdict, { result: 'win', detail: '뽁!', reason: 'win' });
    }
  });

  test('같은 것을 두 번 눌러도 한 번만, 다 못 하면 몇 개 했는지 표시', () => {
    const h = setupGame(pop, { level: 1, seed: 2 });
    h.go();
    const [first, second] = all(h, '[data-bubble]');
    first.dispatch('pointerdown');
    first.dispatch('pointerdown');
    second.dispatch('pointerdown');
    h.advance(h.duration + 20);
    assert.equal(h.judge.verdict.detail, `2 / ${h.state().total}`);
  });
});

describe('막아!', () => {
  /** 공이 도착하기 직전에 그쪽을 탭 */
  function defend(h, { early = 90 } = {}) {
    const blocked = new Set();
    for (let t = 0; t < h.duration + 200 && !h.judge.done; t += 16) {
      const { balls, now } = h.state();
      const next = balls.find(
        (b, i) => !blocked.has(i) && b.arriveAt - now <= early && b.arriveAt - now > 0
      );
      if (next) {
        blocked.add(balls.indexOf(next));
        h.tap(next.side === 'left' ? 40 : 320, 300);
      }
      h.advance(16);
    }
  }

  test('공이 오는 쪽을 제때 탭해 방패로 다 막으면 성공', () => {
    for (const level of [1, 3, 6]) {
      for (const seed of [1, 2, 3]) {
        const h = setupGame(block, { level, seed });
        h.go();
        defend(h);
        assert.equal(
          h.judge.verdict?.result,
          'win',
          `L${level} seed${seed}: ${h.judge.verdict?.detail}`
        );
      }
    }
  });

  test('공 수: 1단계 1개 → 최고 단계 3개, 도착 간격은 다시 막을 수 있을 만큼', () => {
    assert.equal(setupGame(block, { level: 1 }).state().balls.length, 1);
    for (let seed = 1; seed <= 10; seed += 1) {
      const h = setupGame(block, { level: 6, seed });
      const { balls } = h.state();
      assert.equal(balls.length, 3);
      for (let i = 1; i < balls.length; i += 1)
        assert.ok(balls[i].arriveAt - balls[i - 1].arriveAt >= 600);
      assert.ok(balls.at(-1).arriveAt < h.duration - 100);
    }
  });

  test('미리 눌러 두면(방패 0.3초) 소용없고, 반대쪽을 막으면 실패', () => {
    const early = setupGame(block, { level: 1, seed: 1 });
    early.go();
    const ball = early.state().balls[0];
    early.tap(ball.side === 'left' ? 40 : 320, 300);
    early.advance(early.duration);
    assert.deepEqual(early.judge.verdict, {
      result: 'lose',
      detail: '막지 못했어요',
      reason: 'lose'
    });

    const wrong = setupGame(block, { level: 1, seed: 1 });
    wrong.go();
    wrong.until(() => wrong.state().balls[0].arriveAt - wrong.state().now <= 80);
    wrong.key(ball.side === 'left' ? 'ArrowRight' : 'ArrowLeft');
    wrong.advance(300);
    assert.equal(wrong.judge.verdict?.detail, '막지 못했어요');
  });

  test('방향키로도 막는다', () => {
    const h = setupGame(block, { level: 1, seed: 1 });
    h.go();
    const ball = h.state().balls[0];
    h.until(() => h.state().balls[0].arriveAt - h.state().now <= 80);
    h.key(ball.side === 'left' ? 'ArrowLeft' : 'ArrowRight');
    h.advance(400);
    assert.equal(h.judge.verdict?.result, 'win');
  });
});
