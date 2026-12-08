// 피해! — 떨어지는 공을 드래그로 피해 끝까지 버티기(시간이 다 되면 성공)
// 공은 두 가지가 번갈아 떨어집니다.
// - 조준 공: 떨어지기 시작할 때 내 위치를 겨냥 → 가만히 있으면 맞음
// - 예측 공: 지금 움직이는 빠르기 그대로 가면 공이 닿을 때 내가 있을 곳을 겨냥 → 한쪽으로 계속 가면 맞음
// 그래서 공을 보고 멈추거나 방향을 바꿔야 합니다.
// 손가락이 공을 가리지 않게, 손가락이 움직인 만큼만 캐릭터가 따라 움직입니다(어디를 잡아도 됨).

import { clamp } from '../lib/geometry.js';

export default {
  id: 'dodge',
  word: '피해!',
  hint: '좌우로 끌어서 공 피하기',
  type: 'drag',
  time: { base: 2600, min: 2200 },
  // 최고 배속: 사람 흉내 봇 6단계 성공률 1배 99% → 2.0배 87%(README 표)
  speedCap: 2,
  timeoutResult: 'win',

  start(ctx) {
    const { width: w, height: h } = ctx;
    const g = ctx.canvas();
    const colors = {
      ink: ctx.color('--ink', '#222'),
      ball: ctx.color('--bad', '#e11d48'),
      player: ctx.color('--blue', '#2563eb'),
      line: ctx.color('--line', '#ccc')
    };
    const player = { x: w / 2, y: h * 0.86, r: 18 };
    const balls = [];
    const speed = ctx.tune(430, 600); // px/초
    const every = ctx.tune(420, 280); // 몇 ms마다 하나씩
    let velocity = 0; // 캐릭터의 좌우 빠르기(px/초, 최근 0.15초 평균)
    let lastX = player.x;
    let count = 0;

    function spawn() {
      const r = ctx.random(13, 22);
      const vy = speed * ctx.random(0.9, 1.1);
      const lead = count % 2 === 1; // 두 번째 공마다 예측 공
      count += 1;
      const fall = (player.y + r) / vy; // 캐릭터 높이까지 떨어지는 시간(초)
      const aim = lead ? player.x + velocity * fall : player.x;
      const x = clamp(aim + ctx.random(-18, 18), r, w - r); // 약간 흔들림
      balls.push({ x, y: -r, r, vy, lead });
    }

    function draw() {
      g.clearRect(0, 0, w, h);
      g.strokeStyle = colors.line;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(0, player.y + player.r + 8);
      g.lineTo(w, player.y + player.r + 8);
      g.stroke();
      g.fillStyle = colors.ball;
      for (const b of balls) {
        g.beginPath();
        g.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = colors.player;
      g.beginPath();
      g.arc(player.x, player.y, player.r, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = colors.ink;
      g.beginPath();
      g.arc(player.x - 6, player.y - 4, 3, 0, Math.PI * 2);
      g.arc(player.x + 6, player.y - 4, 3, 0, Math.PI * 2);
      g.fill();
    }

    ctx.onDrag({
      move(p, prev) {
        player.x = clamp(player.x + (p.x - prev.x) * 1.15, player.r, w - player.r);
      }
    });

    ctx.after(0, spawn); // 시작하자마자 첫 공
    ctx.every(every, spawn);
    ctx.frame((dt) => {
      if (dt > 0) {
        velocity += ((player.x - lastX) / dt - velocity) * Math.min(1, dt / 0.15);
        lastX = player.x;
      }
      for (const b of balls) b.y += b.vy * dt;
      for (let i = balls.length - 1; i >= 0; i -= 1)
        if (balls[i].y - balls[i].r > h) balls.splice(i, 1);
      draw();
      const hit = balls.some(
        (b) => Math.hypot(b.x - player.x, b.y - player.y) < b.r + player.r - 3
      );
      if (hit) {
        ctx.sound('hit');
        ctx.lose('맞았어요');
      }
    });

    draw();
    ctx.expose(() => ({
      player: { ...player },
      balls: balls.map((b) => ({ ...b })),
      velocity,
      width: w
    }));
  }
};
