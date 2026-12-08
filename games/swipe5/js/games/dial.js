// 돌려! — 금고 다이얼. 다이얼을 손가락으로 돌려 빨간 숫자를 위쪽 ▼에 맞추고 손을 떼면 철컥!
// 맞는 동안 ▼가 초록으로 켜집니다. 덜 맞춘 채 떼면 실패가 아니라 이어서 다시 맞추면 됩니다(시간 안에).
// 단계가 오르면 허용 오차가 줄고, 4단계부터는 숫자 두 개를 차례로 맞춥니다.

import { angleDelta, angleOf, distance } from '../lib/geometry.js';

const COUNT = 10; // 다이얼 숫자 0~9
const STEP = 360 / COUNT; // 숫자 사이 각도(36°)
const MIN_RADIUS = 24; // 중심에 너무 가까운 점은 각도가 흔들려 무시
const MIN_TURN = 4; // 이보다 덜 돌리고 떼면 톡 친 것으로 보고 무시

/** 각도(도)를 -180 초과 ~ 180 이하로 */
const wrap = (deg) => {
  let d = deg % 360;
  if (d > 180) d -= 360;
  if (d <= -180) d += 360;
  return d;
};

export default {
  id: 'dial',
  word: '돌려!',
  hint: '빨간 숫자를 ▼에 맞추고 떼기',
  type: 'drag',
  time: { base: 3500, min: 3000 },
  // 최고 배속: 사람 흉내 봇 6단계 성공률 1배 100% → 2.2배 85%(README 표)
  speedCap: 2.2,
  styles: `
    .game--dial .dial-body { fill: var(--surface-2); stroke: var(--line); stroke-width: 6; }
    .game--dial .dial-rim { fill: none; stroke: var(--ink); stroke-width: 3; opacity: 0.25; }
    .game--dial .dial-tick { stroke: var(--muted); stroke-width: 2; }
    .game--dial .dial-num {
      fill: var(--ink); font: 800 26px system-ui, sans-serif; text-anchor: middle;
      dominant-baseline: middle;
    }
    .game--dial .dial-num.is-target { fill: var(--bad); font-size: 34px; font-weight: 900; }
    .game--dial .dial-num.is-done { fill: var(--good); font-weight: 900; }
    .game--dial .dial-knob { fill: var(--surface); stroke: var(--line); stroke-width: 4; }
    .game--dial .dial-grip { stroke: var(--muted); stroke-width: 6; stroke-linecap: round; }
    .game--dial .dial-pointer { fill: var(--muted); }
    .game--dial .dial-pointer.is-aligned { fill: var(--good); }
    .game--dial .dial-face.is-open .dial-body { stroke: var(--good); }
    .game--dial .dial-note {
      position: absolute; left: 0; right: 0; bottom: 6%; margin: 0; text-align: center;
      font-size: 20px; font-weight: 800; color: var(--muted); pointer-events: none;
    }
  `,

  start(ctx) {
    const { width: w, height: h } = ctx;
    const center = { x: w / 2, y: h * 0.5 };
    const R = Math.min(w * 0.42, h * 0.36);
    const tolerance = ctx.tune(15, 7); // ▼에서 ±몇 도까지 맞은 것으로 봄
    const steps = ctx.byLevel([1, 1, 1, 2, 2, 2]);

    // 목표 숫자: 처음엔 ▼에서 2~8칸(72°~180°) 떨어진 숫자, 다음 숫자도 앞 숫자에서 2~8칸
    const targets = [];
    let previous = 0;
    for (let i = 0; i < steps; i += 1) {
      previous = (previous + ctx.randomInt(2, 8)) % COUNT;
      targets.push(previous);
    }

    let angle = 0; // 다이얼이 돈 각도(도, 시계 방향 +)
    let step = 0;
    let last = null; // 직전 손가락 각도(라디안)
    let turned = 0; // 이번에 잡고 돌린 양(도)
    let aligned = false;
    let opened = false;

    const scene = ctx.scene();
    const face = ctx.svg('g', { class: 'dial-face' }, scene);
    ctx.svg('circle', { cx: center.x, cy: center.y, r: R, class: 'dial-body' }, face);
    ctx.svg('circle', { cx: center.x, cy: center.y, r: R * 0.62, class: 'dial-rim' }, face);
    const nums = [];
    for (let i = 0; i < COUNT; i += 1) {
      const a = ((i * STEP - 90) * Math.PI) / 180;
      const at = (r) => ({ x: center.x + Math.cos(a) * r, y: center.y + Math.sin(a) * r });
      const tickIn = at(R * 0.88);
      const tickOut = at(R * 0.98);
      ctx.svg(
        'line',
        { x1: tickIn.x, y1: tickIn.y, x2: tickOut.x, y2: tickOut.y, class: 'dial-tick' },
        face
      );
      const p = at(R * 0.76);
      const num = ctx.svg(
        'text',
        { x: p.x.toFixed(1), y: p.y.toFixed(1), class: 'dial-num' },
        face
      );
      num.textContent = String(i);
      nums.push({ node: num, p });
    }
    ctx.svg('circle', { cx: center.x, cy: center.y, r: R * 0.34, class: 'dial-knob' }, face);
    for (const dx of [-14, 0, 14])
      ctx.svg(
        'line',
        {
          x1: center.x + dx,
          y1: center.y - R * 0.2,
          x2: center.x + dx,
          y2: center.y + R * 0.2,
          class: 'dial-grip'
        },
        face
      );
    const top = center.y - R - 8;
    const pointer = ctx.svg(
      'path',
      {
        d: `M${center.x - 16} ${top - 26}L${center.x + 16} ${top - 26}L${center.x} ${top}Z`,
        class: 'dial-pointer'
      },
      scene
    );
    const note = ctx.el('p', {
      className: 'dial-note',
      text: steps > 1 ? `숫자 ${steps}개를 차례로` : ''
    });

    const offset = () => wrap(targets[step] * STEP + angle);

    function draw() {
      face.setAttribute('transform', `rotate(${angle.toFixed(2)} ${center.x} ${center.y})`);
      nums.forEach(({ node, p }, i) => {
        // 다이얼과 함께 돌되 글자는 늘 똑바로(6·9가 헷갈리지 않게)
        node.setAttribute(
          'transform',
          `rotate(${(-angle).toFixed(2)} ${p.x.toFixed(1)} ${p.y.toFixed(1)})`
        );
        node.classList.toggle('is-target', !opened && i === targets[step]);
        node.classList.toggle('is-done', targets.slice(0, step).includes(i));
      });
      aligned = !opened && Math.abs(offset()) <= tolerance;
      pointer.classList.toggle('is-aligned', aligned || opened);
    }

    function track(p) {
      if (distance(p, center) < MIN_RADIUS) {
        last = null;
        return;
      }
      const now = angleOf(center, p);
      if (last !== null) {
        const delta = (angleDelta(last, now) * 180) / Math.PI;
        const before = Math.floor(angle / STEP);
        angle += delta;
        turned += Math.abs(delta);
        if (Math.floor(angle / STEP) !== before) ctx.sound('tick');
        draw();
      }
      last = now;
    }

    ctx.onDrag({
      start(p) {
        last = null;
        turned = 0;
        track(p);
      },
      move: track,
      end() {
        last = null;
        if (opened || turned < MIN_TURN) return; // 톡 친 것은 무시
        if (!aligned) {
          note.textContent = '조금 더!';
          return;
        }
        step += 1;
        ctx.vibrate('tap');
        if (step === steps) {
          opened = true;
          face.classList.add('is-open');
          note.textContent = '';
          draw();
          ctx.sound('pop');
          ctx.win('철컥!');
          return;
        }
        ctx.sound('block');
        note.textContent = `${step} / ${steps} 다음 숫자!`;
        draw();
      }
    });

    ctx.onTimeout(() => ctx.lose('못 열었어요'));
    draw();
    ctx.expose(() => ({
      center,
      angle,
      offset: offset(),
      tolerance,
      steps,
      step,
      target: targets[step] ?? null,
      aligned
    }));
  }
};
