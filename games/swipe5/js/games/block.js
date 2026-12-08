// 막아! — 공이 왼쪽·오른쪽에서 날아옵니다. 오는 쪽 화면을 누르고 있는 동안 그쪽 방패가 켜져 있습니다.
// 손가락을 떼지 않고 반대쪽으로 밀면 방패도 옮겨 갑니다. 방패는 한쪽만(마지막에 누른 쪽).
// 단계마다 공 2개 → 4개, 양쪽에서 번갈아 오고 간격이 좁아집니다. PC는 ←·→를 누르고 있기.

const SIDES = ['left', 'right'];
const other = (side) => (side === 'left' ? 'right' : 'left');

export default {
  id: 'block',
  word: '막아!',
  hint: '공 오는 쪽을 꾹 누르고 있기',
  type: 'press',
  time: { base: 3000, min: 2400 },
  // 최고 배속: 사람 흉내 봇 6단계 성공률 1배 100% → 1.4배 85%(README 표)
  speedCap: 1.4,
  styles: `
    .game--block .block-hero { fill: var(--blue); }
    .game--block .block-eye { fill: #fff; }
    .game--block .block-shield { fill: none; stroke: var(--good); stroke-width: 12; stroke-linecap: round; opacity: 0; }
    .game--block .block-shield.is-up { opacity: 1; }
    .game--block .block-ball { fill: var(--bad); }
    .game--block .block-ball.is-blocked { fill: var(--muted); opacity: 0.4; }
    .game--block .block-half { fill: var(--ink); opacity: 0; }
    .game--block .block-half.is-held { opacity: 0.08; }
    .game--block .block-divider { stroke: var(--line); stroke-width: 3; stroke-dasharray: 10 10; }
  `,

  start(ctx) {
    const { width: w, height: h } = ctx;
    const cy = h * 0.48;
    const cx = w / 2;
    const reach = 58; // 중심에서 방패까지 거리
    const travel = ctx.tune(950, 620); // 화면 끝에서 방패까지 걸리는 시간
    const count = ctx.byLevel([2, 2, 3, 3, 3, 4]);
    const gap = ctx.tune(650, 400); // 공 사이 간격(반대쪽으로 옮길 시간)
    const balls = [];
    let arriveAt = ctx.random(60, 160) + travel;
    let side = ctx.pick(SIDES);
    for (let i = 0; i < count; i += 1) {
      if (i > 0) {
        const allSame = balls.every((ball) => ball.side === side);
        if (ctx.chance(0.6) || (i === count - 1 && allSame)) side = other(side);
      }
      balls.push({
        side,
        arriveAt: Math.round(arriveAt),
        state: 'flying',
        spawnAt: arriveAt - travel
      });
      arriveAt += gap + ctx.random(0, 60);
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

    // 누르고 있는 입력들(손가락·방향키). 마지막에 누른 쪽에 방패가 켜집니다.
    const held = [];
    let shield = null;
    let blocked = 0;

    function update() {
      const next = held.at(-1)?.side ?? null;
      if (next === shield) return;
      shield = next;
      for (const s of SIDES) {
        shields[s].classList.toggle('is-up', s === shield);
        halves[s].classList.toggle('is-held', s === shield);
      }
      if (shield) ctx.sound('swish');
    }
    const hold = (source, s) => {
      const index = held.findIndex((item) => item.source === source);
      if (index >= 0) held.splice(index, 1);
      held.push({ source, side: s });
      update();
    };
    const move = (source, s) => {
      const item = held.find((it) => it.source === source);
      if (item && item.side !== s) {
        item.side = s;
        update();
      }
    };
    const letGo = (source) => {
      const index = held.findIndex((item) => item.source === source);
      if (index < 0) return;
      held.splice(index, 1);
      update();
    };
    const sideAt = (p) => (p.x < w / 2 ? 'left' : 'right');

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
        if (shield !== ball.side) {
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

    // 손가락 하나: 누르면 그쪽, 밀면 따라 옮김, 떼면 내림
    ctx.onDrag({
      start: (p) => hold('finger', sideAt(p)),
      move: (p) => move('finger', sideAt(p)),
      end: () => letGo('finger')
    });
    const keySide = { ArrowLeft: 'left', ArrowRight: 'right' };
    ctx.onKey(Object.keys(keySide), (event) => hold(event.key, keySide[event.key]));
    ctx.onKeyUp(Object.keys(keySide), (event) => letGo(event.key));

    draw(0);
    ctx.expose(() => ({
      balls: balls.map(({ side: s, arriveAt: at, state }) => ({ side: s, arriveAt: at, state })),
      now: ctx.elapsed(),
      shield,
      blocked
    }));
  }
};
