// 미니게임 5차(도망쳐·밀어·넣어·돌려): 성공과 실패 판정

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import screw from '../../games/swipe5/js/games/screw.js';
import shadow from '../../games/swipe5/js/games/shadow.js';
import shoot from '../../games/swipe5/js/games/shoot.js';
import swipe from '../../games/swipe5/js/games/swipe.js';
import { setupGame } from './helpers/harness.mjs';

describe('도망쳐!', () => {
  test('계속 크게 움직이면 잔상에 잡히지 않고 버텨 성공', () => {
    for (const level of [1, 6]) {
      for (const seed of [1, 2]) {
        const h = setupGame(shadow, { level, seed });
        h.go();
        const { player, scale } = h.state();
        const center = { x: player.x, y: player.y - 110 };
        let finger = { x: 180, y: 300 };
        h.down(finger.x, finger.y);
        let angle = Math.PI / 2; // 시작점: 원의 아래쪽(= 처음 위치)
        for (let t = 0; t < h.duration + 100 && !h.judge.done; t += 16) {
          angle += 2.4 * 0.016;
          const want = { x: center.x + Math.cos(angle) * 110, y: center.y + Math.sin(angle) * 110 };
          const now = h.state().player;
          finger = {
            x: finger.x + (want.x - now.x) / scale,
            y: finger.y + (want.y - now.y) / scale
          };
          h.move(finger.x, finger.y);
          h.advance(16);
        }
        assert.deepEqual(
          h.judge.verdict,
          { result: 'win', detail: '버텼다!', reason: 'timeout' },
          `L${level} seed${seed}`
        );
      }
    }
  });

  test('가만히 있으면 잔상이 나타나 잡힌다', () => {
    const h = setupGame(shadow, { level: 1, seed: 1 });
    h.go();
    assert.equal(h.state().shadow, null, '처음에는 잔상이 없음');
    h.advance(h.duration);
    assert.deepEqual(h.judge.verdict, { result: 'lose', detail: '잡혔어요', reason: 'lose' });
  });

  test('잔상은 정해진 시간 전의 내 위치, 단계가 오르면 더 바짝 따라온다', () => {
    const h = setupGame(shadow, { level: 1, seed: 1 });
    h.go();
    h.down(100, 100);
    h.move(200, 100); // 오른쪽으로 크게 이동
    h.advance(h.state().delay - 100);
    assert.equal(h.state().shadow, null);
    h.advance(200);
    const { shadow: s } = h.state();
    assert.ok(s, '잔상 등장');
    assert.ok(
      setupGame(shadow, { level: 6 }).state().delay < setupGame(shadow, { level: 1 }).state().delay
    );
  });
});

describe('밀어!', () => {
  const flick = (h, dir) => {
    const d = { up: [0, -60], down: [0, 60], left: [-60, 0], right: [60, 0] }[dir];
    h.down(180, 300);
    h.move(180 + d[0] / 2, 300 + d[1] / 2);
    h.move(180 + d[0], 300 + d[1]);
    h.up(180 + d[0], 300 + d[1]);
  };

  test('화살표 방향대로 3~6번 연속 스와이프하면 성공', () => {
    for (const level of [1, 6]) {
      const h = setupGame(swipe, { level, seed: 4 });
      h.go();
      const { arrows } = h.state();
      assert.ok(arrows.length >= 3 && arrows.length <= 6);
      for (const dir of arrows) flick(h, dir);
      assert.deepEqual(h.judge.verdict, { result: 'win', detail: '완벽!', reason: 'win' });
    }
    assert.equal(setupGame(swipe, { level: 1 }).state().arrows.length, 3);
    assert.equal(setupGame(swipe, { level: 6 }).state().arrows.length, 6);
  });

  test('방향이 틀리면 실패, 방향키도 된다', () => {
    const h = setupGame(swipe, { level: 1, seed: 4 });
    h.go();
    const [first, second] = h.state().arrows;
    const key = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' };
    h.key(key[first]);
    assert.equal(h.state().index, 1);
    const wrong = ['up', 'down', 'left', 'right'].find((d) => d !== second);
    flick(h, wrong);
    assert.deepEqual(h.judge.verdict, { result: 'lose', detail: '방향이 달라요', reason: 'lose' });
  });
});

