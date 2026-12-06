// 도망쳐! — 조금 전 내 움직임을 그대로 따라오는 잔상에 닿지 않게 계속 움직이기(끝까지 버티면 성공)
// 잔상은 정해진 시간(1단계 1초) 전의 내 위치에 나타납니다. 멈추면 잡혀요.

import { clamp, distance } from '../lib/geometry.js';

const SCALE = 1.2; // 손가락이 움직인 거리 × 1.2만큼 움직임

export default {
  id: 'shadow',
  word: '도망쳐!',
  hint: '잔상에 닿지 않게 계속 움직이기',
  type: 'drag',
  time: { base: 2800, min: 2400 },
  timeoutResult: 'win',

  start(ctx) {
    const { width: w, height: h } = ctx;
    const g = ctx.canvas();
    const colors = {
      me: ctx.color('--blue', '#2563eb'),
      ghost: ctx.color('--purple', '#8b5cf6'),
      ink: ctx.color('--ink', '#222'),
      line: ctx.color('--line', '#ccc')
    };
    const r = 20;
    const delay = Math.round(ctx.tune(1000, 700)); // 잔상이 따라오는 시간 차(ms)
    const player = { x: w / 2, y: h * 0.55 };
    const trail = [{ t: 0, x: player.x, y: player.y }];
    let ghost = null;

    function pastPosition(t) {
      // trail에서 t 시점 위치(사이 값은 이어서 계산)
      let i = trail.length - 1;
      while (i > 0 && trail[i].t > t) i -= 1;
      const a = trail[i];
      const b = trail[i + 1];
      if (!b) return { x: a.x, y: a.y };
      const k = (t - a.t) / (b.t - a.t || 1);
      return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
    }

    function draw() {
      g.clearRect(0, 0, w, h);
      g.strokeStyle = colors.line;
      g.lineWidth = 2;
      g.strokeRect(8, 8, w - 16, h - 16);
      if (ghost) {
        g.globalAlpha = 0.55;
        g.fillStyle = colors.ghost;
        g.beginPath();
        g.arc(ghost.x, ghost.y, r, 0, Math.PI * 2);
        g.fill();
        g.globalAlpha = 1;
      }
      g.fillStyle = colors.me;
      g.beginPath();
      g.arc(player.x, player.y, r, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#fff';
      g.beginPath();
      g.arc(player.x - 7, player.y - 5, 4, 0, Math.PI * 2);
      g.arc(player.x + 7, player.y - 5, 4, 0, Math.PI * 2);
      g.fill();
    }

    ctx.onDrag({
      move(p, prev) {
        player.x = clamp(player.x + (p.x - prev.x) * SCALE, r + 8, w - r - 8);
        player.y = clamp(player.y + (p.y - prev.y) * SCALE, r + 8, h - r - 8);
      }
    });

    ctx.frame(() => {
      const now = ctx.elapsed();
      trail.push({ t: now, x: player.x, y: player.y });
      if (now >= delay) {
        ghost = pastPosition(now - delay);
        if (distance(ghost, player) < r * 2 - 4) {
          draw();
          ctx.sound('hit');
          ctx.lose('잡혔어요');
          return;
        }
      }
      draw();
    });

    draw();
    ctx.expose(() => ({
      player: { ...player },
      shadow: ghost && { ...ghost },
      delay,
      scale: SCALE,
      now: ctx.elapsed()
    }));
  }
};
