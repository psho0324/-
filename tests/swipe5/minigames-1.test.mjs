// 미니게임 1차(잘라·부어·피해·눌러·멈춰): 성공과 실패 판정

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import cut from '../../games/swipe5/js/games/cut.js';
import dodge from '../../games/swipe5/js/games/dodge.js';
import pour, { cupTable } from '../../games/swipe5/js/games/pour.js';
import pump from '../../games/swipe5/js/games/pump.js';
import stop from '../../games/swipe5/js/games/stop.js';
import { setupGame } from './helpers/harness.mjs';

describe('잘라!', () => {
  test('가운데를 지나게 그으면 반반 → 성공, 비율 표시', () => {
    for (const seed of [1, 2, 3, 4]) {
      const h = setupGame(cut, { level: 1, seed });
      h.go();
      const { center } = h.state();
      h.drag([
        { x: center.x - 60, y: center.y + 10 },
        { x: center.x, y: center.y },
        { x: center.x + 60, y: center.y - 10 }
      ]);
      assert.equal(h.judge.verdict?.result, 'win', `seed ${seed}`);
      assert.equal(h.judge.verdict.detail, '50 : 50');
    }
  });

  /** 도형 위쪽을 지나는 치우친 선 */
  const offCenter = (h) => {
    const { center, shape } = h.state();
    const top = Math.min(...shape.map((p) => p.y));
    const y = top + (center.y - top) * 0.4;
    return [
      { x: 10, y },
      { x: 300, y }
    ];
  };
  const throughCenter = ({ center }) => [
    { x: center.x - 60, y: center.y + 10 },
    { x: center.x, y: center.y },
    { x: center.x + 60, y: center.y - 10 }
  ];

  test('치우치게 잘라도 바로 끝나지 않고, 비율을 잠깐 보여 준 뒤 다시 그어 반반이면 성공', () => {
    const h = setupGame(cut, { level: 1, seed: 1 });
    h.go();
    h.drag(offCenter(h));
    assert.equal(h.judge.done, false, '시간 안이면 다시 도전');
    assert.equal(h.state().tries, 1);
    assert.match(h.root.allText(), /\d+/, '비율 표시');
    h.advance(600);
    assert.equal(h.state().retrying, false);
    assert.equal(h.root.querySelectorAll('.cut-shape').length, 1, '도형이 다시 온전하게');
    h.drag(throughCenter(h.state()));
    assert.deepEqual(h.judge.verdict, { result: 'win', detail: '50 : 50', reason: 'win' });
  });

  test('도형을 비껴가도 다시, 아주 짧은 선은 무시, 결과를 보여 주는 동안 그은 선도 무시', () => {
    const h = setupGame(cut, { level: 3, seed: 2 });
    h.go();
    h.drag([
      { x: 100, y: 100 },
      { x: 110, y: 100 }
    ]);
    assert.equal(h.state().tries, 0, '짧은 선은 무시');
    h.drag([
      { x: 0, y: 5 },
      { x: 300, y: 5 }
    ]);
    assert.equal(h.judge.done, false);
    assert.equal(h.state().tries, 1);
    h.drag(throughCenter(h.state()));
    assert.equal(h.state().tries, 1, '보여 주는 동안은 무시');
    assert.equal(h.judge.done, false);
  });

  test('시간 안에 반반을 못 만들면 마지막 결과로 실패', () => {
    const ratio = setupGame(cut, { level: 1, seed: 1 });
    ratio.go();
    ratio.drag(offCenter(ratio));
    ratio.advance(ratio.duration);
    assert.equal(ratio.judge.verdict.result, 'lose');
    assert.match(ratio.judge.verdict.detail, /^\d+ : \d+$/);

    const miss = setupGame(cut, { level: 1, seed: 1 });
    miss.go();
    miss.drag([
      { x: 0, y: 5 },
      { x: 300, y: 5 }
    ]);
    miss.advance(miss.duration);
    assert.deepEqual(miss.judge.verdict, {
      result: 'lose',
      detail: '안 잘렸어요',
      reason: 'lose'
    });

    const idle = setupGame(cut, { level: 1, seed: 1 });
    idle.go();
    idle.advance(idle.duration);
    assert.equal(idle.judge.verdict.detail, '시간 초과');
  });

  test('단계가 오르면 허용 오차가 줄어든다', () => {
    const easy = setupGame(cut, { level: 1 }).state().tolerance;
    const hard = setupGame(cut, { level: 6 }).state().tolerance;
    assert.ok(hard < easy);
  });
});

