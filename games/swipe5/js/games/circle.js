// 그려! — 손가락을 떼지 않고 한 번에 동그라미 그리기. 원에 가까운 정도(%)가 기준 이상이면 성공.
// 기준에 못 미치면 결과를 잠깐 보여 준 뒤 지우고 다시 도전(시간이 다 될 때까지).

import { circleScore, distance } from '../lib/geometry.js';

const FULL_TURN = 320; // 이만큼(도) 이상 감아야 한 바퀴로 봄
const RETRY_MS = 500; // 실패한 결과를 보여 주는 시간(그동안 그리기 무시)

export default {
  id: 'circle',
  word: '그려!',
  hint: '한 번에 동그라미',
  type: 'drag',
  time: { base: 4000, min: 3000 },
  // 최고 배속: 사람 흉내 봇 6단계 성공률 1배 51% → 1.2배 44%(README 표)
  speedCap: 1.2,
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
    const goal = `${need}% 이상 동그랗게`;
    const note = ctx.el('p', { className: 'circle-note', text: goal });
    let points = [];
    let length = 0;
    let result = null;
    let drawing = false;
    let tries = 0;
    let retrying = false;
    let last = null; // 마지막 실패 문구(시간이 다 되면 이것으로 실패)
    let fit = null;

    /** 실패: 결과를 잠깐 보여 주고 지운 뒤 다시 그리게 합니다. */
    function retry(detail) {
      tries += 1;
      last = detail;
      retrying = true;
      note.textContent = `${detail} · 다시!`;
      ctx.sound('miss');
      ctx.after(RETRY_MS, () => {
        ink.setAttribute('d', '');
        fit?.remove();
        fit = null;
        note.textContent = goal;
        retrying = false;
      });
    }

    const pathOf = (pts) => 'M' + pts.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L');

    ctx.onDrag({
      start(p) {
        drawing = !retrying; // 결과를 보여 주는 동안 시작한 그리기는 무시
        if (!drawing) return;
        points = [p];
        length = 0;
        ink.setAttribute('d', '');
      },
      move(p, prev) {
        if (!drawing) return;
        points.push(p);
        length += distance(p, prev);
        ink.setAttribute('d', pathOf(points));
      },
      end(p) {
        if (!drawing) return;
        drawing = false;
        points.push(p);
        if (length < 40) {
          ink.setAttribute('d', '');
          return; // 점만 찍음: 다시 그리기
        }
        const score = circleScore(points);
        result = score;
        if (score.coverage < FULL_TURN) {
          retry('한 바퀴 다 그려요');
          return;
        }
        if (score.radius < minRadius) {
          retry('더 크게 그려요');
          return;
        }
        fit = ctx.svg(
          'circle',
          { cx: score.center.x, cy: score.center.y, r: score.radius, class: 'circle-fit' },
          scene
        );
        const detail = `정확도 ${score.accuracy}%`;
        if (score.accuracy >= need) {
          note.textContent = detail;
          ctx.win(detail);
        } else retry(detail);
      }
    });

    // 시간이 다 되면 마지막 시도 결과로 실패(한 번도 안 그렸으면 '시간 초과')
    ctx.onTimeout(() => last && ctx.lose(last));

    ctx.expose(() => ({ need, points: points.length, result, tries, retrying }));
  }
};
