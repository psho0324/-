// 기다려! — 빨간 원이 초록으로 바뀌는 순간 탭(반응 속도). 먼저 누르면 실패, 늦어도 실패.

export default {
  id: 'wait',
  word: '기다려!',
  hint: '초록이 되는 순간 탭',
  type: 'tap',
  time: { base: 3200, min: 2500 },
  styles: `
    .game--wait .wait-light {
      position: absolute; left: 50%; top: 46%; translate: -50% -50%;
      width: min(62vw, 260px); aspect-ratio: 1; border-radius: 50%;
      display: grid; place-items: center;
      background: var(--bad); color: #fff; font-size: 30px; font-weight: 900;
      box-shadow: 0 0 0 10px color-mix(in srgb, var(--bad) 25%, transparent);
    }
    .game--wait .wait-light.is-green {
      background: var(--good); animation: wait-go 160ms ease-out;
      box-shadow: 0 0 0 16px color-mix(in srgb, var(--good) 30%, transparent);
    }
    @keyframes wait-go { from { scale: 0.85; } to { scale: 1; } }
  `,

  start(ctx) {
    const limit = ctx.tune(700, 450); // 초록이 된 뒤 이 시간 안에 탭(최고 단계도 보통 사람 반응+터치 지연)
    const latest = Math.min(1800, ctx.duration - limit - 150);
    const greenAt = Math.round(ctx.random(500, latest));
    const light = ctx.el('div', { className: 'wait-light', text: '기다려…' });
    let green = false;
    let greenTime = 0;

    ctx.after(greenAt, () => {
      green = true;
      greenTime = ctx.elapsed();
      light.classList.add('is-green');
      light.textContent = '지금!';
      ctx.sound('go');
      ctx.after(limit, () => ctx.lose('늦었어요'));
    });

    ctx.onTap(() => {
      if (!green) {
        ctx.sound('miss');
        ctx.lose('너무 빨라요');
        return;
      }
      ctx.win(`${Math.round(ctx.elapsed() - greenTime)}ms`);
    });

    ctx.expose(() => ({ green, greenAt, limit }));
  }
};
