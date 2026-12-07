// 미니게임 2차(기다려·골라·맞혀·큰 거): 성공과 실패 판정

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import bigger, { makePair } from '../../games/swipe5/js/games/bigger.js';
import math, { makeQuestion } from '../../games/swipe5/js/games/math.js';
import pick from '../../games/swipe5/js/games/pick.js';
import wait from '../../games/swipe5/js/games/wait.js';
import { createSeededRandom } from '../../games/swipe5/js/engine/random.js';
import { colorDistance, contrastRatio, VISIONS } from './helpers/color-vision.mjs';
import { setupGame } from './helpers/harness.mjs';
import { cssRule, resolveColor, THEMES } from './helpers/theme.mjs';

const cell = (h, index) => h.root.querySelectorAll('[data-cell]')[index];
const option = (h, value) =>
  h.root.querySelectorAll('[data-option]').find((b) => b.dataset.option === String(value));

describe('기다려!', () => {
  test('초록으로 바뀐 뒤 바로 탭하면 성공, 반응 시간(ms) 표시', () => {
    for (const level of [1, 6]) {
      for (const seed of [1, 2, 3]) {
        const h = setupGame(wait, { level, seed });
        h.go();
        h.until(() => h.state().green);
        h.advance(160);
        h.tap();
        assert.equal(h.judge.verdict?.result, 'win', `L${level} seed${seed}`);
        assert.match(h.judge.verdict.detail, /^\d+ms$/);
      }
    }
  });

  test('최고 단계도 보통 사람 반응(약 0.43초)이면 성공하고, 0.5초면 늦었어요', () => {
    // 사람 반응 중앙값 약 0.27초 + 휴대폰 터치·화면 지연 약 0.1초 → 0.38초 한계는 너무 빡빡했음
    for (const seed of [1, 2, 3, 4, 5]) {
      const fast = setupGame(wait, { level: 6, seed });
      fast.go();
      fast.until(() => fast.state().green);
      fast.advance(430);
      fast.tap();
      assert.equal(fast.judge.verdict?.result, 'win', `0.43초 seed${seed}`);

      const slow = setupGame(wait, { level: 6, seed });
      slow.go();
      slow.until(() => slow.state().green);
      slow.advance(500);
      slow.tap();
      assert.equal(slow.judge.verdict?.detail, '늦었어요', `0.5초 seed${seed}`);
    }
  });

  test('색약인 사람 눈으로도 초록으로 바뀐 순간이 보이고 글씨가 잘 읽힌다(밝은·어두운 화면)', () => {
    const waiting = cssRule(wait.styles, '.game--wait .wait-light');
    const now = { ...waiting, ...cssRule(wait.styles, '.game--wait .wait-light.is-green') };
    for (const [scheme, theme] of Object.entries(THEMES)) {
      const before = resolveColor(waiting.background, theme);
      const after = resolveColor(now.background, theme);
      for (const vision of VISIONS) {
        const d = colorDistance(before, after, vision);
        assert.ok(d >= 0.12, `${scheme} ${vision}: 기다려→지금 거리 ${d.toFixed(3)}`);
      }
      for (const [label, rule] of [
        ['기다려', waiting],
        ['지금', now]
      ]) {
        const ink = resolveColor(rule.color, theme);
        const ratio = contrastRatio(ink, resolveColor(rule.background, theme));
        assert.ok(ratio >= 4.5, `${scheme} ${label} 글씨 명암비 ${ratio.toFixed(2)}`);
      }
    }
  });

  test('초록 전에 탭하면 너무 빨라요', () => {
    const h = setupGame(wait, { level: 1, seed: 1 });
    h.go();
    h.advance(100);
    assert.equal(h.state().green, false);
    h.key(' ');
    assert.deepEqual(h.judge.verdict, { result: 'lose', detail: '너무 빨라요', reason: 'lose' });
  });

  test('초록이 된 뒤 늦게 탭하거나 안 하면 늦었어요', () => {
    const h = setupGame(wait, { level: 1, seed: 2 });
    h.go();
    h.until(() => h.state().green);
    h.advance(h.state().limit + 40);
    assert.equal(h.judge.verdict?.detail, '늦었어요');
  });

  test('초록이 켜질 때는 제한 시간 안이고, 단계가 오르면 반응 허용 시간이 줄어든다', () => {
    for (let seed = 1; seed <= 20; seed += 1) {
      const h = setupGame(wait, { level: 6, seed });
      const { greenAt, limit } = h.state();
      assert.ok(greenAt >= 400 && greenAt + limit <= h.duration, `seed ${seed}`);
    }
    assert.ok(
      setupGame(wait, { level: 6 }).state().limit < setupGame(wait, { level: 1 }).state().limit
    );
  });
});

