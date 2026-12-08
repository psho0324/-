// 게임별 최고 배속(speedCap) 재기(배포하지 않음)
// 사람 흉내 봇(tests/swipe5/helpers/human.mjs)으로 6단계에서 배속을 0.1씩 올려 가며 여러 판씩 하고,
// 성공률이 보통 속도(1배)의 85% 아래로 처음 떨어지기 직전 배속을 최고 배속으로 알려 줍니다.
//
// 저장소 맨 위에서: node games/swipe5/tools/measure-speed-caps.mjs [판 수=2000] [게임 id,…]
// 예) node games/swipe5/tools/measure-speed-caps.mjs 500 dodge,shadow
// 결과를 보고 게임 파일의 speedCap과 README 표를 고칩니다(npm run test:swipe5가 다시 확인).

import { MAX_SPEED, SPEED, speedOf } from '../js/engine/speed.js';
import games from '../js/games/index.js';
import { humanRate } from '../../../tests/swipe5/helpers/human.mjs';

const RUNS = Number(process.argv[2]) || 2000;
const only = process.argv[3]?.split(',');
const RULE = 0.85; // 1배 성공률의 이만큼까지는 "빨라져도 공정"

const speeds = Array.from({ length: SPEED.maxSteps + 1 }, (_, i) => speedOf(i));
const pct = (v) => (v === undefined ? '  -' : String(Math.round(v * 100)).padStart(3));

console.log(`판 수 ${RUNS}, 기준: 1배 성공률의 ${RULE * 100}% (최대 ${MAX_SPEED}배)`);
console.log(`${'게임'.padEnd(6)} 최고  ` + speeds.map((s) => String(s).padStart(4)).join(''));
for (const game of games) {
  if (only && !only.includes(game.id)) continue;
  const rates = {};
  let cap = 1;
  let capped = false;
  let low = 0;
  for (const speed of speeds) {
    rates[speed] = await humanRate(game, { speed, runs: RUNS });
    if (!capped && rates[speed] >= RULE * rates[1]) cap = speed;
    else capped = true;
    low = rates[speed] < 0.5 * rates[1] ? low + 1 : 0;
    if (low >= 3) break; // 1배의 절반 아래가 세 번 이어지면 더 볼 필요 없음
  }
  console.log(
    `${game.word.padEnd(6)} ${String(cap).padEnd(4)} ` +
      speeds.map((s) => ` ${pct(rates[s])}`).join('') +
      (game.speedCap === cap ? '' : `   ← 지금 적힌 값 ${game.speedCap}`)
  );
}
