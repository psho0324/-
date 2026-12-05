// 음력 표 만들기: node tools/build-lunar-table.cjs <korean-lunar-calendar.js 경로> <결과 JSON 경로> [--lines]
//
// 앱은 이 스크립트도, 라이브러리도 쓰지 않습니다. 사람이 한 번 실행해 표(JSON)를 만들고, 그 표를 renderer/lunar.js에
// 옮겨 커밋합니다. 라이브러리는 저장소에 넣지 않고, 작업 공간의 별도 폴더에 내려받아 경로로만 넘깁니다.
// --lines를 붙이면 renderer/lunar.js의 TABLE에 들어가는 줄을 그대로 출력합니다(표를 다시 만들어 비교할 때).
// 쓴 라이브러리: npm korean-lunar-calendar 0.4.0 (MIT, Copyright (c) 2022 Jinil Lee)
//   integrity sha512-kJXyH3sI/butJxCBtsLXlMJsl5qqNKNjduf1Na0s7XXwP+D/Wdlx0R0/S5ygxPVFSXf/JZ3bBKaCP6bGWhgZ0w==
//   실행 전에 소스에 파일·네트워크·셸 접근이 없는지 읽어 확인했습니다(2026-12-05).
//
// 공개 함수(setSolarDate·getLunarCalendar)만 씁니다. 양력 1900-01-01부터 2050-12-31까지 하루씩 음력으로 바꿔
// 음력 달마다 [해, 달, 윤달 여부, 그 달 1일의 양력 날짜, 날 수]를 모읍니다. 마지막 달(2050년 음력 11월)은
// 범위 끝에서 잘리므로 날 수를 적지 않습니다(lastDay로 범위 끝만 적음).
'use strict';
const fs = require('fs');
const path = require('path');

const [libPath, outPath] = process.argv.slice(2).filter((a) => a !== '--lines');
const printLines = process.argv.includes('--lines');
if (!libPath || !outPath) {
  console.error('사용법: node tools/build-lunar-table.cjs <korean-lunar-calendar.js> <out.json>');
  process.exit(2);
}
const KoreanLunarCalendar = require(path.resolve(libPath));
const cal = new KoreanLunarCalendar();

const FIRST = Date.UTC(1900, 0, 1);
const LAST = Date.UTC(2050, 11, 31);
const DAY = 86400000;
const iso = (t) => new Date(t).toISOString().slice(0, 10);

const months = [];
let current = null;
for (let t = FIRST; t <= LAST; t += DAY) {
  const d = new Date(t);
  if (!cal.setSolarDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate())) throw new Error('라이브러리가 읽지 못한 날짜: ' + iso(t));
  const l = cal.getLunarCalendar();
  const leap = !!l.intercalation;
  if (!current || current.year !== l.year || current.month !== l.month || current.leap !== leap) {
    if (current) current.days = Math.round((t - current.t) / DAY);
    if (l.day !== 1 && t !== FIRST) throw new Error('달이 1일로 시작하지 않음: ' + iso(t));
    current = { year: l.year, month: l.month, leap, t, firstDay: l.day };
    months.push(current);
  } else if (l.day !== Math.round((t - current.t) / DAY) + current.firstDay) {
    throw new Error('날짜가 이어지지 않음: ' + iso(t));
  }
}
const last = months[months.length - 1];
const lastDay = Math.round((LAST - last.t) / DAY) + last.firstDay;
if (months[0].firstDay !== 1) throw new Error('범위 첫날이 음력 1일이 아님');

// 음력 해마다: 그 해 첫 달(표 안에서)의 양력 시작일, 윤달(0 = 없음), 달마다 큰달(30일)이면 1인 비트(달 순서대로)
const years = [];
for (const m of months) {
  let y = years[years.length - 1];
  if (!y || y.year !== m.year) { y = { year: m.year, start: iso(m.t), firstMonth: m.month, leap: 0, lengths: [] }; years.push(y); }
  if (m.leap) y.leap = m.month;
  y.lengths.push(m.days == null ? null : m.days);
}
for (const y of years) for (const n of y.lengths) if (n != null && n !== 29 && n !== 30) throw new Error(`${y.year}년 달 길이 ${n}`);

const out = {
  source: 'korean-lunar-calendar 0.4.0 (MIT, Copyright (c) 2022 Jinil Lee)',
  range: { solarFirst: iso(FIRST), solarLast: iso(LAST), lunarLast: { year: last.year, month: last.month, leap: last.leap, day: lastDay } },
  years: years.map((y) => ({ year: y.year, start: y.start, firstMonth: y.firstMonth, leap: y.leap, lengths: y.lengths })),
};
fs.writeFileSync(outPath, JSON.stringify(out, null, 1) + '\n');
console.log(`음력 해 ${years.length}개(${years[0].year}~${last.year}), 달 ${months.length}개, 윤달 ${years.filter((y) => y.leap).length}개 → ${outPath}`);
// renderer/lunar.js의 TABLE 줄: '해 1월1일(첫 달 1일의 양력 날짜) 윤달 달길이'. 달길이는 1 = 30일, 0 = 29일, x = 범위 끝에서 잘린 달
if (printLines) {
  for (const y of years) console.log(`  '${y.year} ${y.start} ${y.leap} ${y.lengths.map((d) => (d == null ? 'x' : d === 30 ? '1' : '0')).join('')}',`);
}
