const assert = require('assert');
const { occurrencesInRange, fmtDate } = require('../renderer/recurrence.js');

const D = (s) => new Date(s);
const days = (occs) => occs.map((o) => fmtDate(o.start));

// 1) 단일 일정
{
  const ev = { id: 'a', start: '2026-10-25T14:00', end: '2026-10-25T15:00', repeat: 'none' };
  assert.deepStrictEqual(days(occurrencesInRange(ev, new Date(2026, 9, 25), new Date(2026, 9, 26))), ['2026-10-25']);
  assert.strictEqual(occurrencesInRange(ev, new Date(2026, 9, 26), new Date(2026, 9, 27)).length, 0);
}

// 2) 매일 반복 + 종료일 + 예외
{
  const ev = {
    id: 'b', start: '2026-10-01T09:00', end: '2026-10-01T10:00',
    repeat: 'daily', repeatUntil: '2026-10-05', exceptions: ['2026-10-03'],
  };
  const r = days(occurrencesInRange(ev, new Date(2026, 9, 1), new Date(2026, 10, 1)));
  assert.deepStrictEqual(r, ['2026-10-01', '2026-10-02', '2026-10-04', '2026-10-05']);
}

// 3) 매주(2주마다)
{
  const ev = { id: 'c', start: '2026-10-05T10:00', end: '2026-10-05T11:00', repeat: 'weekly', repeatInterval: 2 };
  const r = days(occurrencesInRange(ev, new Date(2026, 9, 1), new Date(2026, 10, 30)));
  assert.deepStrictEqual(r, ['2026-10-05', '2026-10-19', '2026-11-02', '2026-11-16', '2026-11-30'].slice(0, 4));
}

