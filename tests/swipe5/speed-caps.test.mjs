// 게임별 최고 배속(speedCap)과 졸업 검사
// 최고 배속은 사람 흉내 봇(helpers/human.mjs: 반응 0.26초, 손가락 속도·탭 간격·타이밍 오차)으로
// 6단계에서 배속을 0.1씩 올려 가며 2000판씩 재고, 성공률이 보통 속도(1배)의 85% 아래로 처음 떨어지기
// 직전 배속으로 정했습니다(README 표). 봇 자체가 1배에서도 못 깨는 판이 있는 게임(멈춰!·그려! 등)이
// 있어서, "얼마나 잘하나"가 아니라 "빨라져서 얼마나 더 못하게 되나"로 봅니다.

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { MODES } from '../../games/swipe5/js/engine/modes.js';
import { createProgress } from '../../games/swipe5/js/engine/progress.js';
import { createSeededRandom } from '../../games/swipe5/js/engine/random.js';
import { createRegistry } from '../../games/swipe5/js/engine/registry.js';
import { MAX_SPEED, SPEED } from '../../games/swipe5/js/engine/speed.js';
import games from '../../games/swipe5/js/games/index.js';
import { humanRate } from './helpers/human.mjs';

const registry = createRegistry(games);
const caps = Object.fromEntries(registry.list().map((g) => [g.id, g.speedCap]));

/** 계속 이기기만 할 때(목숨을 잃지 않음) 판마다의 상태 */
function winForever(mode, gameIds, rounds = 400) {
  const progress = createProgress(gameIds, {
    lives: mode.lives,
    levelEvery: mode.levelEvery,
    speedEvery: mode.speedEvery,
    minPool: mode.minPool,
    speedCaps: caps,
    random: createSeededRandom(5)
  });
  const log = [];
  for (let round = 0; round < rounds; round += 1) {
    const id = progress.nextGameId();
    const before = progress.snapshot();
    const outcome = progress.record('win');
    log.push({ id, speed: before.speed, pool: before.pool, outcome });
  }
  return { log, end: progress.snapshot() };
}

describe('게임별 최고 배속', () => {
  test('모든 미니게임이 잰 최고 배속을 직접 적어 둔다(1~2.5배, 0.1배 단위)', () => {
    for (const game of games) {
      assert.equal(typeof game.speedCap, 'number', `${game.id}: speedCap을 적어야 함`);
      assert.ok(game.speedCap >= 1 && game.speedCap <= MAX_SPEED, `${game.id}: ${game.speedCap}`);
      const steps = (game.speedCap - 1) / SPEED.step;
      assert.ok(Math.abs(steps - Math.round(steps)) < 1e-9, `${game.id}: 0.1배 단위`);
    }
  });

  test('최고 배속에서도 사람 흉내 봇이 보통 속도만큼 거의 깬다(성공률이 1배의 80% 이상)', async () => {
    // 잴 때 기준은 85%(2000판). 여기서는 300판이라 우연 오차를 감안해 80%로 검사합니다.
    for (const game of registry.list()) {
      const normal = await humanRate(game, { speed: 1, runs: 300 });
      const atCap = await humanRate(game, { speed: game.speedCap, runs: 300 });
      assert.ok(
        atCap >= normal * 0.8,
        `${game.word} ${game.speedCap}배: ${Math.round(atCap * 100)}% (1배 ${Math.round(normal * 100)}%)`
      );
    }
  });

  test('최고 배속을 넘게 빨라지면 사람 흉내 봇도 눈에 띄게 못 깬다(졸업 이유)', async () => {
    // 최고 배속을 0.3배 넘기면 성공률이 1배의 85%보다 아래 → 그래서 그 배속부터는 빼는 것
    for (const game of registry.list()) {
      const over = Math.round((game.speedCap + 0.3) * 10) / 10;
      if (over > MAX_SPEED) continue;
      const normal = await humanRate(game, { speed: 1, runs: 300 });
      const fast = await humanRate(game, { speed: over, runs: 300 });
      assert.ok(
        fast < normal * 0.85,
        `${game.word} ${over}배: ${Math.round(fast * 100)}% (1배 ${Math.round(normal * 100)}%)`
      );
    }
  });

  test('도전: 계속 이기면 최고 배속을 넘은 게임은 나오지 않고, 8개 아래로 줄기 전 배속에서 멈춘다', () => {
    const { log, end } = winForever(MODES.endless, registry.ids());
    for (const { id, speed } of log)
      assert.ok(speed <= caps[id] + 1e-9, `${id}(최고 ${caps[id]}배)가 ${speed}배에서 나옴`);
    assert.ok(log.every((r) => r.pool >= MODES.endless.minPool));
    // 멈추는 배속 = 최고 배속이 8번째로 높은 게임의 배속
    const eighth = Object.values(caps).sort((a, b) => b - a)[MODES.endless.minPool - 1];
    assert.equal(end.speed, eighth);
    assert.ok(end.top);
    assert.equal(log.filter((r) => r.outcome.top).length, 1, '최고 속도 알림은 한 번만');
  });

  test('도전: 졸업은 최고 배속이 낮은 게임부터, 같은 판에 졸업한 게임들의 최고 배속은 같다', () => {
    const { log } = winForever(MODES.endless, registry.ids());
    const graduated = log.flatMap((r) => r.outcome.graduated.map((id) => ({ id, at: r.speed })));
    for (const { id, at } of graduated)
      assert.ok(Math.abs(caps[id] - at) < 1e-9, `${id}: 최고 ${caps[id]}배인데 ${at}배 뒤 졸업`);
    const order = graduated.map(({ id }) => caps[id]);
    assert.deepEqual(
      order,
      [...order].sort((a, b) => a - b)
    );
  });

  test('개별 게임: 게임마다 자기 최고 배속까지 빨라지고 거기 머문다', () => {
    for (const id of registry.ids()) {
      const { end } = winForever(MODES.practice, [id], 300);
      assert.equal(end.speed, caps[id], id);
      assert.ok(end.top, id);
      assert.equal(end.pool, 1, `${id}: 개별 게임은 졸업하지 않음`);
    }
  });
});
