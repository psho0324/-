// node test/quickadd.test.js
const assert = require('assert');
const { parse } = require('../renderer/quickadd.js');
// 기준 시각: 2026-11-04(수) 14:00
const NOW = new Date(2026, 10, 4, 14, 0);
const cats = [{ id: 'c1', name: '업무' }, { id: 'c2', name: '운동' }, { id: 'c3', name: '개인' }];
let n = 0;
const t = (input, exp) => {
  const r = parse(input, NOW, cats);
  for (const [k, v] of Object.entries(exp)) assert.strictEqual(r[k], v, `"${input}" → ${k}: ${r[k]} (기대 ${v})`);
  n++;
  console.log('PASS ' + input);
};

t('내일 오후 3시 치과', { kind: 'event', title: '치과', start: '2026-11-05T15:00', end: '2026-11-05T15:00', timeType: 'point' });
t('내일 3시 치과', { kind: 'event', start: '2026-11-05T15:00' });                // 말머리 없으면 3시=오후
t('내일 오전 9시 반 회의 2시간', { kind: 'event', title: '회의', start: '2026-11-05T09:30', end: '2026-11-05T11:30' });
t('오늘 7시 운동 #운동', { kind: 'event', title: '운동', categoryId: 'c2', start: '2026-11-04T07:00' }); // 7시=오전
t('모레 14:30 면접', { kind: 'event', title: '면접', start: '2026-11-06T14:30', end: '2026-11-06T14:30', timeType: 'point' });
t('금요일 오후 2시부터 4시까지 스터디', { kind: 'event', title: '스터디', start: '2026-11-06T14:00', end: '2026-11-06T16:00' });
t('11/20 종일 출장', { kind: 'event', allDay: true, title: '출장', start: '2026-11-20', end: '2026-11-20' });
t('다음주 월요일 10시 주간회의 30분', { kind: 'event', title: '주간회의', start: '2026-11-09T10:00', end: '2026-11-09T10:30' });
t('12월 25일 저녁 7시 파티', { kind: 'event', title: '파티', start: '2026-12-25T19:00' });
t('1월 5일 점심 약속', { kind: 'todo', date: '2027-01-05', title: '점심 약속' });   // 지난 날짜는 내년으로
t('3일 뒤 오후 1시 병원 1.5시간', { kind: 'event', title: '병원', start: '2026-11-07T13:00', end: '2026-11-07T14:30' });
t('내일 장보기', { kind: 'todo', date: '2026-11-05', title: '장보기' });
t('보고서 쓰기 ! #업무', { kind: 'todo', date: null, title: '보고서 쓰기', priority: 2, categoryId: 'c1' });
t('할 일: 내일 전화하기', { kind: 'todo', date: '2026-11-05', title: '전화하기' });
t('일정: 영어 스터디', { kind: 'event', title: '영어 스터디', allDay: true, date: '2026-11-04' });
t('2026-12-01 오전 10시 계약', { kind: 'event', start: '2026-12-01T10:00', title: '계약' });
t('다다음주 수요일 종일 워크숍', { kind: 'event', allDay: true, date: '2026-11-18', title: '워크숍' });
t('오후 3시에 치과', { kind: 'event', title: '치과', start: '2026-11-04T15:00' });   // 날짜 없으면 오늘
t('10일 병원 예약', { kind: 'todo', date: '2026-11-10', title: '병원 예약' });
t('9시 작업 3.5시간', { kind: 'event', title: '작업', end: '2026-11-05T12:30', timeType: 'range' }); // 0.1.9: 14시에 쓴 9시는 이미 지나 내일
t('', { empty: true });
for (const text of ['2026-02-30 오후 3시 회의','13월 2일 회의','2월 30일 회의','15:99 회의','오후 15시 회의','24:01 회의','이번달 31일 회의', '9:5 회의', '123시 회의', '오후 0시 회의']) {
  const result=parse(text,NOW,cats);
  assert.strictEqual(result.invalid,true,text);
  assert.strictEqual(result.title,text,'잘못된 입력 원문은 보존');
  n++;
}
t('2월 29일 여행', { date:'2028-02-29', title:'여행' });
t('31일 회의', { date:'2026-12-31', title:'회의' });
t('24:00 자정', { date:'2026-11-05', start:'2026-11-05T00:00',title:'자정' });

// 시각만/기간/종일을 구분하며 미리보기와 저장에서 같은 데이터를 사용합니다.
// (0.1.9) 날짜 없이 쓴 시각이 기준 시각 14:00보다 이르면 이미 지난 시각이라 내일(11/5)입니다. 시각과 길이를 읽는 검사는 그대로입니다.
t('9시 수업 시작', { title:'수업 시작', start:'2026-11-05T09:00', end:'2026-11-05T09:00', timeType:'point' });
t('9시 수업 2시간', { title:'수업', start:'2026-11-05T09:00', end:'2026-11-05T11:00', timeType:'range' });
t('9시 수업 2시간짜리', { title:'수업', end:'2026-11-05T11:00', timeType:'range' });
t('9시 수업 2시간 짜리', { title:'수업', end:'2026-11-05T11:00', timeType:'range' });
t('9시 수업 1시간 30분', { title:'수업', end:'2026-11-05T10:30' });
t('9시 수업 1시간30분짜리', { title:'수업', end:'2026-11-05T10:30' });
t('9시 수업 1시간 반', { title:'수업', end:'2026-11-05T10:30' });
t('9시 수업 .5시간', { title:'수업', end:'2026-11-05T09:30' });
t('9시 수업 1.5시간', { title:'수업', end:'2026-11-05T10:30' });
t('9시 수업 90분', { title:'수업', end:'2026-11-05T10:30' });
t('9시 수업 30분 동안', { title:'수업', end:'2026-11-05T09:30' });
t('9시 수업 1분', { title:'수업', end:'2026-11-05T09:01' }); // 표시 높이가 실제 길이에 강제되지 않음

t('9시부터 10시까지 수업', { title:'수업', end:'2026-11-05T10:00', timeType:'range' });
t('09:00~10:00 수업 1시간', { title:'수업', end:'2026-11-05T10:00' });
t('9시 - 10시 수업', { title:'수업', end:'2026-11-05T10:00' });
t('23:00~01:00 수업', { title:'수업', start:'2026-11-04T23:00', end:'2026-11-05T01:00' });
t('오후 11시 수업 2시간', { title:'수업', end:'2026-11-05T01:00' });
t('밤 11시부터 오전 1시까지 수업', { title:'수업', end:'2026-11-05T01:00' });
t('밤 11시~1시 수업', { title:'수업', end:'2026-11-05T01:00' });
t('종일 수업', { title:'수업', start:'2026-11-04', end:'2026-11-04', timeType:'allDay', allDay:true });
t('일정: 수업', { title:'수업', timeType:'allDay', allDay:true });

// 잘못되거나 모순된 입력을 조용히 1시간/5분으로 바꾸지 않습니다.
for (const text of [
  '9시 수업 0.01시간', '9시 수업 1.5분', '9.5시 수업', '9시 수업 0분', '9시 수업 0시간', '9시 수업 -2시간', '9시 수업 2시간 3시간',
  '09:00~09:00 수업', '9시~9시 수업', '오전 9시부터 오전 9시까지 수업',
  '9시 10시 수업', '9시~10시~11시 수업', '9시부터 10시까지 수업 2시간',
  '종일 9시 수업', '종일 수업 2시간', '할 일: 내일 오후 3시 전화하기',
  '할 일: 공부 2시간', '3.5시간 작업'
]) {
  const result = parse(text, NOW, cats);
  assert.strictEqual(result.invalid, true, text);
  assert.strictEqual(result.title, text, '수정할 수 있게 원문 유지');
  assert(result.error.length > 0);
  n++;
}
// 밤 12시는 그날 밤 자정(다음 날 00:00), 밤 1~4시는 그날 밤이 지난 새벽입니다.
t('밤 12시 야식', { kind: 'event', title: '야식', date: '2026-11-05', start: '2026-11-05T00:00', timeType: 'point' });
t('내일 밤 12시 통화', { kind: 'event', title: '통화', start: '2026-11-06T00:00' });
t('밤 2시 알람', { kind: 'event', title: '알람', start: '2026-11-05T02:00' });
t('밤 1시~4시 작업', { kind: 'event', title: '작업', start: '2026-11-05T01:00', end: '2026-11-05T04:00', timeType: 'range' });
t('밤 12시~2시 정비', { kind: 'event', title: '정비', start: '2026-11-05T00:00', end: '2026-11-05T02:00' });
t('밤 10시 산책', { kind: 'event', start: '2026-11-04T22:00' });   // 기존 밤 시각은 그대로
// 이번주/다음주 + 요일은 설정의 주 시작일을 따릅니다. 기준일 2026-11-04(수).
const tw = (input, weekStart, date, now = NOW) => {
  const r = parse(input, now, cats, { weekStart });
  assert.strictEqual(r.date, date, `"${input}" (주 시작 ${weekStart ? '월' : '일'}, ${now.getMonth() + 1}/${now.getDate()}) → ${r.date} (기대 ${date})`);
  n++; console.log(`PASS ${input} / 주 시작 ${weekStart ? '월' : '일'}`);
};
// (0.1.9, 2026-12-12 결정) "이번 주 일요일"은 "일요일"과 같은 날, 곧 다가오는 일요일입니다. 일요일 시작 주에서도
// 지난 일요일(이번 주 첫날)로 읽지 않습니다. 0.1.8까지는 일요일 시작이면 11/1, 다음 주 일요일은 11/8이었습니다.
tw('이번주 일요일 등산', 1, '2026-11-08'); // 월요일 시작: 다가오는 일요일
tw('이번주 일요일 등산', 0, '2026-11-08'); // 일요일 시작도 다가오는 일요일
tw('다음주 일요일 등산', 1, '2026-11-15');
tw('다음주 일요일 등산', 0, '2026-11-15');
tw('이번주 월요일 회의', 1, '2026-11-02');
tw('다음주 월요일 회의', 1, '2026-11-09');
tw('다다음주 토요일 여행', 1, '2026-11-21');
assert.strictEqual(parse('이번주 일요일 등산', NOW, cats).date, '2026-11-08', '설정을 주지 않아도(일요일 시작) 다가오는 일요일'); n++;
{
  // 시뮬레이션에서 본 그대로: 12/8(화)에 쓴 "이번 주 일요일"은 "일요일"과 같은 12/13
  const TUE = new Date(2026, 11, 8, 10, 0);
  const SUN = new Date(2026, 11, 13, 10, 0);
  for (const weekStart of [0, 1]) {
    tw('이번 주 일요일 교회', weekStart, '2026-12-13', TUE);
    tw('일요일 교회', weekStart, '2026-12-13', TUE);
    tw('다음 주 일요일 교회', weekStart, '2026-12-20', TUE);
    tw('다다음 주 일요일 교회', weekStart, '2026-12-27', TUE);
    // 일요일 당일에는 "일요일"·"이번 주 일요일" 모두 오늘이고, 다음 주 일요일은 일주일 뒤
    tw('이번 주 일요일 교회', weekStart, '2026-12-13', SUN);
    tw('일요일 교회', weekStart, '2026-12-13', SUN);
    tw('다음 주 일요일 교회', weekStart, '2026-12-20', SUN);
  }
  // 일요일이 아닌 요일은 지금처럼 설정의 주 시작일부터 셈
  tw('이번 주 월요일 회의', 0, '2026-12-07', TUE);
  tw('이번 주 토요일 캠핑', 0, '2026-12-12', TUE);
  tw('다음 주 월요일 회의', 0, '2026-12-14', TUE);
  // 일요일로 시작하는 주 범위도 같은 일요일부터
  const r = parse('이번 주 일~화 출장', TUE, cats, { weekStart: 0 });
  assert.deepStrictEqual([r.start, r.end, r.invalid], ['2026-12-13', '2026-12-15', undefined], `이번 주 일~화: ${JSON.stringify(r)}`); n++;
}
// 자정을 넘긴 새벽(5시 전)에 날짜 없이(또는 "오늘") "밤 12시·1~4시"를 쓰면, 아직 지나지 않았다면 지금 지나고 있는 이 밤입니다.
const AFTER_MIDNIGHT = new Date(2026, 10, 5, 0, 30);
const tn = (input, now, start) => {
  const r = parse(input, now, cats);
  assert.strictEqual(r.start, start, `"${input}" @${now.toTimeString().slice(0, 5)} → ${r.start} (기대 ${start})`);
  n++; console.log(`PASS ${input} @${now.toTimeString().slice(0, 5)}`);
};
tn('밤 1시 영화', AFTER_MIDNIGHT, '2026-11-05T01:00');           // 30분 뒤
tn('오늘 밤 1시 영화', AFTER_MIDNIGHT, '2026-11-05T01:00');
tn('밤 2시~4시 작업', AFTER_MIDNIGHT, '2026-11-05T02:00');
tn('밤 12시 야식', AFTER_MIDNIGHT, '2026-11-06T00:00');          // 방금 지난 자정이 아니라 다음 자정
tn('밤 1시 영화', new Date(2026, 10, 5, 3, 0), '2026-11-06T01:00'); // 이미 지난 1시 → 다음 밤
tn('내일 밤 1시 영화', AFTER_MIDNIGHT, '2026-11-07T01:00');        // 날짜를 직접 쓰면 그 날 밤 그대로
tn('밤 1시 영화', new Date(2026, 10, 4, 23, 0), '2026-11-05T01:00'); // 저녁에 쓰면 그대로 다음 날 새벽
tn('밤 1시 영화', new Date(2026, 10, 5, 6, 0), '2026-11-06T01:00');  // 새벽 5시 이후는 오늘 밤

