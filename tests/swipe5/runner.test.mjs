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

  test('멈춤(pause): 하던 판은 무효, 점수·목숨은 그대로, 이어서 하면(resume) 같은 게임부터', async () => {
    const started = [];
    const slow = (id) => ({
      id,
      word: '해!',
      type: 'tap',
      start(ctx) {
        started.push(id);
        ctx.after(300, () => ctx.lose('아쉬워'));
      }
    });
    const t = setup([slow('a'), slow('b')]);
    const done = t.runner.run({ gameIds: ['a', 'b'], lives: 2, levelEvery: 7, seed: 3 });
    const spin = async (ms) => {
      for (let i = 0; i < ms / 16; i += 1) {
        t.scheduler.advance(16);
        await new Promise((r) => setImmediate(r));
      }
    };
    while (t.runner.debug.phase !== 'play') await spin(16);
    await spin(100); // 판정(300ms) 전에 앱을 나감
    const interrupted = t.runner.debug.game;
    assert.equal(t.runner.pause(), true);
    assert.equal(t.runner.pause(), false, '이미 멈춤');
    await spin(5000); // 멈춘 동안은 다음 카드로 넘어가지 않음
    assert.equal(t.runner.debug.phase, 'paused');
    assert.equal(t.runner.running, true);
    assert.equal(t.runner.paused, true);
    assert.deepEqual(started, [interrupted], '멈춘 동안 새 카드 없음');
    assert.deepEqual(t.runner.debug.history, [], '무효: 기록 없음');
    assert.equal(t.hudLog.at(-1).lives, 2, '목숨 그대로');

    assert.equal(t.runner.resume(), true);
    const result = await drive(done, t.scheduler);
    assert.equal(started[1], interrupted, '이어서 하면 같은 게임을 처음부터');
    assert.equal(result.aborted, false);
    assert.equal(result.history.length, 2, '무효가 된 판은 기록에 없음');
    assert.equal(result.history[0].id, interrupted);
  });

  test('결과를 보여 주는 중에 멈추면 그 판의 결과는 남고, 이어서 하면 다음 판으로', async () => {
    let round = 0;
    const game = {
      id: 'g',
      word: '해!',
      type: 'tap',
      start(ctx) {
        round += 1;
        const win = round === 1;
        ctx.after(20, () => (win ? ctx.win('좋아') : ctx.lose('아쉬워')));
      }
    };
    const t = setup([game]);
    const done = t.runner.run({ gameIds: ['g'], lives: 1, levelEvery: 7, seed: 1 });
    while (t.runner.debug.phase !== 'result') {
      t.scheduler.advance(16);
      await new Promise((r) => setImmediate(r));
    }
    assert.equal(t.runner.pause(), true);
    for (let i = 0; i < 100; i += 1) {
      t.scheduler.advance(16);
      await new Promise((r) => setImmediate(r));
    }
    assert.equal(round, 1);
    assert.equal(t.runner.debug.history.length, 1);
    t.runner.resume();
    const result = await drive(done, t.scheduler);
    assert.equal(result.score, 1);
    assert.equal(round, 2);
  });

  test('멈춘 채로 그만두면(stop) 판이 끝나고 남는 리스너가 없다', async () => {
    const t = setup([instant('a', 'win', { start: (ctx) => ctx.onTap(() => ctx.win()) })]);
    const done = t.runner.run({ gameIds: ['a'], lives: 3, levelEvery: 7, seed: 1 });
    while (t.runner.debug.phase !== 'play') {
      t.scheduler.advance(16);
      await new Promise((r) => setImmediate(r));
    }
    t.runner.pause();
    t.runner.stop();
    const result = await drive(done, t.scheduler);
    assert.equal(result.aborted, true);
    assert.equal(t.runner.running, false);
    assert.equal(t.runner.paused, false);
    assert.equal(countAllListeners(t.doc), 0);
    assert.equal(t.runner.pause(), false, '진행 중이 아니면 멈출 것이 없음');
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
