// 넣어! — 공을 위로 튕겨(스와이프) 골대에 넣기. 튕긴 방향으로 날아갑니다.
// 3단계부터 골대가 좌우로 움직이고, 단계가 오르면 골대가 좁아집니다. PC는 ↑ 키로 똑바로 슛.

const FLIGHT_MS = 420;

export default {
  id: 'shoot',
  word: '넣어!',
  hint: '위로 튕겨 골대에 쏙',
  type: 'swipe',
  time: { base: 3000, min: 2200 },
  // 최고 배속: 사람 흉내 봇 6단계 성공률 1배 82% → 2.2배 73%(README 표)
  speedCap: 2.2,
  styles: `
    .game--shoot .shoot-net { fill: var(--surface-2); stroke: var(--muted); stroke-width: 2; }
    .game--shoot .shoot-post { fill: var(--ink); }
    .game--shoot .shoot-ball { fill: #fff; stroke: var(--ink); stroke-width: 3; }
    .game--shoot .shoot-patch { fill: var(--ink); }
    .game--shoot .shoot-aim { stroke: var(--muted); stroke-width: 3; stroke-dasharray: 4 10; stroke-linecap: round; }
    .game--shoot .shoot-note {
      position: absolute; left: 0; right: 0; bottom: 4%; margin: 0; text-align: center;
      font-size: 18px; font-weight: 800; color: var(--muted); pointer-events: none;
    }
  `,

  start(ctx) {
    const { width: w, height: h } = ctx;
    const ballR = 18;
    const ball = { x: w / 2, y: h * 0.8 };
    const goal = {
      x: w / 2,
      y: h * 0.16,
      w: ctx.tune(w * 0.5, w * 0.3),
      speed: ctx.byLevel([0, 0, 70, 100, 130, 160]),
      dir: ctx.chance(0.5) ? 1 : -1
    };
    if (goal.speed > 0) goal.x = ctx.random(goal.w / 2 + 10, w - goal.w / 2 - 10);
    const minX = goal.w / 2 + 10;
    const maxX = w - goal.w / 2 - 10;
    let shot = null; // { from, toX, at }

    function slide(x, d, dist) {
      let nx = x + d * dist;
      let nd = d;
      for (let i = 0; i < 4 && (nx < minX || nx > maxX); i += 1) {
        if (nx > maxX) {
          nx = 2 * maxX - nx;
          nd = -1;
        } else {
          nx = 2 * minX - nx;
          nd = 1;
        }
      }
      return [nx, nd];
    }

    const scene = ctx.scene();
    const goalGroup = ctx.svg('g', {}, scene);
    ctx.svg(
      'rect',
      { x: -goal.w / 2, y: -34, width: goal.w, height: 34, class: 'shoot-net' },
      goalGroup
    );
    ctx.svg(
      'rect',
      { x: -goal.w / 2 - 6, y: -40, width: 8, height: 46, class: 'shoot-post' },
      goalGroup
    );
    ctx.svg(
      'rect',
      { x: goal.w / 2 - 2, y: -40, width: 8, height: 46, class: 'shoot-post' },
      goalGroup
    );
    ctx.svg(
      'line',
      { x1: ball.x, y1: ball.y - 30, x2: ball.x, y2: ball.y - 110, class: 'shoot-aim' },
      scene
    );
    const ballGroup = ctx.svg('g', {}, scene);
    ctx.svg('circle', { cx: 0, cy: 0, r: ballR, class: 'shoot-ball' }, ballGroup);
    ctx.svg('circle', { cx: 0, cy: 0, r: 6, class: 'shoot-patch' }, ballGroup);
    ctx.el('p', { className: 'shoot-note', text: '공을 위로 휙' });
    let ballPos = { ...ball };

    function draw() {
      goalGroup.setAttribute('transform', `translate(${goal.x.toFixed(1)} ${goal.y})`);
      const scale = shot ? 1 - 0.4 * Math.min(1, (ctx.elapsed() - shot.at) / FLIGHT_MS) : 1;
      ballGroup.setAttribute(
        'transform',
        `translate(${ballPos.x.toFixed(1)} ${ballPos.y.toFixed(1)}) scale(${scale.toFixed(2)})`
      );
    }

    function fire(dx, dy) {
      if (shot) return;
      const toX = ball.x + (dx / -dy) * (ball.y - goal.y);
      shot = { toX, at: ctx.elapsed() };
      ctx.sound('swish');
    }

    ctx.onSwipe(
      (dir, info) => {
        if (info.key) {
          if (dir === 'up') fire(0, -1);
          return;
        }
        // 위쪽으로 튕긴 것만 슛(옆·아래는 무시)
        if (info.dy < 0 && Math.abs(info.dx) <= Math.abs(info.dy) * 1.5) fire(info.dx, info.dy);
      },
      { min: 40 }
    );

    ctx.frame((dt) => {
      if (goal.speed > 0) [goal.x, goal.dir] = slide(goal.x, goal.dir, goal.speed * dt);
      if (shot) {
        const k = Math.min(1, (ctx.elapsed() - shot.at) / FLIGHT_MS);
        ballPos = { x: ball.x + (shot.toX - ball.x) * k, y: ball.y + (goal.y - 14 - ball.y) * k };
        if (k >= 1) {
          draw();
          if (Math.abs(shot.toX - goal.x) <= goal.w / 2 - ballR * 0.5) {
            ctx.sound('pop');
            ctx.win('골인!');
          } else {
            ctx.sound('miss');
            ctx.lose('빗나갔어요');
          }
          return;
        }
      }
      draw();
    });

    draw();
    ctx.expose(() => ({
      ball,
      goal: { ...goal },
      flight: FLIGHT_MS,
      shot: shot !== null,
      // 지금 쏘면 공이 닿을 때 골대 가운데 위치
      arrivalGoalX:
        goal.speed > 0 ? slide(goal.x, goal.dir, (goal.speed * FLIGHT_MS) / 1000)[0] : goal.x
    }));
  }
};
