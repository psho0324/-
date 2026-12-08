// 눌러! — 연타로 풍선을 키워 터뜨리기
// 단계가 오르면 더 많이 눌러야 하고, 쉬면 바람이 조금씩 빠집니다.

export default {
  id: 'pump',
  word: '눌러!',
  hint: '마구 눌러 풍선 터뜨리기',
  type: 'press',
  time: { base: 3000, min: 2400 },
  // 최고 배속: 사람 흉내 봇 6단계 성공률 1배 100% → 1.2배 96%(README 표)
  speedCap: 1.2,
  styles: `
    .game--pump .pump-balloon { fill: var(--bad); stroke: var(--ink); stroke-width: 3; }
    .game--pump .pump-shine { fill: #fff; opacity: 0.45; }
    .game--pump .pump-string { stroke: var(--ink); stroke-width: 2; fill: none; }
    .game--pump .pump-burst line { stroke: var(--bad); stroke-width: 6; stroke-linecap: round; }
    .game--pump .pump-burst { animation: pump-burst 260ms ease-out forwards; transform-box: fill-box; transform-origin: center; }
    .game--pump .pump-count {
      position: absolute; left: 0; right: 0; bottom: 6%; margin: 0; text-align: center;
      font-size: 22px; font-weight: 900; color: var(--muted); pointer-events: none;
    }
    @keyframes pump-burst { from { scale: 0.4; opacity: 1; } to { scale: 1.4; opacity: 0; } }
  `,

  start(ctx) {
    const { width: w, height: h } = ctx;
    const needed = ctx.tuneInt(8, 11);
    const leak = ctx.tune(0, 0.6); // 1초에 빠지는 양(누른 횟수 단위)
    const cx = w / 2;
    const cy = h * 0.5;
    const baseR = Math.min(w, h) * 0.09;
    const fullR = Math.min(w, h) * 0.34;

    const scene = ctx.scene();
    const group = ctx.svg('g', { class: 'pump-group' }, scene);
    ctx.svg('path', { d: `M${cx} ${cy + 10} q 14 60 -6 140`, class: 'pump-string' }, group);
    const balloon = ctx.svg(
      'ellipse',
      { cx, cy, rx: baseR, ry: baseR * 1.15, class: 'pump-balloon' },
      group
    );
    const shine = ctx.svg('ellipse', { class: 'pump-shine' }, group);
    const counter = ctx.el('p', { className: 'pump-count', text: `0 / ${needed}` });

    let air = 0; // 누른 횟수(바람 빠짐 반영)
    let taps = 0;

    function draw() {
      const k = Math.min(1, air / needed);
      const r = baseR + (fullR - baseR) * k;
      balloon.setAttribute('rx', r.toFixed(1));
      balloon.setAttribute('ry', (r * 1.15).toFixed(1));
      balloon.setAttribute('cy', (cy - r * 0.6).toFixed(1));
      shine.setAttribute('cx', (cx - r * 0.4).toFixed(1));
      shine.setAttribute('cy', (cy - r * 1.05).toFixed(1));
      shine.setAttribute('rx', (r * 0.18).toFixed(1));
      shine.setAttribute('ry', (r * 0.3).toFixed(1));
      counter.textContent = `${Math.min(needed, Math.ceil(air))} / ${needed}`;
    }

    function burst() {
      group.remove();
      const burstGroup = ctx.svg('g', { class: 'pump-burst' }, scene);
      for (let i = 0; i < 10; i += 1) {
        const a = (i / 10) * Math.PI * 2;
        ctx.svg(
          'line',
          {
            x1: cx + Math.cos(a) * fullR * 0.4,
            y1: cy - fullR * 0.6 + Math.sin(a) * fullR * 0.4,
            x2: cx + Math.cos(a) * fullR,
            y2: cy - fullR * 0.6 + Math.sin(a) * fullR
          },
          burstGroup
        );
      }
      counter.textContent = '펑!';
    }

    ctx.onTap(() => {
      taps += 1;
      air += 1;
      ctx.sound('tap');
      ctx.vibrate('tap');
      if (air >= needed) {
        draw();
        burst();
        ctx.sound('pop');
        ctx.win('펑!');
        return;
      }
      draw();
    });

    if (leak > 0)
      ctx.frame((dt) => {
        air = Math.max(0, air - leak * dt);
        draw();
      });

    ctx.onTimeout(() => ctx.lose(`${Math.floor(air)} / ${needed}`));
    draw();
    ctx.expose(() => ({ taps, air, needed }));
  }
};
