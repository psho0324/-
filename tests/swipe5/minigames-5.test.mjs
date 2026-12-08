// 미니게임 5차(도망쳐·밀어·넣어·돌려): 성공과 실패 판정

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import dial from '../../games/swipe5/js/games/dial.js';
import shadow from '../../games/swipe5/js/games/shadow.js';
import shoot from '../../games/swipe5/js/games/shoot.js';
import swipe from '../../games/swipe5/js/games/swipe.js';
import { colorDistance, VISIONS } from './helpers/color-vision.mjs';
import { setupGame } from './helpers/harness.mjs';
import { blend, resolveColor, THEMES } from './helpers/theme.mjs';

describe('도망쳐!', () => {
  // 캐릭터가 path(t)를 따라가도록 손가락을 움직임(별은 보지 않음). 판정을 돌려줌
  function follow(level, seed, path) {
    const h = setupGame(shadow, { level, seed });
    h.go();
    const { scale } = h.state();
    let finger = { x: 180, y: 300 };
    h.down(finger.x, finger.y);
    for (let t = 16; t < h.duration + 100 && !h.judge.done; t += 16) {
      const want = path(t / 1000);
      const now = h.state().player;
      finger = { x: finger.x + (want.x - now.x) / scale, y: finger.y + (want.y - now.y) / scale };
      h.move(finger.x, finger.y);
      h.advance(16);
    }
    return h.judge.verdict;
  }

  // 사람처럼 별 쫓기: 캐릭터는 초당 speed px까지만, 새 별이 보이고 0.2초 뒤에야 방향을 틀고,
  // 잔상이 90px 안에 들어오면 잔상 반대쪽으로 비켜 감
  // clock: 배속(게임 시간이 빨리 흐름). 사람의 반응·움직임은 실제 시간 그대로
  function chaseStars(level, seed, speed = 450, clock = 1) {
    const h = setupGame(shadow, { level, seed, speed: clock });
    h.go();
    const { scale } = h.state();
    let finger = { x: 180, y: 300 };
    let dir = { x: 0, y: -1 };
    let seen = null;
    let seenAt = 0;
    h.down(finger.x, finger.y);
    for (let t = 0; t < h.duration + 100 && !h.judge.done; t += 16) {
      const { player, star, shadow: ghost } = h.state();
      if (star && (!seen || star.x !== seen.x || star.y !== seen.y)) {
        seen = star;
        seenAt = t;
      }
      if (star && t - seenAt >= 200) {
        let want = { x: star.x - player.x, y: star.y - player.y };
        let n = Math.hypot(want.x, want.y) || 1;
        want = { x: want.x / n, y: want.y / n };
        const d = ghost ? Math.hypot(player.x - ghost.x, player.y - ghost.y) : Infinity;
        if (d > 0 && d < 90) {
          const k = ((90 - d) / 90) * 2;
          want = {
            x: want.x + ((player.x - ghost.x) / d) * k,
            y: want.y + ((player.y - ghost.y) / d) * k
          };
        }
        n = Math.hypot(want.x, want.y) || 1;
        dir = { x: want.x / n, y: want.y / n };
      }
      const step = speed * 0.016;
      finger = { x: finger.x + (dir.x * step) / scale, y: finger.y + (dir.y * step) / scale };
      h.move(finger.x, finger.y);
      h.advance(16);
    }
    return h.judge.verdict;
  }

  test('별을 하나씩 다 먹으면 성공(먹으면 다음 별이 나타남)', () => {
    for (const level of [1, 6]) {
      for (const seed of [1, 2]) {
        const h = setupGame(shadow, { level, seed });
        h.go();
        const { needed, scale } = h.state();
        assert.ok(needed >= 2, `별 ${needed}개`);
        let finger = { x: 180, y: 300 };
        h.down(finger.x, finger.y);
        const stars = [];
        for (let t = 0; t < h.duration && !h.judge.done; t += 16) {
          const { player, star, eaten } = h.state();
          if (stars.length === eaten) stars.push({ ...star });
          // 별 쪽으로 곧장(한 번에 최대 8px)
          const dx = star.x - player.x;
          const dy = star.y - player.y;
          const k = Math.min(1, 8 / (Math.hypot(dx, dy) || 1));
          finger = { x: finger.x + (dx * k) / scale, y: finger.y + (dy * k) / scale };
          h.move(finger.x, finger.y);
          h.advance(16);
        }
        assert.equal(h.state().eaten, needed, `L${level} seed${seed}`);
        assert.equal(new Set(stars.map((p) => `${p.x},${p.y}`)).size, needed, '별마다 다른 곳');
        assert.deepEqual(h.judge.verdict, { result: 'win', detail: '별 다 모음!', reason: 'win' });
      }
    }
  });

  test('별을 보지 않고 네모·원을 그리며 버티기만 해서는 성공할 수 없다', () => {
    // 예전에는 잔상이 늘 내 뒤를 따라오기만 해서, 멈추지 않고 아무 모양이나 그리면 100% 성공
    const square = (speed) => (t) => {
      const corners = [
        [60, 100],
        [300, 100],
        [300, 500],
        [60, 500]
      ];
      let d = (speed * t) % 1280;
      for (let i = 0; i < 4; i += 1) {
        const [a, b] = [corners[i], corners[(i + 1) % 4]];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (d <= len)
          return { x: a[0] + ((b[0] - a[0]) * d) / len, y: a[1] + ((b[1] - a[1]) * d) / len };
        d -= len;
      }
      return { x: 60, y: 100 };
    };
    const circle = (radius, speed) => (t) => ({
      x: 180 + radius * Math.cos((speed * t) / radius),
      y: 300 + radius * Math.sin((speed * t) / radius)
    });
    const ways = [square(250), square(450), circle(60, 250), circle(110, 300), circle(150, 450)];
    for (let level = 1; level <= 6; level += 1) {
      let wins = 0;
      let runs = 0;
      for (let seed = 1; seed <= 20; seed += 1) {
        for (const way of ways) {
          runs += 1;
          if (follow(level, seed, way).result === 'win') wins += 1;
        }
      }
      assert.ok(wins / runs <= 0.1, `L${level}: 보지 않고 ${wins}/${runs}판 성공`);
    }
  });

  test('사람 속도로 별을 쫓고 잔상을 비켜 가면 단계마다 거의 다 성공(별이 늘 닿을 만한 곳)', () => {
    for (let level = 1; level <= 6; level += 1) {
      let wins = 0;
      for (let seed = 1; seed <= 40; seed += 1)
        if (chaseStars(level, seed).result === 'win') wins += 1;
      assert.ok(wins >= 36, `L${level}: 사람처럼 쫓아서 ${wins}/40판 성공`);
    }
  });

  test('시간 안에 별을 다 못 먹으면 먹은 개수를 알려 주며 실패', () => {
    const h = setupGame(shadow, { level: 1, seed: 1 });
    h.go();
    h.down(180, 300);
    // 별에서 먼 쪽으로 좌우만 오가며 잔상은 피함(별은 안 먹음)
    for (let t = 16; t < h.duration + 100 && !h.judge.done; t += 16) {
      h.move(180 + 120 * Math.sin(t / 250), 300 + 60 * Math.cos(t / 250));
      h.advance(16);
    }
    const { eaten, needed } = h.state();
    assert.ok(eaten < needed);
    assert.deepEqual(h.judge.verdict, {
      result: 'lose',
      detail: `별 ${eaten}/${needed}`,
      reason: 'lose'
    });
  });

  test('가만히 있으면 잔상이 나타나 잡힌다', () => {
    const h = setupGame(shadow, { level: 1, seed: 1 });
    h.go();
    assert.equal(h.state().shadow, null, '처음에는 잔상이 없음');
    h.advance(h.duration);
    assert.deepEqual(h.judge.verdict, { result: 'lose', detail: '잡혔어요', reason: 'lose' });
  });

  test('색약인 사람 눈으로도 나와 잔상이 구분되고, 잔상이 바탕에서 보인다(밝은·어두운 화면)', () => {
    for (const [scheme, theme] of Object.entries(THEMES)) {
      const h = setupGame(shadow, { level: 1, seed: 1, cssVars: theme });
      h.go();
      h.down(100, 300);
      h.move(220, 300); // 오른쪽으로 크게 옮겨 잔상과 떨어지게
      h.until(() => h.state().shadow);
      const { player, shadow: ghost } = h.state();
      assert.ok(Math.hypot(player.x - ghost.x, player.y - ghost.y) > 40, '나와 잔상이 떨어져 있음');
      assert.equal(h.judge.done, false);

      // 마지막 장면에서 그 위치에 칠한 원의 색을, 투명도만큼 바탕과 섞은 실제 화면 색으로
      const brush = h.root.querySelector('canvas').getContext();
      const bg = theme['--bg'];
      const shown = (p) => {
        const disc = brush.painted.find(
          (x) =>
            x.op === 'fill' && x.arcs.some((a) => a.r >= 15 && Math.hypot(a.x - p.x, a.y - p.y) < 1)
        );
        assert.ok(disc, `${scheme}: (${p.x}, ${p.y})에 칠한 원`);
        return blend(resolveColor(disc.style, theme), disc.alpha, bg);
      };
      const me = shown(player);
      const shade = shown(ghost);
      for (const vision of VISIONS) {
        const apart = colorDistance(me, shade, vision);
        assert.ok(apart >= 0.12, `${scheme} ${vision}: 나-잔상 거리 ${apart.toFixed(3)}`);
        const seen = colorDistance(shade, bg, vision);
        assert.ok(seen >= 0.12, `${scheme} ${vision}: 잔상-바탕 거리 ${seen.toFixed(3)}`);
      }
    }
  });

  test('색약인 사람 눈으로도 별이 바탕·나·잔상과 구분된다(밝은·어두운 화면)', () => {
    for (const [scheme, theme] of Object.entries(THEMES)) {
      const h = setupGame(shadow, { level: 1, seed: 1, cssVars: theme });
      h.go();
      h.advance(32);
      const brush = h.root.querySelector('canvas').getContext();
      // 별은 원(arc)이 아닌 꼭짓점 선으로 칠함
      const fills = brush.painted.filter((x) => x.op === 'fill' && x.arcs.length === 0);
      assert.ok(fills.length > 0, `${scheme}: 별을 칠함`);
      const bg = theme['--bg'];
      const others = {
        바탕: bg,
        나: resolveColor('var(--blue)', theme),
        잔상: blend(resolveColor('var(--purple)', theme), 0.55, bg)
      };
      for (const fill of fills) {
        const star = blend(resolveColor(fill.style, theme), fill.alpha, bg);
        for (const [name, other] of Object.entries(others))
          for (const vision of VISIONS) {
            const d = colorDistance(star, other, vision);
            assert.ok(d >= 0.12, `${scheme} ${vision}: 별-${name} 거리 ${d.toFixed(3)}`);
          }
      }
    }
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

describe('돌려! (금고 다이얼)', () => {
  /** 다이얼 가장자리를 잡고 deg만큼 돌리기(+는 시계 방향). release=false면 손을 떼지 않음 */
  function turn(h, deg, { release = true } = {}) {
    const { center } = h.state();
    const r = 100;
    const steps = Math.max(2, Math.ceil(Math.abs(deg) / 6));
    const start = -Math.PI / 2;
    const at = (i) => {
      const a = start + (((deg * i) / steps) * Math.PI) / 180;
      return { x: center.x + Math.cos(a) * r, y: center.y + Math.sin(a) * r };
    };
    h.down(at(0).x, at(0).y);
    for (let i = 1; i <= steps; i += 1) {
      h.move(at(i).x, at(i).y);
      h.advance(8);
    }
    if (release) h.up(at(steps).x, at(steps).y);
  }

  /** 지금 목표 숫자를 ▼에 맞추고 떼기 */
  const align = (h) => turn(h, -h.state().offset);

  test('빨간 숫자를 ▼에 맞추고 떼면 열린다(최고 단계는 숫자 두 개를 차례로)', () => {
    for (const level of [1, 3, 6]) {
      for (const seed of [1, 2, 3, 4]) {
        const h = setupGame(dial, { level, seed });
        h.go();
        const { steps } = h.state();
        for (let i = 0; i < steps && !h.judge.done; i += 1) align(h);
        assert.deepEqual(
          h.judge.verdict,
          { result: 'win', detail: '철컥!', reason: 'win' },
          `L${level} seed${seed}`
        );
      }
    }
    assert.equal(setupGame(dial, { level: 1 }).state().steps, 1);
    assert.equal(setupGame(dial, { level: 6 }).state().steps, 2);
  });

  test('다이얼은 손가락을 따라 돈다: 시계 방향으로 밀면 시계 방향', () => {
    const h = setupGame(dial, { level: 1, seed: 1 });
    h.go();
    turn(h, 50, { release: false });
    assert.ok(Math.abs(h.state().angle - 50) < 1, `angle ${h.state().angle}`);
    h.up();
    turn(h, -80);
    assert.ok(Math.abs(h.state().angle + 30) < 1);
  });

  test('맞는 동안 ▼가 초록으로 켜지고, 덜 맞춘 채 떼면 실패 없이 계속 맞출 수 있다', () => {
    const h = setupGame(dial, { level: 1, seed: 2 });
    h.go();
    const { offset, tolerance } = h.state();
    turn(h, -offset + Math.sign(offset) * (tolerance + 12));
    assert.equal(h.judge.done, false, '빗나간 채로 떼도 실패 아님');
    assert.equal(h.state().aligned, false);
    turn(h, -h.state().offset, { release: false });
    assert.equal(h.state().aligned, true);
    assert.ok(h.root.querySelector('.dial-pointer').classList.contains('is-aligned'));
    h.up();
    assert.equal(h.judge.verdict?.result, 'win');
  });

  test('목표는 ▼에서 두 칸 이상 떨어져 있고, 단계가 오르면 허용 오차가 줄어든다', () => {
    for (let seed = 1; seed <= 30; seed += 1) {
      const { offset } = setupGame(dial, { level: 6, seed }).state();
      assert.ok(Math.abs(offset) >= 72 && Math.abs(offset) <= 180, `seed ${seed}: ${offset}`);
    }
    assert.ok(
      setupGame(dial, { level: 6 }).state().tolerance <
        setupGame(dial, { level: 1 }).state().tolerance
    );
  });

  test('돌리지 않고 톡 치기만 하면 무시, 시간이 다 되면 못 열었어요', () => {
    const h = setupGame(dial, { level: 1, seed: 1 });
    h.go();
    const { center } = h.state();
    h.tap(center.x, center.y - 100);
    assert.equal(h.judge.done, false);
    h.advance(h.duration);
    assert.deepEqual(h.judge.verdict, { result: 'lose', detail: '못 열었어요', reason: 'lose' });
  });
});
