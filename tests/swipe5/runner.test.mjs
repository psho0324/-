// 한 판의 흐름 검사: 카드 넘김 → 지시 단어 → 판정 → 목숨·점수·단계 → 게임오버

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { createRegistry } from '../../games/swipe5/js/engine/registry.js';
import { createRunner } from '../../games/swipe5/js/engine/runner.js';
import { createFeed } from '../../games/swipe5/js/engine/transition.js';
import { countAllListeners, createFakeDocument } from './helpers/fake-dom.mjs';
import { createFakeScheduler, drive } from './helpers/fake-scheduler.mjs';

function setup(games) {
  const doc = createFakeDocument();
  const feedEl = doc.createElement('div');
  doc.body.append(feedEl);
  const scheduler = createFakeScheduler();
  const sounds = [];
  const hudLog = [];
  const runner = createRunner({
    registry: createRegistry(games),
    feed: createFeed({ feed: feedEl, scheduler }),
    sound: { play: (name) => sounds.push(name) },
    haptics: { vibrate() {} },
    hud: { update: (s) => hudLog.push(s), timer() {} },
    doc,
    scheduler,
    onError: (e) => {
      throw e;
    }
  });
  return { doc, feedEl, scheduler, sounds, hudLog, runner };
}

const instant = (id, result, extra = {}) => ({
  id,
  word: '해!',
  type: 'tap',
  start: (ctx) => ctx.after(10, () => ctx[result](result === 'win' ? '좋아' : '아쉬워')),
  ...extra
});

describe('runner', () => {
  test('실패 3번이면 게임오버, 점수와 기록', async () => {
    const t = setup([instant('lose', 'lose')]);
    const result = await drive(
      t.runner.run({ gameIds: ['lose'], lives: 3, levelEvery: 7, seed: 1 }),
      t.scheduler
    );
    assert.equal(result.aborted, false);
    assert.equal(result.score, 0);
    assert.equal(result.lives, 0);
    assert.equal(result.history.length, 3);
    assert.equal(t.sounds.at(-1), 'gameover');
    assert.equal(t.runner.debug.phase, 'over');
    assert.equal(t.runner.running, false);
  });

  test('성공은 +1점, levelEvery판마다 속도 단계 배지', async () => {
    let round = 0;
    const flaky = {
      id: 'flaky',
      word: '해!',
      type: 'tap',
      start(ctx) {
        round += 1;
        const win = round <= 4;
        ctx.after(10, () => (win ? ctx.win() : ctx.lose()));
      }
    };
    const t = setup([flaky]);
    const badges = [];
    const origAppend = t.feedEl.append.bind(t.feedEl);
    t.feedEl.append = (...cards) => {
      for (const card of cards) {
        const badge = card.querySelector('.cue__badge');
        if (badge) badges.push(badge.textContent);
      }
      origAppend(...cards);
    };
    const result = await drive(
      t.runner.run({ gameIds: ['flaky'], lives: 3, levelEvery: 2, seed: 1 }),
      t.scheduler
    );
    assert.equal(result.score, 4);
    assert.equal(result.level, 4, '7판: 2·4·6판 뒤 단계 오름');
    assert.deepEqual(badges, ['속도 2단계!', '속도 3단계!', '속도 4단계!']);
    assert.deepEqual(
      result.history.map((h) => h.level),
      [1, 1, 2, 2, 3, 3, 4]
    );
  });

  test('카드가 넘어가 시작될 때까지(넘김+지시 단어) 1초 이내', async () => {
    const t = setup([instant('lose', 'lose')]);
    const done = t.runner.run({ gameIds: ['lose'], lives: 1, levelEvery: 7, seed: 1 });
    let waited = 0;
    while (t.runner.debug.phase !== 'play') {
      t.scheduler.advance(16);
      await new Promise((r) => setImmediate(r));
      waited += 16;
      assert.ok(waited <= 1000, `아직 시작 전: ${waited}ms`);
    }
    await drive(done, t.scheduler);
  });

  test('시간 초과는 실패, 제한 시간은 5초를 넘지 않는다', async () => {
    const idle = {
      id: 'idle',
      word: '해!',
      type: 'tap',
      start() {},
      time: { base: 5000, min: 4000 }
    };
    const t = setup([idle]);
    const start = t.scheduler.now();
    const result = await drive(
      t.runner.run({ gameIds: ['idle'], lives: 1, levelEvery: 7, seed: 1 }),
      t.scheduler
    );
    assert.equal(result.history[0].detail, '시간 초과');
    assert.ok(t.scheduler.now() - start < 7000);
  });

  test('그만두기(stop)는 판을 끝내고 점수에 넣지 않으며, 남는 리스너가 없다', async () => {
    const waiting = {
      id: 'wait',
      word: '해!',
      type: 'tap',
      start(ctx) {
        ctx.onTap(() => ctx.win());
        ctx.frame(() => {});
      }
    };
    const t = setup([waiting]);
    const done = t.runner.run({ gameIds: ['wait'], lives: 3, levelEvery: 7, seed: 1 });
    for (let i = 0; i < 80; i += 1) {
      t.scheduler.advance(16);
      await new Promise((r) => setImmediate(r));
    }
    assert.equal(t.runner.debug.phase, 'play');
    t.runner.stop();
    const result = await drive(done, t.scheduler);
    assert.equal(result.aborted, true);
    assert.equal(t.feedEl.children.length, 0);
    assert.equal(countAllListeners(t.doc), 0);
    assert.equal(t.scheduler.pendingFrames(), 0);
  });

  test('넘어간 카드는 지워져 쌓이지 않는다', async () => {
    const t = setup([instant('a', 'win'), instant('b', 'lose')]);
    let maxCards = 0;
    const done = t.runner.run({ gameIds: ['a', 'b'], lives: 2, levelEvery: 7, seed: 5 });
    let settled = false;
    done.then(() => (settled = true));
    let spins = 0;
    while (!settled) {
      t.scheduler.advance(16);
      await new Promise((r) => setImmediate(r));
      maxCards = Math.max(maxCards, t.feedEl.children.length);
      assert.ok((spins += 1) < 100000, '끝나지 않음');
    }
    assert.ok(maxCards <= 2, `카드 ${maxCards}장`);
  });
});
