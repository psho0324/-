// 기다려! — 빨간 원이 초록으로 바뀌는 순간 탭(반응 속도). 먼저 누르면 실패, 늦어도 실패.

// 색약인 사람도 바뀐 순간을 알 수 있게 밝기를 크게 벌렸습니다(어두운 빨강 → 밝은 초록).
// 적록색약 눈에는 빨강·초록이 비슷한 색이라, 어두운 원이 밝아지는 것으로 알아봅니다.
export const LIGHTS = Object.freeze({
  wait: { background: '#b91c1c', text: '#ffffff' },
  go: { background: '#4ade80', text: '#1d1a16' }
});

export default {
  id: 'wait',
  word: '기다려!',
  hint: '초록이 되는 순간 탭',
  type: 'tap',
  time: { base: 3200, min: 2500 },
  // 최고 배속: 사람 흉내 봇 6단계 성공률 1배 100% → 1.4배 88%(README 표)
  speedCap: 1.4,
  styles: `
    .game--wait .wait-light {
      position: absolute; left: 50%; top: 46%; translate: -50% -50%;
      width: min(62vw, 260px); aspect-ratio: 1; border-radius: 50%;
      display: grid; place-items: center;
      background: ${LIGHTS.wait.background}; color: ${LIGHTS.wait.text};
      font-size: 30px; font-weight: 900;
      box-shadow: 0 0 0 10px color-mix(in srgb, ${LIGHTS.wait.background} 25%, transparent);
    }
    .game--wait .wait-light.is-green {
      background: ${LIGHTS.go.background}; color: ${LIGHTS.go.text};
      animation: wait-go 160ms ease-out;
      box-shadow: 0 0 0 16px color-mix(in srgb, ${LIGHTS.go.background} 30%, transparent);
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
