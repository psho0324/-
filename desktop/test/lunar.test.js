// node test/lunar.test.js — 음력 표(renderer/lunar.js) 검사
// 표는 korean-lunar-calendar 0.4.0으로 만들었고, 여기서 세 가지로 따로 확인합니다.
//   1) 지금까지 앱에 있던 명절 표(2024~2035년, 한국 표준시 합삭 계산으로 확인한 날짜)와 같은지
//   2) 독립 천문 계산(test/astro.js, Meeus 합삭·태양 황경 식)과 1900~2050년 모든 달이 맞는지
//   3) 한국천문연구원 표본 15개(docs/lunar-kasi-samples.md)에 표가 내는 답이 그대로인지(사용자 확인 대기)
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const L = require('../renderer/lunar.js');
const A = require('./astro.js');

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('PASS ' + name); };
const DAY = 86400000;
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const FIRST = Date.UTC(1900, 0, 1), LAST = Date.UTC(2050, 11, 31);

// 표 전체를 하루씩 훑어 음력 달 목록을 만듭니다(다른 검사가 같이 씁니다).
const months = [];
for (let ms = FIRST; ms <= LAST; ms += DAY) {
  const l = L.toLunar(iso(ms));
  const m = months[months.length - 1];
  if (!m || m.year !== l.year || m.month !== l.month || m.leap !== l.leap) months.push({ year: l.year, month: l.month, leap: l.leap, start: iso(ms), firstDay: l.day, days: 1 });
  else m.days++;
}

t('범위: 양력 1900-01-01 ~ 2050-12-31 (음력 1899년 12월 1일 ~ 2050년 11월 18일)', () => {
  assert.deepStrictEqual(L.RANGE, { solarFirst: '1900-01-01', solarLast: '2050-12-31',
    lunarFirst: { year: 1899, month: 12, day: 1, leap: false }, lunarLast: { year: 2050, month: 11, day: 18, leap: false } });
  assert.deepStrictEqual(L.toLunar('1900-01-01'), { year: 1899, month: 12, day: 1, leap: false });
  assert.deepStrictEqual(L.toLunar('2050-12-31'), { year: 2050, month: 11, day: 18, leap: false });
  assert.strictEqual(L.toLunar('1899-12-31'), null);
  assert.strictEqual(L.toLunar('2051-01-01'), null);
  assert.strictEqual(L.toSolar(2050, 11, 19), null);   // 범위 끝 다음 날
  assert.strictEqual(L.toSolar(1899, 11, 30), null);   // 범위 첫날 전
  assert.strictEqual(L.toSolar(2051, 1, 1), null);
  assert.strictEqual(L.toLunar('2026-02-30'), null);   // 없는 양력 날짜
  assert.strictEqual(L.toLunar('엉터리'), null);
});

t('하루씩 이어지고 양력↔음력 왕복이 같음', () => {
  let prev = null;
  for (let ms = FIRST; ms <= LAST; ms += DAY) {
    const k = iso(ms), l = L.toLunar(k);
    assert.ok(l, k);
    assert.strictEqual(L.toSolar(l.year, l.month, l.day, l.leap), k, k);
    if (prev) {
      if (l.day === 1) assert.ok(prev.day === 29 || prev.day === 30, k + ' 앞 달 길이 ' + prev.day);
      else assert.strictEqual(l.day, prev.day + 1, k);
    }
    prev = l;
  }
  assert.strictEqual(months[0].firstDay, 1);
  for (const m of months.slice(0, -1)) assert.ok(m.days === 29 || m.days === 30, `${m.year}/${m.month} ${m.days}일`);
  assert.strictEqual(months.length, 1868);
});

t('달 길이와 없는 날짜', () => {
  for (const m of months.slice(0, -1)) assert.strictEqual(L.monthDays(m.year, m.month, m.leap), m.days, `${m.year}/${m.leap ? '윤' : ''}${m.month}`);
  assert.strictEqual(L.monthDays(2050, 11), null);            // 범위 끝에서 잘린 달
  assert.strictEqual(L.monthDays(2024, 2, true), null);       // 윤달이 없는 해의 윤달
  const small = months.find((m) => m.year === 2026 && m.days === 29 && !m.leap);
  assert.strictEqual(L.toSolar(2026, small.month, 30), null); // 작은달의 30일
  assert.strictEqual(L.toSolar(2026, 13, 1), null);
  assert.strictEqual(L.toSolar(2026, 1, 0), null);
});