describe('넣어!', () => {
  test('위로 튕겨 골대에 넣으면 성공(움직이는 골대는 타이밍 맞춰)', () => {
    for (const level of [1, 4, 6]) {
      for (const seed of [1, 2, 3]) {
        const h = setupGame(shoot, { level, seed });
        h.go();
        h.until(() => Math.abs(h.state().arrivalGoalX - h.state().ball.x) < h.state().goal.w * 0.2);
        const { ball } = h.state();
        h.down(ball.x, ball.y);
        h.move(ball.x, ball.y - 30);
        h.move(ball.x, ball.y - 60);
        h.up(ball.x, ball.y - 60);
        h.advance(h.state().flight + 50);
        assert.deepEqual(
          h.judge.verdict,
          { result: 'win', detail: '골인!', reason: 'win' },
          `L${level} seed${seed}`
        );
      }
    }
  });

  test('옆으로 크게 빗나가면 실패, 아래·옆 스와이프는 슛이 아님', () => {
    const h = setupGame(shoot, { level: 1, seed: 1 });
    h.go();
    const { ball } = h.state();
    h.down(ball.x, ball.y);
    h.move(ball.x + 60, ball.y); // 옆으로: 슛 아님
    h.up(ball.x + 60, ball.y);
    assert.equal(h.state().shot, false);
    h.down(ball.x, ball.y);
    h.move(ball.x + 60, ball.y - 45); // 오른쪽 위로 크게
    h.up(ball.x + 60, ball.y - 45);
    h.advance(h.state().flight + 50);
    assert.deepEqual(h.judge.verdict, { result: 'lose', detail: '빗나갔어요', reason: 'lose' });
  });

  test('3단계부터 골대가 움직이고, 단계가 오르면 골대가 좁아진다', () => {
    assert.equal(setupGame(shoot, { level: 2 }).state().goal.speed, 0);
    assert.ok(setupGame(shoot, { level: 3 }).state().goal.speed > 0);
    assert.ok(
      setupGame(shoot, { level: 6 }).state().goal.w < setupGame(shoot, { level: 1 }).state().goal.w
    );
  });

  test('PC: 위 방향키는 똑바로 슛', () => {
    const h = setupGame(shoot, { level: 1, seed: 2 });
    h.go();
    h.key('ArrowUp');
    h.advance(h.state().flight + 50);
    assert.equal(h.judge.verdict.result, 'win');
  });
});

describe('돌려!', () => {
  /** 나사 둘레를 turns바퀴 돌리기(ccw: 시계 반대 방향) */
  function rotate(h, turns, ccw = true) {
    const { center } = h.state();
    const r = 100;
    const steps = Math.ceil(turns * 36);
    const at = (i) => {
      const a = Math.PI / 2 + (ccw ? -1 : 1) * (i / 36) * Math.PI * 2;
      return { x: center.x + Math.cos(a) * r, y: center.y + Math.sin(a) * r };
    };
    h.down(at(0).x, at(0).y);
    for (let i = 1; i <= steps && !h.judge.done; i += 1) {
      h.move(at(i).x, at(i).y);
      h.advance(8);
    }
    h.up(at(steps).x, at(steps).y);
  }

  test('시계 반대 방향으로 필요한 만큼 돌리면 풀린다', () => {
    for (const level of [1, 6]) {
      const h = setupGame(screw, { level });
      h.go();
      rotate(h, h.state().need / 360 + 0.1);
      assert.deepEqual(h.judge.verdict, { result: 'win', detail: '풀렸다!', reason: 'win' });
    }
  });

  test('시계 방향으로 돌리면 오히려 조여지고, 덜 돌리면 실패', () => {
    const h = setupGame(screw, { level: 1 });
    h.go();
    rotate(h, 0.5, false);
    assert.ok(h.state().total < 0);
    rotate(h, 1.2);
    h.advance(h.duration);
    assert.equal(h.judge.verdict.result, 'lose');
    assert.equal(h.judge.verdict.detail, '덜 풀렸어요');
  });

  test('필요한 바퀴 수: 1단계 1바퀴 → 최고 단계 1.5바퀴', () => {
    assert.equal(setupGame(screw, { level: 1 }).state().need, 360);
    assert.equal(setupGame(screw, { level: 6 }).state().need, 540);
  });
});
