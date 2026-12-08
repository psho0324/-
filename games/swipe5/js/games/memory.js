// 따라 해! — 3×3 칸 중 3칸이 순서대로 반짝이면, 같은 순서로 탭
// 길이는 3으로 고정, 단계가 오르면 보여 주는 속도만 빨라집니다.

export default {
  id: 'memory',
  word: '따라 해!',
  hint: '반짝인 순서대로 탭',
  type: 'tap',
  time: { base: 3800, min: 2800 },
  // 최고 배속: 사람 흉내 봇 6단계 성공률 1배 95% → 1.7배 93%(README 표)
  speedCap: 1.7,
  styles: `
    .game--memory .memory-grid {
      position: absolute; left: 50%; top: 46%; translate: -50% -50%;
      width: min(84vw, 340px, 58vh); aspect-ratio: 1;
      display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px;
    }
    .game--memory .memory-cell {
      border: 0; border-radius: 18px; background: var(--surface-2); touch-action: none;
      transition: background 60ms;
    }
    .game--memory .memory-cell.is-lit { background: var(--yellow); box-shadow: 0 0 24px var(--yellow); }
    .game--memory .memory-cell.is-done { background: var(--good); }
    .game--memory .memory-cell.is-wrong { background: var(--bad); }
    .game--memory .memory-note {
      position: absolute; left: 0; right: 0; bottom: 7%; margin: 0; text-align: center;
      font-size: 20px; font-weight: 800; color: var(--muted); pointer-events: none;
    }
  `,

  start(ctx) {
    const sequence = ctx.shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8]).slice(0, 3);
    const interval = Math.round(ctx.tune(420, 220)); // 한 칸 보여 주는 간격(ms)
    const lead = 200;
    const grid = ctx.el('div', { className: 'memory-grid' });
    const note = ctx.el('p', { className: 'memory-note', text: '잘 보세요' });
    const cells = Array.from({ length: 9 }, (_, i) => {
      const cell = ctx.el('button', { className: 'memory-cell', attrs: { type: 'button' } }, grid);
      cell.dataset.cell = String(i);
      return cell;
    });
    let ready = false;
    let step = 0;

    sequence.forEach((index, order) => {
      const at = lead + order * interval;
      ctx.after(at, () => {
        cells[index].classList.add('is-lit');
        ctx.sound('tap');
      });
      ctx.after(at + interval * 0.7, () => cells[index].classList.remove('is-lit'));
    });
    ctx.after(lead + sequence.length * interval, () => {
      ready = true;
      note.textContent = '이제 따라 하기!';
      ctx.sound('go');
    });

    cells.forEach((cell, i) =>
      ctx.on(cell, 'pointerdown', (event) => {
        event.preventDefault?.();
        if (!ready) return; // 보여 주는 동안 누른 것은 무시
        if (i === sequence[step]) {
          cell.classList.add('is-done');
          ctx.sound('tap');
          step += 1;
          if (step === sequence.length) ctx.win('기억력 짱!');
        } else {
          cell.classList.add('is-wrong');
          ctx.lose('순서가 달라요');
        }
      })
    );
    ctx.onTimeout(() => ctx.lose(`${step} / ${sequence.length}`));
    ctx.expose(() => ({ sequence, interval, ready, step }));
  }
};
