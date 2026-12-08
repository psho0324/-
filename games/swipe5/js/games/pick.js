// 골라! — 격자에서 색이 살짝 다른 칸 하나 찾기. 단계가 오르면 칸이 늘고 색 차이가 줄어듭니다.
// 색 차이는 눈에 보이는 밝기(OKLCH)로 줍니다: 어떤 색상이 나와도 같은 단계면 같은 만큼 달라 보입니다.

import { sameHue } from '../lib/color.js';

export default {
  id: 'pick',
  word: '골라!',
  hint: '색이 다른 칸 하나',
  type: 'tap',
  time: { base: 3000, min: 2200 },
  // 최고 배속: 사람 흉내 봇 6단계 성공률 1배 97% → 2.1배 85%(README 표)
  speedCap: 2.1,
  styles: `
    .game--pick .pick-grid {
      position: absolute; left: 50%; top: 46%; translate: -50% -50%;
      width: min(88vw, 380px, 62vh); aspect-ratio: 1;
      display: grid; gap: 6px;
    }
    .game--pick .pick-cell {
      border: 0; border-radius: 10px; padding: 0; touch-action: none;
    }
    .game--pick .pick-cell.is-answer { outline: 5px solid var(--ink); outline-offset: -5px; }
  `,

  start(ctx) {
    const cols = ctx.byLevel([3, 4, 4, 5, 5, 6]);
    const cells = cols * cols;
    const diff = ctx.tune(0.16, 0.07); // 눈에 보이는 밝기 차이(0.02가 겨우 알아챌 차이)
    const hue = ctx.randomInt(0, 359);
    const light = ctx.random(0.6, 0.7);
    const odd = ctx.randomInt(0, cells - 1);
    const oddLight = light + (ctx.chance(0.5) ? diff : -diff);
    // 채도 0.13: 선명하면서도 청색약 눈까지 차이가 유지되는 가장 높은 값
    const [baseColor, oddColor] = sameHue([light, oddLight], hue, 0.13);
    const grid = ctx.el('div', {
      className: 'pick-grid',
      style: { gridTemplateColumns: `repeat(${cols}, 1fr)` }
    });
    const buttons = [];
    for (let i = 0; i < cells; i += 1) {
      const button = ctx.el(
        'button',
        {
          className: 'pick-cell',
          attrs: { type: 'button', 'data-cell': i, 'aria-label': `${i + 1}번 칸` },
          style: { background: i === odd ? oddColor : baseColor }
        },
        grid
      );
      button.dataset.cell = String(i);
      buttons.push(button);
      ctx.on(button, 'pointerdown', (event) => {
        event.preventDefault?.();
        if (i === odd) ctx.win('찾았다!');
        else {
          buttons[odd].classList.add('is-answer');
          ctx.sound('miss');
          ctx.lose('여기 있었어요');
        }
      });
    }
    ctx.onTimeout(() => {
      buttons[odd].classList.add('is-answer');
      ctx.lose('시간 초과');
    });
    ctx.expose(() => ({ odd, cells, cols, diff }));
  }
};
