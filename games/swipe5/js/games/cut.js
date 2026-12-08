// 잘라! — 선을 그어 도형을 넓이 50:50으로 자르기
// 그은 선은 양쪽으로 끝없이 늘어난 직선으로 보고 자릅니다. 결과 비율을 보여 줍니다.
// 빗나가거나 치우치면 결과를 잠깐 보여 준 뒤 같은 도형으로 다시 도전(시간이 다 될 때까지).

import { centroid, distance, polygonArea, regularPolygon, splitPolygon } from '../lib/geometry.js';

const MIN_DRAG = 24; // 이보다 짧게 움직이면 긋지 않은 것으로 봅니다.
const RETRY_MS = 500; // 실패한 결과를 보여 주는 시간(그동안 긋기 무시)
const toPath = (points) =>
  'M' + points.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L') + 'Z';

export default {
  id: 'cut',
  word: '잘라!',
  hint: '선을 그어 반반으로',
  type: 'drag',
  time: { base: 3500, min: 2600 },
  // 최고 배속: 사람 흉내 봇 6단계 성공률 1배 94% → 1.9배 82%(README 표)
  speedCap: 1.9,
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
    .game--cut .cut-note {
      position: absolute; left: 0; right: 0; bottom: 6%; margin: 0; text-align: center;
      font-size: 20px; font-weight: 800; color: var(--muted); pointer-events: none;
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
    const note = ctx.el('p', { className: 'cut-note', text: '' });
    let from = null;
    let to = null;
    let share = null;
    let tries = 0;
    let retrying = false;
    let last = null; // 마지막 실패 문구(시간이 다 되면 이것으로 실패)
    let shown = []; // 실패 결과로 잠깐 보여 준 조각·숫자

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
      shown = [];
      const len = distance(a, b);
      const nx = (-(b.y - a.y) / len) * 10;
      const ny = ((b.x - a.x) / len) * 10;
      const smaller = polygonArea(pieces[0]) <= polygonArea(pieces[1]) ? 0 : 1;
      pieces.forEach((piece, i) => {
        const sign = i === 0 ? 1 : -1;
        const path = ctx.svg('path', { d: toPath(piece), class: 'cut-piece' }, scene);
        shown.push(path);
        path.style.setProperty('--dx', `${nx * sign}px`);
        path.style.setProperty('--dy', `${ny * sign}px`);
        const c = centroid(piece);
        const label = ctx.svg(
          'text',
          { x: c.x + nx * sign, y: c.y + ny * sign, class: 'cut-label' },
          scene
        );
        label.textContent = String(i === smaller ? small : 100 - small);
        shown.push(label);
      });
      scene.append(line);
    }

    /** 실패: 결과를 잠깐 보여 주고 같은 도형으로 되돌려 다시 긋게 합니다. */
    function retry(detail) {
      tries += 1;
      last = detail;
      retrying = true;
      note.textContent = `${detail} · 다시!`;
      ctx.sound('miss');
      ctx.after(RETRY_MS, () => {
        shown.forEach((node) => node.remove());
        shown = [];
        if (!body.parentNode) scene.prepend(body);
        line.setAttribute('visibility', 'hidden');
        retrying = false;
      });
    }

    ctx.onDrag({
      start(p) {
        from = retrying ? null : p;
        to = from;
      },
      move(p) {
        if (!from) return;
        to = p;
        if (distance(from, to) >= MIN_DRAG) drawLine(from, to);
      },
      end(p) {
        if (!from) return; // 결과를 보여 주는 동안 시작한 선은 무시
        to = p;
        if (distance(from, to) < MIN_DRAG) {
          line.setAttribute('visibility', 'hidden');
          return; // 너무 짧음: 다시 긋기
        }
        drawLine(from, to);
        const split = splitPolygon(shape, from, to);
        if (!split.cut) {
          retry('안 잘렸어요');
          return;
        }
        ctx.sound('swish');
        const small = Math.round(split.smallShare * 100);
        share = small;
        showPieces(split.pieces, from, to, small);
        const detail = `${small} : ${100 - small}`;
        if (50 - small <= tolerance) {
          note.textContent = '';
          ctx.win(detail);
        } else retry(detail);
      }
    });

    // 시간이 다 되면 마지막 시도 결과로 실패(한 번도 안 그었으면 '시간 초과')
    ctx.onTimeout(() => last && ctx.lose(last));

    ctx.expose(() => ({ shape, center, tolerance, share, tries, retrying }));
  }
};
