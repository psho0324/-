// 음력 표 검증용 천문 계산 (테스트 전용, 앱에는 들어가지 않음)
// - 합삭(새달): Jean Meeus, Astronomical Algorithms 2판 49장의 식(주기항 25개 + 행성 보정 14개). 오차는 수십 초 안팎입니다.
// - 태양 겉보기 황경: 같은 책 25장의 간단한 식(약 0.01도, 시간으로 15분 안팎). 중기(中氣) 시각을 찾는 데 씁니다.
// - ΔT(지구 자전 보정): Espenak·Meeus의 다항식(NASA, 1900~2050년 구간).
// 시각은 율리우스일(JD)로 다루고, 한국 시간은 UT에 표준시 차이를 더해 날짜를 정합니다.
'use strict';
const RAD = Math.PI / 180;
const sin = (deg) => Math.sin(deg * RAD);

function deltaT(year) { // 초
  let t;
  if (year < 1920) { t = year - 1900; return -2.79 + 1.494119 * t - 0.0598939 * t ** 2 + 0.0061966 * t ** 3 - 0.000197 * t ** 4; }
  if (year < 1941) { t = year - 1920; return 21.20 + 0.84493 * t - 0.0761 * t ** 2 + 0.0020936 * t ** 3; }
  if (year < 1961) { t = year - 1950; return 29.07 + 0.407 * t - t ** 2 / 233 + t ** 3 / 2547; }
  if (year < 1986) { t = year - 1975; return 45.45 + 1.067 * t - t ** 2 / 260 - t ** 3 / 718; }
  if (year < 2005) { t = year - 2000; return 63.86 + 0.3345 * t - 0.060374 * t ** 2 + 0.0017275 * t ** 3 + 0.000651814 * t ** 4 + 0.00002373599 * t ** 5; }
  t = year - 2000; return 62.92 + 0.32217 * t + 0.005589 * t ** 2;
}

// k번째 합삭의 JDE(역학시). k = 0은 2000년 1월 6일 무렵.
function newMoonJDE(k) {
  const T = k / 1236.85;
  let jde = 2451550.09766 + 29.530588861 * k + 0.00015437 * T ** 2 - 0.00000015 * T ** 3 + 0.00000000073 * T ** 4;
  const E = 1 - 0.002516 * T - 0.0000074 * T ** 2;
  const M = 2.5534 + 29.1053567 * k - 0.0000014 * T ** 2 - 0.00000011 * T ** 3;
  const Mp = 201.5643 + 385.81693528 * k + 0.0107582 * T ** 2 + 0.00001238 * T ** 3 - 0.000000058 * T ** 4;
  const F = 160.7108 + 390.67050284 * k - 0.0016118 * T ** 2 - 0.00000227 * T ** 3 + 0.000000011 * T ** 4;
  const Om = 124.7746 - 1.56375588 * k + 0.0020672 * T ** 2 + 0.00000215 * T ** 3;
  jde += -0.4072 * sin(Mp) + 0.17241 * E * sin(M) + 0.01608 * sin(2 * Mp) + 0.01039 * sin(2 * F)
    + 0.00739 * E * sin(Mp - M) - 0.00514 * E * sin(Mp + M) + 0.00208 * E * E * sin(2 * M)
    - 0.00111 * sin(Mp - 2 * F) - 0.00057 * sin(Mp + 2 * F) + 0.00056 * E * sin(2 * Mp + M)
    - 0.00042 * sin(3 * Mp) + 0.00042 * E * sin(M + 2 * F) + 0.00038 * E * sin(M - 2 * F)
    - 0.00024 * E * sin(2 * Mp - M) - 0.00017 * sin(Om) - 0.00007 * sin(Mp + 2 * M)
    + 0.00004 * sin(2 * Mp - 2 * F) + 0.00004 * sin(3 * M) + 0.00003 * sin(Mp + M - 2 * F)
    + 0.00003 * sin(2 * Mp + 2 * F) - 0.00003 * sin(Mp + M + 2 * F) + 0.00003 * sin(Mp - M + 2 * F)
    - 0.00002 * sin(Mp - M - 2 * F) - 0.00002 * sin(3 * Mp + M) + 0.00002 * sin(4 * Mp);
  const A = [
    [0.000325, 299.77 + 0.107408 * k - 0.009173 * T ** 2], [0.000165, 251.88 + 0.016321 * k], [0.000164, 251.83 + 26.651886 * k],
    [0.000126, 349.42 + 36.412478 * k], [0.00011, 84.66 + 18.206239 * k], [0.000062, 141.74 + 53.303771 * k],
    [0.00006, 207.14 + 2.453732 * k], [0.000056, 154.84 + 7.30686 * k], [0.000047, 34.52 + 27.261239 * k],
    [0.000042, 207.19 + 0.121824 * k], [0.00004, 291.34 + 1.844379 * k], [0.000037, 161.72 + 24.198154 * k],
    [0.000035, 239.56 + 25.513099 * k], [0.000023, 331.55 + 3.592518 * k],
  ];
  for (const [c, a] of A) jde += c * sin(a);
  return jde;
}

// 태양 겉보기 황경(도, 0~360)
function sunLongitude(jde) {
  const T = (jde - 2451545.0) / 36525;
  const L0 = 280.46646 + 36000.76983 * T + 0.0003032 * T * T;
  const M = 357.52911 + 35999.05029 * T - 0.0001537 * T * T;
  const C = (1.914602 - 0.004817 * T - 0.000014 * T * T) * sin(M) + (0.019993 - 0.000101 * T) * sin(2 * M) + 0.000289 * sin(3 * M);
  const om = 125.04 - 1934.136 * T;
  const lon = L0 + C - 0.00569 - 0.00478 * sin(om);
  return ((lon % 360) + 360) % 360;
}

// 태양 황경이 target(도)이 되는 JDE. guess 근처에서 찾습니다.
function sunAt(target, guess) {
  let t = guess;
  for (let i = 0; i < 8; i++) {
    let d = target - sunLongitude(t);
    d = ((d + 540) % 360) - 180;
    t += d / 0.98564736;
  }
  return t;
}

const jdOfUTC = (ms) => ms / 86400000 + 2440587.5;
const utcOfJD = (jd) => (jd - 2440587.5) * 86400000;
const yearOfJD = (jd) => new Date(utcOfJD(jd)).getUTCFullYear();
// 역학시 JDE → 주어진 표준시(시간 단위)의 날짜 'YYYY-MM-DD'와 자정에서 떨어진 분(가까운 쪽)
function localDate(jde, offsetHours) {
  const ut = jde - deltaT(yearOfJD(jde)) / 86400;
  const ms = utcOfJD(ut) + offsetHours * 3600000;
  const d = new Date(ms);
  const minutes = d.getUTCHours() * 60 + d.getUTCMinutes() + d.getUTCSeconds() / 60;
  return { date: d.toISOString().slice(0, 10), fromMidnight: Math.min(minutes, 1440 - minutes), time: d.toISOString().slice(11, 16) };
}
// 그 날짜에 가장 가까운 합삭의 k
const nearestK = (dateKey) => Math.round((jdOfUTC(Date.parse(dateKey + 'T00:00:00Z')) - 2451550.09766) / 29.530588861);

module.exports = { deltaT, newMoonJDE, sunLongitude, sunAt, localDate, nearestK, jdOfUTC };
