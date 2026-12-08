// 도망쳐! — 별을 하나씩 먹으면서, 조금 전 내 움직임을 그대로 따라오는 잔상에 닿지 않기
// 잔상은 정해진 시간(1단계 1초) 전의 내 위치에 나타납니다. 멈추면 잡혀요.
// 별은 하나씩 나타나고(먹으면 다음 별), 정해진 개수를 다 먹으면 성공, 시간이 다 되면 실패.
// 별이 내 뒤쪽(잔상 쪽)에 나오기도 해서 돌아서 가야 합니다. 그래서 아무 모양이나 그리며
// 버티기만 해서는 이길 수 없습니다(예전에는 멈추지만 않으면 이겼음).

import { clamp, distance } from '../lib/geometry.js';

const SCALE = 1.2; // 손가락이 움직인 거리 × 1.2만큼 움직임
const STAR = 14; // 별 반지름(px)
const NEAR = 110; // 새 별은 내게서 이만큼 이상(px)
const FAR = 230; // 이만큼 이하 떨어진 곳에
const TRAIL_GAP = 50; // 잔상이 곧 지나갈 길에서 떨어진 거리(px)

export default {
  id: 'shadow',
  word: '도망쳐!',
  hint: '별 먹으면서 잔상 피하기',
  type: 'drag',
  time: { base: 2800, min: 2400 },
  // 최고 배속: 사람 흉내 봇 6단계 성공률 1배 91% → 1.6배 79%(README 표)
  speedCap: 1.6,

  start(ctx) {
    const { width: w, height: h } = ctx;
    const g = ctx.canvas();
    const colors = {
      me: ctx.color('--blue', '#2563eb'),
      ghost: ctx.color('--purple', '#8b5cf6'),
      ink: ctx.color('--ink', '#222'),
      line: ctx.color('--line', '#ccc'),
      muted: ctx.color('--muted', '#888'),
      star: ctx.color('--warn', '#f59e0b')
    };
    const r = 20;
    const delay = Math.round(ctx.tune(1000, 700)); // 잔상이 따라오는 시간 차(ms)
    const needed = Math.round(ctx.tune(2, 3)); // 먹어야 할 별 개수
    const player = { x: w / 2, y: h * 0.55 };
    const trail = [{ t: 0, x: player.x, y: player.y }];
    let ghost = null;
    let eaten = 0;
    let star = null;

    // 새 별 자리: 내게서 NEAR~FAR, 잔상이 곧 지나갈 길(지난 delay 동안 내가 간 길)에서 떨어진 곳.
    // 맞는 곳을 못 찾으면 그중 가장 나은 곳
    function placeStar() {
      const now = ctx.elapsed();
      const ahead = trail.filter((p) => p.t >= now - delay - 100);
      const left = 8 + STAR + 6;
      const top = 48; // 위쪽 별 개수 표시와 겹치지 않게
      let best = null;
      let bestScore = -Infinity;
      for (let i = 0; i < 40; i += 1) {
        const p = { x: ctx.random(left, w - left), y: ctx.random(top, h - left) };
        const d = distance(p, player);
        const gap = Math.min(...ahead.map((q) => distance(p, q)));
        const score = Math.min(gap, TRAIL_GAP) - Math.max(0, NEAR - d) - Math.max(0, d - FAR);
        if (score > bestScore) [best, bestScore] = [p, score];
        if (d >= NEAR && d <= FAR && gap >= TRAIL_GAP) break;
      }
      star = best;
    }

    function starPath(x, y, outer) {
      g.beginPath();
      for (let i = 0; i < 10; i += 1) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const len = i % 2 === 0 ? outer : outer * 0.45;
        const px = x + Math.cos(a) * len;
        const py = y + Math.sin(a) * len;
        if (i === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.closePath();
    }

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
      // 위쪽 가운데: 먹은 별(칠함)과 남은 별(테두리)
      for (let i = 0; i < needed; i += 1) {
        starPath(w / 2 + (i - (needed - 1) / 2) * 24, 28, 9);
        if (i < eaten) {
          g.fillStyle = colors.star;
          g.fill();
        } else {
          g.strokeStyle = colors.muted;
          g.stroke();
        }
      }
      if (star) {
        starPath(star.x, star.y, STAR + 3);
        g.fillStyle = colors.star;
        g.fill();
      }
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

    ctx.onTimeout(() => ctx.lose(`별 ${eaten}/${needed}`));

    ctx.frame(() => {
      const now = ctx.elapsed();
      trail.push({ t: now, x: player.x, y: player.y });
      if (star && distance(star, player) < r + STAR) {
        eaten += 1;
        ctx.sound('pop');
        if (eaten >= needed) {
          star = null;
          draw();
          ctx.win('별 다 모음!');
          return;
        }
        placeStar();
      }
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

    placeStar();
    draw();
    ctx.expose(() => ({
      player: { ...player },
      shadow: ghost && { ...ghost },
      star: star && { ...star },
      eaten,
      needed,
      delay,
      scale: SCALE,
      now: ctx.elapsed()
    }));
  }
};
