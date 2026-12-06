// 막아! — 공이 왼쪽·오른쪽에서 날아옵니다. 오는 쪽 화면을 탭하면 그쪽 방패가 0.3초 켜집니다.
// 미리 눌러 두기는 안 됩니다(방패는 0.3초만, 한 번 쓰면 잠깐 쉼). 단계마다 공 1개 → 3개. PC는 ←·→

const SHIELD_MS = 300;
const COOLDOWN_MS = 200;
const GAP_MS = 620; // 공 사이 최소 간격(방패 + 쉼보다 길게)

export default {
  id: 'block',
  word: '막아!',
  hint: '공이 오는 쪽을 탭',
  type: 'tap',
  time: { base: 3000, min: 2400 },
  styles: `
    .game--block .block-hero { fill: var(--blue); }
    .game--block .block-eye { fill: #fff; }
    .game--block .block-shield { fill: none; stroke: var(--good); stroke-width: 12; stroke-linecap: round; opacity: 0; }
    .game--block .block-shield.is-up { opacity: 1; }
    .game--block .block-ball { fill: var(--bad); }
    .game--block .block-ball.is-blocked { fill: var(--muted); opacity: 0.4; }
    .game--block .block-half { fill: var(--ink); opacity: 0; }
    .game--block .block-half.is-hit { opacity: 0.1; }
    .game--block .block-divider { stroke: var(--line); stroke-width: 3; stroke-dasharray: 10 10; }
  `,

  start(ctx) {
    const { width: w, height: h } = ctx;
    const cy = h * 0.48;
    const cx = w / 2;
    const reach = 58; // 중심에서 방패까지 거리
    const travel = ctx.tune(950, 620); // 화면 끝에서 방패까지 걸리는 시간
    const count = ctx.byLevel([1, 1, 2, 2, 3, 3]);
    const balls = [];
    let arriveAt = ctx.random(100, 250) + travel;
    for (let i = 0; i < count; i += 1) {
      const side = ctx.chance(0.5) ? 'left' : 'right';
      balls.push({
        side,
        arriveAt: Math.round(arriveAt),
        state: 'flying',
        spawnAt: arriveAt - travel
      });
      arriveAt += GAP_MS + ctx.random(0, 80);
    }

    const scene = ctx.scene();
    const halves = {
      left: ctx.svg('rect', { x: 0, y: 0, width: w / 2, height: h, class: 'block-half' }, scene),
      right: ctx.svg(
        'rect',
        { x: w / 2, y: 0, width: w / 2, height: h, class: 'block-half' },
        scene
      )
    };
    ctx.svg('line', { x1: cx, y1: 0, x2: cx, y2: h, class: 'block-divider' }, scene);
    ctx.svg('circle', { cx, cy, r: 34, class: 'block-hero' }, scene);
    ctx.svg('circle', { cx: cx - 11, cy: cy - 6, r: 5, class: 'block-eye' }, scene);
    ctx.svg('circle', { cx: cx + 11, cy: cy - 6, r: 5, class: 'block-eye' }, scene);
    const arc = (sign) =>
      `M${cx + sign * reach * 0.6} ${cy - reach * 0.8} Q${cx + sign * reach * 1.15} ${cy} ${cx + sign * reach * 0.6} ${cy + reach * 0.8}`;
    const shields = {
      left: ctx.svg('path', { d: arc(-1), class: 'block-shield' }, scene),
      right: ctx.svg('path', { d: arc(1), class: 'block-shield' }, scene)
    };
    const dots = balls.map(() =>
      ctx.svg('circle', { cx: -40, cy, r: 16, class: 'block-ball' }, scene)
    );

    let shield = { side: null, until: -1 };
    let readyAt = 0;
    let blocked = 0;

    function raise(side) {
      const now = ctx.elapsed();
      halves[side].classList.add('is-hit');
      ctx.after(120, () => halves[side].classList.remove('is-hit'));
      if (now < readyAt) return; // 쉬는 중
      shield = { side, until: now + SHIELD_MS };
      readyAt = shield.until + COOLDOWN_MS;
      shields[side].classList.add('is-up');
      ctx.after(SHIELD_MS, () => shields[side].classList.remove('is-up'));
      ctx.sound('swish');
    }

    function draw(now) {
      balls.forEach((ball, i) => {
        const edge = ball.side === 'left' ? -20 : w + 20;
        const stop = ball.side === 'left' ? cx - reach - 16 : cx + reach + 16;
        const k = Math.min(1, Math.max(0, (now - ball.spawnAt) / travel));
        let x = edge + (stop - edge) * k;
        if (ball.state === 'blocked') x = edge + (stop - edge) * Math.max(0, 2 - k * 1.2);
        dots[i].setAttribute('cx', x.toFixed(1));
      });
    }

    ctx.frame(() => {
      const now = ctx.elapsed();
      for (const ball of balls) {
        if (ball.state !== 'flying' || now < ball.arriveAt) continue;
        const covered = shield.side === ball.side && now <= shield.until + 16;
        if (!covered) {
          ball.state = 'hit';
          draw(now);
          ctx.sound('hit');
          ctx.lose('막지 못했어요');
          return;
        }
        ball.state = 'blocked';
        dots[balls.indexOf(ball)].classList.add('is-blocked');
        blocked += 1;
        ctx.sound('block');
        if (blocked === balls.length) ctx.win('다 막았다!');
      }
      draw(now);
    });

    ctx.onPointerDown((p) => raise(p.x < w / 2 ? 'left' : 'right'));
    ctx.onKey(['ArrowLeft', 'ArrowRight'], (event) =>
      raise(event.key === 'ArrowLeft' ? 'left' : 'right')
    );
    draw(0);
    ctx.expose(() => ({
      balls: balls.map(({ side, arriveAt: at, state }) => ({ side, arriveAt: at, state })),
      now: ctx.elapsed(),
      shield,
      blocked
    }));
  }
};
