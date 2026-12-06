// 부어! — 누르고 있으면 물이 나오고, 떼면 멈춥니다(뗀 뒤 0.2초 동안 조금 더 떨어짐).
// 점선 구간 안에서 멈추면 성공, 넘치면 실패. 컵 모양에 따라 물 높이가 오르는 빠르기가 다릅니다.

const DRIP_MS = 200; // 뗀 뒤 더 떨어지는 시간
const SLICES = 120;

// 컵 모양: 바닥(0)~위(1) 높이에서 폭(0~1)
const CUPS = {
  glass: (t) => 0.58 + 0.1 * t,
  cone: (t) => 0.22 + 0.78 * t,
  vase: (t) => 0.95 - 0.55 * t,
  belly: (t) => 0.45 + 0.55 * Math.sin(Math.PI * t),
  hourglass: (t) => 0.32 + 0.66 * Math.abs(2 * t - 1)
};

/** 컵 모양으로 "부은 양(0~1) ↔ 물 높이(0~1)" 변환표를 만듭니다. */
export function cupTable(profile) {
  const cumulative = [0];
  for (let i = 0; i < SLICES; i += 1) cumulative.push(cumulative[i] + profile((i + 0.5) / SLICES));
  const total = cumulative[SLICES];
  return {
    /** 부은 양 → 높이 */
    level(volume) {
      if (volume <= 0) return 0;
      if (volume >= 1) return 1;
      const target = volume * total;
      let i = 1;
      while (cumulative[i] < target) i += 1;
      const part = (target - cumulative[i - 1]) / (cumulative[i] - cumulative[i - 1]);
      return (i - 1 + part) / SLICES;
    },
    /** 높이 → 부은 양 */
    volume(level) {
      const x = Math.min(1, Math.max(0, level)) * SLICES;
      const i = Math.min(SLICES - 1, Math.floor(x));
      return (cumulative[i] + (cumulative[i + 1] - cumulative[i]) * (x - i)) / total;
    }
  };
}