// ---- 줄임말: 담주·다담주·X욜·담달·낼, 그리고 "까지/부터"가 붙은 날짜 (기준일 2026-11-04 수)
t('담주 금욜까지 보고서', { kind: 'todo', date: '2026-11-13', title: '보고서' });
t('담주 금요일까지 보고서', { kind: 'todo', date: '2026-11-13', title: '보고서' }); // 이번 주 금요일(11/6)이 아님
t('다음주 금욜 보고서', { date: '2026-11-13', title: '보고서' });
t('담주 금욜 3시 회의', { kind: 'event', start: '2026-11-13T15:00', title: '회의' });
t('금욜 보고서', { date: '2026-11-06', title: '보고서' });
t('이번주 토욜 대청소', { date: '2026-11-07', title: '대청소' });
t('월욜 9시 회의', { start: '2026-11-09T09:00', title: '회의' });
t('다다음주 보고서', { date: '2026-11-18', title: '보고서' });
t('다담주 화욜 면접', { date: '2026-11-17', title: '면접' });
t('담주까지 보고서', { date: '2026-11-11', title: '보고서' });
t('다음주까지 보고서', { date: '2026-11-11', title: '보고서' });
t('내일까지 보고서', { date: '2026-11-05', title: '보고서' });
t('낼 3시 치과', { start: '2026-11-05T15:00', title: '치과' });
t('담달 5일 회식', { kind: 'todo', date: '2026-12-05', title: '회식' });
t('11/20까지 신청', { date: '2026-11-20', title: '신청' });
t('20일까지 신청', { date: '2026-11-20', title: '신청' });

// ---- 반복: 매일·매주(요일)·격주·N일/주마다·매달·매년, "A부터 B까지"는 반복 종료일
t('내일 오후 3시 치과', { repeat: 'none', repeatInterval: 1, repeatUntil: null });
t('오늘부터 1월1일까지 매일 7시에 기상', { kind: 'event', title: '기상', start: '2026-11-04T07:00', timeType: 'point', repeat: 'daily', repeatInterval: 1, repeatUntil: '2027-01-01' });
t('1월1일까지 매일 7시 기상', { title: '기상', start: '2026-11-04T07:00', repeat: 'daily', repeatUntil: '2027-01-01' });
t('매일 7시 기상', { title: '기상', start: '2026-11-04T07:00', repeat: 'daily', repeatUntil: null });
t('내일부터 매일 7시 기상', { start: '2026-11-05T07:00', repeat: 'daily' });
t('매주 월요일 9시 회의', { title: '회의', start: '2026-11-09T09:00', repeat: 'weekly', repeatInterval: 1 });
t('매주 금욜 6시 운동', { title: '운동', start: '2026-11-06T18:00', repeat: 'weekly' });
t('격주 토요일 10시 등산', { title: '등산', start: '2026-11-07T10:00', repeat: 'weekly', repeatInterval: 2 });
t('금요일마다 3시 스터디', { title: '스터디', start: '2026-11-06T15:00', repeat: 'weekly' });
t('2주마다 월요일 10시 상담', { title: '상담', start: '2026-11-09T10:00', repeat: 'weekly', repeatInterval: 2 });
t('3일마다 9시 물주기', { title: '물주기', start: '2026-11-04T09:00', repeat: 'daily', repeatInterval: 3 });
t('매달 15일 월세', { kind: 'todo', title: '월세', date: '2026-11-15', start: null, repeat: 'monthly' }); // 12/4 결정 3: 시간 없는 반복은 반복 할 일
t('매월 1일 9시 정산', { start: '2026-12-01T09:00', repeat: 'monthly' });
t('매년 3월 5일 생일', { kind: 'todo', title: '생일', date: '2027-03-05', repeat: 'yearly' });
t('매주 회의 #업무', { kind: 'todo', title: '회의', date: '2026-11-04', repeat: 'weekly', categoryId: 'c1' });
t('다음주 월요일부터 매주 10시 회의', { title: '회의', start: '2026-11-09T10:00', repeat: 'weekly' });
t('오늘부터 12월 31일까지 매주 금요일 6시 운동', { start: '2026-11-06T18:00', repeat: 'weekly', repeatUntil: '2026-12-31' });
t('1월 1일부터 12월 1일까지 매일 기상', { kind: 'todo', date: '2027-01-01', repeat: 'daily', repeatUntil: '2027-12-01' });

// ---- 반복 없는 기간: 종일 여러 날 일정 (할 일로 지정하면 끝 날짜가 마감일)
t('12월 24일부터 26일까지 휴가', { kind: 'event', allDay: true, title: '휴가', start: '2026-12-24', end: '2026-12-26', repeat: 'none' });
t('내일부터 금요일까지 출장', { kind: 'event', allDay: true, title: '출장', start: '2026-11-05', end: '2026-11-06' });
t('할 일: 내일부터 금요일까지 보고서', { kind: 'todo', title: '보고서', date: '2026-11-06' });

// ---- 만들 수 없는 입력은 조용히 바꾸지 않고 막습니다(원문 보존, 이유 안내)
const blocked = (input, says) => {
  const r = parse(input, NOW, cats);
  assert.strictEqual(r.invalid, true, `"${input}"은 막아야 함`);
  assert.strictEqual(r.title, input, '막은 입력 원문은 보존');
  assert.ok((r.error || '').includes(says), `"${input}" 안내: ${r.error} (기대 포함: ${says})`);
  n++; console.log('PASS (막음) ' + input);
};
// 0.1.8: 기간+시각 하나는 기간 안에 매일 그 시각(12/4까지는 "매일"을 넣으라고 막았음)
t('12월 2일부터 1월 1일까지 7시 기상', { kind: 'event', title: '기상', start: '2026-12-02T07:00', repeat: 'daily', repeatUntil: '2027-01-01' });
blocked('평일 7시 기상', '평일마다'); // "평일"만으로는 반복인지 몰라 막고 "평일마다"를 알려 줌
blocked('오늘부터 어제까지 매일 기상', '끝 날짜');
blocked('매일 매주 회의', '반복은 하나');
blocked('오늘부터 내일까지 매주 금요일 회의', '기간 안');
blocked('0일마다 회의', '반복 간격');

// ---- 날짜처럼 보이지만 읽지 못한 말은 막지 않고 미리보기에서 알려 줍니다
const unread = (input, word, exp) => {
  const r = parse(input, NOW, cats);
  assert.ok(!r.invalid, input);
  assert.ok((r.warning || '').includes(word), `"${input}" 경고: ${r.warning} (기대 포함: ${word})`);
  for (const [k, v] of Object.entries(exp)) assert.strictEqual(r[k], v, `"${input}" → ${k}: ${r[k]} (기대 ${v})`);
  n++; console.log('PASS (경고) ' + input);
};
t('주말 장보기', { kind: 'event', allDay: true, title: '장보기', start: '2026-11-07', end: '2026-11-08' }); // 주말 = 그 주 토~일(사용자 결정)
unread('월요일 화요일 회의', '화요일', { date: '2026-11-09', title: '화요일 회의' });
unread('월수금 7시 운동', '월수금', { kind: 'event', repeat: 'none' });
t('금요일 2시부터 4시까지 1일 1커밋 회의', { title: '1일 1커밋 회의', start: '2026-11-06T14:00', end: '2026-11-06T16:00' }); // 시각의 "부터"는 날짜 기간이 아님
t('매일 오후 2시부터 4시까지 스터디', { title: '스터디', start: '2026-11-04T14:00', end: '2026-11-04T16:00', repeat: 'daily' });
t('매일경제 구독', { kind: 'todo', title: '매일경제 구독', repeat: 'none' });
assert.strictEqual(parse('내일 장보기', NOW, cats).warning, undefined, '다 읽었으면 경고 없음'); n++;

// ---- 검토 보완 (기준일 2026-11-04 수)
// 반복 + "요일/N일/M월 D일까지"는 마감처럼 그날 반복(반복 종료일이 아님)
t('매주 월요일까지 주간보고', { kind: 'todo', title: '주간보고', date: '2026-11-09', repeat: 'weekly', repeatUntil: null });
t('매달 25일까지 카드값', { title: '카드값', date: '2026-11-25', repeat: 'monthly', repeatUntil: null });
t('매년 3월 5일까지 세금 신고', { title: '세금 신고', date: '2027-03-05', repeat: 'yearly', repeatUntil: null });
t('매일 12월 31일까지 7시 기상', { title: '기상', start: '2026-11-04T07:00', repeat: 'daily', repeatUntil: '2026-12-31' }); // 매일은 그대로 종료일
// 날짜 기간을 ~로 쓴 경우
t('12/24~12/26 휴가', { kind: 'event', allDay: true, title: '휴가', start: '2026-12-24', end: '2026-12-26' });
t('12월 24일~26일 휴가', { kind: 'event', allDay: true, title: '휴가', start: '2026-12-24', end: '2026-12-26' });
t('12월 24일 ~ 12월 26일 휴가', { start: '2026-12-24', end: '2026-12-26', title: '휴가' });
t('24~26일 워크숍', { kind: 'event', allDay: true, title: '워크숍', start: '2026-11-24', end: '2026-11-26' });
t('9시~10시 회의', { start: '2026-11-05T09:00', end: '2026-11-05T10:00', title: '회의' }); // 시각 범위는 그대로
// 날짜 뒤 (요일), 연도
t('12/25(금) 파티', { date: '2026-12-25', title: '파티' });
t('12월 25일(금) 파티', { date: '2026-12-25', title: '파티' });
t('12월 25일 (금) 7시 파티', { start: '2026-12-25T07:00', title: '파티' });
t('2027년 1월 3일 시무식', { date: '2027-01-03', title: '시무식' });
t('2026년 12월 25일 파티', { date: '2026-12-25', title: '파티' });
// 내일모레, 이틀·사흘·일주일·N달·N개월·N년 뒤
t('내일모레 회의', { date: '2026-11-06', title: '회의' });
t('이틀 뒤 회의', { date: '2026-11-06', title: '회의' });
t('사흘 후 회의', { date: '2026-11-07', title: '회의' });
t('일주일 뒤 재검', { date: '2026-11-11', title: '재검' });
t('한 달 뒤 정산', { date: '2026-12-04', title: '정산' });
t('1달 후 정산', { date: '2026-12-04', title: '정산' });
t('3개월 뒤 정기검진', { date: '2027-02-04', title: '정기검진' });
t('1년 뒤 갱신', { date: '2027-11-04', title: '갱신' });
// 반복 말
t('날마다 7시 운동', { start: '2026-11-04T07:00', repeat: 'daily', repeatInterval: 1, title: '운동' });
t('매일매일 7시 운동', { start: '2026-11-04T07:00', repeat: 'daily', title: '운동' });
t('격일 7시 운동', { start: '2026-11-04T07:00', repeat: 'daily', repeatInterval: 2, title: '운동' });
t('이틀마다 7시 운동', { repeat: 'daily', repeatInterval: 2, title: '운동' });
t('주마다 월요일 회의', { date: '2026-11-09', repeat: 'weekly', repeatInterval: 1, title: '회의' });
t('일주일마다 청소', { repeat: 'weekly', repeatInterval: 1, title: '청소' });
t('달마다 25일 정산', { date: '2026-11-25', repeat: 'monthly', title: '정산' });
t('두 달마다 이발', { repeat: 'monthly', repeatInterval: 2, title: '이발' });
t('해마다 3월 5일 건강검진', { date: '2027-03-05', repeat: 'yearly', title: '건강검진' });
// 0.1.8: 주를 붙이지 않은 요일 범위는 그 요일들의 매주 반복(12/4에는 반복인지 기간인지 몰라 막았음. 아래 0.1.8 절 참고)
t('월~금 9시 출근', { kind: 'event', title: '출근', start: '2026-11-04T09:00', repeat: 'weekly' });
t('월요일~금요일 출근', { kind: 'todo', title: '출근', date: '2026-11-04', repeat: 'weekly' });
t('매주 월요일 일 정리', { date: '2026-11-09', repeat: 'weekly', title: '일 정리' }); // 요일 뒤의 "일"은 요일이 아님
// 읽지 못한 날짜 말은 경고
unread('다음달까지 보고서', '다음달', { kind: 'todo' });
t('오늘부터 3일간 출장', { kind: 'event', allDay: true, start: '2026-11-04', end: '2026-11-06', title: '출장', warning: undefined }); // 12/4 결정 (c): N일간은 기간

