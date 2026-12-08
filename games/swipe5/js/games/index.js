// 미니게임 목록: 새 게임 파일을 만들면 여기에 import 한 줄과 목록 한 칸을 추가합니다.
// 순서는 개별 게임 목록에 보이는 순서입니다(도전 모드는 무작위).

// 탭
import bigger from './bigger.js';
import color from './color.js';
import math from './math.js';
import memory from './memory.js';
import pick from './pick.js';
import pop from './pop.js';
import stop from './stop.js';
import wait from './wait.js';
// 누르기·떼기·연타
import block from './block.js';
import dart from './dart.js';
import pour from './pour.js';
import pull from './pull.js';
import pump from './pump.js';
// 드래그·돌리기
import catchGame from './catch.js';
import circle from './circle.js';
import cut from './cut.js';
import dial from './dial.js';
import dodge from './dodge.js';
import shadow from './shadow.js';
// 스와이프
import shoot from './shoot.js';
import swipe from './swipe.js';

export default [
  // 탭
  stop,
  wait,
  pick,
  math,
  memory,
  pop,
  bigger,
  color,
  // 누르기·떼기·연타
  pour,
  pump,
  dart,
  pull,
  block,
  // 드래그·돌리기
  cut,
  dodge,
  circle,
  catchGame,
  shadow,
  dial,
  // 스와이프
  swipe,
  shoot
];