export default {
  id: 'pour',
  word: '부어!',
  hint: '누르고 있다가 점선에서 떼기',
  type: 'press',
  time: { base: 3500, min: 2500 },
  styles: `
    .game--pour .pour-cup { fill: none; stroke: var(--ink); stroke-width: 5; stroke-linejoin: round; }
    .game--pour .pour-inside { fill: var(--surface); }
    .game--pour .pour-water { fill: var(--water); }
    .game--pour .pour-band { fill: var(--good); opacity: 0.18; }
    .game--pour .pour-mark { stroke: var(--good); stroke-width: 3; stroke-dasharray: 8 6; }
    .game--pour .pour-tap { fill: var(--muted); }
    .game--pour .pour-stream { stroke: var(--water); stroke-width: 10; stroke-linecap: round; }
    .game--pour .pour-press {
      position: absolute; left: 0; right: 0; bottom: 6%; margin: 0; text-align: center;
      color: var(--muted); font-weight: 800; font-size: 18px; pointer-events: none;
    }
  `,

  start(ctx) {
    const { width: w, height: h } = ctx;
    const kinds = ctx.byLevel([
      ['glass', 'cone'],
      ['glass', 'cone', 'vase'],
      ['cone', 'vase', 'belly'],
      Object.keys(CUPS)
    ]);
    const kind = ctx.pick(kinds);
    const profile = CUPS[kind];
    const table = cupTable(profile);
    const fillSeconds = ctx.tune(2.3, 1.5); // 빈 컵을 가득 채우는 데 걸리는 시간
    const bandSize = ctx.tune(0.16, 0.07);
    const bandMid = ctx.random(0.35 + bandSize / 2, 0.86 - bandSize / 2);
    const band = [bandMid - bandSize / 2, bandMid + bandSize / 2];

    // 그리기
    const bottom = h * 0.8;
    const cupH = h * 0.44;
    const half = w * 0.3;
    const yAt = (t) => bottom - t * cupH;
    const wall = (t, sign) => ({ x: w / 2 + sign * half * profile(t), y: yAt(t) });
    const outline = (from, to) => {
      const steps = 30;
      const left = [];
      const right = [];
      for (let i = 0; i <= steps; i += 1) {
        const t = from + ((to - from) * i) / steps;
        left.push(wall(t, -1));
        right.push(wall(t, 1));
      }
      return { left, right };
    };
    const pathOf = (points, close) =>
      'M' + points.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L') + (close ? 'Z' : '');

    const scene = ctx.scene();
    const all = outline(0, 1);
    ctx.svg(
      'path',
      { d: pathOf([...all.left, ...all.right.reverse()], true), class: 'pour-inside' },
      scene
    );
    const water = ctx.svg('path', { class: 'pour-water', d: '' }, scene);
    const bandRect = outline(band[0], band[1]);
    ctx.svg(
      'path',
      { d: pathOf([...bandRect.left, ...bandRect.right.reverse()], true), class: 'pour-band' },
      scene
    );
    for (const t of band) {
      const a = wall(t, -1);
      const b = wall(t, 1);
      ctx.svg('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: 'pour-mark' }, scene);
    }
    const cupLine = outline(0, 1);
    ctx.svg(
      'path',
      { d: pathOf([...cupLine.left.reverse(), ...cupLine.right], false), class: 'pour-cup' },
      scene
    );
    const tapY = yAt(1) - h * 0.12;
    ctx.svg(
      'rect',
      { x: w / 2 - 34, y: tapY - 26, width: 68, height: 26, rx: 8, class: 'pour-tap' },
      scene
    );
    const stream = ctx.svg(
      'line',
      { x1: w / 2, y1: tapY, x2: w / 2, y2: tapY, class: 'pour-stream', visibility: 'hidden' },
      scene
    );
    const label = ctx.el('p', { className: 'pour-press', text: '꾹 누르기' });

    let volume = 0;
    let pouring = false;
    let releasedAt = null;
    let judged = false;
    const level = () => table.level(volume);
    const rate = 1 / fillSeconds; // 1초에 붓는 양(컵 전체 = 1)

    function draw() {
      const top = Math.min(1, level());
      if (top <= 0) water.setAttribute('d', '');
      else {
        const part = outline(0, top);
        water.setAttribute('d', pathOf([...part.left, ...part.right.reverse()], true));
      }
      const flowing = pouring || releasedAt !== null;
      stream.setAttribute('visibility', flowing && !judged ? 'visible' : 'hidden');
      stream.setAttribute('y2', yAt(top));
    }

    function judge() {
      judged = true;
      draw();
      const top = level();
      if (top < band[0]) ctx.lose('모자라요');
      else if (top > band[1]) ctx.lose('너무 많아요');
      else ctx.win('딱 맞았어요');
    }

    ctx.onPress(() => {
      if (releasedAt !== null || judged) return;
      pouring = true;
      label.textContent = '';
      ctx.sound('pour');
    });
    ctx.onRelease(() => {
      if (!pouring) return;
      pouring = false;
      releasedAt = ctx.elapsed();
    });

    ctx.frame((dt) => {
      if (judged) return;
      const flowing = pouring || (releasedAt !== null && ctx.elapsed() - releasedAt < DRIP_MS);
      if (flowing) volume += rate * dt;
      if (volume >= 1) {
        volume = 1;
        judged = true;
        draw();
        ctx.lose('넘쳤어요');
        return;
      }
      draw();
      if (releasedAt !== null && ctx.elapsed() - releasedAt >= DRIP_MS) judge();
    });

    draw();
    ctx.expose(() => ({
      kind,
      level: level(),
      band,
      pouring,
      rate,
      // 지금 떼면 최종 높이(0.2초 더 떨어진 뒤)
      projected: table.level(Math.min(1, volume + rate * (DRIP_MS / 1000)))
    }));
  }
};
