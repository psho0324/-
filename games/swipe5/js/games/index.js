// 미니게임 목록: 새 게임 파일을 만들면 여기에 import 한 줄과 목록 한 칸을 추가합니다.
// 순서는 연습 목록에 보이는 순서입니다(도전 모드는 무작위).

// 탭
import bigger from './bigger.js';
import block from './block.js';
import color from './color.js';
import math from './math.js';
import memory from './memory.js';
import pick from './pick.js';
import pop from './pop.js';
import stop from './stop.js';
import wait from './wait.js';
// 누르고 떼기·연타
import dart from './dart.js';
import pour from './pour.js';
import pull from './pull.js';
import pump from './pump.js';
// 드래그
import catchGame from './catch.js';
import circle from './circle.js';
import cut from './cut.js';
import dodge from './dodge.js';
import shadow from './shadow.js';
// 스와이프·돌리기
import screw from './screw.js';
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
  block,
  // 누르고 떼기·연타
  pour,
  pump,
  dart,
  pull,
  // 드래그
  cut,
  dodge,
  circle,
  catchGame,
  shadow,
  // 스와이프·돌리기
  swipe,
  shoot,
  screw
];