// 4) 매월 31일 → 말일 보정
{
  const ev = { id: 'd', start: '2026-01-31T09:00', end: '2026-01-31T10:00', repeat: 'monthly' };
  const r = days(occurrencesInRange(ev, new Date(2026, 0, 1), new Date(2026, 4, 1)));
  assert.deepStrictEqual(r, ['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
}

// 5) 매년 2/29 → 2/28 보정, 먼 미래 구간도 정상 탐색
{
  const ev = { id: 'e', start: '2024-02-29T09:00', end: '2024-02-29T10:00', repeat: 'yearly' };
  const r = days(occurrencesInRange(ev, new Date(2027, 0, 1), new Date(2029, 0, 1)));
  assert.deepStrictEqual(r, ['2027-02-28', '2028-02-29']);
}

// 6) 종일 다일 일정 (마지막 날 포함)
{
  const ev = { id: 'f', allDay: true, start: '2026-10-10', end: '2026-10-12', repeat: 'none' };
  assert.strictEqual(occurrencesInRange(ev, new Date(2026, 9, 12), new Date(2026, 9, 13)).length, 1);
  assert.strictEqual(occurrencesInRange(ev, new Date(2026, 9, 13), new Date(2026, 9, 14)).length, 0);
}

// 7) 자정을 넘기는 반복 일정이 다음 날 구간에도 걸리는지
{
  const ev = { id: 'g', start: '2026-10-01T23:00', end: '2026-10-02T01:00', repeat: 'daily' };
  const r = occurrencesInRange(ev, new Date(2026, 9, 10), new Date(2026, 9, 11));
  assert.strictEqual(r.length, 2); // 10/9 23:00 시작분 + 10/10 23:00 시작분
}

// 8) 서머타임 전환일에 시작한 종일 반복도 매일 자정까지 유지
{
  const originalTZ = process.env.TZ;
  process.env.TZ = 'America/New_York';
  try {
    for (const [start, day] of [['2026-03-08', [2026,2,9]], ['2026-11-01', [2026,10,2]]]) {
      const ev = {id:'dst',allDay:true,start,end:start,repeat:'daily'};
      const after = new Date(...day,23,30), before = new Date(...day,23,45);
      const list = occurrencesInRange(ev,after,before);
      assert.strictEqual(list.length,1);
      assert.strictEqual(list[0].end.getHours(),0);
      assert.strictEqual(list[0].end.getDate(),day[2]+1);
      const midnight = new Date(...day);
      const firstHour = occurrencesInRange(ev,midnight,new Date(...day,0,30));
      assert.strictEqual(firstHour.length,1,'어제 종일 일정이 다음날까지 넘치면 안 됨');
    }
  } finally { if (originalTZ === undefined) delete process.env.TZ; else process.env.TZ = originalTZ; }
}


// 9) 시각만 일정은 길이가 0이며 조회 시작 포함/종료 제외 경계를 지킵니다.
{
  const at = new Date(2026, 10, 4, 9);
  const after = new Date(2026, 10, 4, 9, 1);
  const ev = { id:'point', timeType:'point', start:'2026-11-04T09:00', end:'2026-11-04T09:00' };
  const list = occurrencesInRange(ev, at, after);
  assert.strictEqual(list.length, 1);
  assert.strictEqual(+list[0].start, +list[0].end);
  assert.strictEqual(occurrencesInRange(ev, new Date(2026, 10, 4, 8), at).length, 0);
  assert.strictEqual(occurrencesInRange(ev, after, new Date(2026, 10, 4, 10)).length, 0);
  // point 표시는 종료가 누락되거나 오래된 값이 남아도 길이를 다시 만들지 않음.
  for (const end of [undefined, '2026-11-04T10:00']) {
    const point = occurrencesInRange({...ev,end}, at, after)[0];
    assert.strictEqual(+point.start, +point.end);
  }
}

// 10) 반복 point도 매일 0분, 종료일/예외를 기존과 똑같이 적용합니다.
{
  const ev = { id:'daily-point', timeType:'point', start:'2026-11-01T09:00', end:'2026-11-01T09:00', repeat:'daily', repeatUntil:'2026-11-04', exceptions:['2026-11-03'] };
  const list = occurrencesInRange(ev, new Date(2026,10,1), new Date(2026,10,6));
  assert.deepStrictEqual(days(list), ['2026-11-01','2026-11-02','2026-11-04']);
  assert(list.every(o => +o.start === +o.end));
}

// 11) 기존 일정의 명시적 기간, 종료 누락 시의 레거시 정책은 바꾸지 않습니다.
{
  const span = [new Date(2026,10,4), new Date(2026,10,5)];
  for (const ev of [
    { id:'legacy-range', start:'2026-11-04T09:00', end:'2026-11-04T10:00' },
    { id:'legacy-no-end', start:'2026-11-04T09:00' }
  ]) {
    const list = occurrencesInRange(ev, ...span);
    assert.strictEqual(list[0].end - list[0].start, 3600000);
  }
}

// 12) 반복 없는 일정은 예전 반복의 예외 날짜가 남아 있어도 그대로 보입니다.
//     (첫 회차를 지운 뒤 반복을 끄면 시작 날짜가 예외 날짜와 같아져 일정이 사라지던 문제)
{
  const ev = { id:'repeat-off', start:'2026-11-11T10:00', end:'2026-11-11T11:00', repeat:'none', exceptions:['2026-11-11'] };
  assert.deepStrictEqual(days(occurrencesInRange(ev, new Date(2026,10,1), new Date(2026,11,1))), ['2026-11-11']);
  const legacy = { ...ev, repeat: undefined };
  assert.deepStrictEqual(days(occurrencesInRange(legacy, new Date(2026,10,11), new Date(2026,10,12))), ['2026-11-11']);
  // 반복 일정의 예외는 계속 적용됩니다.
  const weekly = { ...ev, repeat:'weekly' };
  assert.deepStrictEqual(days(occurrencesInRange(weekly, new Date(2026,10,1), new Date(2026,11,1))), ['2026-11-18','2026-11-25']);
}

// 13) 반복의 시작 요일·날짜를 옮기면 지운 회차와 완료 표시도 같은 번째 회차로 옮깁니다.
{
  const { moveOccurrenceKeys } = require('../renderer/recurrence.js');
  // 매주 월요일(11/2 시작) → 화요일(11/3)로: 3번째 회차 삭제, 1번째 회차 완료
  const before = { id:'w', start:'2026-11-02T10:00', end:'2026-11-02T11:00', repeat:'weekly', repeatInterval:1,
    exceptions:['2026-11-16'], doneOn:{ '2026-11-02': 111 } };
  const after = { ...before, start:'2026-11-03T10:00', end:'2026-11-03T11:00' };
  const moved = moveOccurrenceKeys(before, after);
  assert.deepStrictEqual(moved.exceptions, ['2026-11-17']);
  assert.deepStrictEqual(moved.doneOn, { '2026-11-03': 111 });
  assert.deepStrictEqual(days(occurrencesInRange({ ...after, ...moved }, new Date(2026,10,1), new Date(2026,10,25))), ['2026-11-03','2026-11-10','2026-11-24']);
  // 2주마다, 시각만 바꾸면 그대로
  const biweekly = { ...before, repeatInterval:2, exceptions:['2026-11-30'] };
  assert.deepStrictEqual(moveOccurrenceKeys(biweekly, { ...biweekly, start:'2026-11-04T09:00', end:'2026-11-04T10:00' }).exceptions, ['2026-12-02']);
  assert.deepStrictEqual(moveOccurrenceKeys(before, { ...before, start:'2026-11-02T15:00', end:'2026-11-02T16:00' }),
    { exceptions:['2026-11-16'], doneOn:{ '2026-11-02': 111 } });
  // 매달 31일 → 30일: 2월 회차(28일)는 같은 번째 회차(2월 28일)로
  const monthly = { id:'m', start:'2027-01-31', end:'2027-01-31', allDay:true, repeat:'monthly', exceptions:['2027-02-28', '2027-03-31'], doneOn:{} };
  assert.deepStrictEqual(moveOccurrenceKeys(monthly, { ...monthly, start:'2027-01-30', end:'2027-01-30' }).exceptions, ['2027-02-28', '2027-03-30']);
  // 반복 종류나 간격이 바뀌면 회차를 맞출 수 없으니 그대로 둡니다. 회차가 아닌 날짜도 그대로 둡니다.
  assert.deepStrictEqual(moveOccurrenceKeys(before, { ...after, repeat:'daily' }).exceptions, ['2026-11-16']);
  assert.deepStrictEqual(moveOccurrenceKeys(before, { ...after, exceptions:['2026-11-05'] }).exceptions, ['2026-11-05']);
}

// 여러 요일 반복: repeat는 'weekly' 그대로 두고 repeatWeekdays(0=일~6=토) 칸을 더합니다.
// 0.1.6은 이 칸을 몰라 시작 요일에만 보이므로, 시작 요일은 늘 목록에 들어 있습니다.
{
  const mwf = { id:'mwf', start:'2026-11-02T10:00', end:'2026-11-02T11:00', repeat:'weekly', repeatInterval:1, repeatWeekdays:[1,3,5] };
  assert.deepStrictEqual(days(occurrencesInRange(mwf, new Date(2026,10,1), new Date(2026,10,16))),
    ['2026-11-02','2026-11-04','2026-11-06','2026-11-09','2026-11-11','2026-11-13']);
  // 회차마다 같은 시각·길이, 키는 회차 날짜
  const first = occurrencesInRange(mwf, new Date(2026,10,4), new Date(2026,10,5))[0];
  assert.deepStrictEqual([first.start.getHours(), first.end - first.start, first.key], [10, 3600000, 'mwf|2026-11-04']);
  // 시작일 전 요일은 없음, 종료일·예외 적용
  assert.deepStrictEqual(days(occurrencesInRange({ ...mwf, start:'2026-11-04T10:00', end:'2026-11-04T11:00', repeatUntil:'2026-11-11', exceptions:['2026-11-09'] },
    new Date(2026,10,1), new Date(2026,11,1))), ['2026-11-04','2026-11-06','2026-11-11']);
  // 격주: 일요일에 시작하는 주 기준으로 두 주마다
  assert.deepStrictEqual(days(occurrencesInRange({ ...mwf, repeatInterval:2 }, new Date(2026,10,1), new Date(2026,10,22))),
    ['2026-11-02','2026-11-04','2026-11-06','2026-11-16','2026-11-18','2026-11-20']);
  assert.deepStrictEqual(days(occurrencesInRange({ id:'su-mo', start:'2026-11-01', end:'2026-11-01', allDay:true, repeat:'weekly', repeatInterval:2, repeatWeekdays:[0,1] },
    new Date(2026,10,1), new Date(2026,10,20))), ['2026-11-01','2026-11-02','2026-11-15','2026-11-16']);
  // 먼 미래 구간도 바로 계산
  assert.deepStrictEqual(days(occurrencesInRange(mwf, new Date(2031,2,3), new Date(2031,2,10))), ['2031-03-03','2031-03-05','2031-03-07']);
  // 종일 주말 반복
  const weekend = { id:'we', start:'2026-11-07', end:'2026-11-07', allDay:true, repeat:'weekly', repeatWeekdays:[6,0] };
  assert.deepStrictEqual(days(occurrencesInRange(weekend, new Date(2026,10,1), new Date(2026,10,16))), ['2026-11-07','2026-11-08','2026-11-14','2026-11-15']);
  // 읽을 수 없는 요일 목록은 무시하고 예전처럼 시작 요일에만 반복
  for (const bad of [[], ['x'], [9], 'mon', null]) {
    assert.deepStrictEqual(days(occurrencesInRange({ ...mwf, repeatWeekdays: bad }, new Date(2026,10,1), new Date(2026,10,16))), ['2026-11-02','2026-11-09']);
  }
  // 매주가 아닌 반복에서는 요일 목록을 쓰지 않음
  assert.deepStrictEqual(days(occurrencesInRange({ ...mwf, repeat:'daily' }, new Date(2026,10,2), new Date(2026,10,5))), ['2026-11-02','2026-11-03','2026-11-04']);
}

// 매달 말일: repeat는 'monthly' 그대로 두고 repeatLastDay: true 칸을 더합니다(31일 반복으로 흉내 내지 않음).
{
  const end = { id:'eom', start:'2026-11-30', end:'2026-11-30', allDay:true, repeat:'monthly', repeatInterval:1, repeatLastDay:true };
  assert.deepStrictEqual(days(occurrencesInRange(end, new Date(2026,10,1), new Date(2027,2,1))), ['2026-11-30','2026-12-31','2027-01-31','2027-02-28']);
  assert.deepStrictEqual(days(occurrencesInRange(end, new Date(2028,1,1), new Date(2028,2,1))), ['2028-02-29']); // 윤년
  assert.deepStrictEqual(days(occurrencesInRange({ ...end, repeatInterval:2 }, new Date(2026,10,1), new Date(2027,4,1))), ['2026-11-30','2027-01-31','2027-03-31']);
  // 시각이 있는 일정, 종료일·예외
  const timed = { id:'eom-t', start:'2026-11-30T18:00', end:'2026-11-30T19:00', repeat:'monthly', repeatLastDay:true, repeatUntil:'2027-03-31', exceptions:['2027-01-31'] };
  const occ = occurrencesInRange(timed, new Date(2026,10,1), new Date(2027,11,1));
  assert.deepStrictEqual(days(occ), ['2026-11-30','2026-12-31','2027-02-28','2027-03-31']);
  assert.deepStrictEqual([occ[1].start.getHours(), occ[1].end - occ[1].start, occ[1].key], [18, 3600000, 'eom-t|2026-12-31']);
  // 시작일이 말일이 아니어도 첫 회는 그 달 말일
  assert.deepStrictEqual(days(occurrencesInRange({ ...end, start:'2026-11-15', end:'2026-11-15' }, new Date(2026,10,1), new Date(2027,0,1))), ['2026-11-30','2026-12-31']);
  // 표시가 없거나 true가 아니면 예전처럼 시작 날짜(30일, 짧은 달은 그 달 마지막 날)
  for (const flag of [undefined, false, 'yes', 1]) {
    assert.deepStrictEqual(days(occurrencesInRange({ ...end, repeatLastDay: flag }, new Date(2026,11,1), new Date(2027,2,1))), ['2026-12-30','2027-01-30','2027-02-28']);
  }
  // 매달이 아닌 반복에서는 쓰지 않음
  assert.deepStrictEqual(days(occurrencesInRange({ ...end, repeat:'yearly' }, new Date(2026,10,1), new Date(2028,0,1))), ['2026-11-30','2027-11-30']);
  // 먼 미래도 바로 계산
  assert.deepStrictEqual(days(occurrencesInRange(end, new Date(2035,3,1), new Date(2035,4,1))), ['2035-04-30']);
}

// 14) 여러 요일 반복의 시작일을 옮기면 요일별로 같은 번째 회차로 옮기고,
//     요일 목록이나 말일 표시를 바꾸면 반복 종류를 바꾼 것처럼 그대로 둡니다.
{
  const { moveOccurrenceKeys } = require('../renderer/recurrence.js');
  // 매주 월·수·금 11/2(월) 시작 → 11/9(월): 지운 첫 수요일(11/4), 완료한 첫 금요일(11/6)·둘째 월요일(11/9)
  const before = { id:'mwf', start:'2026-11-02T07:00', end:'2026-11-02T08:00', repeat:'weekly', repeatInterval:1, repeatWeekdays:[1,3,5],
    exceptions:['2026-11-04', '2026-11-05'], doneOn:{ '2026-11-06': 1, '2026-11-09': 2 } };
  const later = { ...before, start:'2026-11-09T07:00', end:'2026-11-09T08:00' };
  const moved = moveOccurrenceKeys(before, later);
  assert.deepStrictEqual(moved.exceptions, ['2026-11-11', '2026-11-05']); // 11/5(목)는 회차가 아니라 그대로
  assert.deepStrictEqual(moved.doneOn, { '2026-11-13': 1, '2026-11-16': 2 });
  assert.deepStrictEqual(days(occurrencesInRange({ ...later, ...moved }, new Date(2026,10,1), new Date(2026,10,17))),
    ['2026-11-09','2026-11-13','2026-11-16']);
  // 수요일(11/4)로 옮기면 첫 월요일은 11/9, 첫 수요일은 11/4: 요일마다 번째를 셉니다
  const plain = { ...before, exceptions:[], doneOn:{ '2026-11-02': 3, '2026-11-04': 4 } };
  assert.deepStrictEqual(moveOccurrenceKeys(plain, { ...plain, start:'2026-11-04T07:00', end:'2026-11-04T08:00' }).doneOn,
    { '2026-11-09': 3, '2026-11-04': 4 });
  // 목록 순서만 다르면 같은 목록
  assert.deepStrictEqual(moveOccurrenceKeys(before, { ...later, repeatWeekdays:[5,1,3] }), moved);
  // 격주 월·목, 11/2(월) → 11/5(목): 둘째 월요일(11/16)은 새 둘째 월요일(11/30), 둘째 목요일(11/19)은 그대로 둘째 목요일
  const biweekly = { ...before, repeatInterval:2, repeatWeekdays:[1,4], exceptions:['2026-11-16', '2026-11-19'], doneOn:{} };
  assert.deepStrictEqual(moveOccurrenceKeys(biweekly, { ...biweekly, start:'2026-11-05T07:00', end:'2026-11-05T08:00' }).exceptions,
    ['2026-11-30', '2026-11-19']);
  // 요일 목록을 바꾸거나(여러 요일 ↔ 한 요일 포함) 날짜를 그대로 두면 아무것도 옮기지 않음
  const kept = { exceptions:['2026-11-04', '2026-11-05'], doneOn:{ '2026-11-06': 1, '2026-11-09': 2 } };
  assert.deepStrictEqual(moveOccurrenceKeys(before, { ...later, repeatWeekdays:[1,3] }), kept);
  assert.deepStrictEqual(moveOccurrenceKeys(before, { ...later, repeatWeekdays:undefined }), kept);
  assert.deepStrictEqual(moveOccurrenceKeys({ ...before, repeatWeekdays:undefined }, later), kept);
  assert.deepStrictEqual(moveOccurrenceKeys(before, { ...before, start:'2026-11-02T09:00', end:'2026-11-02T10:00' }), kept);
  // 말일 표시를 켜거나 끄면 그대로, 말일 반복끼리는 같은 번째 회차로
  const monthly = { id:'m', start:'2026-11-15', end:'2026-11-15', allDay:true, repeat:'monthly', exceptions:['2026-12-15'], doneOn:{} };
  assert.deepStrictEqual(moveOccurrenceKeys(monthly, { ...monthly, start:'2026-11-30', end:'2026-11-30', repeatLastDay:true }).exceptions, ['2026-12-15']);
  const lastDay = { ...monthly, start:'2026-11-30', end:'2026-11-30', repeatLastDay:true, exceptions:['2027-01-31'] };
  assert.deepStrictEqual(moveOccurrenceKeys(lastDay, { ...lastDay, repeatLastDay:undefined }).exceptions, ['2027-01-31']);
  assert.deepStrictEqual(moveOccurrenceKeys(lastDay, { ...lastDay, start:'2026-12-31', end:'2026-12-31' }).exceptions, ['2027-02-28']);
}

// 15) N번째 요일(매달 첫째 주 월요일, 마지막 금요일): repeat는 'monthly' 그대로 두고 repeatNth(1~4, -1 = 마지막) 칸을 더합니다.
//     요일은 시작 날짜의 요일이고, "첫째 주 월요일"은 그 달의 첫 번째 월요일입니다.
{
  const { moveOccurrenceKeys, repeatNth } = require('../renderer/recurrence.js');
  const first = { id:'n1', start:'2026-12-07T10:00', end:'2026-12-07T11:00', repeat:'monthly', repeatInterval:1, repeatNth:1 };
  assert.deepStrictEqual(days(occurrencesInRange(first, new Date(2026,11,1), new Date(2027,4,1))),
    ['2026-12-07','2027-01-04','2027-02-01','2027-03-01','2027-04-05']);
  const occ = occurrencesInRange(first, new Date(2027,0,1), new Date(2027,1,1))[0];
  assert.deepStrictEqual([occ.start.getHours(), occ.end - occ.start, occ.key], [10, 3600000, 'n1|2027-01-04']);
  // 마지막 금요일
  const last = { id:'n-1', start:'2026-12-25', end:'2026-12-25', allDay:true, repeat:'monthly', repeatNth:-1 };
  assert.deepStrictEqual(days(occurrencesInRange(last, new Date(2026,11,1), new Date(2027,4,1))),
    ['2026-12-25','2027-01-29','2027-02-26','2027-03-26','2027-04-30']);
  // 넷째 목요일(2월에도 있음), 셋째 수요일
  assert.deepStrictEqual(days(occurrencesInRange({ ...first, start:'2026-12-24T19:00', end:'2026-12-24T20:00', repeatNth:4 },
    new Date(2027,0,1), new Date(2027,2,1))), ['2027-01-28','2027-02-25']);
  assert.deepStrictEqual(days(occurrencesInRange({ ...first, start:'2026-12-16T19:00', end:'2026-12-16T20:00', repeatNth:3 },
    new Date(2026,11,1), new Date(2027,2,1))), ['2026-12-16','2027-01-20','2027-02-17']);
  // 격월(2개월마다)
  assert.deepStrictEqual(days(occurrencesInRange({ ...first, repeatInterval:2 }, new Date(2026,11,1), new Date(2027,5,1))),
    ['2026-12-07','2027-02-01','2027-04-05']);
  // 시작 날짜가 그 회차가 아니면 시작일 전 회차는 없음: 12/10(목) 첫째 목요일 → 12/3은 지나서 1/7부터
  assert.deepStrictEqual(days(occurrencesInRange({ ...first, start:'2026-12-10T10:00', end:'2026-12-10T11:00' },
    new Date(2026,11,1), new Date(2027,2,1))), ['2027-01-07','2027-02-04']);
  // 종료일·지운 회차
  assert.deepStrictEqual(days(occurrencesInRange({ ...first, repeatUntil:'2027-03-01', exceptions:['2027-02-01'] },
    new Date(2026,11,1), new Date(2027,11,1))), ['2026-12-07','2027-01-04','2027-03-01']);
  // 먼 미래도 바로 계산
  assert.deepStrictEqual(days(occurrencesInRange(first, new Date(2035,3,1), new Date(2035,4,1))), ['2035-04-02']);
  // 읽을 수 없는 값이면 예전처럼 시작 날짜(7일)로 매달
  for (const bad of [undefined, 0, 5, '1', 'first', null, 1.5]) {
    assert.strictEqual(repeatNth({ ...first, repeatNth: bad }), null);
    assert.deepStrictEqual(days(occurrencesInRange({ ...first, repeatNth: bad }, new Date(2027,0,1), new Date(2027,2,1))), ['2027-01-07','2027-02-07']);
  }
  // 매달이 아닌 반복에서는 쓰지 않고, 말일 표시가 같이 있으면 말일이 먼저(0.1.7 PC와 같은 날)
  assert.strictEqual(repeatNth({ ...first, repeat:'weekly' }), null);
  assert.deepStrictEqual(days(occurrencesInRange({ ...first, repeat:'weekly' }, new Date(2026,11,7), new Date(2026,11,22))), ['2026-12-07','2026-12-14','2026-12-21']);
  assert.deepStrictEqual(days(occurrencesInRange({ ...first, repeatLastDay:true }, new Date(2026,11,1), new Date(2027,1,1))), ['2026-12-31','2027-01-31']);
  assert.deepStrictEqual([repeatNth(first), repeatNth(last)], [1, -1]);
  // 시작일을 옮기면 같은 번째 회차로, N번째를 바꾸거나 켜고 끄면 그대로
  const withKeys = { ...first, exceptions:['2027-01-04'], doneOn:{ '2027-02-01': 1 } };
  assert.deepStrictEqual(moveOccurrenceKeys(withKeys, { ...withKeys, start:'2027-01-04T10:00', end:'2027-01-04T11:00' }),
    { exceptions:['2027-02-01'], doneOn:{ '2027-03-01': 1 } });
  const kept = { exceptions:['2027-01-04'], doneOn:{ '2027-02-01': 1 } };
  assert.deepStrictEqual(moveOccurrenceKeys(withKeys, { ...withKeys, start:'2027-01-04T10:00', end:'2027-01-04T11:00', repeatNth:-1 }), kept);
  assert.deepStrictEqual(moveOccurrenceKeys(withKeys, { ...withKeys, start:'2027-01-04T10:00', end:'2027-01-04T11:00', repeatNth:undefined }), kept);
}

// 16) 음력 매년 반복: repeat는 'yearly' 그대로 두고 repeatLunar: true 칸을 더합니다.
//     음력 월·일은 시작 날짜(양력)를 음력 표로 바꿔 얻고, 해마다 그 음력 날짜의 양력 날짜에 놓습니다.
{
  const { moveOccurrenceKeys, repeatLunar } = require('../renderer/recurrence.js');
  const bday = { id:'l1', start:'2026-04-19', end:'2026-04-19', allDay:true, repeat:'yearly', repeatInterval:1, repeatLunar:true }; // 음력 3월 3일
  assert.deepStrictEqual(days(occurrencesInRange(bday, new Date(2026,0,1), new Date(2031,0,1))),
    ['2026-04-19','2027-04-09','2028-03-28','2029-04-16','2030-04-05']);
  assert.strictEqual(repeatLunar(bday), true);
  // 칸이 없거나 true가 아니면 예전처럼 양력 같은 날
  for (const flag of [undefined, false, 'yes', 1]) {
    assert.strictEqual(repeatLunar({ ...bday, repeatLunar: flag }), false);
    assert.deepStrictEqual(days(occurrencesInRange({ ...bday, repeatLunar: flag }, new Date(2027,0,1), new Date(2028,0,1))), ['2027-04-19']);
  }
  // 매년이 아닌 반복에서는 쓰지 않음
  assert.strictEqual(repeatLunar({ ...bday, repeat:'monthly' }), false);
  // 시각·길이·키는 회차마다 같고, 종료일·지운 회차를 지킴
  const timed = { id:'l2', start:'2026-04-19T18:00', end:'2026-04-19T20:00', repeat:'yearly', repeatLunar:true, repeatUntil:'2029-12-31', exceptions:['2028-03-28'] };
  const occ = occurrencesInRange(timed, new Date(2026,0,1), new Date(2035,0,1));
  assert.deepStrictEqual(days(occ), ['2026-04-19','2027-04-09','2029-04-16']);
  assert.deepStrictEqual([occ[1].start.getHours(), occ[1].end - occ[1].start, occ[1].key], [18, 7200000, 'l2|2027-04-09']);
  // 2년마다
  assert.deepStrictEqual(days(occurrencesInRange({ ...bday, repeatInterval:2 }, new Date(2026,0,1), new Date(2031,0,1))), ['2026-04-19','2028-03-28','2030-04-05']);
  // 음력 30일이 없는 해에는 그 달 29일(사용자 결정 3): 음력 1월 30일 = 2026-03-18
  assert.deepStrictEqual(days(occurrencesInRange({ ...bday, start:'2026-03-18', end:'2026-03-18' }, new Date(2026,0,1), new Date(2031,0,1))),
    ['2026-03-18','2027-03-07','2028-02-24','2029-03-14','2030-03-03']);
  // 윤달 날짜는 다음 해부터 평달의 같은 날(사용자 결정 4): 2025년 윤6월 10일 = 2025-08-03, 2028년은 윤5월이 있는 해
  assert.deepStrictEqual(days(occurrencesInRange({ ...bday, start:'2025-08-03', end:'2025-08-03' }, new Date(2025,0,1), new Date(2029,0,1))),
    ['2025-08-03','2026-07-23','2027-07-13','2028-07-31']);
  // 먼 미래도 바로 계산
  assert.deepStrictEqual(days(occurrencesInRange({ ...bday, repeatInterval:2 }, new Date(2040,0,1), new Date(2051,0,1))),
    ['2040-04-13','2042-04-22','2044-03-31','2046-04-08','2048-04-15','2050-03-25']);
  // 음력 표의 끝(2050-12-31): 음력 11월 5일은 2050년까지, 11월 20일은 2050년 회차가 표 밖이라 2049년까지
  assert.deepStrictEqual(days(occurrencesInRange({ ...bday, start:'2049-11-29', end:'2049-11-29' }, new Date(2049,0,1), new Date(2060,0,1))), ['2049-11-29','2050-12-18']);
  assert.deepStrictEqual(days(occurrencesInRange({ ...bday, start:'2049-12-14', end:'2049-12-14' }, new Date(2049,0,1), new Date(2060,0,1))), ['2049-12-14']);
  // 시작 날짜가 표 밖이면 첫 회만
  assert.deepStrictEqual(days(occurrencesInRange({ ...bday, start:'1899-06-01', end:'1899-06-01' }, new Date(1899,0,1), new Date(1905,0,1))), ['1899-06-01']);
  // 시작일을 옮기면 같은 번째 회차로, 음력 표시를 켜고 끄면 그대로
  const keyed = { ...bday, exceptions:['2027-04-09'], doneOn:{ '2028-03-28': 1 } };
  assert.deepStrictEqual(moveOccurrenceKeys(keyed, { ...keyed, start:'2026-04-20', end:'2026-04-20' }), // 음력 3월 4일
    { exceptions:['2027-04-10'], doneOn:{ '2028-03-29': 1 } });
  const keptL = { exceptions:['2027-04-09'], doneOn:{ '2028-03-28': 1 } };
  assert.deepStrictEqual(moveOccurrenceKeys(keyed, { ...keyed, start:'2026-04-20', end:'2026-04-20', repeatLunar:undefined }), keptL);
}

console.log('recurrence tests passed');
