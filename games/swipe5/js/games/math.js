// 맞혀! — 계산식의 답을 보기 3개 중에서 탭(PC는 숫자키 1·2·3)

const MINUS = '−';

/** 단계별 문제 하나: { text, answer, options(3개) } */
export function makeQuestion(level, random) {
  const int = (min, max) => min + Math.floor(random() * (max - min + 1));
  let a;
  let b;
  let op = '+';
  switch (Math.min(level, 6)) {
    case 1:
      a = int(1, 9);
      b = int(1, 9);
      break;
    case 2:
      a = int(11, 49);
      b = int(2, 9);
      break;
    case 3:
      a = int(20, 59);
      b = int(3, 19);
      op = MINUS;
      break;
    case 4:
      a = int(2, 9);
      b = int(2, 9);
      op = '×';
      break;
    case 5:
      a = int(31, 79);
      b = int(12, 29);
      op = random() < 0.5 ? '+' : MINUS;
      break;
    default:
      a = int(3, 9);
      b = int(11, 19);
      op = '×';
  }
  const answer = op === '+' ? a + b : op === MINUS ? a - b : a * b;
  // 헷갈리는 보기: 1·2·10 차이(곱셈은 한 단 차이도)
  const deltas = [1, -1, 2, -2, 10, -10];
  if (op === '×') deltas.push(a, -a, b, -b);
  const pool = [...new Set(deltas.map((d) => answer + d))].filter((n) => n >= 0 && n !== answer);
  const wrong = [];
  while (wrong.length < 2) {
    const n = pool.splice(Math.floor(random() * pool.length), 1)[0];
    wrong.push(n);
  }
  const options = [answer, ...wrong];
  for (let i = options.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [options[i], options[j]] = [options[j], options[i]];
  }
  return { text: `${a} ${op} ${b}`, answer, options };
}

export default {
  id: 'math',
  word: '맞혀!',
  hint: '답을 골라 탭',
  type: 'tap',
  time: { base: 3500, min: 2400 },
  // 최고 배속: 사람 흉내 봇 6단계 성공률 1배 95% → 1.6배 86%(README 표)
  speedCap: 1.6,
  styles: `
    .game--math .math-question {
      position: absolute; left: 0; right: 0; top: 24%; margin: 0; text-align: center;
      font-size: clamp(48px, 15vw, 72px); font-weight: 900; letter-spacing: -0.02em;
    }
    .game--math .math-question span { color: var(--muted); }
    .game--math .math-options {
      position: absolute; left: 16px; right: 16px; bottom: 12%;
      display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px;
    }
    .game--math .math-option {
      min-height: 96px; border: 3px solid var(--line); border-radius: 20px;
      background: var(--surface); font-size: 34px; font-weight: 900; touch-action: none;
    }
    .game--math .math-option.is-right { background: var(--good); border-color: var(--good); color: #fff; }
    .game--math .math-option.is-wrong { background: var(--bad); border-color: var(--bad); color: #fff; }
  `,

  start(ctx) {
    const q = makeQuestion(ctx.level, ctx.random);
    ctx.el('p', { className: 'math-question', text: `${q.text} = ?` });
    const row = ctx.el('div', { className: 'math-options' });
    const buttons = q.options.map((value) => {
      const button = ctx.el(
        'button',
        { className: 'math-option', text: value, attrs: { type: 'button' } },
        row
      );
      button.dataset.option = String(value);
      return button;
    });

    function choose(index) {
      const value = q.options[index];
      const right = buttons[q.options.indexOf(q.answer)];
      right.classList.add('is-right');
      if (value === q.answer) ctx.win('정답!');
      else {
        buttons[index].classList.add('is-wrong');
        ctx.lose(`정답은 ${q.answer}`);
      }
    }

    buttons.forEach((button, index) =>
      ctx.on(button, 'pointerdown', (event) => {
        event.preventDefault?.();
        choose(index);
      })
    );
    ctx.onKey(['1', '2', '3'], (event) => choose(Number(event.key) - 1));
    ctx.onTimeout(() => ctx.lose(`정답은 ${q.answer}`));
    ctx.expose(() => ({ question: q.text, answer: q.answer, options: q.options }));
  }
};