// ---- 2차 보완 (기준일 2026-11-04 수)
// 주말 = 토~일 이틀: 일정이면 이틀 종일, 할 일이면 일요일 마감
t('이번 주말 대청소', { kind: 'event', allDay: true, title: '대청소', start: '2026-11-07', end: '2026-11-08' });
t('이번주말 대청소', { start: '2026-11-07', end: '2026-11-08', title: '대청소' });
t('주말에 등산', { start: '2026-11-07', end: '2026-11-08', title: '등산' });
t('다음 주말 캠핑', { start: '2026-11-14', end: '2026-11-15', title: '캠핑' });
t('담주 주말 캠핑', { start: '2026-11-14', end: '2026-11-15', title: '캠핑' });
t('주말까지 보고서', { kind: 'todo', date: '2026-11-08', title: '보고서' });
t('할 일: 이번 주말 대청소', { kind: 'todo', date: '2026-11-08', title: '대청소' });
blocked('이번 주말 3시 등산', '요일');               // 토요일인지 일요일인지 모름
t('주말농장 견학', { kind: 'todo', title: '주말농장 견학', date: null }); // 낱말 속 "주말"은 그대로
{ // 일요일에 "이번 주말"은 오늘(일요일) 하루, "다음 주말"은 다음 토~일
  const SUNDAY = new Date(2026, 10, 8, 10, 0);
  const r = parse('이번 주말 대청소', SUNDAY, cats);
  assert.deepStrictEqual([r.kind, r.allDay, r.start, r.end, r.title], ['event', true, '2026-11-08', '2026-11-08', '대청소']);
  assert.strictEqual(parse('할 일: 이번 주말 대청소', SUNDAY, cats).date, '2026-11-08');
  assert.strictEqual(parse('다음 주말 캠핑', SUNDAY, cats).start, '2026-11-14');
  const SATURDAY = new Date(2026, 10, 7, 10, 0);
  assert.deepStrictEqual([parse('이번 주말 대청소', SATURDAY, cats).start, parse('이번 주말 대청소', SATURDAY, cats).end], ['2026-11-07', '2026-11-08']); n++;
}
// 주를 지정한 요일 범위는 기간
t('다음 주 월~수 출장', { kind: 'event', allDay: true, title: '출장', start: '2026-11-09', end: '2026-11-11' });
t('이번주 목~금 휴가', { start: '2026-11-05', end: '2026-11-06', title: '휴가' });
t('월~금 출근', { kind: 'todo', title: '출근', date: '2026-11-04', repeat: 'weekly' }); // 0.1.8: 주를 안 붙이면 매주 반복(12/4에는 막았음)
// 달 마지막 날·연말
t('말일까지 보고서', { kind: 'todo', date: '2026-11-30', title: '보고서' });
t('월말 정산', { kind: 'todo', date: '2026-11-30', periodStart: '2026-11-21', start: null, title: '정산' }); // 12/4 결정 (d): 월말 = 21일~말일, 통합 R6: 지정 없으면 말일 마감 할 일
t('이번 달 말까지 보고서', { date: '2026-11-30', title: '보고서' });
t('다음달 말일 카드값', { date: '2026-12-31', title: '카드값' });
t('연말까지 정리', { date: '2026-12-31', title: '정리' });
t('연말 정산 서류', { kind: 'todo', title: '연말 정산 서류', date: null, warning: undefined }); // 연말정산(세금)은 날짜가 아님
// 정오·한글 숫자 시각 (자정은 대개 그날 마감이라 시각으로 바꾸지 않음)
t('정오 점심', { kind: 'event', start: '2026-11-05T12:00', title: '점심' });
t('정오부터 3시까지 회의', { start: '2026-11-05T12:00', end: '2026-11-05T15:00', title: '회의' });
t('12:00 정오', { start: '2026-11-05T12:00', title: '정오' });
t('오늘 자정까지 신청', { kind: 'todo', date: '2026-11-04', title: '자정까지 신청' });
t('세 시 회의', { start: '2026-11-04T15:00', title: '회의' });
t('오후 세시 회의', { start: '2026-11-04T15:00', title: '회의' });
t('다섯시 반 저녁', { start: '2026-11-04T17:30', title: '저녁' });
t('아침 일곱 시 기상', { start: '2026-11-05T07:00', title: '기상' });
t('열두 시 점심', { start: '2026-11-05T12:00', title: '점심' });
t('한 시간 운동', { kind: 'todo', title: '한 시간 운동' }); // "한 시간"은 시각이 아님
t('네 시계 수리', { kind: 'todo', title: '네 시계 수리' });
// "…부터"만 있으면 막지 않고 끝 날짜가 없다고 알림
unread('내일부터 휴가', '부터', { date: '2026-11-05' });

// ---- 12/4 결정 (a) 오독 고치기 (기준일 2026-11-04 수)
// 업무용 한자어는 정식 표현으로 읽습니다. 차주(車主)·금주(禁酒)와 겹치므로 주는 요일·날짜 말이 붙을 때만 바꿉니다.
t('차주 수요일 회의', { kind: 'todo', date: '2026-11-11', title: '회의' });
t('차주 월~수 출장', { kind: 'event', allDay: true, start: '2026-11-09', end: '2026-11-11', title: '출장' });
t('금주 금요일까지 보고서', { kind: 'todo', date: '2026-11-06', title: '보고서' });
t('익월 5일 정산', { kind: 'todo', date: '2026-12-05', title: '정산' });
t('익일 오전 9시 회의', { kind: 'event', start: '2026-11-05T09:00', title: '회의' });
t('명일 회의', { kind: 'todo', date: '2026-11-05', title: '회의' });
t('금일 마감 서류', { kind: 'todo', date: '2026-11-04', title: '마감 서류' });
t('차주에게 연락', { kind: 'todo', title: '차주에게 연락', date: null, warning: undefined });
t('차주 연락처 확인', { kind: 'todo', title: '차주 연락처 확인', date: null, warning: undefined });
t('금주 결심', { kind: 'todo', title: '금주 결심', date: null, warning: undefined });
t('금주에 성공', { kind: 'todo', title: '금주에 성공', date: null, warning: undefined });
// 음력 날짜는 양력으로 잘못 읽지 않고 막습니다.
blocked('음력 3월 3일 제사', '음력 날짜는 아직 못 읽어요');
blocked('음력 12/1 차례', '음력 날짜는 아직 못 읽어요');
t('음력 생일 챙기기', { kind: 'todo', title: '음력 생일 챙기기', date: null }); // 날짜가 없으면 제목 그대로
// N번째 요일 반복은 저장할 수 없어 막고, 한 번만 있는 N번째 요일은 그 달의 날짜로 읽습니다.
blocked('매달 첫째 주 월요일 회의', '번째 요일');
blocked('매월 마지막 주 금요일 회식', '번째 요일');
blocked('매년 11월 넷째 주 목요일 모임', '번째 요일');
t('다음달 첫째 주 월요일 회의', { kind: 'todo', date: '2026-12-07', title: '회의' });
t('다음 달 셋째 주 수요일 오후 7시 회의', { kind: 'event', start: '2026-12-16T19:00', title: '회의' });
t('12월 마지막 주 금요일 회식', { kind: 'todo', date: '2026-12-25', title: '회식' });
t('11월 첫째 주 월요일 회의', { date: '2027-11-01', title: '회의' }); // 올해 것은 지났으면 내년
t('다음달 둘째 화요일 정기검진', { date: '2026-12-08', title: '정기검진' });
blocked('다음달 다섯째 주 토요일 모임', '날짜');                    // 12월에는 다섯째 토요일이 없음
// 오전/오후가 앞에 한 번만 있는 시각 범위
t('오후 3~5시 회의', { kind: 'event', start: '2026-11-04T15:00', end: '2026-11-04T17:00', timeType: 'range', title: '회의' });
t('9~10시 회의', { start: '2026-11-05T09:00', end: '2026-11-05T10:00', title: '회의' });
// N박 M일은 M일 기간입니다(시작일이 없으면 오늘부터).
t('12월 3일부터 3박 4일 여행', { kind: 'event', allDay: true, start: '2026-12-03', end: '2026-12-06', title: '여행', warning: undefined });
t('3박 4일 여행', { kind: 'event', allDay: true, start: '2026-11-04', end: '2026-11-07', title: '여행' });
t('할 일: 12월 3일부터 1박 2일 출장 정산', { kind: 'todo', date: '2026-12-04', title: '출장 정산' });
blocked('3박 3일 여행', '박');

