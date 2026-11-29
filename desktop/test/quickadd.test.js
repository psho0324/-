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
t('9시 작업 3.5시간', { kind: 'event', title: '작업', end: '2026-11-04T12:30', timeType: 'range' });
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
t('9시 수업 시작', { title:'수업 시작', start:'2026-11-04T09:00', end:'2026-11-04T09:00', timeType:'point' });
t('9시 수업 2시간', { title:'수업', start:'2026-11-04T09:00', end:'2026-11-04T11:00', timeType:'range' });
t('9시 수업 2시간짜리', { title:'수업', end:'2026-11-04T11:00', timeType:'range' });
t('9시 수업 2시간 짜리', { title:'수업', end:'2026-11-04T11:00', timeType:'range' });
t('9시 수업 1시간 30분', { title:'수업', end:'2026-11-04T10:30' });
t('9시 수업 1시간30분짜리', { title:'수업', end:'2026-11-04T10:30' });
t('9시 수업 1시간 반', { title:'수업', end:'2026-11-04T10:30' });
t('9시 수업 .5시간', { title:'수업', end:'2026-11-04T09:30' });
t('9시 수업 1.5시간', { title:'수업', end:'2026-11-04T10:30' });
t('9시 수업 90분', { title:'수업', end:'2026-11-04T10:30' });
t('9시 수업 30분 동안', { title:'수업', end:'2026-11-04T09:30' });
t('9시 수업 1분', { title:'수업', end:'2026-11-04T09:01' }); // 표시 높이가 실제 길이에 강제되지 않음

t('9시부터 10시까지 수업', { title:'수업', end:'2026-11-04T10:00', timeType:'range' });
t('09:00~10:00 수업 1시간', { title:'수업', end:'2026-11-04T10:00' });
t('9시 - 10시 수업', { title:'수업', end:'2026-11-04T10:00' });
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
const tw = (input, weekStart, date) => {
  const r = parse(input, NOW, cats, { weekStart });
  assert.strictEqual(r.date, date, `"${input}" (주 시작 ${weekStart ? '월' : '일'}) → ${r.date} (기대 ${date})`);
  n++; console.log(`PASS ${input} / 주 시작 ${weekStart ? '월' : '일'}`);
};
tw('이번주 일요일 등산', 1, '2026-11-08'); // 월요일 시작: 다가오는 일요일
tw('이번주 일요일 등산', 0, '2026-11-01'); // 일요일 시작: 이번 주 첫날
tw('다음주 일요일 등산', 1, '2026-11-15');
tw('다음주 일요일 등산', 0, '2026-11-08');
tw('이번주 월요일 회의', 1, '2026-11-02');
tw('다음주 월요일 회의', 1, '2026-11-09');
tw('다다음주 토요일 여행', 1, '2026-11-21');
assert.strictEqual(parse('이번주 일요일 등산', NOW, cats).date, '2026-11-01', '설정을 주지 않으면 기존처럼 일요일 시작'); n++;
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
console.log(`\n${n} passed`);