t('명절: 지금까지 앱의 명절 표(2024~2035년 36개)와 같음', () => {
  const OLD = {
    2024: ['2024-02-10', '2024-05-15', '2024-09-17'], 2025: ['2025-01-29', '2025-05-05', '2025-10-06'],
    2026: ['2026-02-17', '2026-05-24', '2026-09-25'], 2027: ['2027-02-07', '2027-05-13', '2027-09-15'],
    2028: ['2028-01-27', '2028-05-02', '2028-10-03'], 2029: ['2029-02-13', '2029-05-20', '2029-09-22'],
    2030: ['2030-02-03', '2030-05-09', '2030-09-12'], 2031: ['2031-01-23', '2031-05-28', '2031-10-01'],
    2032: ['2032-02-11', '2032-05-16', '2032-09-19'], 2033: ['2033-01-31', '2033-05-06', '2033-09-08'],
    2034: ['2034-02-19', '2034-05-25', '2034-09-27'], 2035: ['2035-02-08', '2035-05-15', '2035-09-16'],
  };
  for (const [y, [seol, buddha, chuseok]] of Object.entries(OLD)) {
    assert.strictEqual(L.toSolar(+y, 1, 1), seol, y + ' 설날');
    assert.strictEqual(L.toSolar(+y, 4, 8), buddha, y + ' 부처님오신날');
    assert.strictEqual(L.toSolar(+y, 8, 15), chuseok, y + ' 추석');
  }
});

t('윤달: 1900~2050년 56개, 최근 윤달 목록', () => {
  const leaps = months.filter((m) => m.leap).map((m) => `${m.year}-${m.month}`);
  assert.strictEqual(leaps.length, 56);
  assert.deepStrictEqual(leaps.filter((x) => x >= '2020'),
    ['2020-4', '2023-2', '2025-6', '2028-5', '2031-3', '2033-11', '2036-6', '2039-5', '2042-2', '2044-7', '2047-5', '2050-3']);
  assert.strictEqual(L.leapMonth(2023), 2);
  assert.strictEqual(L.leapMonth(2024), 0);
  assert.strictEqual(L.leapMonth(1800), null);
  for (const m of months.filter((x) => x.leap)) assert.strictEqual(L.leapMonth(m.year), m.month);
});

// 독립 계산: 1912년 전은 동경 120도(UTC+8), 1912년부터 한국 표준시(UTC+9)로 합삭 날짜를 정합니다.
const zone = (date) => (date < '1912-01-01' ? 8 : 9);
t('천문 계산: 모든 달의 1일이 한국 표준시로 합삭이 든 날', () => {
  const close = [];
  for (const m of months) {
    const d = A.localDate(A.newMoonJDE(A.nearestK(m.start)), zone(m.start));
    assert.strictEqual(d.date, m.start, `${m.year}/${m.leap ? '윤' : ''}${m.month}: 표 ${m.start}, 계산 ${d.date} ${d.time}`);
    if (d.fromMidnight < 15) close.push(`${m.start} ${d.time}`);
  }
  // 합삭이 자정 15분 안인 달은 계산 오차를 생각해 한국천문연구원 표본으로 따로 확인합니다(3·7·8·9·13번 등).
  console.log(`  합삭이 자정 15분 안인 달 ${close.length}개`);
});

