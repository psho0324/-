// 새 미니게임 틀: 이 파일을 js/games/<id>.js로 복사하고, js/games/index.js 목록에 한 줄 추가하면 끝입니다.
// 엔진이 대신 해 주는 것: 카드 넘김, 지시 단어·힌트, 제한 시간, 성공/실패 화면, 효과음·진동, 뒷정리.
// 게임이 할 일: start(ctx)에서 장면을 그리고, 입력을 받아 ctx.win('문구') 또는 ctx.lose('문구')를 부르기.
//
// 규칙
// - 한 번의 판단으로 1~3초 안에 끝나게(시간은 최대 5초). 가만히 기다려야 이기는 게임은 만들지 않습니다.
// - window·document·setTimeout을 직접 쓰지 말고 ctx의 도구(ctx.el, ctx.after, ctx.frame…)를 씁니다.
//   그래야 판정 순간 모든 입력·타이머가 자동으로 멈추고, 테스트에서 시간을 빨리 감을 수 있습니다.
// - styles의 CSS는 .game--<id> 안에서만, @keyframes 이름은 '<id>-'로 시작합니다.
// - 난이도는 ctx.tune(1단계 값, 최고 단계 값)으로: 단계가 오를수록 판정이 엄격해집니다.

export default {
  id: 'example', // 영문 소문자·숫자·하이픈
  word: '눌러!', // 6자 이하 지시 단어
  hint: '초록 버튼을 누르세요', // 24자 이하 한 줄 힌트
  type: 'tap', // tap | press | drag | swipe (개별 게임 목록 묶음)
  time: { base: 3000, min: 2000 }, // 1단계 제한 시간 → 최고 단계 제한 시간(ms)
  timeoutResult: 'lose', // 시간이 다 되면 실패(버티기 게임이면 'win')
  styles: `
    .game--example .example-button {
      position: absolute; left: 50%; top: 50%; translate: -50% -50%;
      width: 140px; height: 140px; border: 0; border-radius: 50%;
      background: var(--good); color: #fff; font-size: 28px; font-weight: 900;
    }
  `,

  /** @param {object} ctx 엔진이 주는 도구(js/engine/context.js 참고) */
  start(ctx) {
    const button = ctx.el('button', { className: 'example-button', text: '꾹' });
    ctx.on(button, 'pointerdown', () => ctx.win('딱!'));
    ctx.onKey(' ', () => ctx.win('딱!'));
    ctx.expose(() => ({ ready: true })); // 테스트에서 상태를 읽을 때
  }
};