// ---- 12/4 결정 (b) 더 읽는 표현 (기준 2026-11-04 수 14:00)
// am/pm
t('3pm 미팅', { kind: 'event', start: '2026-11-04T15:00', end: '2026-11-04T15:00', title: '미팅' });
t('10:30am 회의', { start: '2026-11-05T10:30', title: '회의' });
t('내일 12pm 점심', { start: '2026-11-05T12:00', title: '점심' });
// 지금부터 N분·N시간 뒤
t('30분 뒤 전화', { kind: 'event', start: '2026-11-04T14:30', end: '2026-11-04T14:30', timeType: 'point', title: '전화' });
t('2시간 뒤 회의', { kind: 'event', start: '2026-11-04T16:00', title: '회의' });
t('1시간 반 후 출발', { start: '2026-11-04T15:30', title: '출발' });
tn('2시간 뒤 귀가', new Date(2026, 10, 4, 23, 10), '2026-11-05T01:10'); // 자정을 넘기면 다음 날
// 내일 이 시간 = 지금 시:분
t('내일 이 시간 알림', { kind: 'event', start: '2026-11-05T14:00', title: '알림' });
// 올해 말: "까지"가 있으면 12/31 마감, 없으면 연말처럼 경고
t('올해 말까지 정리', { kind: 'todo', date: '2026-12-31', title: '정리' });
unread('올해 말 정리', '올해 말', { kind: 'todo', date: null });
// 이번 주 내내 = 오늘부터 이번 주 마지막 날까지(주말 규칙처럼 지난 날은 빼고), 다음 주 내내 = 그 주 전체
t('이번 주 내내 출장', { kind: 'event', allDay: true, start: '2026-11-04', end: '2026-11-07', title: '출장' });
t('금주 내내 야근', { kind: 'event', start: '2026-11-04', end: '2026-11-07', title: '야근' });
t('다음 주 내내 휴가', { kind: 'event', allDay: true, start: '2026-11-08', end: '2026-11-14', title: '휴가' });
{ // 월요일 시작이면 주의 마지막 날은 일요일
  const r = parse('이번 주 내내 출장', NOW, cats, { weekStart: 1 });
  assert.deepStrictEqual([r.start, r.end], ['2026-11-04', '2026-11-08']);
  const next = parse('다음 주 내내 휴가', NOW, cats, { weekStart: 1 });
  assert.deepStrictEqual([next.start, next.end], ['2026-11-09', '2026-11-15']); n++;
}
// 한자어 숫자 날짜는 "월"과 "일"이 함께 있을 때만
t('십이월 오일 행사', { kind: 'todo', date: '2026-12-05', title: '행사' });
t('시월 이십오일 기념일', { date: '2027-10-25', title: '기념일' });
t('삼월 삼십일일 마감', { date: '2027-03-31', title: '마감' });
t('오일 교환', { kind: 'todo', title: '오일 교환', date: null, warning: undefined });
// 공휴일 이름(앱의 공휴일 표). 연도가 없으면 지나지 않은 가장 가까운 날
t('크리스마스 파티', { kind: 'todo', date: '2026-12-25', title: '파티' });
t('크리스마스 이브 저녁 7시 파티', { start: '2026-12-24T19:00', title: '파티' });
t('광복절 전날 여행', { kind: 'todo', date: '2027-08-14', title: '여행' });
t('한글날까지 원고', { kind: 'todo', date: '2027-10-09', title: '원고' });
t('설날 세배', { kind: 'todo', date: '2027-02-07', title: '세배' });
t('추석 귀성', { kind: 'todo', date: '2027-09-15', title: '귀성' });
t('추석 연휴 귀성', { kind: 'event', allDay: true, start: '2027-09-14', end: '2027-09-16', title: '귀성' });
t('설 전날 장보기', { date: '2027-02-06', title: '장보기' });
t('2026년 추석 성묘', { date: '2026-09-25', title: '성묘' });
t('설명회 준비', { kind: 'todo', title: '설명회 준비', date: null, warning: undefined });
unread('2036년 설날 여행', '2035', { kind: 'todo', date: null, title: '2036년 설날 여행' }); // 표(2024~2035) 밖
{ // 2035년 추석이 지나면 다음 설날은 표 밖이라 경고
  const r = parse('설날 세배', new Date(2035, 9, 1, 9, 0), cats);
  assert.ok(!r.invalid && r.date === null && (r.warning || '').includes('2035'), JSON.stringify(r)); n++;
}
// ---- 12/4 결정 (c) N일간·N일 동안 = 시작일(없으면 오늘)부터 N일. 할 일이면 마지막 날이 마감
t('내일부터 3일간 휴가', { kind: 'event', allDay: true, start: '2026-11-05', end: '2026-11-07', title: '휴가', warning: undefined });
t('3일 동안 출장', { kind: 'event', allDay: true, start: '2026-11-04', end: '2026-11-06', title: '출장' });
t('12월 1일부터 5일간 교육', { start: '2026-12-01', end: '2026-12-05', title: '교육' });
t('이틀간 워크숍', { kind: 'event', allDay: true, start: '2026-11-04', end: '2026-11-05', title: '워크숍' });
t('다음주 월요일부터 사흘 동안 출장', { start: '2026-11-09', end: '2026-11-11', title: '출장' });
t('할 일: 내일부터 3일간 보고서 작성', { kind: 'todo', date: '2026-11-07', title: '보고서 작성' });
t('오늘부터 30일간 매일 7시 운동', { kind: 'event', repeat: 'daily', start: '2026-11-04T07:00', repeatUntil: '2026-12-03', title: '운동' });
t('내일부터 3일간 9시 회의', { kind: 'event', title: '회의', start: '2026-11-05T09:00', repeat: 'daily', repeatUntil: '2026-11-07' }); // 0.1.8: 기간+시각은 기간 안에 매일(12/4까지는 막았음)
blocked('12월 5일까지 3일간 교육', '시작 날짜');      // 끝 날짜와 길이를 함께 쓰면 막음
blocked('0일간 휴가', '1~366일');
t('3일 뒤 회의', { kind: 'todo', date: '2026-11-07', title: '회의' });   // "뒤"는 날짜 그대로
// ---- 12/4 결정 (d) 월초(초순·상순) 1~10일, 월중(중순) 11~20일, 월말(하순) 21일~말일 (표준국어대사전)
// 통합 R6: 일정인지 할 일인지 지정이 없으면 마지막 날이 마감인 할 일(periodStart에 기간 첫날을 함께 줌).
// "종일"을 붙이거나 "일정:"으로 지정하면 그 기간 종일 일정. 이미 시작한 기간은 오늘부터, 다 지났으면 다음 달.
t('11월 말 마감', { kind: 'todo', date: '2026-11-30', periodStart: '2026-11-21', start: null, end: null, title: '마감' });
t('11월 말까지 보고서', { kind: 'todo', date: '2026-11-30', periodStart: undefined, title: '보고서' });
t('할 일: 11월 말 마감', { kind: 'todo', date: '2026-11-30', title: '마감' });
t('일정: 11월 말 마감', { kind: 'event', allDay: true, start: '2026-11-21', end: '2026-11-30', title: '마감' });
t('11월 말 종일 마감', { kind: 'event', allDay: true, start: '2026-11-21', end: '2026-11-30', title: '마감' });
t('다음달 초 정산', { kind: 'todo', date: '2026-12-10', periodStart: '2026-12-01', title: '정산' });
t('익월 초 정산', { kind: 'todo', date: '2026-12-10', periodStart: '2026-12-01', title: '정산' });
t('다음 달 중순 출장', { kind: 'todo', date: '2026-12-20', periodStart: '2026-12-11', title: '출장' });
t('다음달 말 이사', { kind: 'todo', date: '2026-12-31', periodStart: '2026-12-21', title: '이사' });
t('12월 하순 휴가', { kind: 'todo', date: '2026-12-31', periodStart: '2026-12-21', title: '휴가' });
t('2월 말 마감', { kind: 'todo', date: '2027-02-28', periodStart: '2027-02-21', title: '마감' });
t('10월 초 여행', { kind: 'todo', date: '2027-10-10', periodStart: '2027-10-01', title: '여행' });   // 올해 것은 지남
t('월초 점검', { kind: 'todo', date: '2026-11-10', periodStart: '2026-11-04', title: '점검' });     // 이미 시작했으면 오늘부터
t('이번 달 초 점검', { kind: 'todo', date: '2026-11-10', periodStart: '2026-11-04', title: '점검' });
t('월중 회의', { kind: 'todo', date: '2026-11-20', periodStart: '2026-11-11', title: '회의' });
t('상순 점검', { kind: 'todo', date: '2026-11-10', periodStart: '2026-11-04', title: '점검' });
t('초순 점검', { kind: 'todo', date: '2026-11-10', title: '점검' });
t('하순 점검', { kind: 'todo', date: '2026-11-30', periodStart: '2026-11-21', title: '점검' });
// 종일·일정으로 지정하면 지금처럼 기간 종일 일정
t('월초 종일 점검', { kind: 'event', allDay: true, start: '2026-11-04', end: '2026-11-10', title: '점검' });
t('종일 다음 달 중순 출장', { kind: 'event', allDay: true, start: '2026-12-11', end: '2026-12-20', title: '출장' });
t('일정: 다음달 말 이사', { kind: 'event', allDay: true, start: '2026-12-21', end: '2026-12-31', title: '이사' });
t('일정: 12월 하순 휴가', { kind: 'event', allDay: true, start: '2026-12-21', end: '2026-12-31', title: '휴가' });
// 기간에 시각을 붙이면 지금처럼 막음(매일인지 알 수 없음). 주말은 지금처럼 이틀 종일 일정
blocked('다음달 초 3시 정산', '매일');
t('주말 장보기', { kind: 'event', allDay: true, start: '2026-11-07', end: '2026-11-08', periodStart: undefined });
t('중순까지 보고서', { kind: 'todo', date: '2026-11-20', title: '보고서' });
t('다음달 초부터 휴직', { date: '2026-12-01', title: '휴직' });
t('다음달 말일 카드값', { date: '2026-12-31', title: '카드값' });                      // 말일은 그대로 하루
{ // 11/15에는 월초가 다 지나 다음 달 초
  const r = parse('월초 점검', new Date(2026, 10, 15, 9, 0), cats);
  assert.deepStrictEqual([r.kind, r.periodStart, r.date], ['todo', '2026-12-01', '2026-12-10']); n++;
}
blocked('매달 초 정산', '기간으로 반복');
blocked('매월 중순 점검', '기간으로 반복');
t('오늘부터 월말까지 매일 7시 기상', { repeat: 'daily', start: '2026-11-04T07:00', repeatUntil: '2026-11-30', title: '기상' }); // 까지가 붙으면 그날
// 연초와 "이번달"만 쓴 경우는 지금처럼 경고. "연말까지"는 12/31, "까지" 없는 "연말"은 경고
unread('연초 계획', '연초', { kind: 'todo', date: null });
unread('이번달 계획', '이번달', { kind: 'todo', date: null });
unread('연말 파티', '연말', { kind: 'todo', date: null, title: '연말 파티' });
t('연말까지 정리', { kind: 'todo', date: '2026-12-31', title: '정리' });
t('말 타기 체험', { kind: 'todo', title: '말 타기 체험', date: null, warning: undefined }); // 달 없이 "말"만 있으면 그대로
// ---- 12/4 결정 (e) 바꾸지 않는 규칙
t('다음주까지 보고서', { kind: 'todo', date: '2026-11-11', title: '보고서' });       // 다음 주 같은 요일(사용자가 더 알아본 뒤 결정)
t('월~금 출근', { kind: 'todo', title: '출근', repeat: 'weekly' });                   // 0.1.8에서 바꿈: 주 없는 요일 범위는 매주 반복(12/4에는 막음)
blocked('이번 주말 3시 등산', '요일');                                                // 주말 + 시각은 막음
t('오늘 자정까지 신청', { kind: 'todo', date: '2026-11-04', start: null, title: '자정까지 신청' }); // 자정까지는 그날 할 일
unread('내일부터 휴가', '부터', { kind: 'todo', date: '2026-11-05', title: '휴가' });  // 부터만 있으면 그날 할 일 + 경고