t('천문 계산: 윤달은 중기가 없는 달, 평달은 그 달의 중기가 든 달 (알려진 특수한 해만 예외)', () => {
  // 중기(태양 황경 30도의 배수) → 달 번호: 330도 우수 = 1월, 0도 춘분 = 2월, ... 270도 동지 = 11월, 300도 대한 = 12월
  const monthOfTerm = (lon) => ((Math.round(lon / 30) + 2) % 12) || 12;
  // 한 달에 중기가 둘이거나 없는데도 윤달이 아닌 달이 생기는 해. 이때는 동지가 든 달이 11월이 되도록 이름이 정해집니다.
  const SPECIAL = ['1965-9', '1965-10', '1984-11', '1984-12', '1985-1', '2033-8', '2033-9', '2033-10', '2033-11', '2033-12', '2034-1'];
  const seen = [];
  for (let i = 0; i + 1 < months.length; i++) {
    const m = months[i], z = zone(m.start);
    const jd0 = A.jdOfUTC(Date.parse(m.start + 'T00:00:00Z')) - z / 24;
    const jd1 = A.jdOfUTC(Date.parse(months[i + 1].start + 'T00:00:00Z')) - z / 24;
    const terms = [];
    const lon0 = A.sunLongitude(jd0);
    for (let target = Math.ceil(lon0 / 30) * 30; ; target += 30) {
      const ut = A.sunAt(target % 360, jd0 + (target - lon0) / 0.9856) - A.deltaT(+m.start.slice(0, 4)) / 86400;
      if (ut >= jd1) break;
      if (ut >= jd0) terms.push(target % 360);
    }
    const name = `${m.year}-${m.month}`;
    if (m.leap) { assert.deepStrictEqual(terms, [], `윤${name}에 중기 ${terms}`); continue; }
    if (SPECIAL.includes(name)) { seen.push(name); continue; }
    assert.ok(terms.map(monthOfTerm).includes(m.month), `${name}: 중기 ${terms}`);
  }
  assert.deepStrictEqual(seen, SPECIAL);
  // 동지(270도)가 든 달은 해마다 언제나 11월(평달)입니다(특수한 해 포함).
  for (let y = 1900; y <= 2050; y++) {
    const z = y < 1912 ? 8 : 9;
    const jde = A.sunAt(270, A.jdOfUTC(Date.UTC(y, 11, 21)));
    const local = A.localDate(jde, z).date;
    const l = L.toLunar(local);
    assert.ok(l.month === 11 && !l.leap, `${y} 동지 ${local}: ${l.leap ? '윤' : ''}${l.month}월`);
  }
});

t('한국천문연구원 표본 15개: 표가 내는 답 (docs/lunar-kasi-samples.md, 사용자 확인 대기)', () => {
  const toL = (k) => { const l = L.toLunar(k); return `${l.year}-${l.leap ? '윤' : ''}${l.month}-${l.day}`; };
  assert.strictEqual(toL('1900-01-01'), '1899-12-1');
  assert.strictEqual(toL('1903-10-20'), '1903-9-1');
  assert.strictEqual(toL('1913-12-27'), '1913-12-1');
  assert.strictEqual(L.toSolar(1965, 9, 1, false), '1965-09-25');
  assert.strictEqual(L.toSolar(1984, 10, 1, true), '1984-11-23');
  assert.strictEqual(toL('1985-01-21'), '1984-12-1');
  assert.strictEqual(toL('2005-12-02'), '2005-11-1');
  assert.strictEqual(toL('2012-06-20'), '2012-5-1');
  assert.strictEqual(toL('2017-02-26'), '2017-2-1');
  assert.strictEqual(L.toSolar(2023, 2, 1, true), '2023-03-22');
  assert.strictEqual(L.toSolar(2025, 6, 1, true), '2025-07-25');
  assert.strictEqual(L.toSolar(2033, 11, 1, true), '2033-12-22');
  assert.strictEqual(toL('2035-01-10'), '2034-12-1');
  assert.strictEqual(L.toSolar(2050, 3, 1, true), '2050-04-21');
  assert.strictEqual(toL('2050-12-31'), '2050-11-18');
});

t('달력 표시용 짧은 글자: 3.15, 윤달은 윤3.1', () => {
  assert.strictEqual(L.label('2026-12-05'), `${L.toLunar('2026-12-05').month}.${L.toLunar('2026-12-05').day}`);
  assert.strictEqual(L.label('2023-03-22'), '윤2.1');
  assert.strictEqual(L.label('2026-02-17'), '1.1');
  assert.strictEqual(L.label('2051-01-01'), null);
});

t('출처와 라이선스: 앱에는 표와 MIT 라이선스 글만 들어감', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'lunar.js'), 'utf8');
  assert.match(src, /korean-lunar-calendar 0\.4\.0/);
  assert.doesNotMatch(src, /require\(/); // 앱 실행 중에 다른 모듈을 불러오지 않음
  const license = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'lunar-LICENSE.txt'), 'utf8');
  assert.match(license, /MIT License/);
  assert.match(license, /Copyright \(c\) 2022 Jinil Lee/);
  const pkg = require('../package.json');
  assert.ok(pkg.build.files.includes('renderer/**'), '렌더러 폴더(표와 라이선스)가 설치 파일에 들어감');
  assert.ok(!JSON.stringify(pkg.dependencies || {}).includes('korean-lunar-calendar'), '라이브러리는 앱 의존성이 아님');
  assert.ok(!JSON.stringify(pkg.devDependencies || {}).includes('korean-lunar-calendar'));
});

console.log(`\n${n} passed`);
