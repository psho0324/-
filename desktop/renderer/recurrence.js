// 반복 일정 전개 로직 — Electron main(Node)과 렌더러(브라우저) 양쪽에서 같이 씁니다.
//
// 일정(event) 데이터 형태
// {
//   id, title, memo, color,
//   allDay: boolean,
//   timeType: 'point' | 'range' | 'allDay', // point는 start=end, 기존 데이터는 생략 가능
//   start: "2026-10-25T14:00"  (종일이면 "2026-10-25"),
//   end:   "2026-10-25T15:00"  (종일이면 "2026-10-25", 마지막 날 포함),
//   repeat: "none" | "daily" | "weekly" | "monthly" | "yearly",
//   repeatInterval: 1,                 // N일/주/개월/년마다
//   repeatUntil: "2026-12-31" | null,  // 이 날짜까지(포함)
//   repeatWeekdays: [1, 3, 5],         // (0.1.7) weekly일 때 반복할 요일들. 없으면 시작 요일만
//   repeatLastDay: true,               // (0.1.7) monthly일 때 매달 마지막 날
//   repeatNth: 1 | 2 | 3 | 4 | -1,     // monthly일 때 그 달의 N번째(-1은 마지막) 시작 요일. 예: 매달 첫째 주 월요일
//   repeatLunar: true,                 // yearly일 때 시작 날짜의 음력 월·일로 매년(음력 표 lunar.js, 2050년까지)
//   exceptions: ["2026-11-01"],        // 건너뛸 회차(회차 시작 날짜)
//   reminder: null | 0 | 5 | 10 ...    // 시작 N분 전 알림
// }
(function (root, factory) {
  // 음력 반복은 음력 표(lunar.js)로 셉니다. 화면에서는 lunar.js가 먼저 로드돼요.
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./lunar.js'));
  else root.Recurrence = factory(root.Lunar);
})(typeof self !== 'undefined' ? self : this, function (Lunar) {
  const pad = (n) => String(n).padStart(2, '0');

  function parseLocal(str) {
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(str);
    if (!m) throw new Error('잘못된 날짜 형식: ' + str);
    return new Date(+m[1], +m[2] - 1, +m[3], m[4] ? +m[4] : 0, m[5] ? +m[5] : 0);
  }
  const fmtDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const fmtDateTime = (d) => `${fmtDate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

  // base 시작 시각 기준 k번째 회차의 시작 시각
  function nthStart(ev, base, k) {
    const step = (ev.repeatInterval > 0 ? ev.repeatInterval : 1) * k;
    const y = base.getFullYear(), mo = base.getMonth(), d = base.getDate();
    const h = base.getHours(), mi = base.getMinutes();
    switch (ev.repeat) {
      case 'daily':
        return new Date(y, mo, d + step, h, mi);
      case 'weekly':
        return new Date(y, mo, d + 7 * step, h, mi);
      case 'monthly': {
        const total = mo + step;
        const ty = y + Math.floor(total / 12);
        const tm = ((total % 12) + 12) % 12;
        const last = new Date(ty, tm + 1, 0).getDate();
        // 매달 말일(repeatLastDay: true): 시작일과 상관없이 그 달 마지막 날
        if (ev.repeatLastDay === true) return new Date(ty, tm, last, h, mi);
        // N번째 요일(repeatNth): 그 달의 N번째(-1은 마지막) 시작 요일
        const nth = repeatNth(ev);
        if (nth) return new Date(ty, tm, nthWeekdayOf(ty, tm, base.getDay(), nth), h, mi);
        return new Date(ty, tm, Math.min(d, last), h, mi); // 31일 → 말일로 보정
      }
      case 'yearly': {
        if (repeatLunar(ev)) return lunarYearStart(base, step, h, mi);
        const ty = y + step;
        const last = new Date(ty, mo + 1, 0).getDate();
        return new Date(ty, mo, Math.min(d, last), h, mi); // 2/29 → 2/28 보정
      }
      default:
        return new Date(base);
    }
  }

  // 여러 요일 반복: repeat는 'weekly' 그대로, repeatWeekdays(0=일~6=토)에 요일을 적습니다.
  // 반복 종류 값을 늘리지 않으므로 0.1.6과 서버 검사는 그대로 통과하고, 0.1.6에서는 시작 요일에만 보입니다.
  // 읽을 수 없는 목록이면 null(예전처럼 시작 요일에만 반복).
  function repeatWeekdays(ev) {
    if (!ev || ev.repeat !== 'weekly' || !Array.isArray(ev.repeatWeekdays)) return null;
    const list = [...new Set(ev.repeatWeekdays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b);
    return list.length ? list : null;
  }

  // N번째 요일 반복: repeat는 'monthly' 그대로, repeatNth에 1~4 또는 -1(마지막)을 적습니다. 요일은 시작 날짜의 요일입니다.
  // 다섯째 주는 없는 달이 있어 받지 않습니다. 말일 표시(repeatLastDay)가 같이 있으면 말일이 먼저입니다.
  // 읽을 수 없는 값이면 null(예전처럼 시작 날짜의 날로 매달 반복). 0.1.8 이하에서도 그렇게 보입니다.
  function repeatNth(ev) {
    if (!ev || ev.repeat !== 'monthly' || ev.repeatLastDay === true) return null;
    return [1, 2, 3, 4, -1].includes(ev.repeatNth) ? ev.repeatNth : null;
  }
  // y년 m(0~11)월의 nth번째(-1은 마지막) dow요일의 날짜(1~31)
  function nthWeekdayOf(y, m, dow, nth) {
    if (nth < 0) {
      const last = new Date(y, m + 1, 0);
      return last.getDate() - ((last.getDay() - dow + 7) % 7);
    }
    return 1 + ((dow - new Date(y, m, 1).getDay() + 7) % 7) + (nth - 1) * 7;
  }

  // 음력 매년 반복: repeat는 'yearly' 그대로, repeatLunar: true를 적습니다. 음력 월·일은 시작 날짜를 음력으로 바꿔 얻습니다.
  // - 음력 30일이 없는 해에는 그 달 29일, 윤달 날짜는 다음 해부터 평달의 같은 날(사용자 결정).
  // - 음력 표(1900~2050년) 밖이면 회차가 없습니다(null). 시작 날짜가 표 밖이면 첫 회만 있습니다.
  // - 0.1.8 이하에서는 이 칸을 몰라 양력 같은 날로 매년 보입니다.
  function repeatLunar(ev) {
    return !!ev && ev.repeat === 'yearly' && ev.repeatLunar === true;
  }
  function lunarYearStart(base, step, h, mi) {
    if (step === 0) return new Date(base);
    const l = Lunar && Lunar.toLunar(fmtDate(base));
    if (!l) return null;
    const year = l.year + step;
    let key = Lunar.toSolar(year, l.month, l.day, false);
    if (!key && l.day === 30 && Lunar.monthDays(year, l.month, false) === 29) key = Lunar.toSolar(year, l.month, 29, false);
    if (!key) return null;
    const d = parseLocal(key);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, mi);
  }

  // 한 회차가 가질 수 있는 최대 간격(ms) — 시작 인덱스를 안전하게 건너뛰기 위함
  const MAX_UNIT_MS = { daily: 864e5, weekly: 7 * 864e5, monthly: 31 * 864e5, yearly: 366 * 864e5 };

  // [from, to) 구간과 겹치는 회차 목록: [{ start: Date, end: Date, key }]
  function occurrencesInRange(ev, from, to) {
    let base, end0;
    if (ev.allDay) {
      base = parseLocal(ev.start.slice(0, 10));
      const e = parseLocal((ev.end || ev.start).slice(0, 10));
      end0 = new Date(e.getFullYear(), e.getMonth(), e.getDate() + 1); // 마지막 날 포함
    } else {
      base = parseLocal(ev.start);
      // 0.1.2의 시각만 일정은 표시 높이와 무관하게 실제 길이가 0입니다.
      // timeType이 없는 기존 일정의 종료 누락 시 동작은 그대로 보존합니다.
      end0 = ev.timeType === 'point' ? new Date(base)
        : ev.end ? parseLocal(ev.end) : new Date(base.getTime() + 3600e3);
    }
    const dur = Math.max(0, end0 - base);
    const calendarDays = ev.allDay ? Math.max(1, Math.round((
      Date.UTC(end0.getFullYear(), end0.getMonth(), end0.getDate()) -
      Date.UTC(base.getFullYear(), base.getMonth(), base.getDate())
    ) / 864e5)) : null;
    const repeating = !!ev.repeat && ev.repeat !== 'none';
    // 건너뛸 회차는 반복 일정에만 의미가 있습니다. 반복을 끈 일정에 예전 예외 날짜가 남아 있어도
    // 일정 자체를 숨기지 않습니다(달력·검색·알림 모두 이 함수를 씁니다).
    const skip = new Set(repeating && Array.isArray(ev.exceptions) ? ev.exceptions : []);
    const out = [];

    const push = (s) => {
      // 종일 일정은 23/25시간인 서머타임 전환일에도 달력 날짜를 유지합니다.
      const e = ev.allDay
        ? new Date(s.getFullYear(), s.getMonth(), s.getDate() + calendarDays)
        : new Date(s.getTime() + dur);
      if (!(s < to && (e > from || s >= from))) return;
      if (skip.has(fmtDate(s))) return;
      out.push({ start: s, end: e, key: ev.id + '|' + fmtDate(s) });
    };

    if (!repeating) {
      push(base);
      return out;
    }

    let until = null;
    if (ev.repeatUntil) {
      const u = parseLocal(ev.repeatUntil);
      until = new Date(u.getFullYear(), u.getMonth(), u.getDate() + 1); // 해당 날짜 끝까지
    }

    const weekdays = repeatWeekdays(ev);
    if (weekdays) {
      // N주마다: 일요일에 시작하는 주를 단위로, 시작일이 든 주부터 N주마다 고른 요일에 놓습니다.
      const interval = ev.repeatInterval > 0 ? ev.repeatInterval : 1;
      const anchor = new Date(base.getFullYear(), base.getMonth(), base.getDate() - base.getDay());
      const spanWeeks = Math.ceil(dur / (7 * 864e5)) + 1;
      let w = Math.max(0, Math.floor((from - anchor) / (7 * 864e5)) - spanWeeks);
      w -= w % interval;
      for (let i = 0; i < 20000; i++, w += interval) {
        let done = false;
        for (const wd of weekdays) {
          const s = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() + w * 7 + wd, base.getHours(), base.getMinutes());
          if (s < base) continue; // 시작일 전 요일은 없음
          if (s >= to || (until && s >= until)) { done = true; break; }
          push(s);
        }
        if (done) break;
      }
      return out;
    }

    const stepMs = MAX_UNIT_MS[ev.repeat] * (ev.repeatInterval > 0 ? ev.repeatInterval : 1);
    let k = Math.max(0, Math.floor((from - base - dur) / stepMs) - 1);

    for (let i = 0; i < 20000; i++, k++) {
      const s = nthStart(ev, base, k);
      if (!s) break; // 음력 표 밖
      if (s >= to) break;
      if (until && s >= until) break;
      if (s < base) continue; // N번째 요일: 시작 날짜가 그 달 회차보다 늦으면 다음 달부터
      push(s);
    }
    return out;
  }

  // 반복의 시작 날짜를 옮기면 모든 회차가 함께 움직입니다. 날짜로 기록한 지운 회차(exceptions)와
  // 완료 표시(doneOn)를 같은 번째 회차의 새 날짜로 옮겨요. 반복 종류·간격이 바뀌었거나 회차가 아닌
  // 날짜는 맞출 수 없으니 그대로 둡니다.
  const UNIT_DAYS = { daily: 1, weekly: 7, monthly: 30.436875, yearly: 365.2425 };
  const intervalOf = (ev) => (ev.repeatInterval > 0 ? ev.repeatInterval : 1);
  function occurrenceIndex(ev, key) {
    const base = parseLocal(ev.start);
    const diff = Math.round((parseLocal(key) - parseLocal(ev.start.slice(0, 10))) / 864e5);
    const guess = Math.round(diff / (UNIT_DAYS[ev.repeat] * intervalOf(ev)));
    for (const k of [guess, guess - 1, guess + 1, guess - 2, guess + 2]) {
      const s = k >= 0 ? nthStart(ev, base, k) : null;
      if (s && fmtDate(s) === key) return k;
    }
    return -1;
  }
  // 여러 요일 반복은 요일마다 따로 셉니다: 그 요일의 k번째 회차 → 새 반복에서 그 요일의 k번째 회차.
  // 한 요일의 회차는 시작일 이후 그 요일의 첫 회차부터 (간격 × 7)일마다 있습니다.
  const dayNumber = (d) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5;
  function firstOnWeekday(ev, wd) {
    const base = parseLocal(ev.start.slice(0, 10));
    const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() - base.getDay() + wd);
    return d < base ? new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7 * intervalOf(ev)) : d;
  }
  function moveOnWeekdays(before, after, days, key) {
    const d = parseLocal(key);
    if (!days.includes(d.getDay())) return key;
    const step = 7 * intervalOf(before);
    const diff = dayNumber(d) - dayNumber(firstOnWeekday(before, d.getDay()));
    if (diff < 0 || diff % step) return key;
    const first = firstOnWeekday(after, d.getDay());
    return fmtDate(new Date(first.getFullYear(), first.getMonth(), first.getDate() + diff));
  }
  function moveOccurrenceKeys(before, after) {
    const exceptions = Array.isArray(after.exceptions) ? after.exceptions : [];
    const doneOn = after.doneOn && typeof after.doneOn === 'object' ? after.doneOn : {};
    const same = { exceptions: [...exceptions], doneOn: { ...doneOn } };
    const daysBefore = repeatWeekdays(before), daysAfter = repeatWeekdays(after);
    // 요일 목록·말일 표시·N번째 요일을 바꾸면 반복 종류를 바꾼 것처럼 회차를 맞출 수 없어 그대로 둡니다.
    if (!UNIT_DAYS[before.repeat] || before.repeat !== after.repeat || intervalOf(before) !== intervalOf(after) ||
        String(daysBefore) !== String(daysAfter) || (before.repeatLastDay === true) !== (after.repeatLastDay === true) ||
        repeatNth(before) !== repeatNth(after) || repeatLunar(before) !== repeatLunar(after) ||
        before.start.slice(0, 10) === after.start.slice(0, 10)) return same;
    const base = parseLocal(after.start);
    const move = daysBefore ? (key) => moveOnWeekdays(before, after, daysBefore, key) : (key) => {
      const k = occurrenceIndex(before, key);
      const s = k < 0 ? null : nthStart(after, base, k);
      return s ? fmtDate(s) : key;
    };
    const moved = { exceptions: [...new Set(exceptions.map(move))], doneOn: {} };
    for (const [key, value] of Object.entries(doneOn)) moved.doneOn[move(key)] = value;
    return moved;
  }

  return { parseLocal, fmtDate, fmtDateTime, occurrencesInRange, repeatWeekdays, repeatNth, nthWeekdayOf, repeatLunar, moveOccurrenceKeys };
});