// ---- 12/4 결정 (f) ko-chrono 비교에서 나온 오독이 생기지 않게 고정
// 제목 낱말을 날짜·반복으로 읽지 않음
t('네 시계 수리', { kind: 'todo', title: '네 시계 수리', date: null, start: null, warning: undefined });
t('매일경제 구독', { kind: 'todo', title: '매일경제 구독', repeat: 'none', date: null, warning: undefined });
t('연말 정산 서류', { kind: 'todo', title: '연말 정산 서류', date: null, warning: undefined });
t('매주 월요일 일 정리', { repeat: 'weekly', date: '2026-11-09', title: '일 정리' });
t('금요일 2시부터 4시까지 1일 1커밋 회의', { start: '2026-11-06T14:00', end: '2026-11-06T16:00', title: '1일 1커밋 회의' });
// 소수점 시간은 소요시간(날짜 아님)
t('9시 수업 1.5시간', { kind: 'event', start: '2026-11-05T09:00', end: '2026-11-05T10:30', timeType: 'range', title: '수업' });
t('3일 뒤 오후 1시 병원 1.5시간', { start: '2026-11-07T13:00', end: '2026-11-07T14:30', title: '병원' });
blocked('1.5시간 작업', '시작 시각');
blocked('9.5시 수업', '날짜나 시간');
// 시간대 말(저녁·점심)은 앞 시각의 오전/오후일 뿐, 또 다른 시각이 아님
t('다섯시 반 저녁', { kind: 'event', start: '2026-11-04T17:30', end: '2026-11-04T17:30', timeType: 'point', title: '저녁' });
t('열두 시 점심', { kind: 'event', start: '2026-11-05T12:00', end: '2026-11-05T12:00', timeType: 'point', title: '점심' });
t('정오 점심', { kind: 'event', start: '2026-11-05T12:00', end: '2026-11-05T12:00', timeType: 'point', title: '점심' });
// ---- 12/4 결정 3: 반복 할 일, 여러 요일 반복, 매달 말일 (기준일 2026-11-04 수)
// repeat 값은 다섯 가지(none/daily/weekly/monthly/yearly) 그대로, 여러 요일은 repeatWeekdays, 말일은 repeatLastDay에 적습니다.
const tr = (input, exp) => {
  const r = parse(input, NOW, cats);
  assert.ok(!r.invalid, `"${input}" 막지 않아야 함: ${r.error}`);
  for (const [k, v] of Object.entries(exp)) assert.deepStrictEqual(r[k], v, `"${input}" → ${k}: ${JSON.stringify(r[k])} (기대 ${JSON.stringify(v)})`);
  n++; console.log('PASS ' + input);
};
// 시간 없는 반복은 반복 할 일(마감일 = 첫 회차), 시간 있는 반복·종일은 일정
tr('매일 운동', { kind: 'todo', title: '운동', date: '2026-11-04', start: null, repeat: 'daily', repeatInterval: 1, repeatUntil: null });
tr('할 일: 매일 운동', { kind: 'todo', title: '운동', date: '2026-11-04', repeat: 'daily' });
tr('할 일: 매주 금요일 주간 회고', { kind: 'todo', title: '주간 회고', date: '2026-11-06', repeat: 'weekly' });
tr('일정: 매일 운동', { kind: 'event', allDay: true, start: '2026-11-04', repeat: 'daily', title: '운동' });
tr('매일 7시 운동', { kind: 'event', start: '2026-11-04T07:00', repeat: 'daily' });
tr('매주 월요일 종일 워크숍', { kind: 'event', allDay: true, start: '2026-11-09', repeat: 'weekly', title: '워크숍' });
tr('오늘부터 12월 31일까지 매일 물 마시기', { kind: 'todo', date: '2026-11-04', repeat: 'daily', repeatUntil: '2026-12-31', title: '물 마시기' });
tr('3일마다 화분 물주기', { kind: 'todo', date: '2026-11-04', repeat: 'daily', repeatInterval: 3, title: '화분 물주기' });
blocked('할 일: 매일 7시 운동', '일정으로'); // 할 일에는 시각을 넣지 않음(지금 규칙 그대로)
// 여러 요일: 시작은 오늘 이후 첫 고른 요일
tr('매주 월수금 7시 운동', { kind: 'event', title: '운동', start: '2026-11-04T07:00', repeat: 'weekly', repeatInterval: 1, repeatWeekdays: [1, 3, 5] });
tr('매주 월,수,금 헬스', { kind: 'todo', title: '헬스', date: '2026-11-04', repeat: 'weekly', repeatWeekdays: [1, 3, 5] });
tr('매주 화요일 목요일 7시 PT', { title: 'PT', start: '2026-11-05T07:00', repeat: 'weekly', repeatWeekdays: [2, 4] });
tr('매주 화요일, 목요일 7시 PT', { title: 'PT', start: '2026-11-05T07:00', repeatWeekdays: [2, 4] });
tr('매주 화요일과 목요일 7시 PT', { title: 'PT', start: '2026-11-05T07:00', repeatWeekdays: [2, 4] });
tr('화요일 목요일마다 7시 PT', { title: 'PT', start: '2026-11-05T07:00', repeat: 'weekly', repeatWeekdays: [2, 4] });
tr('월수금마다 헬스', { kind: 'todo', title: '헬스', date: '2026-11-04', repeat: 'weekly', repeatWeekdays: [1, 3, 5] });
tr('격주 화목 9시 스터디', { title: '스터디', start: '2026-11-05T09:00', repeat: 'weekly', repeatInterval: 2, repeatWeekdays: [2, 4] });
tr('2주마다 월수 10시 상담', { title: '상담', start: '2026-11-04T10:00', repeatInterval: 2, repeatWeekdays: [1, 3] });
tr('평일마다 7시 기상', { kind: 'event', title: '기상', start: '2026-11-04T07:00', repeat: 'weekly', repeatWeekdays: [1, 2, 3, 4, 5] });
tr('매주 평일 출근 준비', { kind: 'todo', title: '출근 준비', date: '2026-11-04', repeatWeekdays: [1, 2, 3, 4, 5] });
tr('주말마다 등산', { kind: 'todo', title: '등산', date: '2026-11-07', repeat: 'weekly', repeatWeekdays: [0, 6] });
tr('매주 주말 등산', { kind: 'todo', title: '등산', date: '2026-11-07', repeatWeekdays: [0, 6] });
tr('매주말 10시 등산', { kind: 'event', title: '등산', start: '2026-11-07T10:00', repeatWeekdays: [0, 6] });
tr('오늘부터 12월 31일까지 평일마다 7시 기상', { start: '2026-11-04T07:00', repeatWeekdays: [1, 2, 3, 4, 5], repeatUntil: '2026-12-31', title: '기상' });
tr('다음주부터 매주 월수금 운동', { kind: 'todo', date: '2026-11-11', repeatWeekdays: [1, 3, 5], title: '운동' });
tr('매주 월요일 9시 회의', { start: '2026-11-09T09:00', repeat: 'weekly', repeatWeekdays: undefined }); // 한 요일은 예전 매주 반복 그대로(새 칸 없음)
blocked('매주 월수금 매일 운동', '반복은 하나');
// "평일"만 쓴 경우는 막고 "평일마다"로 쓰는 법을 알려 줌. 주를 붙이지 않은 월~금은 0.1.8부터 평일 매주 반복(12/4에는 막았음)
tr('월~금 9시 출근', { kind: 'event', title: '출근', start: '2026-11-04T09:00', repeat: 'weekly', repeatWeekdays: [1, 2, 3, 4, 5] });
tr('월요일~금요일 출근', { kind: 'todo', title: '출근', date: '2026-11-04', repeat: 'weekly', repeatWeekdays: [1, 2, 3, 4, 5] });
blocked('주중 7시 기상', '평일마다');
// 매달 말일: monthly + repeatLastDay (31일 반복으로 흉내 내지 않음 → 30일까지인 이번 달도 첫 회가 11/30)
tr('매달 말일 카드값', { kind: 'todo', title: '카드값', date: '2026-11-30', repeat: 'monthly', repeatLastDay: true });
tr('매월 말일 9시 정산', { kind: 'event', title: '정산', start: '2026-11-30T09:00', repeat: 'monthly', repeatLastDay: true });
tr('매달 마지막 날 가계부 정리', { title: '가계부 정리', date: '2026-11-30', repeat: 'monthly', repeatLastDay: true });
tr('말일마다 카드값', { title: '카드값', date: '2026-11-30', repeat: 'monthly', repeatLastDay: true });
tr('매달 말일까지 카드값', { title: '카드값', date: '2026-11-30', repeat: 'monthly', repeatLastDay: true, repeatUntil: null });
tr('3개월마다 말일 정산', { title: '정산', date: '2026-11-30', repeat: 'monthly', repeatInterval: 3, repeatLastDay: true });
tr('매달 15일 월세', { repeatLastDay: undefined, repeatWeekdays: undefined }); // 다른 반복에는 새 칸을 넣지 않음
t('다음달 말일 카드값', { kind: 'todo', date: '2026-12-31', repeat: 'none', title: '카드값' }); // 반복 없는 말일은 그대로 하루
blocked('매달 말 정산', '기간으로 반복');                                           // 매달 말(하순)은 기간이라 그대로 막음
// ---- 통합 R5: "N일" 바로 뒤에 숫자가 오면 날짜가 아니라 제목의 일부 (기준일 2026-11-04 수)
t('1일 1커밋 챌린지', { kind: 'todo', title: '1일 1커밋 챌린지', date: null, start: null, warning: undefined });
t('1일 2식 식단', { kind: 'todo', title: '1일 2식 식단', date: null, start: null, warning: undefined });
t('내일 1일 1커밋 챌린지', { kind: 'todo', date: '2026-11-05', title: '1일 1커밋 챌린지' });
t('3일 2잔 물 마시기', { title: '3일 2잔 물 마시기', date: null });
t('15일 1커밋 정리', { kind: 'todo', title: '15일 1커밋 정리', date: null });      // 며칠이든 바로 뒤가 숫자면 같음
// 숫자가 아닌 말이 오거나, 뒤의 숫자가 시각이면 지금처럼 날짜
t('20일 3시 치과', { kind: 'event', start: '2026-11-20T15:00', title: '치과' });
t('20일 14:30 면접', { kind: 'event', start: '2026-11-20T14:30', title: '면접' });
t('20일 장보기', { kind: 'todo', date: '2026-11-20', title: '장보기' });

