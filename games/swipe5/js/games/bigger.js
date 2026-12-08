// 큰 거! — 왼쪽·오른쪽 중 더 큰 수 쪽을 탭(PC는 ←·→)
// 단계: 정수 → 비슷한 세 자리 → 0.9 vs 0.89 같은 소수 → 음수 → 음수 소수 → 섞어서

const num = (text) => ({ text, value: Number(text) });

/** 단계별 두 수 { a, b } (a·b: { text, value }) */
export function makePair(level, random) {
  const int = (min, max) => min + Math.floor(random() * (max - min + 1));
  const kind = level >= 6 ? int(2, 5) : level;
  switch (kind) {
    case 1: {
      const a = int(5, 95);
      let b = a + (random() < 0.5 ? -1 : 1) * int(4, 30);
      if (b < 1 || b > 99 || b === a) b = a > 50 ? a - int(4, 30) : a + int(4, 30);
      return { a: num(String(a)), b: num(String(b)) };
    }
    case 2: {
      // 같은 숫자 셋을 자리만 바꾼 세 자리 수(683 vs 638)
      const digits = [];
      while (digits.length < 3) {
        const d = int(1, 9);
        if (!digits.includes(d)) digits.push(d);
      }
      const [x, y, z] = digits;
      const other = random() < 0.5 ? [x, z, y] : [y, x, z];
      return { a: num(digits.join('')), b: num(other.join('')) };
    }
    case 3: {
      // 자릿수가 많다고 큰 게 아님: 0.9 vs 0.89
      const whole = int(0, 3);
      const tenth = int(2, 9);
      const shorter = `${whole}.${tenth}`;
      const longer = `${whole}.${tenth - 1}${int(1, 9)}`;
      return { a: num(shorter), b: num(longer) };
    }
    case 4: {
      // 음수: -12 vs -21
      const x = int(1, 9);
      let y = int(1, 9);
      if (y === x) y = (x % 9) + 1;
      return { a: num(`-${x}${y}`), b: num(`-${y}${x}`) };
    }
    default: {
      // 음수 소수: -0.5 vs -0.45
      const tenth = int(2, 9);
      return { a: num(`-0.${tenth}`), b: num(`-0.${tenth - 1}${int(1, 9)}`) };
    }
  }
}

export default {
  id: 'bigger',
  word: '큰 거!',
  hint: '더 큰 수 쪽을 탭',
  type: 'tap',
  time: { base: 2200, min: 1500 },
  // 최고 배속: 사람 흉내 봇 6단계 성공률 1배 97% → 1.6배 85%(README 표)
  speedCap: 1.6,
  styles: `
    .game--bigger .bigger-side {
      position: absolute; top: 18%; bottom: 18%; width: calc(50% - 18px);
      display: grid; place-items: center; border-radius: 24px;
      background: var(--surface); border: 3px solid var(--line);
      font-size: clamp(36px, 12vw, 60px); font-weight: 900; letter-spacing: -0.03em;
    }
    .game--bigger .bigger-side.is-left { left: 12px; }
    .game--bigger .bigger-side.is-right { right: 12px; }
    .game--bigger .bigger-side.is-big { border-color: var(--good); background: color-mix(in srgb, var(--good) 18%, var(--surface)); }
    .game--bigger .bigger-side.is-wrong { border-color: var(--bad); }
    .game--bigger .bigger-vs {
      position: absolute; left: 50%; top: 50%; translate: -50% -50%; margin: 0;
      color: var(--muted); font-weight: 900; font-size: 20px;
    }
  `,

  start(ctx) {
    const pair = makePair(ctx.level, ctx.random);
    const [left, right] = ctx.chance(0.5) ? [pair.a, pair.b] : [pair.b, pair.a];
    const answer = left.value > right.value ? 'left' : 'right';
    const big = answer === 'left' ? left : right;
    const sides = {
      left: ctx.el('div', { className: 'bigger-side is-left', text: left.text }),
      right: ctx.el('div', { className: 'bigger-side is-right', text: right.text })
    };
    ctx.el('p', { className: 'bigger-vs', text: 'vs' });

    function choose(side) {
      sides[answer].classList.add('is-big');
      if (side === answer) ctx.win('정답!');
      else {
        sides[side].classList.add('is-wrong');
        ctx.lose(`큰 쪽은 ${big.text}`);
      }
    }

    ctx.onPointerDown((p) => choose(p.x < ctx.width / 2 ? 'left' : 'right'));
    ctx.onKey(['ArrowLeft', 'ArrowRight'], (event) =>
      choose(event.key === 'ArrowLeft' ? 'left' : 'right')
    );
    ctx.onTimeout(() => ctx.lose(`큰 쪽은 ${big.text}`));
    ctx.expose(() => ({ left: left.text, right: right.text, answer }));
  }
};
