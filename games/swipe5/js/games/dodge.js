// 피해! — 떨어지는 공을 드래그로 피해 끝까지 버티기(시간이 다 되면 성공)
// 공은 떨어지기 시작할 때 내 위치를 겨냥하므로, 가만히 있으면 맞습니다.
// 손가락이 공을 가리지 않게, 손가락이 움직인 만큼만 캐릭터가 따라 움직입니다(어디를 잡아도 됨).

import { clamp } from '../lib/geometry.js';

export default {
  id: 'dodge',
  word: '피해!',
  hint: '좌우로 끌어서 공 피하기',
  type: 'drag',
  time: { base: 2600, min: 2200 },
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

    function spawn() {
      const r = ctx.random(13, 22);
      // 지금 내 위치를 겨냥(약간 흔들림)
      const x = clamp(player.x + ctx.random(-18, 18), r, w - r);
      balls.push({ x, y: -r, r, vy: speed * ctx.random(0.9, 1.1) });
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
      width: w
    }));
  }
};