describe('부어!', () => {
  test('컵 모양 변환표: 높이 ↔ 부은 양', () => {
    const table = cupTable((t) => 0.2 + 0.8 * t);
    for (const level of [0.1, 0.5, 0.9])
      assert.ok(Math.abs(table.level(table.volume(level)) - level) < 0.01);
    assert.ok(table.volume(0.5) < 0.5, '위가 넓은 컵은 반 높이까지 양이 적게 든다');
  });

  test('점선 구간에서 떼면 성공', () => {
    for (const seed of [1, 2, 3]) {
      for (const level of [1, 6]) {
        const h = setupGame(pour, { level, seed });
        h.go();
        h.down(100, 100);
        const { band } = h.state();
        const mid = (band[0] + band[1]) / 2;
        h.until(() => h.state().level >= mid - 0.004);
        h.up(100, 100);
        assert.equal(
          h.judge.verdict?.result,
          'win',
          `seed ${seed} level ${level}: ${JSON.stringify(h.state())}`
        );
      }
    }
  });

  test('떼는 순간 물이 바로 멈추고, 그 높이로 바로 판정한다', () => {
    const h = setupGame(pour, { level: 1, seed: 1 });
    h.go();
    h.down();
    h.advance(400);
    const atRelease = h.state().level;
    h.up();
    assert.equal(h.judge.done, true, '뗀 순간 판정');
    assert.equal(h.state().pouring, false);
    assert.ok(Math.abs(h.state().level - atRelease) < 0.01, '뗀 뒤 더 차오르지 않음');
    h.advance(300);
    assert.ok(Math.abs(h.state().level - atRelease) < 0.01);
  });

  test('스페이스바로도 붓는다', () => {
    const h = setupGame(pour, { level: 1, seed: 2 });
    h.go();
    h.key(' ');
    const { band } = h.state();
    h.until(() => h.state().level >= (band[0] + band[1]) / 2);
    h.key(' ', 'keyup');
    assert.equal(h.judge.verdict?.result, 'win');
  });

  test('일찍 떼면 모자라요, 늦게 떼면 너무 많아요, 계속 누르면 넘쳤어요', () => {
    const early = setupGame(pour, { level: 1, seed: 1 });
    early.go();
    early.down();
    early.advance(80);
    early.up();
    early.advance(400);
    assert.equal(early.judge.verdict.detail, '모자라요');

    const late = setupGame(pour, { level: 1, seed: 1 });
    late.go();
    late.down();
    const { band } = late.state();
    late.until(() => late.state().level > band[1] + 0.02);
    late.up();
    late.advance(400);
    if (late.state().level < 1) assert.equal(late.judge.verdict.detail, '너무 많아요');

    const flood = setupGame(pour, { level: 1, seed: 1 });
    flood.go();
    flood.down();
    flood.advance(flood.duration - 10);
    assert.equal(flood.judge.verdict.detail, '넘쳤어요');
  });
});

