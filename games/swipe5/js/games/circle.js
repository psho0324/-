// 그려! — 손가락을 떼지 않고 한 번에 동그라미 그리기. 원에 가까운 정도(%)가 기준 이상이면 성공.

import { circleScore, distance } from '../lib/geometry.js';

const FULL_TURN = 320; // 이만큼(도) 이상 감아야 한 바퀴로 봄

export default {
  id: 'circle',
  word: '그려!',
  hint: '한 번에 동그라미',
  type: 'drag',
  time: { base: 3500, min: 2600 },
  styles: `
    .game--circle .circle-ink { fill: none; stroke: var(--ink); stroke-width: 7; stroke-linecap: round; stroke-linejoin: round; }
    .game--circle .circle-fit { fill: none; stroke: var(--good); stroke-width: 3; stroke-dasharray: 8 8; }
    .game--circle .circle-note {
      position: absolute; left: 0; right: 0; bottom: 6%; margin: 0; text-align: center;
      font-size: 20px; font-weight: 800; color: var(--muted); pointer-events: none;
    }
  `,

  start(ctx) {
    const { width: w, height: h } = ctx;
    const need = ctx.tuneInt(70, 85); // 기준 정확도(%)
    const minRadius = Math.min(w, h) * 0.12;
    const scene = ctx.scene();
    const ink = ctx.svg('path', { class: 'circle-ink', d: '' }, scene);
    ctx.el('p', { className: 'circle-note', text: `${need}% 이상 동그랗게` });
    let points = [];
    let length = 0;
    let result = null;

    const pathOf = (pts) => 'M' + pts.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L');

    ctx.onDrag({
      start(p) {
        points = [p];
        length = 0;
        ink.setAttribute('d', '');
      },
      move(p, prev) {
        points.push(p);
        length += distance(p, prev);
        ink.setAttribute('d', pathOf(points));
      },
      end(p) {
        points.push(p);
        if (length < 40) {
          ink.setAttribute('d', '');
          return; // 점만 찍음: 다시 그리기
        }
        const score = circleScore(points);
        result = score;
        if (score.coverage < FULL_TURN) {
          ctx.lose('한 바퀴 다 그려요');
          return;
        }
        if (score.radius < minRadius) {
          ctx.lose('더 크게 그려요');
          return;
        }
        ctx.svg(
          'circle',
          { cx: score.center.x, cy: score.center.y, r: score.radius, class: 'circle-fit' },
          scene
        );
        const detail = `정확도 ${score.accuracy}%`;
        if (score.accuracy >= need) ctx.win(detail);
        else ctx.lose(detail);
      }
    });

    ctx.expose(() => ({ need, points: points.length, result }));
  }
};
