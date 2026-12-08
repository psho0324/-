// 터뜨려! — 뽁뽁이를 전부 탭해서 터뜨리기(여러 손가락 가능)

export default {
  id: 'pop',
  word: '터뜨려!',
  hint: '뽁뽁이 전부 탭',
  type: 'tap',
  time: { base: 3200, min: 2600 },
  // 최고 배속: 사람 흉내 봇 6단계 성공률 1배 100% → 1.4배 98%(README 표)
  speedCap: 1.4,
  styles: `
    .game--pop .pop-sheet {
      position: absolute; left: 50%; top: 47%; translate: -50% -50%;
      width: min(90vw, 380px); display: grid; gap: 10px; padding: 14px;
      border-radius: 24px; background: color-mix(in srgb, var(--water) 18%, var(--surface));
    }
    .game--pop .pop-bubble {
      aspect-ratio: 1; border: 3px solid color-mix(in srgb, var(--water) 60%, #fff);
      border-radius: 50%; padding: 0; touch-action: none;
      background: radial-gradient(circle at 35% 30%, #fff 0 14%, color-mix(in srgb, var(--water) 35%, #fff) 15% 100%);
    }
    .game--pop .pop-bubble.is-popped {
      background: transparent; border-style: dashed; opacity: 0.45;
      animation: pop-burst 160ms ease-out;
    }
    .game--pop .pop-count {
      position: absolute; left: 0; right: 0; bottom: 6%; margin: 0; text-align: center;
      font-size: 22px; font-weight: 900; color: var(--muted); pointer-events: none;
    }
    @keyframes pop-burst { from { scale: 1.25; } to { scale: 1; } }
  `,

  start(ctx) {
    const total = ctx.tuneInt(8, 11);
    const cols = total <= 9 ? 3 : 4;
    const sheet = ctx.el('div', {
      className: 'pop-sheet',
      style: { gridTemplateColumns: `repeat(${cols}, 1fr)` }
    });
    const count = ctx.el('p', { className: 'pop-count', text: `0 / ${total}` });
    let popped = 0;
    for (let i = 0; i < total; i += 1) {
      const bubble = ctx.el(
        'button',
        { className: 'pop-bubble', attrs: { type: 'button', 'aria-label': '뽁뽁이' } },
        sheet
      );
      bubble.dataset.bubble = String(i);
      let done = false;
      ctx.on(bubble, 'pointerdown', (event) => {
        event.preventDefault?.();
        if (done) return;
        done = true;
        popped += 1;
        bubble.classList.add('is-popped');
        ctx.sound('pop');
        ctx.vibrate('tap');
        count.textContent = `${popped} / ${total}`;
        if (popped === total) ctx.win('뽁!');
      });
    }
    ctx.onTimeout(() => ctx.lose(`${popped} / ${total}`));
    ctx.expose(() => ({ popped, total }));
  }
};