describe('피해!', () => {
  test('가만히 있으면 첫 공에 맞는다', () => {
    const h = setupGame(dodge, { level: 1, seed: 1 });
    h.go();
    h.advance(h.duration + 50);
    assert.deepEqual(h.judge.verdict, { result: 'lose', detail: '맞았어요', reason: 'lose' });
  });

  test('지시 단어 동안 미리 대고 있던 손가락으로 시작하자마자 움직일 수 있다', () => {
    const h = setupGame(dodge, { level: 1, seed: 1 });
    const startX = h.state().player.x;
    h.down(180, 400); // 지시 단어를 보며 미리 대고 있음
    h.go();
    h.move(240, 400);
    assert.ok(h.state().player.x > startX + 50, `움직임: ${startX} → ${h.state().player.x}`);
  });

  // 손가락을 한쪽으로 일정하게 끌기만 하는 "보지 않고 이기기"
  function drift(level, seed, speed) {
    const h = setupGame(dodge, { level, seed });
    h.go();
    h.down(180, 400);
    for (let t = 16; t <= h.duration + 50 && !h.judge.done; t += 16) {
      h.advance(16);
      h.move(180 + (speed * t) / 1000, 400);
    }
    return h.judge.verdict.result;
  }

  // 사람처럼 피하기: 0.1초마다 보이는 공의 길을 보고, 그 자리까지 가는 동안(0.9초 앞까지) 맞지 않는
  // 가장 가까운 곳을 고름. 캐릭터는 초당 650px까지만 움직이고, 판정보다 6px 넉넉히 피함
  // 시간은 모두 사람 기준(실제 시간). 배속이면 공이 실제로 speed배 빨리 떨어짐
  const CAP = 650;
  function safeTo(player, balls, x, speed) {
    let px = player.x;
    const moving = balls.map((b) => ({ ...b }));
    for (let t = 0; t < 0.9; t += 0.016) {
      px += Math.max(-CAP * 0.016, Math.min(CAP * 0.016, x - px));
      for (const b of moving) {
        b.y += b.vy * speed * 0.016;
        if (Math.hypot(b.x - px, b.y - player.y) < b.r + player.r + 3) return false;
      }
    }
    return true;
  }

  function humanDodge(level, seed, speed = 1) {
    const h = setupGame(dodge, { level, seed, speed });
    h.go();
    let finger = 180;
    let target = null;
    h.down(finger, 400);
    for (let t = 0; t < h.duration + 100 && !h.judge.done; t += 16) {
      const { player, balls, width } = h.state();
      if (t % 96 === 0 && !safeTo(player, balls, player.x, speed)) {
        const options = [];
        for (let x = player.r; x <= width - player.r; x += 6)
          if (safeTo(player, balls, x, speed)) options.push(x);
        const near = (a, b) => (Math.abs(b - player.x) < Math.abs(a - player.x) ? b : a);
        target = options.length > 0 ? options.reduce(near) : null;
      }
      if (target !== null) {
        finger += Math.max(-CAP * 0.016, Math.min(CAP * 0.016, target - player.x)) / 1.15;
        h.move(finger, 400);
      }
      h.advance(16);
    }
    return h.judge.verdict.result;
  }

  test('조준 공과 예측 공이 번갈아 나오고, 예측 공은 내가 가는 쪽 앞에 떨어진다', () => {
    const h = setupGame(dodge, { level: 1, seed: 1 });
    h.go();
    h.down(180, 400);
    let finger = 180;
    const seen = [];
    for (let t = 0; seen.length < 2 && t < 2000; t += 16) {
      finger -= 50 * 0.016; // 왼쪽으로 천천히
      h.move(finger, 400);
      const before = h.state().player.x;
      h.advance(16);
      for (const b of h.state().balls.slice(seen.length)) seen.push({ ...b, playerX: before });
    }
    const [aimed, lead] = seen;
    assert.equal(aimed.lead, false);
    assert.ok(Math.abs(aimed.x - aimed.playerX) <= 18, '조준 공: 지금 내 위치');
    assert.equal(lead.lead, true);
    assert.ok(lead.x < lead.playerX - 25, `예측 공: 앞쪽(${lead.x} < ${lead.playerX})`);
  });

  test('공을 보지 않고 한쪽으로 꾸준히 미끄러지기만 해서는 버틸 수 없다', () => {
    // 예전에는 공이 "지금 내 위치"만 겨냥해서, 천천히 한쪽으로 가면 모든 공이 지나온 자리에 떨어졌음
    for (let level = 1; level <= 6; level += 1) {
      let wins = 0;
      let runs = 0;
      for (let seed = 1; seed <= 20; seed += 1) {
        for (const speed of [-90, -60, -35, 35, 60, 90]) {
          runs += 1;
          if (drift(level, seed, speed) === 'win') wins += 1;
        }
      }
      assert.ok(wins / runs <= 0.1, `L${level}: 미끄러지기로 ${wins}/${runs}판 성공`);
    }
  });

  test('사람 속도로 공을 보고 피하면 단계마다 거의 다 버틴다(피할 길이 늘 있음)', () => {
    for (let level = 1; level <= 6; level += 1) {
      let wins = 0;
      for (let seed = 1; seed <= 40; seed += 1) if (humanDodge(level, seed) === 'win') wins += 1;
      assert.ok(wins >= 36, `L${level}: 사람처럼 피해서 ${wins}/40판 성공`);
    }
  });

  test('공을 피해 다니면 끝까지 버텨 성공', () => {
    for (const level of [1, 6]) {
      for (const seed of [1, 2, 3]) {
        const h = setupGame(dodge, { level, seed });
        h.go();
        let finger = 180;
        h.down(finger, 400);
        for (let t = 0; t < h.duration + 100 && !h.judge.done; t += 16) {
          const { player, balls, width } = h.state();
          const danger = (x) =>
            balls.some(
              (b) =>
                b.y < player.y + 10 &&
                player.y - b.y < 330 &&
                Math.abs(b.x - x) < b.r + player.r + 14
            );
          if (danger(player.x)) {
            const options = [];
            for (let x = player.r + 2; x <= width - player.r - 2; x += 6)
              if (!danger(x)) options.push(x);
            if (options.length > 0) {
              // 공들과 가장 멀리 떨어진 곳으로(가까운 쪽을 조금 더 선호)
              const room = (x) =>
                Math.min(...balls.map((b) => Math.abs(b.x - x))) - 0.3 * Math.abs(x - player.x);
              const target = options.reduce((a, b) => (room(b) > room(a) ? b : a));
              finger += (target - player.x) / 1.15;
              h.move(finger, 400);
            }
          }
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
});

describe('눌러!', () => {
  test('필요한 만큼 연타하면 펑! 성공', () => {
    for (const level of [1, 6]) {
      const h = setupGame(pump, { level });
      h.go();
      const { needed } = h.state();
      for (let i = 0; i < needed + 3 && !h.judge.done; i += 1) {
        h.tap();
        h.advance(60);
      }
      assert.deepEqual(h.judge.verdict, { result: 'win', detail: '펑!', reason: 'win' });
    }
  });

  test('스페이스바 연타도 된다(누르고 있기는 한 번만)', () => {
    const h = setupGame(pump, { level: 1 });
    h.go();
    h.key(' ');
    h.key(' ', 'keyup');
    h.doc.dispatch('keydown', { key: ' ', code: 'Space', repeat: true });
    assert.equal(h.state().taps, 1);
  });

  test('모자라면 시간 초과 실패와 몇 번 눌렀는지 표시', () => {
    const h = setupGame(pump, { level: 1 });
    h.go();
    h.tap();
    h.tap();
    h.advance(h.duration + 20);
    assert.equal(h.judge.verdict.result, 'lose');
    assert.equal(h.judge.verdict.detail, `2 / ${h.state().needed}`);
  });

  test('단계가 오르면 쉬는 동안 바람이 빠진다', () => {
    const h = setupGame(pump, { level: 6 });
    h.go();
    h.tap();
    h.tap();
    h.advance(1000);
    assert.ok(h.state().air < 2);
  });
});

describe('멈춰!', () => {
  test('바늘이 초록 구역에 있을 때 탭하면 성공', () => {
    for (const level of [1, 6]) {
      for (const seed of [1, 2, 3]) {
        const h = setupGame(stop, { level, seed });
        h.go();
        const { zone } = h.state();
        h.until(() => {
          const { angle } = h.state();
          return angle > zone[0] + 1 && angle < zone[1] - 1;
        });
        h.tap();
        assert.deepEqual(h.judge.verdict, { result: 'win', detail: '딱!', reason: 'win' });
      }
    }
  });

  test('구역에 오기 전에 탭하면 빨랐어요, 지나서 탭하면 늦었어요', () => {
    const early = setupGame(stop, { level: 1, seed: 1 });
    early.go();
    early.advance(32);
    early.key(' ');
    assert.deepEqual(early.judge.verdict, { result: 'lose', detail: '빨랐어요', reason: 'lose' });

    const late = setupGame(stop, { level: 1, seed: 1 });
    late.go();
    const { zone } = late.state();
    late.until(() => late.state().angle > zone[1] + 3 && late.state().dir > 0);
    late.tap();
    assert.deepEqual(late.judge.verdict, { result: 'lose', detail: '늦었어요', reason: 'lose' });
  });

  test('단계가 오르면 초록 구역이 좁아진다', () => {
    const size = (level) => {
      const [a, b] = setupGame(stop, { level }).state().zone;
      return b - a;
    };
    assert.ok(size(6) < size(1));
  });

  test('최고 단계에서도 바늘이 초록을 지나는 시간이 0.06초 이상(사람이 맞출 수 있게)', () => {
    // 지나는 시간 = 초록 크기(°) ÷ 바늘 속도(°/초). 사람 타이밍 오차가 ±0.035초쯤이라 0.03초는 운에 가까움
    const windowMs = (level) => {
      const h = setupGame(stop, { level, seed: 1 });
      h.go();
      h.advance(160);
      const a = h.state().angle;
      h.advance(160);
      const speed = (h.state().angle - a) / 0.16; // 출발 직후라 아직 끝에서 튕기지 않음
      const [z0, z1] = h.state().zone;
      return ((z1 - z0) / speed) * 1000;
    };
    assert.ok(windowMs(6) >= 60, `6단계 ${windowMs(6).toFixed(0)}ms`);
    assert.ok(windowMs(1) >= 120, `1단계 ${windowMs(1).toFixed(0)}ms`);
    assert.ok(windowMs(6) < windowMs(1), '단계가 오르면 어려워짐');
  });
});
