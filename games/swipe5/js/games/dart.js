// 쏴! — 과녁이 좌우로 움직입니다. 탭(PC 스페이스)하면 가운데 아래에서 다트가 위로 날아가요. 한 발만!

const FLIGHT_MS = 280;

export default {
  id: 'dart',
  word: '쏴!',
  hint: '과녁이 가운데 올 때 탭',
  type: 'press',
  time: { base: 2800, min: 2000 },
  // 최고 배속: 사람 흉내 봇 6단계 성공률 1배 99% → 1.6배 88%(README 표)
  speedCap: 1.6,
  styles: `
    .game--dart .dart-ring-1 { fill: var(--bad); }
    .game--dart .dart-ring-2 { fill: #fff; }
    .game--dart .dart-ring-3 { fill: var(--bad); }
    .game--dart .dart-guide { stroke: var(--line); stroke-width: 3; stroke-dasharray: 6 10; }
    .game--dart .dart-body { fill: var(--ink); }
    .game--dart .dart-wing { fill: var(--yellow); }
  `,

  start(ctx) {
    const { width: w, height: h } = ctx;
    const r = ctx.tune(48, 28);
    const speed = ctx.tune(170, 320); // px/초
    const minX = r + 6;
    const maxX = w - r - 6;
    const target = { x: ctx.random(minX, maxX), y: h * 0.22, r };
    let dir = ctx.chance(0.5) ? 1 : -1;
    const centerX = w / 2;
    const startY = h * 0.84;
    let firedAt = null;
    let dartY = startY;

    /** 좌우 벽에서 튕기며 dist만큼 이동 */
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
    ctx.svg(
      'line',
      { x1: centerX, y1: target.y, x2: centerX, y2: startY, class: 'dart-guide' },
      scene
    );
    const board = ctx.svg('g', {}, scene);
    ctx.svg('circle', { cx: 0, cy: 0, r, class: 'dart-ring-1' }, board);
    ctx.svg('circle', { cx: 0, cy: 0, r: r * 0.66, class: 'dart-ring-2' }, board);
    ctx.svg('circle', { cx: 0, cy: 0, r: r * 0.33, class: 'dart-ring-3' }, board);
    const dart = ctx.svg('g', {}, scene);
    ctx.svg(
      'path',
      { d: 'M0 0 L7 22 L3 22 L3 64 L-3 64 L-3 22 L-7 22 Z', class: 'dart-body' },
      dart
    );
    ctx.svg(
      'path',
      { d: 'M-3 48 L-14 66 L-3 62 Z M3 48 L14 66 L3 62 Z', class: 'dart-wing' },
      dart
    );

    function draw() {
      board.setAttribute('transform', `translate(${target.x.toFixed(1)} ${target.y})`);
      dart.setAttribute('transform', `translate(${centerX} ${dartY.toFixed(1)})`);
    }

    ctx.frame((dt) => {
      [target.x, dir] = slide(target.x, dir, speed * dt);
      if (firedAt !== null) {
        const k = Math.min(1, (ctx.elapsed() - firedAt) / FLIGHT_MS);
        dartY = startY + (target.y - startY) * k;
        if (k >= 1) {
          const hit = Math.abs(target.x - centerX) <= target.r;
          draw();
          if (hit) {
            ctx.sound('hit');
            ctx.win('명중!');
          } else {
            dartY = -80;
            ctx.sound('miss');
            ctx.lose('빗나갔어요');
          }
        }
      }
      draw();
    });

    ctx.onTap(() => {
      if (firedAt !== null) return; // 한 발만
      firedAt = ctx.elapsed();
      ctx.sound('swish');
    });

    draw();
    ctx.expose(() => ({
      target: { ...target },
      dir,
      speed,
      centerX,
      flight: FLIGHT_MS,
      fired: firedAt !== null,
      // 지금 쏘면 다트가 닿을 때 과녁 위치
      arrivalX: slide(target.x, dir, (speed * FLIGHT_MS) / 1000)[0]
    }));
  }
};