// ==== 0.1.8 빠른 추가 (기준 시각 2026-12-04 금 21:00). 0.1.7 실사용에서 찾은 문제
const NOW2 = new Date(2026, 11, 4, 21, 0);
const p2 = (input, opts) => parse(input, NOW2, cats, opts);
const t2 = (input, exp, opts) => {
  const r = p2(input, opts);
  assert.ok(!r.invalid, `"${input}" 막지 않아야 함: ${r.error}`);
  for (const [k, v] of Object.entries(exp)) assert.deepStrictEqual(r[k], v, `"${input}" → ${k}: ${JSON.stringify(r[k])} (기대 ${JSON.stringify(v)})`);
  n++; console.log('PASS ' + input);
};
const w2 = (input, says, exp = {}) => {
  const r = p2(input);
  assert.ok(!r.invalid, `"${input}" 막지 않아야 함: ${r.error}`);
  for (const s of [].concat(says)) assert.ok((r.warning || '').includes(s), `"${input}" 경고: ${r.warning} (기대 포함: ${s})`);
  for (const [k, v] of Object.entries(exp)) assert.deepStrictEqual(r[k], v, `"${input}" → ${k}: ${JSON.stringify(r[k])} (기대 ${JSON.stringify(v)})`);
  n++; console.log('PASS (경고) ' + input);
};
const b2 = (input, says) => {
  const r = p2(input);
  assert.strictEqual(r.invalid, true, `"${input}"은 막아야 함`);
  assert.strictEqual(r.title, input, '막은 입력 원문은 보존');
  assert.ok((r.error || '').includes(says), `"${input}" 안내: ${r.error} (기대 포함: ${says})`);
  n++; console.log('PASS (막음) ' + input);
};
// ---- 1. 요일 범위의 한 글자 요일을 읽음. 월부터 금까지·월~금·월-금·월요일~금요일·월욜부터 금욜까지는 모두 같은 요일 범위
// (0.1.7: "월부터 금욜까지 매일 9시 출근"이 제목 "월부터 출근"의 오늘 하루짜리 매일 반복으로, "월부터 금까지 9시 출근"이
//  오늘 9시 일정 하나로 경고 없이 저장됐음)
{
  const FIELDS = ['invalid', 'error', 'kind', 'title', 'date', 'start', 'end', 'allDay', 'repeat', 'repeatInterval', 'repeatUntil', 'repeatWeekdays', 'warning'];
  const sameAs = (input, canonical) => {
    const a = p2(input), b = p2(canonical);
    for (const k of FIELDS) {
      if (k === 'title' && b.invalid) { assert.strictEqual(a.title, input, '막은 입력 원문은 보존'); continue; }
      assert.deepStrictEqual(a[k], b[k], `"${input}" → ${k}: ${JSON.stringify(a[k])} (기대: "${canonical}"과 같은 ${JSON.stringify(b[k])})`);
    }
    n++; console.log(`PASS (= ${canonical}) ${input}`);
  };
  for (const form of ['월부터 금까지', '월-금', '월 ~ 금', '월요일~금요일', '월요일-금요일', '월욜~금욜', '월욜부터 금욜까지', '월요일부터 금요일까지', '월부터 금욜까지'])
    sameAs(`${form} 9시 출근`, '월~금 9시 출근');
  sameAs('월부터 금욜까지 매일 9시 출근', '월~금 매일 9시 출근');
  sameAs('월부터 금까지 영어 공부', '월~금 영어 공부');
  sameAs('화부터 목까지 스터디', '화~목 스터디');
  // 주를 붙인 요일 범위는 지금처럼 그 주의 기간. 한 글자로 써도 같음
  t2('다음 주 월부터 금까지 출장', { kind: 'event', allDay: true, start: '2026-12-07', end: '2026-12-11', title: '출장' });
  t2('다음주 월욜부터 금욜까지 출장', { kind: 'event', allDay: true, start: '2026-12-07', end: '2026-12-11', title: '출장' });
  t2('차주 월부터 금까지 출장', { kind: 'event', allDay: true, start: '2026-12-07', end: '2026-12-11', title: '출장' });
  t2('다음주 금요일부터 월요일까지 출장', { start: '2026-12-11', end: '2026-12-14', title: '출장' }); // "부터·까지"로 쓴 주 지정 기간은 지금처럼
  t2('다음 주 월~금 출장', { kind: 'event', allDay: true, start: '2026-12-07', end: '2026-12-11', title: '출장', repeat: 'none' }); // 지금과 같음
}
// 범위가 아닌 곳에 한 글자 요일과 "부터·까지"만 있으면 경고하고 쓰는 법을 알려 줌(막지는 않음)
w2('월부터 회의', ['“월부터”', '“월요일부터 …”'], { kind: 'todo', title: '월부터 회의' });
w2('금까지 보고서', ['“금까지”', '“금요일까지 …”'], { kind: 'todo', title: '금까지 보고서' });
// 요일이 아닌 말은 그대로: 숫자 달, "일부터"(일=업무), 낱말 안의 글자
t2('3월부터 5월까지 다이어트', { kind: 'todo', title: '3월부터 5월까지 다이어트', repeat: 'none', warning: undefined });
t2('일부터 끝내고 쉬기', { kind: 'todo', title: '일부터 끝내고 쉬기', warning: undefined });
t2('현금까지 챙기기', { kind: 'todo', title: '현금까지 챙기기', warning: undefined });
// ---- 2. 주나 날짜 없이 요일 범위만 쓰면 그 요일들의 매주 반복("매일"이 같이 있어도 같음). 12/4 결정(막음)을 0.1.8에서 바꿈
{
  const WEEKDAYS = [1, 2, 3, 4, 5];
  const commute = { kind: 'event', title: '출근', start: '2026-12-04T09:00', end: '2026-12-04T09:00', repeat: 'weekly', repeatInterval: 1, repeatWeekdays: WEEKDAYS, repeatUntil: null, invalid: undefined, warning: undefined };
  t2('월부터 금욜까지 매일 9시 출근', commute);
  t2('월~금 9시 출근', commute);
  t2('월요일부터 금요일까지 9시 출근', commute);
  t2('평일마다 9시 출근', commute); // 위 입력들은 "평일마다 9시 출근"과 같음
  t2('월~금 영어 공부', { kind: 'todo', title: '영어 공부', date: '2026-12-04', start: null, repeat: 'weekly', repeatWeekdays: WEEKDAYS, repeatUntil: null }); // 시각이 없으면 반복 할 일
  t2('월~금 매일 영어 공부', { kind: 'todo', title: '영어 공부', date: '2026-12-04', repeat: 'weekly', repeatWeekdays: WEEKDAYS });
  t2('매주 월~금 9시 출근', commute);
  t2('월~금마다 9시 출근', commute);
  t2('격주 월~수 스터디', { kind: 'todo', title: '스터디', date: '2026-12-07', repeat: 'weekly', repeatInterval: 2, repeatWeekdays: [1, 2, 3] });
  t2('화~목 7시 수영', { kind: 'event', title: '수영', start: '2026-12-08T07:00', repeat: 'weekly', repeatWeekdays: [2, 3, 4] });
  // 0.1.9: 토·일이 든 범위는 기본이 다가오는 한 번(1-1). 미리보기에서 "매주"를 고르면 0.1.8과 같은 매주 반복
  t2('금~월 밤 10시 야간 근무', { kind: 'event', title: '야간 근무', start: '2026-12-04T22:00', repeat: 'weekly', repeatWeekdays: [0, 1, 5, 6] }, { dayRange: { text: '금~월', mode: 'weekly' } }); // 주를 넘는 범위
  t2('토~일 등산', { kind: 'todo', title: '등산', date: '2026-12-05', repeat: 'weekly', repeatWeekdays: [0, 6] }, { dayRange: { text: '토~일', mode: 'weekly' } });
  t2('금~월 밤 10시 야간 근무', { kind: 'event', start: '2026-12-04T22:00', repeat: 'daily', repeatUntil: '2026-12-07', repeatWeekdays: undefined }); // 기본값(한 번): 12/4(금)~12/7(월) 매일
  t2('12월 31일까지 월~금 9시 출근', { kind: 'event', start: '2026-12-04T09:00', repeat: 'weekly', repeatWeekdays: WEEKDAYS, repeatUntil: '2026-12-31', title: '출근' });
  t2('12월 7일부터 월~금 9시 출근', { kind: 'event', start: '2026-12-07T09:00', repeat: 'weekly', repeatWeekdays: WEEKDAYS, title: '출근' });
  // 주를 붙이면 그 기간만(지금과 같음)
  t2('이번 주 월~수 출장', { kind: 'event', allDay: true, start: '2026-11-30', end: '2026-12-02', repeat: 'none', title: '출장' });
  // 월~금을 막던 안내 문구는 없앰
  for (const s of ['월~금 9시 출근', '월요일~금요일 출근', '월~금 출근']) assert.ok(!/요일 범위/.test(p2(s).error || ''), s);
  b2('주중 7시 기상', '평일마다'); // "평일"·"주중"만 쓴 경우는 지금처럼 막고 쓰는 법을 알려 줌
}
// 2-1. 주 없이 쓴 요일 범위는 매주 반복인지 한 주만인지 헷갈리므로, 미리보기에 매주 반복으로 만든다는 것과
// 한 주만 하는 법을 알기 쉽게 알려 줌(경고가 아니라 안내. 저장은 그대로 됨). "매주"·"마다"를 직접 쓰거나 주를 붙이면 안내 없음
{
  const notice = (range, topic) => `“${range}”${topic} 매주 반복으로 만들어요. 한 주만이면 “이번 주 ${range} …”, “다음 주 ${range} …”처럼 주를 붙여 주세요.`;
  t2('월~금 9시 출근', { notice: notice('월~금', '은'), warning: undefined });
  t2('월부터 금욜까지 매일 9시 출근', { notice: notice('월~금', '은') });
  t2('월요일부터 금요일까지 9시 출근', { notice: notice('월~금', '은') });
  t2('월~금 영어 공부', { kind: 'todo', notice: notice('월~금', '은') });
  t2('월~수 운동', { notice: notice('월~수', '는') });        // 받침 없는 끝 글자는 "는"
  t2('토~일 등산', { notice: notice('토~일', '은') }, { dayRange: { text: '토~일', mode: 'weekly' } }); // 0.1.9: 매주를 골랐을 때
  for (const s of ['매주 월~금 9시 출근', '월~금마다 9시 출근', '격주 월~수 스터디', '평일마다 9시 출근', '다음 주 월~금 9시 출근', '다음 주 월~금 출장', '이번 주 월~수 출장', '매일 7시 기상'])
    t2(s, { notice: undefined });
}
// ---- 3. 기간 + 시각 하나 = 기간 안에 매일 그 시각(12/4까지는 "매일을 넣어 주세요"로 막았음)
{
  const conf = { kind: 'event', title: '학회', start: '2026-12-24T10:00', end: '2026-12-24T10:00', repeat: 'daily', repeatInterval: 1, repeatUntil: '2026-12-26', repeatWeekdays: undefined };
  t2('12월 24일부터 26일까지 10시 학회', conf);
  t2('12/24~12/26 10시 학회', conf);
  t2('12월 24일~26일 10시 학회', conf);
  t2('12월 24일부터 26일까지 10시~12시 학회', { ...conf, end: '2026-12-24T12:00' }); // 시간 범위여도 같음
  t2('다음 주 월~금 9시 출근', { kind: 'event', title: '출근', start: '2026-12-07T09:00', repeat: 'daily', repeatInterval: 1, repeatUntil: '2026-12-11' });
  t2('다음 주 월부터 금까지 9시 출근', { kind: 'event', title: '출근', start: '2026-12-07T09:00', repeat: 'daily', repeatUntil: '2026-12-11' });
  t2('내일부터 3일간 9시 교육', { kind: 'event', title: '교육', start: '2026-12-05T09:00', repeat: 'daily', repeatUntil: '2026-12-07' }); // N일간도 같음
  t2('오늘부터 12월 31일까지 7시 기상', { kind: 'event', title: '기상', start: '2026-12-04T07:00', repeat: 'daily', repeatUntil: '2026-12-31' });
  t2('이번 주 내내 9시 출근', { kind: 'event', title: '출근', start: '2026-12-04T09:00', repeat: 'daily', repeatUntil: '2026-12-05' });
  t2('내일 하루 동안 9시 교육', { kind: 'event', title: '교육', start: '2026-12-05T09:00', repeat: 'none', repeatUntil: null }); // 하루뿐이면 일정 하나
  t2('다음 주 월~금 출장', { kind: 'event', allDay: true, start: '2026-12-07', end: '2026-12-11', repeat: 'none' }); // 시각이 없으면 지금처럼 기간 종일 일정
  t2('12월 24일부터 26일까지 매일 10시 학회', conf); // "매일"을 넣어도 같음(지금과 같음)
  // 양 끝에 시각을 따로 쓴 경우는 지금처럼 막음
  b2('24일 10시부터 26일 18시까지 학회', '시간 범위');
  b2('12월 24일 10시부터 12월 26일 18시까지 학회', '시간 범위');
  // 주말·월초·월중·월말은 어느 날인지 알 수 없어 지금처럼 막음. 할 일에는 시각을 넣지 않음(지금과 같음)
  b2('이번 주말 3시 등산', '요일');
  b2('다음달 초 3시 정산', '날짜');
  b2('할 일: 12월 24일부터 26일까지 10시 학회', '일정으로');
  for (const s of ['12월 24일부터 26일까지 10시 학회', '내일부터 3일간 9시 교육', '다음 주 월~금 9시 출근'])
    assert.ok(!/“매일”을 넣어/.test(p2(s).error || ''), s);
}
// ---- 4. 빠른 추가 안내: 예시를 하나씩 따옴표로 묶고, 따옴표 안의 예시는 그대로 입력해도 막히거나 경고가 나오지 않음
// (0.1.8 사용자 결정) 긴 회색 안내는 늘 보이지 않게 "설명서"로 접어 두고, 항목별로 짧게 정렬함. 틀린 입력은 미리보기에서 알림
{
  const html = require('fs').readFileSync(require('path').join(__dirname, '../renderer/index.html'), 'utf8');
  const dialog = html.slice(html.indexOf('<dialog id="quickDialog"'), html.indexOf('</dialog>', html.indexOf('<dialog id="quickDialog"')));
  assert.ok(!/<p class="note">/.test(dialog), '빠른 추가 창에 늘 보이는 긴 안내가 남아 있음');
  const guideTag = (dialog.match(/<details id="quickGuide"[^>]*>/) || [])[0];
  assert.ok(guideTag, '빠른 추가 설명서(접힌 칸)가 없음');
  assert.ok(!/\sopen\b/.test(guideTag), '설명서는 처음에 접혀 있어야 함');
  const guide = dialog.slice(dialog.indexOf(guideTag), dialog.indexOf('</details>', dialog.indexOf(guideTag)));
  assert.match(guide, /<summary[^>]*>설명서<\/summary>/, '접힌 칸 제목은 "설명서"');
  // 항목 이름과 예시를 줄마다 나란히 둠(dt/dd). 한 줄에 예시는 다섯 개까지
  const rows = [...guide.matchAll(/<dt>([^<]+)<\/dt>\s*<dd>([\s\S]*?)<\/dd>/g)].map((x) => [x[1], x[2]]);
  assert.deepStrictEqual(rows.map((r) => r[0]), ['날짜', '시간', '길이', '반복', '요일 범위', '기간', '그 밖'], '설명서 항목');
  for (const [name, body] of rows) assert.ok((body.match(/“/g) || []).length <= 5, `설명서 “${name}” 줄이 길어요: ${body}`);
  // 예시가 전부가 아니라는 것을 알 수 있게 줄마다 끝에 "등"을 붙임
  for (const [name, body] of rows) assert.ok(/\s등$/.test(body.trim()), `설명서 “${name}” 줄 끝에 “등”이 없음: ${body}`);
  const text = guide.replace(/<[^>]+>/g, ' ');
  const examples = [...text.matchAll(/“([^”]+)”/g)].map((x) => x[1]);
  for (const e of ['매일 7시 기상', '매주 월요일', '매주 월수금', '평일마다', '월~금 9시 출근', '오늘부터 1월 1일까지', '다음 주 월~금 출장'])
    assert.ok(examples.includes(e), `설명서에 “${e}” 예시가 없음: ${text}`);
  // 주 없는 월~금은 매주, 주를 붙인 월~금은 그 주만이라는 것을 예시 바로 옆에 적음
  assert.ok(/“월~금 9시 출근”\s*\(매주\)/.test(text) && /“다음 주 월~금 출장”\s*\(그 주만\)/.test(text), '월~금 예시에 매주/그 주만 설명이 없음: ' + text);
  // 0.1.9: 토·일이 든 범위는 다가오는 한 번이라는 것도 예시 옆에 적음
  assert.ok(/“토~일 캠핑”\s*\(한 번\)/.test(text), '토~일 예시에 한 번 설명이 없음: ' + text);
  // 따옴표 밖에 남은 예시가 없음: 항목 이름과 설명만 남음
  const outside = text.replace(/“[^”]+”/g, '').replace(/\([^)]*\)/g, '');
  assert.ok(!/[0-9]|매일|매주|매달|오늘|내일|마다|부터|까지/.test(outside), '따옴표로 묶지 않은 예시: ' + outside);
  // 입력창의 흐린 예시도 그대로 입력하면 읽힘
  const placeholder = (dialog.match(/id="quickInput"[^>]*placeholder="([^"]+)"/) || [])[1] || '';
  const hints = placeholder.replace(/^예\)\s*/, '').split(/,\s*/);
  assert.ok(hints.length === 2, '입력창 흐린 예시는 두 개: ' + placeholder);
  for (const e of [...examples, ...hints]) {
    const r = p2(e);
    assert.ok(!r.invalid && !r.warning, `안내 예시 “${e}”: ${r.error || r.warning}`);
  }
  n++; console.log(`PASS 빠른 추가 설명서(접힘) ${rows.length}줄, 예시 ${examples.length}개와 입력창 예시 ${hints.length}개를 모두 읽음`);
}
// "월수금"처럼 요일만 붙여 쓴 말은 경고에 쓰는 법을 함께 보여 줌(받침에 따라 은/는)
w2('월수금 헬스', '“월수금”은 날짜로 읽지 못했어요. 매주 반복이면 “매주 월수금 …”처럼 써 주세요.', { kind: 'todo', title: '월수금 헬스', repeat: 'none' });
w2('화목 7시 요가', ['“화목”은 날짜로', '“매주 화목 …”'], { kind: 'event', repeat: 'none' });
w2('월수 수영', ['“월수”는 날짜로', '“매주 월수 …”']);
w2('연초 계획', '날짜로 읽지 못한 말: “연초”. 날짜를 확인해 주세요.'); // 요일이 아닌 말은 지금 문구 그대로
// ---- 5. 반복 종료일까지 회차가 하나뿐이면 미리보기에서 경고(1번 같은 오독을 잡는 안전망). 막지는 않음
{
  const ONCE = '반복이 한 번뿐이에요. 날짜를 확인해 주세요';
  w2('오늘부터 오늘까지 매일 운동', ONCE, { kind: 'todo', repeat: 'daily', date: '2026-12-04', repeatUntil: '2026-12-04' });
  w2('12월 31일까지 매달 15일 정산', ONCE, { repeat: 'monthly', date: '2026-12-15', repeatUntil: '2026-12-31' });
  w2('12월 10일까지 매주 화요일 9시 회의', ONCE, { kind: 'event', repeat: 'weekly', start: '2026-12-08T09:00', repeatUntil: '2026-12-10' });
  w2('연초 12월 10일까지 매주 화요일 계획', ['“연초”', ONCE]); // 다른 경고와 함께 보여 줌
  // 두 번 이상이면 경고 없음
  t2('12월 8일까지 월~금 9시 출근', { repeat: 'weekly', repeatUntil: '2026-12-08', warning: undefined }); // 12/4(금)·12/7(월)·12/8(화) 세 번
  t2('내일부터 2일간 9시 교육', { repeat: 'daily', repeatUntil: '2026-12-06', warning: undefined });
  t2('12월 24일부터 26일까지 10시 학회', { repeat: 'daily', warning: undefined });
  t2('12월 22일까지 매주 화요일 9시 회의', { repeat: 'weekly', warning: undefined });
  t2('매일 7시 기상', { repeat: 'daily', repeatUntil: null, warning: undefined }); // 끝이 없는 반복
}
// ==== 0.1.9 빠른 추가 (기준 시각 2026-12-05 토 21:00)
const NOW3 = new Date(2026, 11, 5, 21, 0);
const p3 = (input, opts = {}, now = NOW3) => parse(input, now, cats, opts);
const t3 = (input, exp, opts, now) => {
  const r = p3(input, opts, now);
  assert.ok(!r.invalid, `"${input}" 막지 않아야 함: ${r.error}`);
  for (const [k, v] of Object.entries(exp)) assert.deepStrictEqual(r[k], v, `"${input}" → ${k}: ${JSON.stringify(r[k])} (기대 ${JSON.stringify(v)})`);
  n++; console.log('PASS ' + input + (opts ? ' ' + JSON.stringify(opts) : ''));
};
// ---- 1-0. 주를 붙인 요일 범위의 끝 요일은 시작 요일 다음으로 셈(0.1.8: 일요일 시작 주에서 "이번 주 토~일"이
//      "끝 날짜가 시작 날짜보다 빨라요"로 막혔음. 0.1.8 안내가 권한 바로 그 입력)
{
  const camp = { kind: 'event', allDay: true, start: '2026-12-05', end: '2026-12-06', repeat: 'none', title: '캠핑' };
  for (const weekStart of [0, 1]) {
    t3('이번 주 토~일 캠핑', camp, { weekStart });
    t3('이번 주 토요일부터 일요일까지 캠핑', camp, { weekStart });
    t3('다음 주 토~일 캠핑', { ...camp, start: '2026-12-12', end: '2026-12-13' }, { weekStart });
    t3('이번 주 토~일 10시 등산', { kind: 'event', title: '등산', start: '2026-12-05T10:00', repeat: 'daily', repeatUntil: '2026-12-06' }, { weekStart });
    t3('다음 주 금~월 출장', { kind: 'event', allDay: true, start: '2026-12-11', end: '2026-12-14', repeat: 'none', title: '출장' }, { weekStart });
  }
  // 주를 넘지 않는 범위는 지금과 같음
  t3('다음 주 월~금 출장', { kind: 'event', allDay: true, start: '2026-12-07', end: '2026-12-11', repeat: 'none' });
  t3('다음 주 월~금 출장', { kind: 'event', allDay: true, start: '2026-12-07', end: '2026-12-11', repeat: 'none' }, { weekStart: 1 });
}
// ---- 1-1. 주 없이 쓴 요일 범위에 토·일이 들어가면 다가오는 한 번("주말"과 같은 규칙). 시작 요일이 오늘이면 오늘부터,
//      아니면 그 뒤 첫 날부터. 평일끼리 범위는 지금처럼 매주 반복(0.1.8에서는 토~일도 매주 반복이었음)
{
  const ONCE = (range, topic) => `“${range}”${topic} 다가오는 한 번으로 만들어요. 매주 반복이면 “매주 ${range} …”처럼 써 주세요.`;
  const WEEKLY = (range, topic) => `“${range}”${topic} 매주 반복으로 만들어요. 한 주만이면 “이번 주 ${range} …”, “다음 주 ${range} …”처럼 주를 붙여 주세요.`;
  const camp = { kind: 'event', allDay: true, start: '2026-12-05', end: '2026-12-06', repeat: 'none', repeatWeekdays: undefined, title: '캠핑' };
  t3('토요일부터 일요일까지 캠핑', { ...camp, notice: ONCE('토~일', '은'), dayRange: { text: '토~일', mode: 'once' } });
  t3('토~일 캠핑', camp);
  t3('토~일에 캠핑', camp);
  t3('주말 캠핑', { kind: 'event', allDay: true, start: '2026-12-05', end: '2026-12-06', repeat: 'none', title: '캠핑' }); // 같은 날짜
  t3('금~일 여행', { kind: 'event', allDay: true, start: '2026-12-11', end: '2026-12-13', repeat: 'none', title: '여행', notice: ONCE('금~일', '은') });
  t3('금요일부터 일요일까지 여행', { start: '2026-12-11', end: '2026-12-13', repeat: 'none' });
  t3('일~화 출장', { start: '2026-12-06', end: '2026-12-08', repeat: 'none', title: '출장' });
  t3('금~월 야간 근무', { start: '2026-12-11', end: '2026-12-14', repeat: 'none' }); // 주를 넘는 범위도 한 번
  t3('토~일 등산', { kind: 'event', allDay: true, start: '2026-12-05', end: '2026-12-06', repeat: 'none' }); // 시각이 없으면 기간 종일 일정
  // 시각이 있으면 "이번 주 토~일 10시 등산"처럼 기간 안에 매일 그 시각(0.1.8 기간 + 시각 규칙)
  t3('토~일 10시 등산', { kind: 'event', title: '등산', start: '2026-12-05T10:00', repeat: 'daily', repeatUntil: '2026-12-06', notice: ONCE('토~일', '은') });
  // 일요일(12/6)에 쓰면: 시작 요일이 오늘이 아니므로 다음 토요일부터, 시작 요일이 오늘이면 오늘부터
  const SUNDAY = new Date(2026, 11, 6, 9, 0);
  t3('토~일 캠핑', { start: '2026-12-12', end: '2026-12-13', repeat: 'none' }, {}, SUNDAY);
  t3('일~월 캠핑', { start: '2026-12-06', end: '2026-12-07', repeat: 'none' }, {}, SUNDAY);
  // "매주"·"마다"·"격주"를 직접 쓰면 지금처럼 매주 반복(선택 버튼 없음)
  t3('매주 토~일 등산', { kind: 'todo', repeat: 'weekly', repeatWeekdays: [0, 6], date: '2026-12-05', notice: undefined, dayRange: undefined });
  t3('토~일마다 등산', { repeat: 'weekly', repeatWeekdays: [0, 6], notice: undefined, dayRange: undefined });
  t3('격주 금~일 캠핑', { repeat: 'weekly', repeatInterval: 2, repeatWeekdays: [0, 5, 6], dayRange: undefined });
  // 평일끼리 범위는 지금처럼 매주 반복과 안내
  t3('월~금 9시 출근', { kind: 'event', start: '2026-12-07T09:00', repeat: 'weekly', repeatWeekdays: [1, 2, 3, 4, 5], notice: WEEKLY('월~금', '은'), dayRange: { text: '월~금', mode: 'weekly' } });
  t3('월~수 운동', { kind: 'todo', repeat: 'weekly', repeatWeekdays: [1, 2, 3], notice: WEEKLY('월~수', '는') });
  // 다른 날짜가 같이 있으면 반복 기간이므로 선택 없이 지금처럼 매주(평일 범위와 같은 규칙)
  t3('12월 31일까지 토~일 등산', { repeat: 'weekly', repeatWeekdays: [0, 6], repeatUntil: '2026-12-31', dayRange: undefined });
  t3('12월 31일까지 월~금 9시 출근', { repeat: 'weekly', repeatUntil: '2026-12-31', dayRange: undefined });
  // 선택(미리보기의 "매주 / 이번 한 번" 버튼): 범위 글자가 같을 때만 따름
  const weekly = { dayRange: { text: '토~일', mode: 'weekly' } };
  t3('토~일 등산', { kind: 'todo', title: '등산', date: '2026-12-05', repeat: 'weekly', repeatWeekdays: [0, 6], notice: WEEKLY('토~일', '은'), dayRange: { text: '토~일', mode: 'weekly' } }, weekly);
  t3('토요일부터 일요일까지 캠핑', { repeat: 'weekly', repeatWeekdays: [0, 6] }, weekly); // 같은 범위를 다르게 써도 같음
  t3('금~일 여행', { repeat: 'none', start: '2026-12-11' }, weekly); // 다른 범위면 기본값
  t3('월~금 9시 출근', { kind: 'event', title: '출근', start: '2026-12-07T09:00', repeat: 'daily', repeatUntil: '2026-12-11', repeatWeekdays: undefined,
    notice: ONCE('월~금', '은'), dayRange: { text: '월~금', mode: 'once' } }, { dayRange: { text: '월~금', mode: 'once' } });
  t3('월~금 출장', { kind: 'event', allDay: true, start: '2026-12-07', end: '2026-12-11', repeat: 'none' }, { dayRange: { text: '월~금', mode: 'once' } });
  t3('토~일 등산', { repeat: 'none' }, { dayRange: { text: '토~일', mode: '아무거나' } }); // 모르는 값은 무시
  // 선택 버튼은 주 없이 쓴 범위에만
  for (const s of ['이번 주 토~일 캠핑', '주말 캠핑', '3시 회의', '평일마다 9시 출근', '매일 7시 기상']) t3(s, { dayRange: undefined });
}
// ---- 2. 이미 지난 시각: 날짜 없이 쓴 시각이 지났으면 내일로 잡고 안내, "오늘"을 직접 쓰면 그대로 두고 경고.
//      반복의 첫 회차와 기간 안의 시각에는 적용하지 않음. 자정 넘어 "밤 1시" 규칙은 그대로(위 tn 검사)
{
  const PAST_NOTICE = '이미 지난 시각이라 내일로 잡았어요.';
  const PAST_WARNING = '이미 지난 시각이에요.';
  t3('3시 회의', { kind: 'event', title: '회의', date: '2026-12-06', start: '2026-12-06T15:00', end: '2026-12-06T15:00', notice: PAST_NOTICE, warning: undefined });
  t3('새벽 1시 야간 배송', { kind: 'event', title: '야간 배송', start: '2026-12-06T01:00', notice: PAST_NOTICE });
  t3('오늘 3시 회의', { kind: 'event', title: '회의', start: '2026-12-05T15:00', notice: undefined, warning: PAST_WARNING });
  t3('3시 회의', { start: '2026-12-05T15:00', notice: undefined, warning: undefined }, {}, new Date(2026, 11, 5, 10, 0)); // 오전 10시에는 오늘
  t3('3시부터 5시까지 회의', { start: '2026-12-06T15:00', end: '2026-12-06T17:00', notice: PAST_NOTICE });
  t3('9시 작업 2시간', { start: '2026-12-06T09:00', end: '2026-12-06T11:00', notice: PAST_NOTICE });
  // 아직 지나지 않은 시각·지금 이 분은 오늘 그대로
  t3('밤 11시 산책', { start: '2026-12-05T23:00', notice: undefined });
  t3('밤 12시 야식', { start: '2026-12-06T00:00', notice: undefined });
  t3('21:00 회의', { start: '2026-12-05T21:00', notice: undefined }, {}, new Date(2026, 11, 5, 21, 0, 40));
  t3('20:59 회의', { start: '2026-12-06T20:59', notice: PAST_NOTICE }, {}, new Date(2026, 11, 5, 21, 0, 40));
  t3('오늘 밤 11시 산책', { start: '2026-12-05T23:00', warning: undefined });
  // 다른 날짜를 쓰면 그대로(안내·경고 없음)
  t3('내일 3시 회의', { start: '2026-12-06T15:00', notice: undefined, warning: undefined });
  t3('12월 5일 3시 회의', { start: '2026-12-05T15:00', notice: undefined });
  t3('30분 뒤 회의', { start: '2026-12-05T21:30', notice: undefined });
  // 반복의 첫 회차와 기간 안의 시각에는 적용하지 않음
  t3('매일 7시 기상', { start: '2026-12-05T07:00', repeat: 'daily', notice: undefined, warning: undefined });
  t3('매주 토요일 3시 청소', { start: '2026-12-05T15:00', repeat: 'weekly', notice: undefined });
  t3('오늘부터 12월 31일까지 7시 기상', { start: '2026-12-05T07:00', repeat: 'daily', notice: undefined, warning: undefined });
  t3('토~일 10시 등산', { start: '2026-12-05T10:00', repeat: 'daily', warning: undefined });
  // 시각이 없거나 할 일이면 해당 없음
  t3('회의 준비', { kind: 'todo', notice: undefined, warning: undefined });
  t3('오늘 장보기', { kind: 'todo', date: '2026-12-05', warning: undefined });
  // 다른 경고와 함께 보여 줌
  const both = p3('오늘 3시 연초 계획');
  assert.ok((both.warning || '').includes('“연초”') && both.warning.includes(PAST_WARNING), both.warning); n++;
  // 자정 넘어 "밤 1시" 규칙: 아직 지나지 않은 이 밤은 안내 없이 그대로
  t3('밤 1시 영화', { start: '2026-12-06T01:00', notice: undefined }, {}, new Date(2026, 11, 6, 0, 30));
  t3('오늘 밤 1시 영화', { start: '2026-12-06T01:00', warning: undefined }, {}, new Date(2026, 11, 6, 0, 30));
}
// ---- 3. 한 글자 요일(2026-12-12 결정): 맨 앞에 쓴 "금"·"수"는 시각이 함께 있을 때 그 요일로 읽고 미리보기에서 알림.
//      시각이 없으면 "금 시세 확인"·"일 늦잠"처럼 제목일 수 있어 지금처럼 날짜 없는 할 일. 기준 12/8(화) 10:00
{
  const TUE = new Date(2026, 11, 8, 10, 0);
  const READ = (one) => `“${one}”${'금일월목'.includes(one) ? '은' : '는'} ${one}요일로 읽었어요.`;
  for (const weekStart of [0, 1]) {
    const o = { weekStart };
    t3('금 15:00-17:00 리뷰', { kind: 'event', title: '리뷰', date: '2026-12-11', start: '2026-12-11T15:00', end: '2026-12-11T17:00', notice: READ('금') }, o, TUE);
    t3('수 10시 회의', { kind: 'event', title: '회의', start: '2026-12-09T10:00', notice: READ('수') }, o, TUE);
    t3('일 9시 교회', { kind: 'event', title: '교회', start: '2026-12-13T09:00', notice: READ('일') }, o, TUE);
    t3('토 10시~12시 테니스', { kind: 'event', title: '테니스', start: '2026-12-12T10:00', end: '2026-12-12T12:00' }, o, TUE);
    t3('월 오후 2시 면접 1시간', { kind: 'event', title: '면접', start: '2026-12-14T14:00', end: '2026-12-14T15:00' }, o, TUE);
    t3('목 3시 시세 확인', { kind: 'event', title: '시세 확인', start: '2026-12-10T15:00' }, o, TUE);
    // 오늘 요일이면 "화요일"과 같이 오늘
    t3('화 11시 회의', { kind: 'event', title: '회의', start: '2026-12-08T11:00', notice: READ('화') }, o, TUE);
    // "일정:" 말머리 뒤 첫 낱말도 같음
    t3('일정: 금 3시 리뷰', { kind: 'event', title: '리뷰', start: '2026-12-11T15:00' }, o, TUE);
    // 시각이 없으면 지금처럼 제목(날짜 없는 할 일, 안내 없음)
    for (const s of ['토 브런치', '일 늦잠', '월 회의', '금 시세 확인']) t3(s, { kind: 'todo', title: s, date: null, notice: undefined }, o, TUE);
    // 맨 앞이 아니면 요일로 읽지 않음(시각만 읽고 오늘)
    t3('회의 금 15:00', { kind: 'event', title: '회의 금', start: '2026-12-08T15:00', notice: undefined }, o, TUE);
    t3('3시 금 리뷰', { kind: 'event', title: '금 리뷰', start: '2026-12-08T15:00', notice: undefined }, o, TUE);
    // 붙여 쓴 요일(월수금)·요일 범위는 지금 규칙 그대로
    t3('금요일 15:00 리뷰', { start: '2026-12-11T15:00', notice: undefined }, o, TUE);
  }
  w2('월수금 9시 헬스', '“월수금”은 날짜로', { repeat: 'none' });
  // (2026-12-24 재검토) 다른 날짜가 함께 있으면 그 날짜가 우선이고, 맨 앞 한 글자는 쓴 그대로 제목에 남김(읽었다는 안내 없음)
  const asWritten = { kind: 'event', notice: undefined, warning: undefined };
  t3('금 12/25 3시 파티', { ...asWritten, title: '금 파티', start: '2026-12-25T15:00' }, {}, TUE);
  t3('금 내일 3시 회의', { ...asWritten, title: '금 회의', start: '2026-12-09T15:00' }, {}, TUE);
  t3('월 1일 9시 회의', { ...asWritten, title: '월 회의', start: '2027-01-01T09:00' }, {}, TUE);
  t3('금 30분 뒤 전화', { ...asWritten, title: '금 전화', start: '2026-12-08T10:30' }, {}, TUE);
  t3('금 내일까지 3시 보고', { ...asWritten, title: '금 보고', start: '2026-12-09T15:00' }, {}, TUE);
  t3('금 매달 5일 3시 정산', { ...asWritten, title: '금 정산', start: '2027-01-05T15:00', repeat: 'monthly' }, {}, TUE);
  // 반복 낱말은 날짜가 아니므로 그 요일부터
  t3('금 매주 3시 회의', { title: '회의', start: '2026-12-11T15:00', repeat: 'weekly', notice: READ('금') }, {}, TUE);
  // 띄어 쓴 요일 여러 개는 첫 요일만 읽지 않고, 제목에 그대로 두고 쓰는 법을 알려 줌
  for (const [s, days, joined] of [['월 수 금 11시 헬스', '월 수 금', '월수금'], ['토 일 11시 등산', '토 일', '토일']]) {
    const r = p3(s, {}, TUE);
    assert.deepStrictEqual([r.title, r.start, r.notice], [`${days} ${s.split(' ').pop()}`, '2026-12-08T11:00', undefined], s + JSON.stringify(r));
    assert.ok((r.warning || '').includes(`“${days}”은 날짜로 읽지 못했어요`) && r.warning.includes(`“매주 ${joined} …”`), s + ' 경고: ' + r.warning); n++;
  }
  // 주·매주를 붙인 한 글자 요일도 시각이 있으면 그 요일(전에는 "다음 주 금 3시"가 다음 주 화요일로 조용히 저장됨)
  for (const weekStart of [0, 1]) {
    const o = { weekStart };
    t3('다음 주 금 3시 회의', { kind: 'event', title: '회의', start: '2026-12-18T15:00', notice: READ('금'), warning: undefined }, o, TUE);
    t3('이번 주 금 3시 회의', { kind: 'event', title: '회의', start: '2026-12-11T15:00', notice: READ('금'), warning: undefined }, o, TUE);
    t3('이번 주 일 9시 교회', { title: '교회', start: '2026-12-13T09:00', notice: READ('일') }, o, TUE);
    t3('회의 다음주 금 15:00', { title: '회의', start: '2026-12-18T15:00' }, o, TUE);
    t3('매주 금 3시 회의', { kind: 'event', title: '회의', start: '2026-12-11T15:00', repeat: 'weekly', repeatInterval: 1, notice: READ('금') }, o, TUE);
    t3('격주 금 3시 회의', { title: '회의', start: '2026-12-11T15:00', repeat: 'weekly', repeatInterval: 2 }, o, TUE);
    t3('매주 월 수 금 9시 헬스', { title: '헬스', start: '2026-12-09T09:00', repeat: 'weekly', repeatWeekdays: [1, 3, 5], warning: undefined }, o, TUE);
  }
  // 다른 날짜가 우선이면 요일로 읽었다고 알리지 않음(읽지 못한 말 경고만)
  t3('다음 주 화 12월 25일 3시 파티', { start: '2026-12-25T15:00', notice: undefined }, {}, TUE);
  // 시각이 없으면 지금처럼 제목
  t3('다음 주 금 시세 확인', { kind: 'todo', title: '금 시세 확인', date: '2026-12-15', notice: undefined }, {}, TUE);
  t3('매주 일 정리', { kind: 'todo', title: '일 정리', repeat: 'weekly', notice: undefined }, {}, TUE);
  // 날짜 옆에 덧붙인 요일(2026-12-24 재검토): 숫자로 쓴 날짜가 우선. 전에는 "12/25 금요일 3시"가 경고 없이 12/11로 저장됨
  const xmas = { title: '파티', start: '2026-12-25T15:00', warning: undefined };
  for (const s of ['12/25 금요일 3시 파티', '금요일 12/25 3시 파티', '금요일 (12/25) 3시 파티', '12/25 (금요일) 3시 파티', '25일 금요일 3시 파티', '금요일 25일 3시 파티',
    '12월 25일 금요일 3시 파티', '금요일 12월 25일 3시 파티', '2026-12-25 금요일 3시 파티', '파티 12/25 금요일 3시']) t3(s, xmas, {}, TUE);
  t3('금요일 12/25까지 보고서', { kind: 'todo', title: '보고서', date: '2026-12-25', warning: undefined }, {}, TUE);
  t3('12/25 금요일까지 보고서', { kind: 'todo', title: '보고서', date: '2026-12-25', warning: undefined }, {}, TUE);
  t3('12/25 금요일부터 12/27 일요일까지 여행', { kind: 'event', title: '여행', start: '2026-12-25', end: '2026-12-27', warning: undefined }, {}, TUE);
  // 요일이 날짜와 다르면 날짜로 잡고 경고
  for (const [s, start, day] of [['12/24 금요일 3시 파티', '2026-12-24T15:00', '12월 24일은 목요일'], ['월요일 1일 3시 파티', '2027-01-01T15:00', '1월 1일은 금요일']]) {
    const r = p3(s, {}, TUE);
    assert.deepStrictEqual([r.title, r.start], ['파티', start], s + JSON.stringify(r));
    assert.ok((r.warning || '').includes(day), s + ' 경고: ' + r.warning); n++;
  }
  // 날짜가 아닌 숫자와 주를 붙인 요일은 그대로
  t3('금요일 2일차 회의', { title: '2일차 회의', date: '2026-12-11' }, {}, TUE);
  t3('금요일 1일 1식', { title: '1일 1식', date: '2026-12-11' }, {}, TUE);
  t3('금요일 1.5 버전 배포', { title: '1.5 버전 배포', date: '2026-12-11' }, {}, TUE);
  t3('12.25 금요일 3시 파티', xmas, {}, TUE);
  t3('다음 주 금요일 3시 회의', { title: '회의', start: '2026-12-18T15:00', warning: undefined }, {}, TUE);
}
console.log(`\n${n} passed`);
