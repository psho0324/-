// 미니게임 도구(ctx) 검사: 시작 전에는 입력이 막히고, 판정 뒤에는 모두 정리되는지

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { setupGame } from './helpers/harness.mjs';

const game = (start, extra = {}) => ({ id: 'probe', word: '해!', type: 'tap', start, ...extra });

describe('준비 → 시작(go)', () => {
  test('지시 단어가 보이는 동안(go 전)에는 탭·타이머·움직임이 동작하지 않는다', () => {
    const seen = [];
    const h = setupGame(
      game((ctx) => {
        ctx.onTap(() => seen.push('tap'));
        ctx.after(100, () => seen.push('after'));
        ctx.frame(() => seen.push('frame'));
      })
    );
    h.tap();
    h.advance(500);
    assert.deepEqual(seen, []);
    h.go();
    h.advance(120);
    h.tap();
    assert.ok(seen.includes('after'));
    assert.ok(seen.includes('frame'));
    assert.ok(seen.includes('tap'));
  });

  test('go 전에 부른 win/lose는 무시된다', () => {
    const h = setupGame(game((ctx) => ctx.win('미리')));
    assert.equal(h.judge.done, false);
  });

  test('elapsed·timeLeft는 go부터 센다', () => {
    let ctxRef;
    const h = setupGame(
      game((ctx) => (ctxRef = ctx)),
      { level: 1 }
    );
    h.advance(1000);
    assert.equal(ctxRef.elapsed(), 0);
    h.go();
    h.advance(320);
    assert.equal(ctxRef.elapsed(), 320);
    assert.equal(ctxRef.timeLeft(), h.duration - 320);
  });

  test('배속: 게임 시간(after·elapsed·frame dt·제한 시간)이 speed배로 빨리 흐른다', () => {
    let ctxRef;
    const fired = [];
    const dts = [];
    const h = setupGame(
      game((ctx) => {
        ctxRef = ctx;
        ctx.after(300, () => fired.push(h.scheduler.now()));
        ctx.frame((dt) => dts.push(dt));
      }),
      { speed: 1.5 }
    );
    assert.equal(ctxRef.speed, 1.5);
    const start = h.scheduler.now();
    h.go();
    h.advance(208);
    assert.deepEqual(fired, [start + 208], '게임 시간 300ms = 실제 200ms(16ms 간격으로 확인)');
    assert.equal(ctxRef.elapsed(), 312);
    assert.ok(
      dts.every((dt) => Math.abs(dt - 0.024) < 1e-9),
      `frame dt ${dts}`
    );
    h.advance(h.duration / 1.5 - 208 + 16);
    assert.equal(h.judge.verdict?.reason, 'timeout', '제한 시간도 실제로는 1.5배 빨리 끝남');
  });
});

describe('입력', () => {
  test('누르기·떼기: 손가락 하나 또는 스페이스바, 누른 시간', () => {
    const log = [];
    const h = setupGame(
      game((ctx) => {
        ctx.onPress(() => log.push('down'));
        ctx.onRelease((held) => log.push(`up ${held}`));
      })
    );
    h.go();
    h.down(5, 5, 1);
    h.down(6, 6, 2); // 두 번째 손가락은 무시
    h.advance(160);
    h.up(5, 5, 2);
    h.up(5, 5, 1);
    h.key(' ');
    h.advance(32);
    h.key(' ', 'keyup');
    assert.deepEqual(log, ['down', 'up 160', 'down', 'up 32']);
  });

  test('스와이프 방향과 방향키', () => {
    const dirs = [];
    const h = setupGame(game((ctx) => ctx.onSwipe((dir) => dirs.push(dir))));
    h.go();
    h.down(100, 100);
    h.move(100, 90);
    h.move(100, 60);
    h.move(100, 20); // 한 번 판정되면 같은 손가락으로는 다시 안 셈
    h.up(100, 20);
    h.key('ArrowLeft');
    assert.deepEqual(dirs, ['up', 'left']);
  });

  test('키 누르기·떼기(onKey·onKeyUp): 길게 누를 때 반복 입력은 한 번만', () => {
    const seen = [];
    const h = setupGame(
      game((ctx) => {
        ctx.onKey(['ArrowLeft', 'ArrowRight'], (event) => seen.push(`down ${event.key}`));
        ctx.onKeyUp(['ArrowLeft', 'ArrowRight'], (event) => seen.push(`up ${event.key}`));
      })
    );
    h.key('ArrowLeft', 'keyup');
    h.go();
    h.key('ArrowLeft');
    h.doc.dispatch('keydown', { key: 'ArrowLeft', repeat: true });
    h.key('x', 'keyup');
    h.key('ArrowLeft', 'keyup');
    assert.deepEqual(seen, ['down ArrowLeft', 'up ArrowLeft']);
  });

  test('지시 단어 동안 미리 대고 있던 손가락은 시작(go)과 함께 드래그·누르기·스와이프로 이어진다', () => {
    // 드래그: 시작할 때의 위치에서 start, 그 뒤 움직임은 이어서
    const drags = [];
    const d = setupGame(
      game((ctx) =>
        ctx.onDrag({
          start: (p) => drags.push(`start ${p.x}`),
          move: (p, prev) => drags.push(p.x - prev.x),
          end: () => drags.push('end')
        })
      )
    );
    d.down(10, 10);
    d.move(20, 10); // go 전 움직임은 무시하되 위치는 기억
    d.go();
    d.move(35, 10);
    d.up(35, 10);
    assert.deepEqual(drags, ['start 20', 15, 'end']);

    // 누르기: go부터 누른 것으로 보고, 누른 시간도 go부터
    const presses = [];
    const p = setupGame(
      game((ctx) => {
        ctx.onPress(() => presses.push('down'));
        ctx.onRelease((held) => presses.push(`up ${held}`));
      })
    );
    p.down();
    p.advance(200);
    p.go();
    assert.equal(p.session.ctx.pressing, true);
    p.advance(100);
    p.up();
    // 스페이스바를 미리 누르고 있던 경우도 같음
    const k = setupGame(
      game((ctx) => {
        ctx.onPress(() => presses.push('key down'));
        ctx.onRelease((held) => presses.push(`key up ${held}`));
      })
    );
    k.key(' ');
    k.go();
    k.advance(50);
    k.key(' ', 'keyup');
    assert.deepEqual(presses, ['down', 'up 100', 'key down', 'key up 50']);

    // 스와이프: go 때 위치에서 출발
    const dirs = [];
    const s = setupGame(game((ctx) => ctx.onSwipe((dir) => dirs.push(dir))));
    s.down(100, 100);
    s.go();
    s.move(100, 60);
    assert.deepEqual(dirs, ['up']);
  });

  test('미리 대고 있던 손가락은 탭으로 치지 않고, go 전에 뗀 손가락은 이어받지 않는다', () => {
    const seen = [];
    const h = setupGame(
      game((ctx) => {
        ctx.onTap(() => seen.push('tap'));
        ctx.onPress(() => seen.push('press'));
      })
    );
    h.down(5, 5, 1);
    h.down(6, 6, 2);
    h.up(6, 6, 2); // 뗀 손가락
    h.go();
    h.up(5, 5, 1);
    assert.deepEqual(seen, ['press'], '누르기만 이어받고 탭은 아님(한 번만)');

    const drags = [];
    const gone = setupGame(game((ctx) => ctx.onDrag({ start: () => drags.push('start') })));
    gone.down(10, 10);
    gone.up(10, 10);
    gone.go();
    gone.move(30, 10);
    assert.deepEqual(drags, []);
  });

  test('드래그는 이전 점과 함께 이동을 알려 준다', () => {
    const moves = [];
    const h = setupGame(game((ctx) => ctx.onDrag({ move: (p, prev) => moves.push(p.x - prev.x) })));
    h.go();
    h.drag([
      { x: 10, y: 10 },
      { x: 30, y: 10 },
      { x: 25, y: 10 }
    ]);
    assert.deepEqual(moves, [20, -5]);
  });
});

