// 잘라! — 선을 한 번 그어 도형을 넓이 50:50으로 자르기
// 그은 선은 양쪽으로 끝없이 늘어난 직선으로 보고 자릅니다. 결과 비율을 보여 줍니다.

import { centroid, distance, polygonArea, regularPolygon, splitPolygon } from '../lib/geometry.js';

const MIN_DRAG = 24; // 이보다 짧게 움직이면 긋지 않은 것으로 봅니다.
const toPath = (points) =>
  'M' + points.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L') + 'Z';

export default {
  id: 'cut',
  word: '잘라!',
  hint: '선을 그어 반반으로',
  type: 'drag',
  time: { base: 3000, min: 2000 },
  styles: `
    .game--cut .cut-shape, .game--cut .cut-piece {
      fill: var(--yellow); stroke: var(--ink); stroke-width: 4; stroke-linejoin: round;
    }
    .game--cut .cut-piece { animation: cut-apart 220ms ease-out forwards; }
    .game--cut .cut-line {
      stroke: var(--bad); stroke-width: 4; stroke-linecap: round; stroke-dasharray: 12 9;
    }
    .game--cut .cut-label {
      font: 900 30px system-ui, sans-serif; fill: var(--ink); text-anchor: middle;
      dominant-baseline: middle; paint-order: stroke; stroke: var(--bg); stroke-width: 6px;
    }
    @keyframes cut-apart { from { translate: 0 0; } to { translate: var(--dx) var(--dy); } }
  `,

  start(ctx) {
    const { width: w, height: h } = ctx;
    const center = { x: w / 2, y: h * 0.46 };
    const radius = Math.min(w, h) * 0.3;
    // 1단계는 짝수 정다각형(가운데를 지나면 반반), 단계가 오르면 홀수·찌그러진 도형
    const sides = ctx.pick(
      ctx.byLevel([
        [4, 6],
        [3, 4, 6],
        [3, 5, 6],
        [3, 5, 7],
        [3, 4, 5, 7]
      ])
    );
    const jitter = ctx.tune(0, 0.24);
    const shape = regularPolygon(center.x, center.y, radius, sides, ctx.random(0, Math.PI)).map(
      (p) => {
        const k = 1 - ctx.random(0, jitter);
        return { x: center.x + (p.x - center.x) * k, y: center.y + (p.y - center.y) * k };
      }
    );
    const tolerance = ctx.tuneInt(8, 3); // 50에서 ±몇 %까지 성공

    const scene = ctx.scene();
    const body = ctx.svg('path', { d: toPath(shape), class: 'cut-shape' }, scene);
    const line = ctx.svg('line', { class: 'cut-line', visibility: 'hidden' }, scene);
    let from = null;
    let to = null;
    let share = null;

    function drawLine(a, b) {
      const len = distance(a, b) || 1;
      const k = (w + h) / len; // 화면 끝까지 늘려 그리기
      const dx = (b.x - a.x) * k;
      const dy = (b.y - a.y) * k;
      line.setAttribute('x1', a.x - dx);
      line.setAttribute('y1', a.y - dy);
      line.setAttribute('x2', a.x + dx);
      line.setAttribute('y2', a.y + dy);
      line.setAttribute('visibility', 'visible');
    }

    function showPieces(pieces, a, b, small) {
      body.remove();
      const len = distance(a, b);
      const nx = (-(b.y - a.y) / len) * 10;
      const ny = ((b.x - a.x) / len) * 10;
      const smaller = polygonArea(pieces[0]) <= polygonArea(pieces[1]) ? 0 : 1;
      pieces.forEach((piece, i) => {
        const sign = i === 0 ? 1 : -1;
        const path = ctx.svg('path', { d: toPath(piece), class: 'cut-piece' }, scene);
        path.style.setProperty('--dx', `${nx * sign}px`);
        path.style.setProperty('--dy', `${ny * sign}px`);
        const c = centroid(piece);
        ctx.svg(
          'text',
          { x: c.x + nx * sign, y: c.y + ny * sign, class: 'cut-label' },
          scene
        ).textContent = String(i === smaller ? small : 100 - small);
      });
      scene.append(line);
    }

    ctx.onDrag({
      start(p) {
        from = p;
        to = p;
      },
      move(p) {
        to = p;
        if (distance(from, to) >= MIN_DRAG) drawLine(from, to);
      },
      end(p) {
        to = p;
        if (distance(from, to) < MIN_DRAG) {
          line.setAttribute('visibility', 'hidden');
          return; // 너무 짧음: 다시 긋기
        }
        drawLine(from, to);
        const split = splitPolygon(shape, from, to);
        if (!split.cut) {
          ctx.sound('miss');
          ctx.lose('안 잘렸어요');
          return;
        }
        ctx.sound('swish');
        const small = Math.round(split.smallShare * 100);
        share = small;
        showPieces(split.pieces, from, to, small);
        const detail = `${small} : ${100 - small}`;
        if (50 - small <= tolerance) ctx.win(detail);
        else ctx.lose(detail);
      }
    });

    ctx.expose(() => ({ shape, center, tolerance, share }));
  }
};
