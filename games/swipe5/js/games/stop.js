// 멈춰! — 반원 게이지의 바늘이 좌우로 움직일 때, 초록 구역에서 탭
// 단계가 오르면 바늘이 빨라지고 초록 구역이 좁아집니다.

export default {
  id: 'stop',
  word: '멈춰!',
  hint: '바늘이 초록에 오면 탭',
  type: 'tap',
  time: { base: 2600, min: 1800 },
  // 최고 배속: 사람 흉내 봇 6단계 성공률 1배 65% → 1.2배 57%(README 표)
  speedCap: 1.2,
  styles: `
    .game--stop .stop-track { fill: none; stroke: var(--surface-2); stroke-width: 34; }
    .game--stop .stop-zone { fill: none; stroke: var(--good); stroke-width: 34; }
    .game--stop .stop-needle { stroke: var(--ink); stroke-width: 7; stroke-linecap: round; }
    .game--stop .stop-hub { fill: var(--ink); }
    .game--stop .stop-tap {
      position: absolute; left: 0; right: 0; bottom: 8%; margin: 0; text-align: center;
      font-size: 20px; font-weight: 800; color: var(--muted); pointer-events: none;
    }
  `,

  start(ctx) {
    const { width: w, height: h } = ctx;
    // 바늘이 초록을 지나는 시간 = zoneSize ÷ speed: 1단계 0.14초 → 최고 단계 약 0.067초
    // (사람의 누르는 타이밍 오차가 ±0.035초쯤이라 이보다 좁으면 실력보다 운이 됩니다)
    const zoneSize = ctx.tune(28, 18); // 도(°)
    const speed = ctx.tune(200, 270); // 1초에 움직이는 각도
    // 바늘은 왼쪽(0°)에서 출발. 초록 구역은 출발점에서 떨어진 곳에 둡니다.
    const mid = ctx.random(70, 165 - zoneSize / 2);
    const zone = [mid - zoneSize / 2, mid + zoneSize / 2];
    const cx = w / 2;
    const cy = h * 0.58;
    const r = Math.min(w * 0.4, h * 0.34);
    // 게이지 각도(0=왼쪽, 180=오른쪽) → 화면 점
    const at = (deg, radius = r) => {
      const a = Math.PI - (deg * Math.PI) / 180;
      return { x: cx + Math.cos(a) * radius, y: cy - Math.sin(a) * radius };
    };
    const arc = (from, to) => {
      const a = at(from);
      const b = at(to);
      return `M${a.x.toFixed(1)} ${a.y.toFixed(1)} A${r} ${r} 0 0 1 ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
    };

    const scene = ctx.scene();
    ctx.svg('path', { d: arc(0, 180), class: 'stop-track' }, scene);
    ctx.svg('path', { d: arc(zone[0], zone[1]), class: 'stop-zone' }, scene);
    const needle = ctx.svg('line', { x1: cx, y1: cy, class: 'stop-needle' }, scene);
    ctx.svg('circle', { cx, cy, r: 12, class: 'stop-hub' }, scene);
    ctx.el('p', { className: 'stop-tap', text: '화면 아무 곳이나 탭' });

    let angle = 0;
    let dir = 1;
    function draw() {
      const tip = at(angle, r + 20);
      needle.setAttribute('x2', tip.x.toFixed(1));
      needle.setAttribute('y2', tip.y.toFixed(1));
    }

    ctx.frame((dt) => {
      angle += dir * speed * dt;
      if (angle >= 180) {
        angle = 360 - angle;
        dir = -1;
      } else if (angle <= 0) {
        angle = -angle;
        dir = 1;
      }
      draw();
    });

    ctx.onTap(() => {
      const inside = angle >= zone[0] && angle <= zone[1];
      if (inside) ctx.win('딱!');
      else {
        ctx.sound('miss');
        const before = dir > 0 ? angle < zone[0] : angle > zone[1];
        ctx.lose(before ? '빨랐어요' : '늦었어요');
      }
    });

    draw();
    ctx.expose(() => ({ angle, zone, dir }));
  }
};