describe('판정과 정리', () => {
  test('판정 뒤 stop하면 리스너·타이머·움직임이 남지 않는다', () => {
    const h = setupGame(
      game((ctx) => {
        ctx.onTap(() => ctx.win('딱'));
        ctx.onDrag({});
        ctx.onSwipe(() => {});
        ctx.onPress(() => {});
        ctx.onKey('x', () => {});
        ctx.onKeyUp('x', () => {});
        ctx.every(50, () => {});
        ctx.frame(() => {});
      })
    );
    h.go();
    h.advance(100);
    h.tap();
    assert.equal(h.judge.verdict.result, 'win');
    const left = h.stop();
    assert.deepEqual(left, { listeners: 0, frames: 0 });
    assert.equal(h.scheduler.pendingTimers(), 1, '남은 것은 하네스의 시간 초과 타이머 하나뿐');
  });

  test('게임 코드 오류는 실패(오류)로 처리하고 멈추지 않는다', () => {
    const h = setupGame(
      game((ctx) =>
        ctx.onTap(() => {
          throw new Error('버그');
        })
      )
    );
    h.go();
    h.tap();
    assert.deepEqual(h.judge.verdict, { result: 'lose', detail: '오류', reason: 'lose' });
    assert.equal(h.errors.length, 1);
  });

  test('onTimeout으로 시간 초과 문구를 직접 정할 수 있다', () => {
    const h = setupGame(game((ctx) => ctx.onTimeout(() => ctx.lose('3 / 8'))));
    h.go();
    h.advance(h.duration + 20);
    assert.equal(h.judge.verdict.detail, '3 / 8');
  });

  test('버티기 게임은 시간이 다 되면 성공', () => {
    const h = setupGame(game(() => {}, { timeoutResult: 'win' }));
    h.go();
    h.advance(h.duration + 20);
    assert.equal(h.judge.verdict.result, 'win');
  });

  test('단계 값: tune은 1단계 easy → 6단계 hard, byLevel은 목록 끝에서 멈춘다', () => {
    const values = {};
    for (const level of [1, 6]) {
      setupGame(
        game((ctx) => (values[level] = [ctx.tune(10, 20), ctx.byLevel(['a', 'b', 'c'])])),
        { level }
      );
    }
    assert.deepEqual(values, { 1: [10, 'a'], 6: [20, 'c'] });
  });

  test('무대 크기 SVG·캔버스(화면 배율 반영)', () => {
    let canvas;
    const h = setupGame(
      game((ctx) => {
        ctx.scene();
        canvas = ctx.canvas();
      })
    );
    const svg = h.root.querySelector('svg');
    assert.equal(svg.getAttribute('viewBox'), '0 0 360 600');
    assert.equal(h.root.querySelector('canvas').width, 720);
    assert.ok(canvas);
  });
});
