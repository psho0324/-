// 색깔! — 색 이름 글자가 다른 색으로 칠해져 있을 때, "글자 색" 버튼을 탭(뜻에 속지 않기)
// 3단계부터는 버튼에도 엉뚱한 색 이름이 적혀 있습니다. PC는 숫자키 1~4.

export const COLORS = Object.freeze([
  { name: '빨강', hex: '#e11d48' },
  { name: '파랑', hex: '#2563eb' },
  { name: '초록', hex: '#16a34a' },
  { name: '노랑', hex: '#eab308' },
  { name: '보라', hex: '#9333ea' }
]);

export default {
  id: 'color',
  word: '색깔!',
  hint: '글자의 색을 고르기',
  type: 'tap',
  time: { base: 2800, min: 2000 },
  styles: `
    .game--color .color-word {
      position: absolute; left: 0; right: 0; top: 22%; margin: 0; text-align: center;
      font-size: clamp(72px, 24vw, 120px); font-weight: 900; letter-spacing: -0.04em;
    }
    .game--color .color-options {
      position: absolute; left: 16px; right: 16px; bottom: 10%;
      display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px;
    }
    .game--color .color-option {
      min-height: 84px; border: 0; border-radius: 20px; color: #fff;
      font-size: 26px; font-weight: 900; touch-action: none;
      text-shadow: 0 2px 0 rgb(0 0 0 / 30%);
    }
    .game--color .color-option.is-right { outline: 6px solid var(--ink); outline-offset: 3px; }
  `,

  start(ctx) {
    const [word, ink, ...rest] = ctx.shuffle(COLORS);
    const options = ctx.shuffle([word, ink, ...rest.slice(0, 2)]);
    const tricky = ctx.level >= 3;
    // 버튼 글자(3단계부터): 보기 이름을 한 칸 이상 밀어 붙여, 어떤 버튼도 자기 색 이름이 아니게
    const shift = ctx.randomInt(1, options.length - 1);
    const labels = options.map((_, i) =>
      tricky ? options[(i + shift) % options.length].name : ''
    );

    ctx.el('p', { className: 'color-word', text: word.name, style: { color: ink.hex } });
    const box = ctx.el('div', { className: 'color-options' });
    const buttons = options.map((option, i) => {
      const button = ctx.el(
        'button',
        {
          className: 'color-option',
          text: labels[i],
          style: { background: option.hex },
          attrs: { type: 'button', 'aria-label': option.name }
        },
        box
      );
      button.dataset.color = option.name;
      return button;
    });

    function choose(index) {
      buttons[options.indexOf(ink)].classList.add('is-right');
      if (options[index] === ink) ctx.win('정답!');
      else ctx.lose(`글자 색은 ${ink.name}`);
    }
    buttons.forEach((button, i) =>
      ctx.on(button, 'pointerdown', (event) => {
        event.preventDefault?.();
        choose(i);
      })
    );
    ctx.onKey(['1', '2', '3', '4'], (event) => choose(Number(event.key) - 1));
    ctx.onTimeout(() => ctx.lose(`글자 색은 ${ink.name}`));
    ctx.expose(() => ({
      word: word.name,
      ink: ink.name,
      options: options.map((o, i) => ({ name: o.name, label: labels[i] }))
    }));
  }
};