describe('골라!', () => {
  test('색이 다른 칸을 탭하면 성공, 다른 칸이면 실패', () => {
    const h = setupGame(pick, { level: 1, seed: 4 });
    h.go();
    const { odd, cells } = h.state();
    assert.equal(h.root.querySelectorAll('[data-cell]').length, cells);
    cell(h, odd).dispatch('pointerdown');
    assert.equal(h.judge.verdict.result, 'win');

    const miss = setupGame(pick, { level: 1, seed: 4 });
    miss.go();
    cell(miss, (miss.state().odd + 1) % miss.state().cells).dispatch('pointerdown');
    assert.deepEqual(miss.judge.verdict, {
      result: 'lose',
      detail: '여기 있었어요',
      reason: 'lose'
    });
    assert.ok(cell(miss, miss.state().odd).classList.contains('is-answer'));
  });

  test('어떤 색상이 나와도 단계마다 같은 만큼 달라 보이고, 최고 단계도 알아볼 만하다', () => {
    // 눈에 보이는 차이(OKLab 거리): 1단계 0.16 → 6단계 0.07. 0.02가 겨우 알아챌 차이
    for (let level = 1; level <= 6; level += 1) {
      const want = 0.16 + (0.07 - 0.16) * ((level - 1) / 5);
      for (let seed = 1; seed <= 60; seed += 1) {
        const h = setupGame(pick, { level, seed });
        const { odd, cells } = h.state();
        const color = (i) => resolveColor(cell(h, i).style.background, THEMES.light);
        const [base, other] = [color((odd + 1) % cells), color(odd)];
        const d = colorDistance(base, other);
        const where = `L${level} seed${seed} ${base}/${other}`;
        assert.ok(
          Math.abs(d - want) <= 0.012,
          `${where}: 거리 ${d.toFixed(3)}, 목표 ${want.toFixed(3)}`
        );
        for (const vision of VISIONS) {
          const seen = colorDistance(base, other, vision);
          assert.ok(seen >= want * 0.75, `${where} ${vision}: 거리 ${seen.toFixed(3)}`);
        }
      }
    }
  });

  test('단계가 오르면 칸 수가 늘고 색 차이가 줄어든다', () => {
    const easy = setupGame(pick, { level: 1 }).state();
    const hard = setupGame(pick, { level: 6 }).state();
    assert.ok(hard.cells > easy.cells);
    assert.ok(hard.diff < easy.diff);
  });
});

describe('맞혀!', () => {
  test('문제는 단계에 맞게, 보기 3개 중 정답 하나', () => {
    const random = createSeededRandom(5);
    for (let level = 1; level <= 6; level += 1) {
      for (let i = 0; i < 50; i += 1) {
        const q = makeQuestion(level, random);
        assert.equal(q.options.length, 3);
        assert.equal(new Set(q.options).size, 3);
        assert.ok(q.options.includes(q.answer));
        assert.equal(
          Function(`return ${q.text.replace('×', '*').replace('−', '-')}`)(),
          q.answer,
          q.text
        );
        assert.ok(q.options.every((n) => Number.isInteger(n) && n >= 0));
      }
    }
  });

  test('정답 보기를 탭하면 성공, 틀리면 정답을 알려 주며 실패', () => {
    const h = setupGame(math, { level: 3, seed: 2 });
    h.go();
    const { answer, options } = h.state();
    option(h, answer).dispatch('pointerdown');
    assert.deepEqual(h.judge.verdict, { result: 'win', detail: '정답!', reason: 'win' });

    const miss = setupGame(math, { level: 3, seed: 2 });
    miss.go();
    option(
      miss,
      options.find((n) => n !== answer)
    ).dispatch('pointerdown');
    assert.deepEqual(miss.judge.verdict, {
      result: 'lose',
      detail: `정답은 ${answer}`,
      reason: 'lose'
    });
  });

  test('PC: 숫자키 1·2·3으로 보기 고르기', () => {
    const h = setupGame(math, { level: 1, seed: 3 });
    h.go();
    const { answer, options } = h.state();
    h.key(String(options.indexOf(answer) + 1));
    assert.equal(h.judge.verdict.result, 'win');
  });
});

describe('큰 거!', () => {
  test('단계별 문제: 정수 → 비슷한 세 자리 → 소수 → 음수', () => {
    const random = createSeededRandom(8);
    const kinds = [1, 2, 3, 4].map((level) => makePair(level, random));
    assert.ok(kinds.every((p) => p.a.value !== p.b.value));
    assert.match(kinds[1].a.text, /^\d{3}$/);
    assert.match(kinds[2].a.text + kinds[2].b.text, /\./);
    assert.ok(kinds[3].a.value < 0 && kinds[3].b.value < 0);
    for (let level = 1; level <= 6; level += 1)
      for (let i = 0; i < 100; i += 1) {
        const p = makePair(level, random);
        assert.notEqual(p.a.value, p.b.value);
        assert.equal(Number(p.a.text), p.a.value);
      }
  });

  test('큰 쪽을 탭하면 성공, 작은 쪽이면 실패, 방향키도 된다', () => {
    const h = setupGame(bigger, { level: 3, seed: 1 });
    h.go();
    const { answer, left, right } = h.state();
    const x = answer === 'left' ? 60 : 300;
    h.tap(x, 300);
    assert.equal(h.judge.verdict.result, 'win');

    const miss = setupGame(bigger, { level: 3, seed: 1 });
    miss.go();
    miss.key(answer === 'left' ? 'ArrowRight' : 'ArrowLeft');
    const big = answer === 'left' ? left : right;
    assert.deepEqual(miss.judge.verdict, {
      result: 'lose',
      detail: `큰 쪽은 ${big}`,
      reason: 'lose'
    });
  });
});
