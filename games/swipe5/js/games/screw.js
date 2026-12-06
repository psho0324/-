// 돌려! — 나사 둘레를 시계 반대 방향으로 1~1.5바퀴 돌려 풀기(시계 방향은 오히려 조여짐)

import { angleDelta, angleOf, distance } from '../lib/geometry.js';

const MIN_RADIUS = 24; // 중심에 너무 가까운 점은 각도가 흔들려 무시

export default {
  id: 'screw',
  word: '돌려!',
  hint: '시계 반대 방향으로 빙글',
  type: 'swipe',
  time: { base: 3500, min: 2800 },
  styles: `
    .game--screw .screw-board { fill: #c08a4f; }
    .game--screw .screw-track { fill: none; stroke: var(--surface-2); stroke-width: 14; }
    .game--screw .screw-progress { fill: none; stroke: var(--good); stroke-width: 14; stroke-linecap: round; }
    .game--screw .screw-head { fill: #cbd5e1; stroke: #475569; stroke-width: 5; }
    .game--screw .screw-slot { stroke: #475569; stroke-width: 10; stroke-linecap: round; }
    .game--screw .screw-hint { fill: var(--muted); font: 900 44px system-ui, sans-serif; text-anchor: middle; }
  `,

  start(ctx) {
    const { width: w, height: h } = ctx;
    const need = Math.round(ctx.tune(360, 540)); // 필요한 회전(도)
    const center = { x: w / 2, y: h * 0.46 };
    const ring = Math.min(w, h) * 0.34;
    let total = 0; // 시계 반대 방향이 +
    let last = null;

    const scene = ctx.scene();
    ctx.svg('rect', { x: 0, y: center.y - 60, width: w, height: 120, class: 'screw-board' }, scene);
    ctx.svg('circle', { cx: center.x, cy: center.y, r: ring, class: 'screw-track' }, scene);
    const progress = ctx.svg(
      'circle',
      {
        cx: center.x,
        cy: center.y,
        r: ring,
        class: 'screw-progress',
        // 원 테두리는 3시 방향에서 시계 방향으로 그려지므로, 좌우로 뒤집고 90° 돌려 12시에서 시계 반대 방향으로
        transform: `rotate(90 ${center.x} ${center.y}) translate(${2 * center.x} 0) scale(-1 1)`
      },
      scene
    );
    const circumference = 2 * Math.PI * ring;
    progress.setAttribute('stroke-dasharray', `0 ${circumference}`);
    const head = ctx.svg('g', {}, scene);
    ctx.svg('circle', { cx: 0, cy: 0, r: 52, class: 'screw-head' }, head);
    ctx.svg('line', { x1: -30, y1: 0, x2: 30, y2: 0, class: 'screw-slot' }, head);
    ctx.svg('line', { x1: 0, y1: -30, x2: 0, y2: 30, class: 'screw-slot' }, head);
    ctx.svg(
      'text',
      { x: center.x, y: center.y - ring - 18, class: 'screw-hint' },
      scene
    ).textContent = '↺';

    function draw() {
      const lift = Math.max(0, total / need);
      head.setAttribute(
        'transform',
        `translate(${center.x} ${center.y}) rotate(${(-total).toFixed(1)}) scale(${(1 + lift * 0.25).toFixed(3)})`
      );
      const part = Math.max(0, Math.min(1, total / need)) * circumference;
      progress.setAttribute('stroke-dasharray', `${part.toFixed(1)} ${circumference.toFixed(1)}`);
    }

    function track(p) {
      if (distance(p, center) < MIN_RADIUS) {
        last = null;
        return;
      }
      const angle = angleOf(center, p);
      if (last !== null) {
        // 화면 좌표에서는 각도가 줄어드는 쪽이 시계 반대 방향
        total = Math.max(-360, total - (angleDelta(last, angle) * 180) / Math.PI);
        draw();
        if (total >= need) {
          ctx.sound('pop');
          ctx.win('풀렸다!');
        }
      }
      last = angle;
    }

    ctx.onDrag({
      start: track,
      move: track,
      end() {
        last = null;
      }
    });

    ctx.onTimeout(() => ctx.lose('덜 풀렸어요'));
    draw();
    ctx.expose(() => ({ total, need, center }));
  }
};
