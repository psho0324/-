// 모든 미니게임이 지켜야 할 약속: 형식, 범위가 정해진 CSS, 엔진 도구만 사용,
// 어느 단계에서든 오류 없이 시작·판정되고, 판정 뒤 남는 리스너·움직임이 없음

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';

import { MAX_LEVEL } from '../../games/swipe5/js/engine/difficulty.js';
import { createRegistry, GAME_TYPES, validateGame } from '../../games/swipe5/js/engine/registry.js';
import games from '../../games/swipe5/js/games/index.js';
import { setupGame } from './helpers/harness.mjs';

const gameFile = (id) => new URL(`../../games/swipe5/js/games/${id}.js`, import.meta.url);

/** CSS에서 규칙 선택자와 @keyframes 이름을 뽑습니다. */
function parseCss(css) {
  const keyframes = [];
  let rest = css.replace(/\/\*[\s\S]*?\*\//g, '');
  rest = rest.replace(/@keyframes\s+([\w-]+)\s*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, (_, name) => {
    keyframes.push(name);
    return '';
  });
  rest = rest.replace(/@media[^{]*\{((?:[^{}]*\{[^{}]*\})*)[^{}]*\}/g, '$1');
  const selectors = [...rest.matchAll(/([^{}]+)\{[^{}]*\}/g)].flatMap((m) =>
    m[1].split(',').map((s) => s.trim())
  );
  return { selectors, keyframes };
}

test('미니게임 21개가 등록되고 id·지시 단어가 겹치지 않는다', () => {
  const registry = createRegistry(games);
  assert.equal(games.length, 21);
  assert.equal(registry.ids().length, games.length);
  const perType = Object.fromEntries(Object.keys(GAME_TYPES).map((type) => [type, 0]));
  for (const game of games) perType[game.type] += 1;
  assert.deepEqual(perType, { tap: 8, press: 5, drag: 6, swipe: 2 });
  assert.equal(new Set(games.map((g) => g.word)).size, games.length);
});

describe('형식', () => {
  for (const game of games) {
    test(`${game.word} (${game.id})`, () => {
      assert.deepEqual(validateGame(game), []);
      assert.ok(Object.hasOwn(GAME_TYPES, game.type));
      assert.ok(game.word.endsWith('!'), '지시 단어는 느낌표로 끝남');
      assert.ok(game.hint.length > 0, '한 줄 힌트');
      assert.ok(game.time.base <= 5000, '최대 5초');
    });
  }
});

describe('CSS는 자기 게임 안에서만, 움직임 이름은 id로 시작', () => {
  for (const game of games.filter((g) => g.styles)) {
    test(game.id, () => {
      const { selectors, keyframes } = parseCss(game.styles);
      assert.ok(selectors.length > 0);
      for (const selector of selectors)
        assert.ok(selector.startsWith(`.game--${game.id}`), `범위 밖 선택자: ${selector}`);
      for (const name of keyframes) assert.ok(name.startsWith(`${game.id}-`), `@keyframes ${name}`);
    });
  }
});

describe('엔진 도구만 사용(직접 쓰면 판정 뒤 정리·가짜 시계·같은 씨앗 재현이 깨짐)', () => {
  const forbidden = [
    /\bdocument\b/,
    /\bwindow\b/,
    /\bsetTimeout\b/,
    /\bsetInterval\b/,
    /\brequestAnimationFrame\b/,
    /\bMath\.random\b/,
    /\blocalStorage\b/,
    /\baddEventListener\b/
  ];
  for (const game of games) {
    test(game.id, () => {
      const source = readFileSync(gameFile(game.id), 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, '');
      for (const pattern of forbidden) assert.doesNotMatch(source, pattern);
    });
  }
});

describe('모든 단계: 오류 없이 시작 → 시간이 다 되면 판정 → 정리', () => {
  for (const game of games) {
    test(game.id, () => {
      for (let level = 1; level <= MAX_LEVEL; level += 1) {
        for (const seed of [1, 2, 3]) {
          const h = setupGame(game, { level, seed });
          assert.ok(h.root.children.length > 0, '시작 전에 장면을 그림');
          h.go();
          h.advance(h.duration + 50);
          const verdict = h.judge.verdict;
          assert.ok(verdict, `${game.id} L${level}: 판정 없음`);
          if (game.timeoutResult !== 'win' && verdict.reason === 'timeout')
            assert.equal(verdict.result, 'lose');
          assert.deepEqual(h.errors, [], `${game.id} L${level} seed${seed}`);
          assert.deepEqual(h.stop(), { listeners: 0, frames: 0 }, `${game.id} 정리`);
          assert.ok(h.state(), 'expose로 상태를 보여 줌');
        }
      }
    });
  }
});
