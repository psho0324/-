// 뽑아! — 누르고 있으면 힘 게이지가 일정한 빠르기로 오르락내리락(당근이 떨림). 초록일 때 떼면 쑥!
// 초록 구간 크기는 단계로 정해지고, 위치는 판마다 무작위입니다.
// 약하면 "꿈쩍도 안 해요", 세면 "부러졌어요". PC는 스페이스바를 누르고 있다가 떼기.

export default {
  id: 'pull',
  word: '뽑아!',
  hint: '누르다가 초록에서 떼기',
  type: 'press',
  time: { base: 3200, min: 2400 },
  // 최고 배속: 사람 흉내 봇 6단계 성공률 1배 69% → 1.2배 60%(README 표)
  speedCap: 1.2,
  styles: `
    .game--pull .pull-ground { fill: #8b5a2b; }
    .game--pull .pull-carrot { fill: #f97316; stroke: #9a3412; stroke-width: 3; }
    .game--pull .pull-leaf { fill: var(--good); }
    .game--pull .pull-plant { transform-box: fill-box; transform-origin: 50% 100%; transition: translate 160ms ease-out; }
    .game--pull .pull-plant.is-pulling { animation: pull-shake 90ms linear infinite; }
    .game--pull .pull-plant.is-out { translate: 0 -120px; }
    .game--pull .pull-plant.is-broken { rotate: 28deg; }
    .game--pull .pull-track { fill: var(--surface-2); stroke: var(--line); stroke-width: 2; }
    .game--pull .pull-zone { fill: var(--good); opacity: 0.85; }
    .game--pull .pull-level { fill: var(--warn); }
    .game--pull .pull-note {
      position: absolute; left: 0; right: 0; bottom: 6%; margin: 0; text-align: center;
      font-size: 20px; font-weight: 800; color: #fde7c7; pointer-events: none;
    }
    @keyframes pull-shake { 0%, 100% { rotate: -3deg; } 50% { rotate: 3deg; } }
  `,

  start(ctx) {
    const { width: w, height: h } = ctx;
    // 게이지는 일정한 빠르기로 오르내려, 초록이 어디 있든 지나는 시간이 같습니다.
    // 지나는 시간 = size × period ÷ 2: 1단계 0.144초 → 최고 단계 약 0.071초
    const period = ctx.tune(1200, 950); // 게이지가 한 번 올라갔다 내려오는 시간(ms)
    const size = ctx.tune(0.24, 0.15); // 초록 크기: 단계로만 정해짐
    const mid = ctx.random(0.12 + size / 2, 0.95 - size / 2); // 위치: 판마다 게이지 어디든
    const zone = [mid - size / 2, mid + size / 2];
    let pressAt = null;
    let power = 0;
    let finished = false;

    const scene = ctx.scene();
    const groundY = h * 0.62;
    const cx = w * 0.42;
    const plant = ctx.svg('g', { class: 'pull-plant' }, scene);
    for (const [dx, rot] of [
      [-14, -25],
      [0, 0],
      [14, 25]
    ])
      ctx.svg(
        'ellipse',
        {
          cx: cx + dx,
          cy: groundY - 36,
          rx: 9,
          ry: 30,
          class: 'pull-leaf',
          transform: `rotate(${rot} ${cx + dx} ${groundY})`
        },
        plant
      );
    ctx.svg(
      'path',
      {
        d: `M${cx - 30} ${groundY - 8} Q${cx} ${groundY - 18} ${cx + 30} ${groundY - 8} L${cx} ${groundY + 130} Z`,
        class: 'pull-carrot'
      },
      plant
    );
    ctx.svg(
      'rect',
      { x: 0, y: groundY, width: w, height: h - groundY, class: 'pull-ground' },
      scene
    );

    // 힘 게이지(오른쪽 세로)
    const gx = w * 0.8;
    const gTop = h * 0.16;
    const gH = h * 0.56;
    const gW = 40;
    const yOf = (v) => gTop + gH * (1 - v);
    ctx.svg('rect', { x: gx, y: gTop, width: gW, height: gH, rx: 12, class: 'pull-track' }, scene);
    ctx.svg(
      'rect',
      { x: gx, y: yOf(zone[1]), width: gW, height: gH * size, class: 'pull-zone' },
      scene
    );
    const bar = ctx.svg(
      'rect',
      { x: gx - 10, y: yOf(0) - 4, width: gW + 20, height: 8, rx: 4, class: 'pull-level' },
      scene
    );
    const note = ctx.el('p', { className: 'pull-note', text: '꾹 누르고 있다가 떼기' });

    function draw() {
      bar.setAttribute('y', (yOf(power) - 4).toFixed(1));
    }

    ctx.onPress(() => {
      if (pressAt !== null || finished) return;
      pressAt = ctx.elapsed();
      plant.classList.add('is-pulling');
      note.textContent = '';
    });

    ctx.onRelease(() => {
      if (pressAt === null || finished) return;
      finished = true;
      plant.classList.remove('is-pulling');
      draw();
      if (power < zone[0]) ctx.lose('꿈쩍도 안 해요');
      else if (power > zone[1]) {
        plant.classList.add('is-broken');
        ctx.sound('hit');
        ctx.lose('부러졌어요');
      } else {
        plant.classList.add('is-out');
        ctx.sound('pop');
        ctx.win('쑥!');
      }
    });

    ctx.frame(() => {
      if (pressAt === null || finished) return;
      const t = ((ctx.elapsed() - pressAt) / period) % 1; // 한 주기 안의 위치(0~1)
      power = t < 0.5 ? t * 2 : 2 - t * 2; // 0 → 1 → 0 같은 빠르기로
      draw();
    });

    draw();
    ctx.expose(() => ({ power, zone, holding: pressAt !== null && !finished }));
  }
};
