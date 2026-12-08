// 밀어! — 화살표 방향대로 연속 스와이프(3~6개). 틀리면 실패. PC는 방향키.

const ARROWS = { up: '↑', down: '↓', left: '←', right: '→' };

export default {
  id: 'swipe',
  word: '밀어!',
  hint: '화살표 방향으로 쓱쓱',
  type: 'swipe',
  time: { base: 3200, min: 2600 },
  // 최고 배속: 빨라지지 않음(사람 흉내 봇 6단계 성공률 1배 96%, 1.1배면 81%로 떨어짐, README 표)
  speedCap: 1,
  styles: `
    .game--swipe .swipe-big {
      position: absolute; left: 50%; top: 40%; translate: -50% -50%;
      width: 180px; height: 180px; border-radius: 40px; display: grid; place-items: center;
      background: var(--accent); color: #fff; font-size: 120px; font-weight: 900; line-height: 1;
    }
    .game--swipe .swipe-big.is-next { animation: swipe-in 120ms ease-out; }
    .game--swipe .swipe-row {
      position: absolute; left: 0; right: 0; bottom: 14%;
      display: flex; justify-content: center; gap: 8px;
    }
    .game--swipe .swipe-item {
      width: 44px; height: 44px; border-radius: 12px; display: grid; place-items: center;
      background: var(--surface-2); font-size: 26px; font-weight: 900; color: var(--muted);
    }
    .game--swipe .swipe-item.is-now { background: var(--accent); color: #fff; }
    .game--swipe .swipe-item.is-done { background: var(--good); color: #fff; }
    .game--swipe .swipe-item.is-wrong { background: var(--bad); color: #fff; }
    @keyframes swipe-in { from { scale: 0.7; opacity: 0.4; } to { scale: 1; opacity: 1; } }
  `,

  start(ctx) {
    const count = ctx.tuneInt(3, 6);
    const dirs = Object.keys(ARROWS);
    const arrows = [];
    for (let i = 0; i < count; i += 1) arrows.push(ctx.pick(dirs));
    const big = ctx.el('div', { className: 'swipe-big', text: ARROWS[arrows[0]] });
    const row = ctx.el('div', { className: 'swipe-row' });
    const items = arrows.map((dir, i) =>
      ctx.el('div', { className: `swipe-item${i === 0 ? ' is-now' : ''}`, text: ARROWS[dir] }, row)
    );
    let index = 0;

    ctx.onSwipe((dir) => {
      if (dir !== arrows[index]) {
        items[index].classList.add('is-wrong');
        ctx.sound('miss');
        ctx.lose('방향이 달라요');
        return;
      }
      items[index].classList.remove('is-now');
      items[index].classList.add('is-done');
      ctx.sound('move');
      index += 1;
      if (index === arrows.length) {
        ctx.win('완벽!');
        return;
      }
      items[index].classList.add('is-now');
      big.textContent = ARROWS[arrows[index]];
      big.classList.remove('is-next');
      void big.offsetWidth;
      big.classList.add('is-next');
    });

    ctx.onTimeout(() => ctx.lose(`${index} / ${arrows.length}`));
    ctx.expose(() => ({ arrows, index }));
  }
};
