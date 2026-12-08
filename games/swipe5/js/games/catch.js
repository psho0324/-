// 받아! — 떨어지는 과일을 바구니로 전부 받기(하나라도 놓치면 실패)
// 바구니는 손가락이 움직인 만큼 따라 움직입니다(화면 어디를 잡아도 됨).

import { clamp } from '../lib/geometry.js';

const FRUIT_COLORS = ['--bad', '--warn', '--yellow', '--purple', '--good'];

export default {
  id: 'catch',
  word: '받아!',
  hint: '바구니로 과일 다 받기',
  type: 'drag',
  time: { base: 3600, min: 2800 },
  // 최고 배속: 사람 흉내 봇 6단계 성공률 1배 100% → 1.6배 89%(README 표)
  speedCap: 1.6,

  start(ctx) {
    const { width: w, height: h } = ctx;
    const g = ctx.canvas();
    const colors = {
      ink: ctx.color('--ink', '#222'),
      basket: ctx.color('--warn', '#f59e0b'),
      leaf: ctx.color('--good', '#16a34a'),
      fruit: FRUIT_COLORS.map((name) => ctx.color(name, '#e11d48'))
    };
    const basket = { x: w / 2, y: h * 0.84, w: ctx.tune(124, 80) };
    const count = ctx.tuneInt(3, 5);
    const fall = ctx.tune(1150, 680); // 위에서 바구니까지 떨어지는 시간(ms)
    const gap = clamp((ctx.duration - 300 - fall - 100) / Math.max(1, count - 1), 380, 700);
    const fruits = [];
    let x = ctx.random(40, w - 40);
    for (let i = 0; i < count; i += 1) {
      if (i > 0) x = clamp(x + ctx.random(-w * 0.55, w * 0.55), 28, w - 28);
      const spawnAt = 100 + i * gap;
      fruits.push({
        x,
        y: -20,
        spawnAt,
        landAt: Math.round(spawnAt + fall),
        state: 'falling',
        color: i
      });
    }
    let caught = 0;

    function draw() {
      g.clearRect(0, 0, w, h);
      for (const f of fruits) {
        if (f.state === 'caught' || f.y < -18) continue;
        g.fillStyle = colors.fruit[f.color % colors.fruit.length];
        g.beginPath();
        g.arc(f.x, f.y, 17, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = colors.leaf;
        g.beginPath();
        g.ellipse(f.x + 6, f.y - 18, 7, 4, -0.5, 0, Math.PI * 2);
        g.fill();
      }
      const half = basket.w / 2;
      g.fillStyle = colors.basket;
      g.beginPath();
      g.moveTo(basket.x - half, basket.y);
      g.lineTo(basket.x + half, basket.y);
      g.lineTo(basket.x + half * 0.75, basket.y + 46);
      g.lineTo(basket.x - half * 0.75, basket.y + 46);
      g.closePath();
      g.fill();
      g.strokeStyle = colors.ink;
      g.lineWidth = 3;
      g.stroke();
    }

    ctx.onDrag({
      move(p, prev) {
        basket.x = clamp(basket.x + (p.x - prev.x) * 1.1, basket.w / 2, w - basket.w / 2);
      }
    });

    ctx.frame(() => {
      const now = ctx.elapsed();
      for (const f of fruits) {
        if (f.state !== 'falling') continue;
        const k = (now - f.spawnAt) / fall;
        f.y = -20 + (basket.y + 20) * Math.max(0, k);
        if (now < f.landAt) continue;
        if (Math.abs(f.x - basket.x) <= basket.w / 2 + 6) {
          f.state = 'caught';
          caught += 1;
          ctx.sound('pop');
          if (caught === fruits.length) {
            draw();
            ctx.win('다 받았다!');
            return;
          }
        } else {
          f.state = 'missed';
          draw();
          ctx.sound('miss');
          ctx.lose('놓쳤어요');
          return;
        }
      }
      draw();
    });

    draw();
    ctx.expose(() => ({
      basket: { ...basket },
      fruits: fruits.map(({ x: fx, y, landAt, state }) => ({ x: fx, y, landAt, state })),
      now: ctx.elapsed()
    }));
  }
};
