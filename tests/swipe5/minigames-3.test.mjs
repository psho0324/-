// 미니게임 3차(색깔·따라 해·터뜨려·막아): 성공과 실패 판정

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import block from '../../games/swipe5/js/games/block.js';
import color, { COLORS } from '../../games/swipe5/js/games/color.js';
import memory from '../../games/swipe5/js/games/memory.js';
import pop from '../../games/swipe5/js/games/pop.js';
import { colorDistance, contrastRatio, VISIONS } from './helpers/color-vision.mjs';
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

  test('색약인 사람 눈으로 봐도 다섯 색이 모두 한눈에 구분된다', () => {
    // 일반·적색약·녹색약·청색약 눈으로 본 모든 두 색의 거리가 0.12 이상(0.02가 겨우 알아챌 차이)
    for (const vision of VISIONS) {
      for (let i = 0; i < COLORS.length; i += 1) {
        for (let j = i + 1; j < COLORS.length; j += 1) {
          const [a, b] = [COLORS[i], COLORS[j]];
          const d = colorDistance(a.hex, b.hex, vision);
          assert.ok(d >= 0.12, `${vision}: ${a.name}-${b.name} 거리 ${d.toFixed(3)}`);
        }
      }
    }
  });

  test('버튼 글씨는 바탕색에 맞춰 흰 글씨·검은 글씨로 잘 읽힌다(명암비 4.5 이상)', () => {
    for (const c of COLORS) {
      assert.ok(contrastRatio(c.text, c.hex) >= 4.5, `${c.name} ${c.text} on ${c.hex}`);
    }
    const h = setupGame(color, { level: 3, seed: 2 });
    for (const button of all(h, '[data-color]')) {
      const c = COLORS.find((x) => x.name === button.dataset.color);
      assert.equal(button.style.color, c.text, c.name);
    }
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
  const X = { left: 40, right: 320 };

  /** 아직 안 온 공 중 가장 먼저 올 공 쪽을 손가락으로 누르고 있다가, 필요하면 반대쪽으로 밀기 */
  function defend(h) {
    let side = null;
    for (let t = 0; t < h.duration + 200 && !h.judge.done; t += 16) {
      const next = h.state().balls.find((b) => b.state === 'flying');
      if (next && next.side !== side) {
        if (side === null) h.down(X[next.side], 300);
        else h.move(X[next.side], 300);
        side = next.side;
      }
      h.advance(16);
    }
  }

  test('공이 오는 쪽을 누르고 있으면 막고, 손가락을 밀어 반대쪽도 막아 다 막으면 성공', () => {
    for (const level of [1, 3, 6]) {
      for (const seed of [1, 2, 3, 4, 5]) {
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

  test('일찍 눌러 둬도 떼기 전까지 방패는 계속 켜져 있다', () => {
    const h = setupGame(block, { level: 1, seed: 1 });
    h.go();
    const first = h.state().balls[0];
    h.down(X[first.side], 300);
    h.until(() => h.state().balls[0].state !== 'flying');
    assert.equal(h.state().balls[0].state, 'blocked');
    assert.equal(h.state().shield, first.side);
    h.up(X[first.side], 300);
    assert.equal(h.state().shield, null, '떼면 방패가 내려감');
  });

  test('공 수는 1단계 2개 → 최고 단계 4개, 양쪽에서 오고, 옮길 시간이 있다', () => {
    for (let seed = 1; seed <= 20; seed += 1) {
      for (const [level, count] of [
        [1, 2],
        [6, 4]
      ]) {
        const h = setupGame(block, { level, seed });
        const { balls } = h.state();
        assert.equal(balls.length, count);
        assert.ok(new Set(balls.map((b) => b.side)).size === 2, `L${level} seed${seed}: 양쪽`);
        for (let i = 1; i < balls.length; i += 1)
          assert.ok(balls[i].arriveAt - balls[i - 1].arriveAt >= 380);
        assert.ok(balls.at(-1).arriveAt < h.duration - 100);
      }
    }
  });

  test('누르지 않거나, 반대쪽을 누르고 있거나, 다음 공 전에 떼면 실패', () => {
    const idle = setupGame(block, { level: 1, seed: 1 });
    idle.go();
    idle.advance(idle.duration);
    assert.deepEqual(idle.judge.verdict, {
      result: 'lose',
      detail: '막지 못했어요',
      reason: 'lose'
    });

    const wrong = setupGame(block, { level: 1, seed: 1 });
    wrong.go();
    const ball = wrong.state().balls[0];
    wrong.down(X[ball.side === 'left' ? 'right' : 'left'], 300);
    wrong.advance(wrong.duration);
    assert.equal(wrong.judge.verdict?.detail, '막지 못했어요');

    const early = setupGame(block, { level: 1, seed: 1 });
    early.go();
    early.down(X[ball.side], 300);
    early.until(() => early.state().blocked === 1);
    early.up(X[ball.side], 300);
    early.advance(early.duration);
    assert.equal(early.judge.verdict?.detail, '막지 못했어요');
  });

  test('방향키(←·→)를 누르고 있는 동안 막는다', () => {
    const h = setupGame(block, { level: 1, seed: 2 });
    h.go();
    const key = { left: 'ArrowLeft', right: 'ArrowRight' };
    let held = null;
    for (let t = 0; t < h.duration && !h.judge.done; t += 16) {
      const next = h.state().balls.find((b) => b.state === 'flying');
      if (next && next.side !== held) {
        if (held) h.key(key[held], 'keyup');
        h.key(key[next.side]);
        held = next.side;
      }
      h.advance(16);
    }
    assert.equal(h.judge.verdict?.result, 'win');
  });
});
