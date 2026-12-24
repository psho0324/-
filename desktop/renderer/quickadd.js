// 빠른 입력: "내일 오후 3시 치과 1시간 #업무" 같은 한 줄을 일정/할 일로 바꿉니다.
// parse(text, now, categories, { weekStart: 0(일)|1(월), dayRange?: { text: '토~일', mode: 'weekly'|'once' } })
//   → { kind: 'event'|'todo', title, date, allDay, timeType, start, end,
//   repeat, repeatInterval, repeatUntil, repeatWeekdays?, repeatLastDay?, categoryId, priority, empty, warning? }
//   event: timeType=point(시각만, start=end) | range(기간) | allDay(종일, start=date, end=마지막 날)
//   repeat: 'none'|'daily'|'weekly'|'monthly'|'yearly' ("매일 7시", "매주 월요일", "오늘부터 1월 1일까지 매일")
//           repeatWeekdays: [1, 3, 5] (weekly에서 여러 요일: "매주 월수금", "평일마다", "주말마다", 주 없이 쓴 "월~금")
//           repeatLastDay: true (monthly에서 매달 마지막 날: "매달 말일")
//           시각이 있는 반복은 일정, 시각 없는 반복은 반복 할 일(date = 첫 회차)입니다. "일정:"을 붙이면 종일 반복 일정.
//   todo : date(마감일, 없으면 null. 반복 할 일이면 첫 회차)
//   warning: 날짜처럼 보이지만 읽지 못해 제목에 남은 말(막지는 않고 미리보기에서 알림)
//   notice: 읽은 대로 만들지만 헷갈릴 수 있어 미리보기에서 알려 주는 안내(주 없이 쓴 "월~금" = 매주 반복,
//           "토~일" = 다가오는 한 번, 이미 지난 시각 = 내일)
//   dayRange: 주 없이 쓴 요일 범위를 어떻게 읽었는지 { text, mode }. 미리보기의 "매주 / 이번 한 번" 버튼이 쓰고,
//             고른 값을 options.dayRange로 다시 넘기면 같은 범위일 때 그대로 따릅니다. notice·warning·dayRange는 저장하지 않습니다.
(function (root) {
  // 공휴일 이름(크리스마스·설날·추석…)은 앱의 공휴일 표(holidays.js)로 읽습니다. 화면에서는 holidays.js가 먼저 로드돼요.
  const Holidays = typeof module !== 'undefined' && module.exports ? require('./holidays.js') : root.Holidays;
  // 반복 회차는 달력과 같은 전개 규칙(recurrence.js)으로 셉니다. 화면에서는 recurrence.js가 먼저 로드돼요.
  const Recurrence = typeof module !== 'undefined' && module.exports ? require('./recurrence.js') : root.Recurrence;
  const pad = (n) => String(n).padStart(2, '0');
  const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const DOW = '일월화수목금토';
  const MER = '(오전|오후|아침|점심|저녁|밤|새벽)';

  // 시(1~12 또는 24시간)와 오전/오후 말머리로 하루 중 분(minute)을 정합니다.
  function toMinutes(h, mer, min) {
    let hh = h;
    // "밤 12시"는 그날 밤 자정(다음 날 00:00), "밤 1~4시"는 그날 밤이 지난 새벽(다음 날)입니다.
    if (mer === '밤' && (hh === 12 || (hh >= 1 && hh <= 4))) return 1440 + (hh % 12) * 60 + min;
    if (mer === '오후' || mer === '저녁' || mer === '밤') { if (hh < 12) hh += 12; }
    else if (mer === '점심') { if (hh < 11) hh += 12; }
    else if (mer === '오전' || mer === '아침' || mer === '새벽') { if (hh === 12) hh = 0; }
    else if (hh >= 1 && hh <= 6) hh += 12; // 말머리가 없으면 1~6시는 오후로 봄
    return hh * 60 + min;
  }

  function parse(input, now = new Date(), cats = [], options = {}) {
    const weekStart = Number(options && options.weekStart) === 1 ? 1 : 0; // 설정의 주 시작일(기본 일요일)
    let rest = ` ${String(input || '').trim()} `;
    const out = { kind: null, title: '', date: null, allDay: false, timeType: null, start: null, end: null,
      repeat: 'none', repeatInterval: 1, repeatUntil: null, categoryId: null, priority: 1, empty: false };
    // 자주 쓰는 줄임말은 먼저 정식 표현으로 바꿉니다: 담주→다음주, 다담주→다다음주, 담달→다음달, 낼→내일, 금욜→금요일
    const WORD_END = '(?=\\s|$|에|까지|부터|마다)';
    rest = rest
      .replace(new RegExp(`(\\s)다\\s*담\\s*주${WORD_END}`, 'g'), '$1다다음주')
      .replace(new RegExp(`(\\s)담\\s*주${WORD_END}`, 'g'), '$1다음주')
      .replace(new RegExp(`(\\s)담\\s*달${WORD_END}`, 'g'), '$1다음달')
      .replace(new RegExp(`(\\s)(?:낼|내일)\\s*모레${WORD_END}`, 'g'), '$1모레')
      .replace(new RegExp(`(\\s)낼${WORD_END}`, 'g'), '$1내일')
      .replace(/([일월화수목금토])욜(?=\s|$|에|까지|부터|마다|날|[~～-])/g, '$1요일')
      // 날짜 뒤에 붙은 (요일)은 지웁니다: 12/25(금), 12월 25일 (금)
      .replace(/(\d{1,2}\s*[/.]\s*\d{1,2}|\d{1,2}\s*일)\s*\(\s*[일월화수목금토](?:\s*요일)?\s*\)/g, '$1');
    // 업무용 한자어: 금일→오늘, 익일·명일→내일, 익월→다음달.
    // 차주(車主)·금주(禁酒)와 겹치므로 주(週)는 요일·요일 범위·주말·내내·까지·부터가 바로 붙을 때만 바꿉니다.
    // "차주에 보고"는 다음 주, "차주에게 연락"·"금주에 성공"은 그대로 둡니다.
    const WEEK_FOLLOW = '(?=\\s*(?:[일월화수목금토]\\s*요일|[일월화수목금토]\\s*[~～-]\\s*[일월화수목금토]|[일월화수목금토]\\s*부터\\s*[일월화수목금토]\\s*(?:요일\\s*)?까지|주\\s*말|내내)|까지|부터)';
    rest = rest
      .replace(new RegExp(`(\\s)금일${WORD_END}`, 'g'), '$1오늘')
      .replace(new RegExp(`(\\s)(?:익일|명일)${WORD_END}`, 'g'), '$1내일')
      .replace(new RegExp(`(\\s)익월${WORD_END}`, 'g'), '$1다음달')
      .replace(new RegExp(`(\\s)차주(?:${WEEK_FOLLOW}|(?=에(?:\\s|$)))`, 'g'), '$1다음주')
      .replace(new RegExp(`(\\s)금주${WEEK_FOLLOW}`, 'g'), '$1이번주');
    // 날짜 기간을 "~"로 쓴 경우 "A부터 B까지"로 읽습니다: 12/24~12/26, 12월 24일~26일, 24~26일, 12/24~26
    // (시각 범위 9시~10시·09:00~10:00과 요일 범위 월~금은 여기서 바꾸지 않습니다)
    const DATE_TOKEN = '\\d{4}\\s*년\\s*\\d{1,2}\\s*월\\s*\\d{1,2}\\s*일|\\d{4}[-./]\\d{1,2}[-./]\\d{1,2}|\\d{1,2}\\s*월\\s*\\d{1,2}\\s*일|\\d{1,2}[/.]\\d{1,2}|\\d{1,2}\\s*일';
    rest = rest
      .replace(new RegExp(`(${DATE_TOKEN})\\s*[~～]\\s*(${DATE_TOKEN})(?![\\d/.:])`, 'g'), '$1부터 $2까지')
      .replace(/(^|\s)(\d{1,2})\s*[~～]\s*(\d{1,2})\s*일(?=\s|$|에|까지)/g, '$1$2일부터 $3일까지')
      .replace(/(^|\s)(\d{1,2})[/.](\d{1,2})\s*[~～]\s*(\d{1,2})(?=\s|$)/g, '$1$2/$3부터 $2/$4까지');
    // 한글 숫자 시각과 정오: 세 시 → 3시, 오후 다섯시 반 → 오후 5시 반, 정오 → 12시
    // "한 시간", "네 시계"처럼 시각이 아닌 말은 바꾸지 않습니다.
    const KOR_HOUR = { 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10, 열한: 11, 열두: 12 };
    rest = rest
      .replace(/(^|\s|오전|오후|아침|점심|저녁|밤|새벽)(\s*)(열\s*한|열\s*두|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\s*시(?=\s|$|에|반|부터|까지|[~～-])/g,
        (all, pre, space, word) => `${pre}${space}${KOR_HOUR[word.replace(/\s+/g, '')]}시`);
    // "12:00 정오"처럼 바로 앞에 시각이 있으면 정오는 그 시각의 설명이라 그대로 둡니다.
    // 자정은 "오늘 자정까지 신청"처럼 대개 그날 마감이라 시각(다음 날 0시)으로 바꾸지 않습니다.
    rest = rest.replace(/(^|\s)정오(?=\s|$|에|까지|부터|[~～-])/g,
      (all, pre, at, str) => /\d(?:\s*시|:\d\d)\s*$/.test(str.slice(0, at)) ? all : `${pre}12시`);
    // am/pm: 3pm → 오후 3시, 10:30am → 오전 10시 30분
    rest = rest.replace(/(?<![\d.:])(\d{1,2})(?::(\d{2}))?\s*([ap])\.?\s*m\.?(?![a-z])/gi,
      (all, h, mm, ap) => ` ${ap.toLowerCase() === 'a' ? '오전' : '오후'} ${h}시${mm ? ` ${mm}분` : ''}`);
    // 한자어 숫자 날짜: 십이월 오일 → 12월 5일. "오일 교환"처럼 "월"이 없으면 바꾸지 않습니다.
    const SINO = { 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 륙: 6, 칠: 7, 팔: 8, 구: 9 };
    const sino = (word) => {
      const w = word.replace(/\s+/g, '');
      if (w === '유') return 6;
      if (w === '시') return 10;
      const i = w.indexOf('십');
      if (i < 0) return SINO[w];
      return (i ? SINO[w.slice(0, i)] : 1) * 10 + (w.slice(i + 1) ? SINO[w.slice(i + 1)] : 0);
    };
    rest = rest.replace(/(^|\s)(유|시|십\s*[일이]?|[일이삼사오육칠팔구])\s*월\s*((?:[이삼]\s*)?십\s*[일이삼사오육칠팔구]?|[일이삼사오육칠팔구])\s*일(?=\s|$|에|까지|부터)/g,
      (all, pre, mo, d) => `${pre}${sino(mo)}월 ${sino(d)}일`);
    // 지금부터 N분·N시간 뒤 → 그 날짜와 시각, "내일 이 시간" → 지금 시:분
    rest = rest
      .replace(/(?<![\d.])(\d{1,3})\s*시간(?:\s*(반)|\s*(\d{1,2})\s*분)?\s*(?:뒤|후)(?=\s|$|에|까지|부터)|(?<![\d.])(\d{1,4})\s*분\s*(?:뒤|후)(?=\s|$|에|까지|부터)/g,
        (all, h, half, hm, onlyMin) => {
          const mins = h != null ? Number(h) * 60 + (half ? 30 : Number(hm || 0)) : Number(onlyMin);
          const at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), now.getMinutes() + mins);
          return ` ${key(at)} ${pad(at.getHours())}:${pad(at.getMinutes())} `;
        })
      .replace(/(^|\s)이\s*시간(?!\s*(?:동안|대|만큼))(?=\s|$|에|까지|부터)/g, `$1${pad(now.getHours())}:${pad(now.getMinutes())}`);
    rest = rest
      // 주를 지정한 요일 범위는 기간입니다: 다음 주 월~수 → 다음주 월요일부터 수요일까지
      // 끝 요일은 시작 요일 뒤로 가장 가까운 그 요일입니다. 일요일 시작 주에서 "이번 주 토~일"의 일요일이 그 주 첫날로
      // 읽혀 끝이 시작보다 빨라지지 않게 합니다(0.1.9). "다음 주 금~월"은 금·토·일·월입니다.
      .replace(/(^|\s)(이번|다음|다다음)\s*주\s*([일월화수목금토])(?:\s*요일)?\s*[~～-]\s*([일월화수목금토])(?:\s*요일)?(?=\s|$|에|까지)/g,
        '$1$2주 $3요일부터 $4요일까지')
      // "다음 주 월부터 금까지"처럼 한 글자로 쓴 요일도 요일로 읽습니다(기간은 지금처럼 "부터·까지"로 읽음).
      .replace(/(^|\s)((?:이번|다음|다다음)\s*주\s*)([일월화수목금토])(?:\s*요일)?\s*부터\s*([일월화수목금토])(?:\s*요일)?\s*까지(?=\s|$|에)/g,
        '$1$2$3요일부터 $4요일까지')
      // 주를 붙이지 않은 요일 범위는 한 가지 모양(월~금)으로 모읍니다:
      // 월~금 · 월-금 · 월요일~금요일 · 월부터 금까지 · 월요일부터 금요일까지(월욜부터 금욜까지)
      .replace(/(^|\s)(?<!(?:이번|다음|다다음)\s*주\s*)([일월화수목금토])(?:\s*요일)?\s*(?:[~～-]\s*([일월화수목금토])(?:\s*요일)?(?:\s*까지)?|부터\s*([일월화수목금토])(?:\s*요일)?\s*까지)(?=\s|$|에|마다)/g,
        (all, pre, a, b, c) => `${pre}${a}~${b || c}`);
    const take = (re) => { const m = rest.match(re); if (m) rest = rest.replace(m[0], ' '); return m; };
    let force = null;
    const invalid = (message) => {
      if (!out.invalid) out.error = message || '입력한 날짜나 시간을 확인해 주세요. 존재하는 날짜와 0~59분을 사용해 주세요.';
      out.invalid = true;
    };
    const validDate = (y, mo, d) => {
      const candidate = new Date(y, mo - 1, d);
      return candidate.getFullYear() === y && candidate.getMonth() === mo - 1 && candidate.getDate() === d;
    };
    // 음력 날짜는 양력으로 바꿀 표가 없어 양력으로 잘못 읽지 않도록 막습니다.
    if (/(^|\s)음력(?:으로)?(?=\s|\d|$)/.test(rest) && /\d{1,2}\s*월|\d{1,2}\s*[/.]\s*\d{1,2}|\d{1,2}\s*일(?!\s*(?:간|동안|뒤|후))|윤\s*\d/.test(rest)) {
      invalid('음력 날짜는 아직 못 읽어요. 양력 날짜로 바꿔 입력해 주세요.');
    }

    // 말머리: "할 일:" / "일정:"
    let m = take(/^\s*(할\s*일|일정)\s*[:：]\s*/);
    if (m) force = m[1].startsWith('할') ? 'todo' : 'event';
    // 맨 앞(말머리 뒤)에 한 글자로 떼어 쓴 요일: "금 15:00 리뷰". 시각이 있을 때만 날짜로 읽습니다(아래 날짜 읽기 직전).
    // "월 수 금 9시"처럼 띄어 쓴 요일이 이어지면 하루로 읽지 않고, 아래에서 쓰는 법을 알려 줍니다.
    const leadDow = (rest.match(/^\s*([일월화수목금토])(?=\s)(?!\s+[일월화수목금토]\s)/) || [])[1] || null;
    let leadRead = null;
    // 주나 매주를 붙인 한 글자 요일도 시각이 있으면 그 요일입니다: "다음 주 금 3시 회의", "매주 금 3시 회의", "매주 월 수 금 9시"
    // (2026-12-24, 12/12 결정 3번의 연장). 전에는 "다음 주 금 3시"가 일주일 뒤 같은 요일로 조용히 저장됐습니다.
    if (/\d\s*시(?!간)|\d:\d\d/.test(rest)) {
      rest = rest
        .replace(/(^|\s)((?:매|격)\s*주(?:로)?|(?:이번|다음|다다음)\s*주)\s+([일월화수목금토])(?=\s)(?!\s+[일월화수목금토]\s)/,
          (all, pre, week, day) => { leadRead = day; return `${pre}${week} ${day}요일`; })
        .replace(/(^|\s)((?:매|격)\s*주(?:로)?)\s+([일월화수목금토](?:\s+[일월화수목금토])+)(?=\s)/,
          (all, pre, week, days) => `${pre}${week} ${days.replace(/\s+/g, '')}`);
    }

    // #카테고리
    m = rest.match(/(^|\s)#(\S+)/);
    if (m) {
      const name = m[2];
      const cat = cats.find((c) => c.name === name) || cats.find((c) => c.name.startsWith(name));
      if (cat) { out.categoryId = cat.id; rest = rest.replace(m[0], ' '); }
    }
    // 중요 표시
    if (take(/(^|\s)!{1,}(?=\s|$)/)) out.priority = 2;
    // 종일
    if (take(/(^|\s)종일(?=\s|$|에)/)) out.allDay = true;

    // ---- 반복: 매일 / 매주(요일) / 격주 / N일·주·개월·년마다 / 매달(N일·말일) / 매년
    // 여러 요일 반복(0.1.7): repeat는 weekly 그대로 두고 고른 요일을 repeatWeekdays에 적습니다.
    // 매주 월수금 / 매주 월,수,금 / 매주 화요일 목요일 / 매주 화요일과 목요일 / 격주 화목 / 2주마다 월수
    // 월수금마다 / 화요일 목요일마다 / 평일마다 / 매주 평일 / 주말마다 / 매주 주말 / 매주말
    const JOIN = '\\s*(?:[,·/]|와|과|하고|랑|이랑)?\\s*';
    const D = '[일월화수목금토]';
    const DAY_LIST = `(${D}\\s*요일(?:${JOIN}${D}\\s*요일|\\s*[,·/]\\s*${D})+|${D}(?:\\s*[,·/]\\s*${D}|${D})+(?:\\s*요일)?|평일|주중|주\\s*말)`;
    const WEEK_EVERY = '(매\\s*주|격\\s*주(?:로)?|(\\d+)\\s*주\\s*마다|(?:(한|두|세|네)\\s*)?(?:일주일|주)\\s*마다)';
    const readDays = (word) => {
      const w = word.replace(/\s+/g, '');
      if (w === '평일' || w === '주중') return [1, 2, 3, 4, 5];
      if (w === '주말') return [0, 6];
      return [...new Set([...w.replace(/요일/g, '')].filter((c) => DOW.includes(c)).map((c) => DOW.indexOf(c)))].sort((a, b) => a - b);
    };
    // 주를 붙이지 않은 요일 범위(월~금)는 그 요일들의 매주 반복입니다(0.1.8 결정, "매일"이 같이 있어도 같음).
    // 금~월처럼 주를 넘는 범위는 금·토·일·월입니다. "다음 주 월~금"처럼 주를 붙인 범위는 위에서 기간으로 바꿨습니다.
    // 토·일이 들어간 범위(토~일, 금~일)는 아래 날짜를 읽은 뒤 다가오는 한 번으로 바꿉니다(0.1.9).
    let dayRange = false;
    let bareRange = null; // "매주"·"마다" 없이 쓴 요일 범위 { text: '월~금', from: 요일 번호, days: 날 수 }
    rest = rest.replace(new RegExp(`(^|\\s)(${D})~(${D})(\\s*마다)?(?=\\s|$|에)`, 'g'), (all, pre, a, b, every, offset, str) => {
      dayRange = true;
      let days = a;
      for (let i = DOW.indexOf(a); DOW[i] !== b; ) { i = (i + 1) % 7; days += DOW[i]; }
      if (!every && !bareRange && !new RegExp(`${WEEK_EVERY}\\s*$`).test(str.slice(0, offset + pre.length))) {
        bareRange = { text: `${a}~${b}`, from: DOW.indexOf(a), days: days.length, weekend: /[토일]/.test(days) };
      }
      if (a === b) return `${pre}${a}요일마다`;
      return `${pre}${days}마다`;
    });
    let multiRepeat = null;
    {
      let mm = rest.match(new RegExp(`(^|\\s)${WEEK_EVERY}\\s*${DAY_LIST}(?:\\s*마다)?(?=\\s|$|에)`));
      if (mm) multiRepeat = { n: /^격/.test(mm[2]) ? 2 : mm[3] ? +mm[3] : mm[4] ? { 한: 1, 두: 2, 세: 3, 네: 4 }[mm[4]] : 1, days: readDays(mm[5]) };
      else if ((mm = rest.match(new RegExp(`(^|\\s)${DAY_LIST}\\s*마다(?=\\s|$|에)`)))) multiRepeat = { n: 1, days: readDays(mm[2]) };
      else if ((mm = rest.match(/(^|\s)매\s*주\s*말(?:\s*마다)?(?=\s|$|에)/))) multiRepeat = { n: 1, days: [0, 6] };
      if (mm) rest = rest.slice(0, mm.index) + ' ' + rest.slice(mm.index + mm[0].length);
    }
    // "월부터 금욜까지 매일 9시 출근"의 "매일"은 요일 범위의 반복과 같은 뜻이라 따로 세지 않습니다.
    if (dayRange) rest = rest.replace(/(^|\s)매\s*일(?:\s*마다)?(?=\s|$|에)/, '$1 ');
    const WEEKDAYS_HOW = '여러 요일 반복이면 “평일마다 …”, “매주 월수금 …”처럼 입력해 주세요.';
    // "평일 7시 기상"처럼 "마다"·"매주" 없이 쓴 평일·주중은 반복인지 한 번인지 몰라 막고 쓰는 법을 알려 줍니다.
    if (/(^|\s)(?:평일|주중)(?=\s|$|에|마다|만)/.test(rest)) invalid('“평일”만으로는 반복인지 알 수 없어요. ' + WEEKDAYS_HOW);
    // 주말 = 그 주 토~일 이틀. "주말까지"는 일요일, "주말부터"는 토요일. 일요일에 "이번 주말"은 오늘 하루입니다.
    let weekendRange = false;
    let weekendDay = false; // 일요일에 쓴 "이번 주말"처럼 남은 주말이 하루뿐
    {
      const w = rest.match(/(^|\s)(?:(이번|다음|다다음)\s*(?:주\s*)?)?주\s*말(?=\s|$|에|까지|부터)/);
      if (w) {
        const day0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const sat = addDays(day0, day0.getDay() === 0 ? -1 : 6 - day0.getDay()); // 이번 주말의 토요일
        const shift = { 다음: 7, 다다음: 14 }[w[2]] || 0;
        const from = shift ? addDays(sat, shift) : (day0 > sat ? day0 : sat);
        const to = addDays(sat, shift + 1);
        const after = rest.slice(w.index + w[0].length).match(/^\s*(까지|부터)/);
        const text = after ? key(after[1] === '까지' ? to : from)
          : key(from) === key(to) ? key(from) : `${key(from)}부터 ${key(to)}까지`;
        weekendRange = !after && key(from) !== key(to);
        weekendDay = !after && key(from) === key(to);
        // "주말에"의 "에"는 기간 뒤에 남으면 "까지에"가 되므로 함께 지웁니다.
        const tail = rest.slice(w.index + w[0].length).replace(after ? /^/ : /^에(?=\s|$)/, '');
        rest = rest.slice(0, w.index) + w[1] + text + tail;
      }
    }
    // 날짜 기간 하나를 "A부터 B까지"로 바꿔 넣습니다. 뒤에 "까지"가 붙으면 B, "부터"가 붙으면 A 하나만 넣습니다.
    const putRange = (match, from, to, keep = '') => {
      const at = match.index + match[0].length;
      const after = rest.slice(at).match(/^\s*(까지|부터)/);
      const text = after ? key(after[1] === '까지' ? to : from)
        : key(from) === key(to) ? key(from) : `${key(from)}부터 ${key(to)}까지`;
      rest = rest.slice(0, match.index) + match[1] + text + keep + rest.slice(at);
    };
    const day0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    // 이번 주 내내 = 오늘부터 이번 주 마지막 날까지(주말처럼 지난 날은 뺌), 다음 주 내내 = 그 주 전체. 주 시작일 설정을 따릅니다.
    {
      const ww = rest.match(/(^|\s)(이번|다음|다다음)\s*주\s*내내(?=\s|$|에|까지|부터)/);
      if (ww) {
        const first = addDays(day0, -((day0.getDay() - weekStart + 7) % 7) + { 이번: 0, 다음: 7, 다다음: 14 }[ww[2]]);
        putRange(ww, first < day0 ? day0 : first, addDays(first, 6));
      }
    }
    // 공휴일 이름: 양력 공휴일은 그 날짜, 음력 명절은 앱의 공휴일 표(2024~2035)로 찾습니다.
    // 연도가 없으면 지나지 않은 가장 가까운 날. 표 밖의 해는 날짜로 읽지 않고 경고합니다.
    let holidayWarning = null;
    let lunarHoliday = false;
    if (Holidays) {
      const SOLAR = { 크리스마스이브: [12, 24], 성탄이브: [12, 24], 크리스마스: [12, 25], 성탄절: [12, 25], 신정: [1, 1], 삼일절: [3, 1],
        어린이날: [5, 5], 현충일: [6, 6], 제헌절: [7, 17], 광복절: [8, 15], 개천절: [10, 3], 한글날: [10, 9] };
      const LUNAR_NAME = { 설날: 'seol', 구정: 'seol', 설: 'seol', 추석: 'chuseok', 한가위: 'chuseok', 부처님오신날: 'buddha', 석가탄신일: 'buddha' };
      const h = rest.match(new RegExp('(^|\\s)(?:(\\d{4})\\s*년\\s*)?(크리스마스\\s*이브|성탄\\s*이브|크리스마스|성탄절|신정|삼일절|어린이날|현충일|제헌절|광복절|개천절|한글날|' +
        '설날|구정|설(?=\\s*(?:연휴|전날|다음\\s*날|당일))|추석|한가위|부처님\\s*오신\\s*날|석가\\s*탄신일)(?:\\s*(전날|다음\\s*날|당일|연휴))?(?=\\s|$|에|까지|부터)'));
      if (h) {
        const name = h[3].replace(/\s+/g, '');
        const mod = (h[4] || '').replace(/\s+/g, '');
        const lunarKey = LUNAR_NAME[name];
        lunarHoliday = !!lunarKey;
        const holidayBreak = mod === '연휴' && (lunarKey === 'seol' || lunarKey === 'chuseok'); // 설·추석 연휴 = 전날~다음날
        const shift = { 전날: -1, 다음날: 1 }[mod] || 0;
        const daysIn = (y) => {
          let base;
          if (lunarKey) {
            const k = Holidays.lunar(y, lunarKey);
            if (!k) return null;
            const [yy, mm, dd] = k.split('-').map(Number);
            base = new Date(yy, mm - 1, dd);
          } else base = new Date(y, SOLAR[name][0] - 1, SOLAR[name][1]);
          return holidayBreak ? [addDays(base, -1), addDays(base, 1)] : [addDays(base, shift), addDays(base, shift)];
        };
        let found = null;
        if (h[2]) found = daysIn(Number(h[2]));
        else for (let y = day0.getFullYear(); y <= day0.getFullYear() + 1 && !found; y++) {
          const d = daysIn(y);
          if (d && d[1] >= day0) found = d;
        }
        if (found) {
          const from = !h[2] && found[0] < day0 ? day0 : found[0];
          // 연휴가 없는 양력 공휴일의 "연휴"는 제목에 남깁니다.
          putRange(h, from, found[1], mod === '연휴' && !holidayBreak ? ' 연휴' : '');
        } else {
          const years = Holidays.LUNAR_YEARS || [];
          holidayWarning = `“${h[3]}” 날짜는 공휴일 표에 있는 ${Math.min(...years)}~${Math.max(...years)}년만 읽을 수 있어요. 날짜를 직접 입력해 주세요.`;
        }
      }
    }
    const W = '([일월화수목금토])\\s*요일';
    const R_END = '(?=\\s|$|에)';
    // 그 달의 N번째 요일: 첫째 주 월요일, 둘째 화요일, 마지막 주 금요일
    const NTH = '(첫\\s*(?:번\\s*)?째|첫(?=\\s*주)|둘\\s*째|두\\s*번\\s*째|셋\\s*째|세\\s*번\\s*째|넷\\s*째|네\\s*번\\s*째|다섯\\s*(?:번\\s*)?째|마지막|[1-5]\\s*번\\s*째)';
    const NTH_DOW = `${NTH}(?:\\s*주)?\\s*([일월화수목금토])\\s*요일`;
    const nthNumber = (word) => {
      const w = word.replace(/\s+/g, '');
      if (w === '마지막') return -1;
      if (/^\d/.test(w)) return Number(w[0]);
      return { 첫: 1, 둘: 2, 두: 2, 셋: 3, 세: 3, 넷: 4, 네: 4, 다: 5 }[w[0]];
    };
    const repeatRules = [
      // 매달 말일(0.1.7): repeat는 monthly 그대로 두고 repeatLastDay에 적습니다. 31일 반복으로 흉내 내지 않습니다.
      [new RegExp(`(^|\\s)매\\s*(?:달|월)\\s*(?:말일|마지막\\s*날)(?:\\s*마다)?(?=\\s|$|에|까지)`), () => ({ unit: '달', n: 1, lastDay: true })],
      [new RegExp(`(^|\\s)(?:말일|마지막\\s*날)\\s*마다(?=\\s|$|에)`), () => ({ unit: '달', n: 1, lastDay: true })],
      [new RegExp(`(^|\\s)(\\d+)\\s*(일|주|개월|달|년|해)\\s*마다(?:\\s*${W})?(?:\\s*마다)?${R_END}`), (x) => ({ unit: x[3], n: +x[2], dow: x[4] })],
      [new RegExp(`(^|\\s)격\\s*주(?:로)?(?:\\s*${W})?(?:\\s*마다)?${R_END}`), (x) => ({ unit: '주', n: 2, dow: x[2] })],
      [new RegExp(`(^|\\s)매\\s*주(?:\\s*${W})?(?:\\s*마다)?${R_END}`), (x) => ({ unit: '주', n: 1, dow: x[2] })],
      [new RegExp(`(^|\\s)${W}\\s*마다${R_END}`), (x) => ({ unit: '주', n: 1, dow: x[2] })],
      [new RegExp(`(^|\\s)매\\s*(?:달|월)(?:\\s*(\\d{1,2})\\s*일)?(?:\\s*마다)?${R_END}`), (x) => ({ unit: '달', n: 1, day: x[2] })],
      [new RegExp(`(^|\\s)매\\s*(?:년|해)(?:\\s*마다)?${R_END}`), () => ({ unit: '년', n: 1 })],
      [new RegExp(`(^|\\s)(?:매\\s*일\\s*매\\s*일|날\\s*마다)${R_END}`), () => ({ unit: '일', n: 1 })],
      [new RegExp(`(^|\\s)(?:격\\s*일|이틀\\s*마다)${R_END}`), () => ({ unit: '일', n: 2 })],
      [new RegExp(`(^|\\s)(?:(한|두|세|네)\\s*)?(일주일|주|달|해)\\s*마다(?:\\s*${W})?(?:\\s*마다)?${R_END}`),
        (x) => ({ unit: x[3] === '일주일' ? '주' : x[3], n: x[2] ? { 한: 1, 두: 2, 세: 3, 네: 4 }[x[2]] : 1, dow: x[4] })],
      [new RegExp(`(^|\\s)매\\s*일(?:\\s*마다)?${R_END}`), () => ({ unit: '일', n: 1 })],
    ];
    const PERIOD_REPEAT = '“매달 초·중순·말”처럼 기간으로 반복하는 일정은 아직 만들 수 없어요. “매달 5일 …”처럼 날짜로 입력해 주세요.';
    if (/(^|\s)매\s*(?:달|월)\s*(?:초순|상순|중순|하순|초|말|월초|월중|월말)(?=\s|$|에|까지|마다)/.test(rest)) invalid(PERIOD_REPEAT);
    const repeats = multiRepeat ? [{ unit: '주', n: multiRepeat.n, days: multiRepeat.days }] : [];
    for (const [re, read] of repeatRules) {
      for (let r = rest.match(re); r; r = rest.match(re)) {
        repeats.push(read(r));
        rest = rest.slice(0, r.index) + ' ' + rest.slice(r.index + r[0].length);
      }
    }
    let repeatDow = null;
    let repeatDay = null;
    let repeatDays = null;  // 여러 요일
    let lastDay = false;    // 매달 말일
    if (repeats.length > 1) invalid('반복은 하나만 입력해 주세요. 예: “매주 월요일 9시 회의”.');
    else if (repeats.length) {
      const r = repeats[0];
      out.repeat = { 일: 'daily', 주: 'weekly', 개월: 'monthly', 달: 'monthly', 년: 'yearly', 해: 'yearly' }[r.unit];
      out.repeatInterval = r.n;
      if (!Number.isSafeInteger(r.n) || r.n < 1 || r.n > 99) invalid('반복 간격은 1~99 사이로 입력해 주세요.');
      if (r.dow) repeatDow = DOW.indexOf(r.dow);
      if (r.dow && out.repeat !== 'weekly') invalid('요일은 매주·격주 반복에만 쓸 수 있어요.');
      if (r.day != null) repeatDay = +r.day;
      if (r.days && r.days.length > 1) repeatDays = r.days;
      else if (r.days) repeatDow = r.days[0];
      if (r.lastDay) lastDay = true;
    }
    if (lunarHoliday && out.repeat !== 'none') invalid('설날·추석 같은 음력 명절은 해마다 날짜가 바뀌어 반복으로 만들 수 없어요. 해마다 따로 추가해 주세요.');
    // "첫째 주 월요일"처럼 N번째 요일로 반복하는 방식은 저장할 수 없어 막습니다(한 번만 있는 날짜는 아래에서 읽음).
    if (out.repeat !== 'none' && new RegExp(`(?<![가-힣\\d])${NTH_DOW}`).test(rest)) {
      invalid('“첫째 주 월요일”처럼 N번째 요일로 반복하는 일정은 아직 만들 수 없어요. “매달 7일 …”처럼 날짜로 반복하거나 한 번씩 따로 추가해 주세요.');
    }
    // "3개월마다 말일"처럼 달 반복 뒤에 따로 쓴 말일도 매달 말일입니다("월말"은 21일~말일 기간이라 아래에서 막음).
    if (out.repeat === 'monthly' && repeatDay == null) {
      const ld = rest.match(/(^|\s)(?:말일|마지막\s*날)(?:\s*(?:까지|에))?(?=\s|$)/);
      if (ld) { lastDay = true; rest = rest.slice(0, ld.index) + ' ' + rest.slice(ld.index + ld[0].length); }
    }
    let periodDays = null; // 월초·월중·월말로 읽은 기간 [첫날, 마지막 날]
    // ---- 월초(초순·상순) 1~10일, 월중(중순) 11~20일, 월말(하순) 21일~말일 (표준국어대사전의 초순·중순·하순)
    // 일정인지 할 일인지 지정이 없으면 마지막 날이 마감인 할 일, "종일"을 붙이거나 일정으로 지정하면 그 기간 종일 일정
    // (주말은 지정이 없으면 이틀 종일 일정 그대로). 이미 시작한 기간은 오늘부터,
    // 달을 쓰지 않았거나 "N월"로 쓴 기간이 다 지났으면 다음 기간(다음 달·내년)으로 읽습니다.
    // "말일"은 그 달 마지막 날 하루, 연초와 "이번달"만 쓴 경우는 기준이 애매해 경고만 합니다.
    {
      const pm = rest.match(/(^|\s)(?:(?:(이번|다음|다다음)\s*달|(\d{1,2})\s*월)\s*(초순|상순|중순|하순|초|말)|(월초|월중|월말|초순|상순|중순|하순))(?=\s|$|에|까지|부터)/);
      if (pm) {
        const part = { 월초: 0, 초순: 0, 상순: 0, 초: 0, 월중: 1, 중순: 1, 월말: 2, 하순: 2, 말: 2 }[pm[4] || pm[5]];
        const bounds = (y, m0) => [new Date(y, m0, [1, 11, 21][part]), part === 2 ? new Date(y, m0 + 1, 0) : new Date(y, m0, [10, 20][part])];
        let b = null;
        if (pm[2]) b = bounds(day0.getFullYear(), day0.getMonth() + { 이번: 0, 다음: 1, 다다음: 2 }[pm[2]]);
        else {
          const mo = pm[3] ? Number(pm[3]) : null;
          for (let k = 0; k <= 1 && !b && (!mo || (mo >= 1 && mo <= 12)); k++) {
            const c = mo ? bounds(day0.getFullYear() + k, mo - 1) : bounds(day0.getFullYear(), day0.getMonth() + k);
            if (c[1] >= day0) b = c;
          }
        }
        if (!b) invalid();
        else {
          const single = /^\s*(까지|부터)/.test(rest.slice(pm.index + pm[0].length));
          if (out.repeat !== 'none' && !single) invalid(PERIOD_REPEAT);
          const from = b[0] < day0 && b[1] >= day0 ? day0 : b[0];
          if (!single) periodDays = [from, b[1]];
          putRange(pm, from, b[1]);
        }
      }
    }

    // ---- 시각: 두 시각은 명시적인 연결 기호가 있을 때만 범위입니다.
    // 콜론 표기는 24시간제, 말머리 없는 한국어 시각은 기존 오전/오후 추정을 유지합니다.
    // "오후 3~5시", "9~10시"는 앞 숫자에도 "시"를 붙여 시각 범위로 읽습니다("3~5시간"은 소요시간이라 그대로).
    rest = rest.replace(/(?<![\d/.:-])(\d{1,2})\s*([~～-])\s*(\d{1,2})\s*시(?!간)/g, '$1시$2$3시');
    const times = [];
    const timeSource = rest;
    const timeRe = new RegExp(`(?<![\\d.])${MER}?\\s*(\\d{1,2})\\s*(?:시(?!간)(?:\\s*(\\d{1,2})\\s*분|\\s*(반))?|:(\\d{2})(?!\\d))`, 'g');
    rest = rest.replace(timeRe, (all, mer, h, mm, half, colon, offset) => {
      const hour = Number(h), minute = colon ? Number(colon) : mm ? Number(mm) : half ? 30 : 0;
      if (hour > 24 || minute > 59 || (hour === 24 && (minute !== 0 || mer)) || (mer && (hour < 1 || hour > 12))) {
        invalid();
        return all;
      }
      times.push({ mer, h: hour, min: minute, colon: colon != null, from: offset, to: offset + all.length });
      return ' \u0001 ';
    });
    // 시각에 붙은 "부터/까지"(9시부터 10시까지)는 시각과 함께 지웁니다. 남겨 두면 날짜 기간으로 잘못 읽힙니다.
    rest = rest
      .replace(/\u0001\s*(?:부터\s*)?(?:~|～|-|–|—)?\s*\u0001(?:\s*까지)?/g, ' ')
      .replace(/\u0001(?:\s*(?:부터|까지)(?=\s|$))?/g, ' ');
    if (/\d{1,}:\d+|\d{3,}\s*시(?!간)|\d+\.\d+\s*시(?!간)/.test(rest)) invalid();
    if (times.length > 2) invalid('시작과 종료 시각을 하나씩 입력해 주세요. 여러 일정은 따로 추가해 주세요.');
    let startMin = null;
    let endMin = null;
    if (times.length) {
      const t0 = times[0];
      startMin = t0.colon && !t0.mer ? t0.h * 60 + t0.min : toMinutes(t0.h, t0.mer, t0.min);
      if (times[1]) {
        const t1 = times[1];
        const between = timeSource.slice(t0.to, t1.from).trim();
        if (!/^(?:부터\s*)?(?:~|～|-|–|—)?$/.test(between) || !between) {
          invalid('시간 범위는 “9시부터 10시까지” 또는 “09:00~10:00”처럼 입력해 주세요.');
        }
        if (!t1.mer && !t1.colon && t1.h >= 1 && t1.h <= 12) {
          // “오후 2시~4시”, “밤 11시~1시”의 끝 시각은 시작 이후의 같은 12시간 시계입니다.
          endMin = Math.floor(startMin / 720) * 720 + (t1.h % 12) * 60 + t1.min;
          if (endMin < startMin) endMin += 720;
        } else {
          endMin = t1.colon && !t1.mer ? t1.h * 60 + t1.min : toMinutes(t1.h, t1.mer, t1.min);
          if (endMin < startMin) endMin += 1440; // 23:00~01:00은 다음 날 01:00까지
        }
        if (endMin === startMin) invalid('종료 시각은 시작 시각과 달라야 해요. 시각만 기록하려면 종료 시각을 빼 주세요.');
      }
    }

    // ---- 길이: 시간+분을 합산하고 “짜리/동안”도 제목에 남기지 않습니다.
    let dur = null;
    const durations = [];
    const durationRe = /(?<![\d.])(-?(?:\d+(?:\.\d+)?|\.\d+))\s*시간(?:\s*(반)|\s*(\d+)\s*분)?(?:\s*(?:짜리|동안))?|(?<![\d.])(-?(?:\d+(?:\.\d+)?|\.\d+))\s*분(?:\s*(?:짜리|동안))?/g;
    rest = rest.replace(durationRe, (all, hours, half, minutes, onlyMinutes) => {
      const value = hours != null ? Number(hours) * 60 + (half ? 30 : Number(minutes || 0)) : Number(onlyMinutes);
      durations.push(Math.round(value));
      if (!Number.isFinite(value) || value <= 0 || (hours != null && Number(hours) < 0) || !Number.isSafeInteger(Math.round(value)) || Math.round(value) < 1 || Math.abs(value - Math.round(value)) > 1e-7) {
        invalid('소요시간을 확인해 주세요. 1분 단위의 유효한 시간을 입력해 주세요.');
      }
      return ' ';
    });
    if (durations.length > 1) invalid('소요시간은 하나로 입력해 주세요. 예: “1시간 30분”.');
    if (durations.length) dur = durations[0];
    if (startMin != null && endMin != null && dur != null && endMin - startMin !== dur) {
      invalid('입력한 시간 범위와 소요시간이 달라요. 둘 중 하나를 고쳐 주세요.');
    }
    if (out.allDay && (times.length || dur != null)) invalid('종일 일정에는 시각이나 소요시간을 함께 넣을 수 없어요.');
    if (force === 'todo' && (times.length || dur != null)) invalid('할 일에는 마감 날짜를 넣을 수 있어요. 시각이나 소요시간을 쓰려면 일정으로 추가해 주세요.');
    if (dur != null && startMin == null) invalid('소요시간을 쓰려면 시작 시각도 입력해 주세요. 예: “9시 수업 2시간”.');

    // ---- 기간 길이: "3박 4일"은 4일, "3일간"·"3일 동안"·"사흘간"은 3일 기간입니다. 시작 날짜가 없으면 오늘부터 셉니다.
    let span = null;
    const spans = [];
    m = take(/(?<![\d.])(\d{1,3})\s*박\s*(\d{1,3})\s*일(?:\s*(?:간|동안))?(?=\s|$|에)/);
    if (m) {
      spans.push(Number(m[2]));
      if (Number(m[2]) !== Number(m[1]) + 1) invalid('“3박 4일”처럼 박과 일을 맞춰 입력해 주세요.');
    }
    for (let s = take(/(?<![\d.])(\d{1,3})\s*일\s*(?:간|동안)(?=\s|$|에)/); s; s = take(/(?<![\d.])(\d{1,3})\s*일\s*(?:간|동안)(?=\s|$|에)/)) spans.push(Number(s[1]));
    for (let s = take(/(^|\s)(하루|이틀|사흘|나흘)\s*(?:간|동안)(?=\s|$|에)/); s; s = take(/(^|\s)(하루|이틀|사흘|나흘)\s*(?:간|동안)(?=\s|$|에)/)) {
      spans.push({ 하루: 1, 이틀: 2, 사흘: 3, 나흘: 4 }[s[2]]);
    }
    if (spans.length > 1) invalid('기간 길이는 하나만 입력해 주세요. 예: “내일부터 3일간 휴가”.');
    if (spans.length) span = spans[0];
    if (span != null && (span < 1 || span > 366)) invalid('기간은 1~366일로 입력해 주세요.');

    // ---- 날짜: 날짜는 두 개까지("오늘부터 1월 1일까지"). 둘째 날짜는 첫 날짜에 "부터/까지"가 붙었을 때만 읽습니다.
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const SUF = '(?=\\s|$|에|까지|부터)';
    const ymd = (y, mo, d) => (validDate(y, mo, d) ? new Date(y, mo - 1, d) : null);
    const nextMD = (mo, d, floor) => { // 연도가 없으면 floor 이후로 가장 가까운 날
      if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
      for (let year = floor.getFullYear(); year <= floor.getFullYear() + 8; year++) {
        if (!validDate(year, mo, d)) continue;
        const candidate = new Date(year, mo - 1, d);
        if (candidate >= floor) return candidate;
      }
      return null;
    };
    const nextDay = (day, floor) => { // 달이 없으면 floor 이후로 가장 가까운 그 날짜
      if (day < 1 || day > 31) return null;
      for (let offset = 0; offset <= 12; offset++) {
        const month = new Date(floor.getFullYear(), floor.getMonth() + offset, 1);
        if (!validDate(month.getFullYear(), month.getMonth() + 1, day)) continue;
        const candidate = new Date(month.getFullYear(), month.getMonth(), day);
        if (candidate >= floor) return candidate;
      }
      return null;
    };
    const nextDow = (dow, floor) => addDays(floor, (dow - floor.getDay() + 7) % 7);
    const nthDow = (y, m0, dow, nth) => { // y년 m0(0~11)월의 nth번째(-1은 마지막) dow요일, 없으면 null
      if (!(m0 >= 0 && m0 <= 11)) return null;
      if (nth < 0) { const last = new Date(y, m0 + 1, 0); return addDays(last, -((last.getDay() - dow + 7) % 7)); }
      const first = new Date(y, m0, 1);
      const d = addDays(first, (dow - first.getDay() + 7) % 7 + (nth - 1) * 7);
      return d.getMonth() === m0 ? d : null;
    };
    // 날짜 표현 하나를 지우고 { mark: 뒤에 붙은 '부터'|'까지'|null, at(floor) } 를 돌려줍니다.
    const grab = (re) => {
      const g = rest.match(re);
      if (!g) return null;
      const after = rest.slice(g.index + g[0].length).match(/^\s*(부터|까지)/);
      g.mark = after ? after[1] : null;
      rest = rest.slice(0, g.index) + ' ' + rest.slice(g.index + g[0].length);
      return g;
    };
    const fixed = (g, d, type = 'fixed') => ({ mark: g.mark, type, at: () => d });
    const addMonths = (d, n) => { // 같은 날짜, 없는 날은 그 달 마지막 날
      const last = new Date(d.getFullYear(), d.getMonth() + n + 1, 0).getDate();
      return new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), last));
    };
    const COUNT = { 한: 1, 두: 2, 세: 3, 네: 4, 일: 1 };
    const readDate = () => {
      let g;
      if ((g = grab(/(\d{4})[-./](\d{1,2})[-./](\d{1,2})/))) return fixed(g, ymd(+g[1], +g[2], +g[3]));
      if ((g = grab(/(\d{4})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일/))) return fixed(g, ymd(+g[1], +g[2], +g[3]));
      // 한 번만 있는 N번째 요일: 다음달 첫째 주 월요일, 12월 마지막 주 금요일, (달 없이) 둘째 화요일
      if ((g = grab(new RegExp(`(?<![가-힣\\d])(?:(이번|다음|다다음)\\s*달\\s*|(\\d{1,2})\\s*월\\s*)?${NTH_DOW}`)))) {
        const nth = nthNumber(g[3]), dow = DOW.indexOf(g[4]);
        if (g[1]) {
          const month = new Date(today.getFullYear(), today.getMonth() + { 이번: 0, 다음: 1, 다다음: 2 }[g[1]], 1);
          return fixed(g, nthDow(month.getFullYear(), month.getMonth(), dow, nth));
        }
        const mo = g[2] ? +g[2] : null; // 달을 쓰면 지나지 않은 가장 가까운 해, 안 쓰면 가장 가까운 달
        return { mark: g.mark, type: 'nth', at: (floor) => {
          for (let k = 0; k <= (mo ? 8 : 12); k++) {
            const month = mo ? new Date(floor.getFullYear() + k, mo - 1, 1) : new Date(floor.getFullYear(), floor.getMonth() + k, 1);
            const d = mo && (mo < 1 || mo > 12) ? null : nthDow(month.getFullYear(), month.getMonth(), dow, nth);
            if (d && d >= floor) return d;
          }
          return null;
        } };
      }
      if ((g = grab(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/))) { const mo = +g[1], d = +g[2]; return { mark: g.mark, type: 'md', at: (floor) => nextMD(mo, d, floor) }; }
      if ((g = grab(new RegExp(`(^|\\s)(오늘|내일|모레|글피|어제|그저께)${SUF}`)))) {
        // "오늘"을 직접 썼는지 기억합니다: 이미 지난 시각이면 내일로 옮기지 않고 경고만 합니다(0.1.9).
        return { ...fixed(g, addDays(today, { 오늘: 0, 내일: 1, 모레: 2, 글피: 3, 어제: -1, 그저께: -2 }[g[2]])), today: g[2] === '오늘' };
      }
      if ((g = grab(/(\d+)\s*일\s*(뒤|후)/))) return fixed(g, addDays(today, +g[1]));
      if ((g = grab(/(\d+)\s*주\s*(뒤|후)/))) return fixed(g, addDays(today, +g[1] * 7));
      if ((g = grab(new RegExp(`(^|\\s)(이틀|사흘|나흘)\\s*(뒤|후)${SUF}`)))) return fixed(g, addDays(today, { 이틀: 2, 사흘: 3, 나흘: 4 }[g[2]]));
      if ((g = grab(new RegExp(`(^|\\s)(?:일주일|한\\s*주)\\s*(뒤|후)${SUF}`)))) return fixed(g, addDays(today, 7));
      if ((g = grab(new RegExp(`(^|\\s)(\\d+|한|두|세|네)\\s*(?:달|개월)\\s*(뒤|후)${SUF}`)))) return fixed(g, addMonths(today, COUNT[g[2]] || +g[2]));
      if ((g = grab(new RegExp(`(^|\\s)(\\d+|일|한)\\s*(?:년|해)\\s*(뒤|후)${SUF}`)))) return fixed(g, addMonths(today, 12 * (COUNT[g[2]] || +g[2])));
      if ((g = grab(/(이번|다음|다다음)\s*주\s*([일월화수목금토])\s*요일?/))) {
        // 주의 첫날(설정의 주 시작일)부터 셉니다. 월요일 시작이면 "이번주 일요일"은 다가오는 일요일입니다.
        const base = addDays(today, -((today.getDay() - weekStart + 7) % 7) + { 이번: 0, 다음: 7, 다다음: 14 }[g[1]]);
        const day = addDays(base, (DOW.indexOf(g[2]) - weekStart + 7) % 7);
        // 일요일 시작 주에서도 "이번 주 일요일"은 "일요일"과 같은 다가오는 일요일입니다(0.1.9, 2026-12-12 결정).
        // 지난 일요일(그 주 첫날)로 읽지 않고, 오늘이 일요일이면 오늘입니다. 다음 주·다다음 주도 여기서 1주·2주 뒤입니다.
        return fixed(g, weekStart === 0 && g[2] === '일' && today.getDay() !== 0 ? addDays(day, 7) : day);
      }
      if ((g = grab(/(이번|다음)\s*달\s*(\d{1,2})\s*일/))) {
        const target = new Date(today.getFullYear(), today.getMonth() + (g[1] === '다음' ? 1 : 0), 1);
        return fixed(g, ymd(target.getFullYear(), target.getMonth() + 1, +g[2]));
      }
      if ((g = grab(new RegExp(`(^|\\s)(?:(이번|다음|다다음)\\s*달\\s*)?말일${SUF}`)))) {
        const off = { 다음: 1, 다다음: 2 }[g[2]] || 0; // 그 달 마지막 날
        return fixed(g, new Date(today.getFullYear(), today.getMonth() + off + 1, 0));
      }
      // "연말까지"는 12월 31일 마감. "까지" 없는 "연말"은 기간이 애매해 경고만 하고, "연말 정산"은 연말정산(세금)입니다.
      if ((g = grab(/(^|\s)연말(?!\s*정산)(?=\s*까지)/))) return fixed(g, new Date(today.getFullYear(), 11, 31));
      // "올해 말까지"는 12월 31일 마감. "까지" 없는 "올해 말"은 기간이 애매해 경고만 합니다.
      if ((g = grab(/(^|\s)올해\s*말(?=\s*까지)/))) return fixed(g, new Date(today.getFullYear(), 11, 31));
      if ((g = grab(new RegExp(`(^|\\s)(다다음|다음)\\s*주${SUF}`)))) return fixed(g, addDays(today, g[2] === '다음' ? 7 : 14));
      if ((g = grab(/([일월화수목금토])\s*요일/))) { const dow = DOW.indexOf(g[1]); return { mark: g.mark, type: 'dow', at: (floor) => nextDow(dow, floor) }; }
      if ((g = grab(new RegExp(`(^|\\s)(\\d{1,2})[/.](\\d{1,2})(?!\\s*[시분\\d:])${SUF}`)))) { const mo = +g[2], d = +g[3]; return { mark: g.mark, type: 'md', at: (floor) => nextMD(mo, d, floor) }; }
      // "1일 1커밋"·"1일 2식"처럼 바로 뒤에 숫자가 오면 날짜가 아니라 제목입니다(시각은 이미 빼고 읽음).
      if ((g = grab(new RegExp(`(^|\\s)(\\d{1,2})\\s*일(?!\\s*\\d)${SUF}`)))) { const day = +g[2]; return { mark: g.mark, type: 'day', at: (floor) => nextDay(day, floor) }; }
      return null;
    };
    let date = null;
    let fromOnly = false; // "내일부터 휴가"처럼 끝 날짜 없이 "부터"만 있음
    let until = null;    // 반복 종료일
    let rangeEnd = null; // 반복 없는 여러 날 일정의 마지막 날
    // "12/25 금요일", "금요일 12/25", "25일(금요일)"처럼 숫자로 쓴 날짜 바로 옆의 요일은 그 날짜를 덧붙여 설명한 말입니다.
    // 날짜를 읽고 요일은 지우며, 서로 다르면 아래에서 경고합니다. 전에는 요일이 먼저 읽혀 다른 날에 조용히 저장됐습니다.
    let besideDows = [];
    {
      const before = rest;
      const NUM = '\\d{4}[-./]\\d{1,2}[-./]\\d{1,2}|(?:\\d{4}\\s*년\\s*)?\\d{1,2}\\s*월\\s*\\d{1,2}\\s*일|\\d{1,2}[/.]\\d{1,2}|\\d{1,2}\\s*일';
      const DAY = '\\(?([일월화수목금토])\\s*요일\\)?';
      const END = '(?=\\s|$|에|까지|부터|~)';
      const keep = (num, day) => {
        // "금요일 1.5 버전"처럼 점을 쓴 숫자는 버전일 수 있어, 요일이 맞을 때만 날짜로 봅니다.
        const dot = num.match(/^(\d{1,2})\.(\d{1,2})$/);
        const d = dot && nextMD(+dot[1], +dot[2], today);
        if (dot && (!d || d.getDay() !== DOW.indexOf(day))) return false;
        besideDows.push(day);
        return true;
      };
      rest = rest
        .replace(new RegExp(`(^|\\s)(${NUM})\\s*${DAY}${END}`, 'g'), (all, pre, num, day) => (keep(num, day) ? pre + num : all))
        .replace(new RegExp(`(^|\\s)${DAY}\\s*\\(?(${NUM})\\)?${END}`, 'g'), (all, pre, day, num, at, str) =>
          (!/(?:주|째)$/.test(str.slice(0, at)) && keep(num, day) ? pre + num : all));
      if (besideDows.length) {
        const cleaned = rest;
        const d = readDate();
        rest = d && d.type !== 'dow' && d.at(today) ? cleaned : before; // "금요일 1일 1식"처럼 날짜로 읽히지 않는 숫자면 되돌림
        if (rest === before) besideDows = [];
      }
    }
    // 한 글자 요일은 시각이 함께 있을 때만 그 요일로 읽습니다(0.1.9, 2026-12-12 결정). "금 시세 확인"·"일 늦잠"처럼
    // 시각이 없으면 제목일 수 있어 지금처럼 둡니다. 읽은 뒤에는 "금요일"과 같은 규칙(다가오는 그 요일, 오늘이면 오늘)입니다.
    // 다른 날짜("금 12/25 3시")나 날짜를 정한 반복("금 매달 5일")이 있으면 그쪽이 우선이고, 한 글자는 쓴 그대로 제목에 둡니다.
    if (leadDow && times.length && repeatDow == null && repeatDay == null && !repeatDays && !lastDay) {
      const before = rest;
      const other = readDate();
      rest = before;
      if (!other) {
        rest = rest.replace(new RegExp(`^(\\s*)${leadDow}(?=\\s)`), `$1${leadDow}요일`);
        if (rest !== before) leadRead = leadDow;
      }
    }
    const first = readDate();
    const second = first && first.mark ? readDate() : null;
    // ---- 주 없이 쓴 요일 범위: 매주 반복인지 다가오는 한 번인지(0.1.9). 토·일이 들어가면 기본은 한 번("주말"과 같은 규칙),
    // 평일끼리는 기본이 매주입니다. 미리보기의 "매주 / 이번 한 번" 버튼으로 고른 값(options.dayRange)이 같은 범위면 그 값을 따릅니다.
    // 다른 날짜("12월 31일까지 …")나 기간 길이가 같이 있으면 반복 기간이라 고르지 않고 매주입니다.
    if (bareRange && !first && span == null && out.repeat === 'weekly' && !out.invalid) {
      const pick = options && options.dayRange;
      const chosen = pick && pick.text === bareRange.text && (pick.mode === 'once' || pick.mode === 'weekly') ? pick.mode : null;
      bareRange.mode = chosen || (bareRange.weekend ? 'once' : 'weekly');
      out.dayRange = { text: bareRange.text, mode: bareRange.mode };
      if (bareRange.mode === 'once') {
        // 시작 요일이 오늘이면 오늘부터, 아니면 그 뒤 첫 날부터 범위의 날 수만큼. 시각이 있으면 아래 기간 + 시각 규칙을 따릅니다.
        date = nextDow(bareRange.from, today);
        if (bareRange.days > 1) rangeEnd = addDays(date, bareRange.days - 1);
        out.repeat = 'none';
        out.repeatInterval = 1;
        repeatDays = null;
        repeatDow = null;
      }
    }
    if (span != null && (second || (first && first.mark === '까지'))) {
      invalid('기간 길이는 “12월 3일부터 3박 4일”처럼 시작 날짜와 함께 입력해 주세요.');
    }
    if (second) {
      const [from, to] = first.mark === '까지' || second.mark === '부터' ? [second, first] : [first, second];
      if (from.mark === '까지' || to.mark === '부터') invalid('기간은 “오늘부터 1월 1일까지”처럼 “부터”와 “까지”를 붙여 입력해 주세요.');
      date = from.at(today);
      const last = date && to.at(date);
      if (!date || !last) invalid();
      else if (last < date) invalid('끝 날짜가 시작 날짜보다 빨라요. 날짜를 확인해 주세요.');
      else if (out.repeat !== 'none') until = last;
      else rangeEnd = last;
    } else if (first) {
      const d = first.at(today);
      // "매주 월요일까지 보고", "매달 25일까지 카드값"은 마감처럼 그날 반복합니다(반복 종료일이 아님).
      const deadline = first.mark === '까지' && (
        (out.repeat === 'weekly' && first.type === 'dow' && repeatDow == null) ||
        (out.repeat === 'monthly' && first.type === 'day' && repeatDay == null) ||
        (out.repeat === 'yearly' && first.type === 'md'));
      if (first.mark === '부터' && out.repeat === 'none' && span == null) fromOnly = true;
      if (!d) invalid();
      else if (out.repeat !== 'none' && first.mark === '까지' && !deadline) {
        if (d < today) invalid('끝 날짜가 시작 날짜보다 빨라요. 날짜를 확인해 주세요.');
        else until = d; // "1월 1일까지 매일" → 오늘부터 1월 1일까지
      } else date = d;
    }
    // 기간 길이: 시작일(없으면 오늘)부터 N일. 반복이면 그 마지막 날이 반복 종료일입니다.
    if (span != null && !out.invalid) {
      const startDay = date || today;
      const last = addDays(startDay, span - 1);
      if (out.repeat !== 'none') until = last;
      else { date = startDay; rangeEnd = last; }
    }
    // 기간 + 시각 하나 = 기간 안에 매일 그 시각(0.1.8). "12월 24일부터 26일까지 10시 학회", "다음 주 월~금 9시 출근",
    // "내일부터 3일간 9시 교육". 하루뿐이면 일정 하나입니다. 양 끝에 시각을 따로 쓴 경우는 위의 시간 범위 검사에서 막습니다.
    // 주말과 월초·월중·월말은 그 기간의 어느 날인지 알 수 없어 지금처럼 막습니다.
    if (rangeEnd && startMin != null && force !== 'todo' && !out.invalid) {
      const fuzzyPeriod = periodDays && date && +date === +periodDays[0] && +rangeEnd === +periodDays[1];
      if (weekendRange) invalid('주말 중 어느 날인지 알 수 없어요. “토요일 3시 …”처럼 요일로 입력해 주세요.');
      else if (fuzzyPeriod) invalid('월초·월중·월말에 시각을 붙이면 어느 날인지 알 수 없어요. “5일 3시 …”처럼 날짜를 넣거나, 기간 안에 매일이면 “1일부터 10일까지 3시 …”처럼 입력해 주세요.');
      else if (+rangeEnd === +date) rangeEnd = null;
      else { out.repeat = 'daily'; out.repeatInterval = 1; until = rangeEnd; rangeEnd = null; }
    }
    // 반복의 첫 회차: "매주 금요일"은 시작일 이후 첫 금요일, "매달 15일"은 시작일 이후 첫 15일
    if (out.repeat !== 'none' && !out.invalid) {
      let base = date || today;
      if (repeatDow != null) base = nextDow(repeatDow, base);
      if (repeatDay != null) base = nextDay(repeatDay, base);
      if (repeatDays) { let i = 0; while (i < 7 && !repeatDays.includes(addDays(base, i).getDay())) i++; base = addDays(base, i); }
      if (lastDay) base = new Date(base.getFullYear(), base.getMonth() + 1, 0);
      if (!base) invalid();
      else {
        date = base;
        if (until && until < date) invalid('반복 기간 안에 해당 날짜가 없어요. 시작이나 끝 날짜를 확인해 주세요.');
      }
    }
    const hasTime = startMin != null;
    if (weekendDay && !hasTime) out.allDay = true; // 주말은 일정이면 종일(할 일이면 그날 마감)

    // ---- 제목 정리: 남은 조사·연결 기호 제거
    let title = rest
      .replace(/(^|\s)(부터|까지|~|-|–|에는|에)(?=\s|$)/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    title = title.replace(/^(에|에는)\s+/, '');
    out.title = title;
    out.empty = !title;

    if ((date && !Number.isFinite(date.getTime())) || (dur != null && !Number.isFinite(dur))) invalid();
    if (out.invalid) { out.title = String(input || '').trim(); return out; }
    // 날짜처럼 보이지만 읽지 못한 말이 제목에 남았으면 막지는 않고 미리보기에서 알립니다.
    const unread = title.match(/(^|\s)((?:이번|다음|다다음|저번|지난)\s*(?:주(?:말)?|달)|주말|말일|월말|월초|연말(?!\s*정산)|올해\s*말|연초|\d+\s*일\s*(?:간|동안)|[일월화수목금토]요일|매일|매주|매달|매월|매년|격주|오늘|내일|모레|글피|어제|[월화수목금토일]{3,}|화목|월수|월금|수금|토일|월화|목금|금토|화수)(?=\s|$|에|까지|부터|마다)/);
    // "월부터 회의"처럼 범위가 아닌 곳의 한 글자 요일은 날짜로 읽지 않고 쓰는 법을 알려 줍니다("일부터"의 일은 업무일 수 있어 뺌).
    const loneDay = title.match(/(^|\s)([월화수목금토])(부터|까지)(?=\s|$)/);
    // "월수금"처럼 요일만 붙여 쓴 말은 매주 반복으로 쓰는 법을 함께 알려 줍니다. 받침이 있으면 "은", 없으면 "는"입니다.
    const dayWord = unread && /^[월화수목금토일]+$/.test(unread[2]) ? unread[2] : null;
    const topic = (w) => ((w.charCodeAt(w.length - 1) - 0xac00) % 28 ? '은' : '는');
    // "월 수 금 9시 헬스"처럼 띄어 쓴 요일 여러 개도 같습니다. 시각이 없으면 "금 일 정리"처럼 제목일 수 있어 알리지 않습니다.
    const daysApart = hasTime ? (title.match(/(?:^|\s)([일월화수목금토](?:\s[일월화수목금토])+)(?=\s|$)/) || [])[1] : null;
    if (holidayWarning) out.warning = holidayWarning;
    else if (dayWord) out.warning = `“${dayWord}”${topic(dayWord)} 날짜로 읽지 못했어요. 매주 반복이면 “매주 ${dayWord} …”처럼 써 주세요.`;
    else if (daysApart) out.warning = `“${daysApart}”${topic(daysApart)} 날짜로 읽지 못했어요. 매주 반복이면 “매주 ${daysApart.replace(/\s/g, '')} …”처럼 써 주세요.`;
    else if (loneDay) out.warning = `“${loneDay[2]}${loneDay[3]}”는 날짜로 읽지 못했어요. 요일이면 “${loneDay[2]}요일${loneDay[3]} …”처럼 써 주세요.`;
    else if (unread) out.warning = `날짜로 읽지 못한 말: “${unread[2]}”. 날짜를 확인해 주세요.`;
    else if (fromOnly) out.warning = '“부터”만 있고 끝 날짜가 없어요. 기간이면 “…까지”도 넣어 주세요.';
    // 날짜 옆에 덧붙인 요일이 그 날짜(기간이면 양 끝)의 요일과 다르면 알립니다.
    const wrongDow = date && besideDows.find((day) => ![date, rangeEnd, until].some((d) => d && DOW[d.getDay()] === day));
    if (wrongDow) out.warning = `${out.warning ? out.warning + ' ' : ''}${date.getMonth() + 1}월 ${date.getDate()}일은 ${DOW[date.getDay()]}요일이에요. 쓰신 “${wrongDow}요일”과 달라요.`;
    if (repeatDays) out.repeatWeekdays = repeatDays;
    if (lastDay) out.repeatLastDay = true;
    // 시각 없는 반복은 반복 할 일, 시각이 있거나 종일인 반복은 일정입니다(12/4 결정).
    // 월초·월중·월말 기간 하나만 있으면 지정이 없을 때 마지막 날 마감 할 일입니다(종일·시각이 있으면 일정).
    const periodSpan = !!(periodDays && date && rangeEnd && +date === +periodDays[0] && +rangeEnd === +periodDays[1]);
    out.kind = force || (out.allDay || hasTime || (rangeEnd && !periodSpan) ? 'event' : 'todo');
    if (out.kind === 'event') {
      let d = date || today;
      // 자정을 넘긴 새벽(5시 전)에 날짜 없이(또는 "오늘") "밤 12시·1~4시"를 쓰면, 그 시각이 아직 지나지 않았을 때는
      // 다음 날 밤이 아니라 지금 지나고 있는 이 밤입니다. 예: 0시 30분에 "밤 1시" → 30분 뒤.
      if (times.length && times[0].mer === '밤' && startMin >= 1440 && now.getHours() < 5 && (!date || +date === +today)) {
        const tonight = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 0, startMin - 1440);
        if (tonight.getTime() >= now.getTime() - 60 * 1000) d = addDays(d, -1);
      }
      // 이미 지난 시각(0.1.9): 날짜 없이 쓴 시각이 이번 분보다 이르면 내일로 잡고 미리보기에서 알립니다.
      // "오늘"을 직접 쓰면 그대로 두고 경고만 합니다. 반복의 첫 회차와 기간 안의 시각, 다른 날짜를 쓴 경우는 그대로입니다.
      if (hasTime && !out.allDay && out.repeat === 'none' && !rangeEnd) {
        const at = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, startMin);
        const thisMinute = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), now.getMinutes());
        if (at < thisMinute) {
          if (!date) { d = addDays(d, 1); out.notice = '이미 지난 시각이라 내일로 잡았어요.'; }
          else if (first && first.today && +date === +today) out.warning = (out.warning ? out.warning + ' ' : '') + '이미 지난 시각이에요.';
        }
      }
      out.date = key(d);
      if (out.allDay || !hasTime) {
        out.allDay = true;
        out.timeType = 'allDay';
        out.start = out.date;
        out.end = rangeEnd ? key(rangeEnd) : out.date;
      } else {
        const len = endMin != null ? endMin - startMin : dur != null ? dur : 0;
        out.timeType = len === 0 ? 'point' : 'range';
        const s = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, startMin);
        const e = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, startMin + len);
        if (!Number.isFinite(s.getTime()) || !Number.isFinite(e.getTime()) || e.getFullYear() > 9999) { invalid(); return out; }
        const f = (x) => `${key(x)}T${pad(x.getHours())}:${pad(x.getMinutes())}`;
        out.date = key(s); // 24:00은 다음 날 00:00이므로 날짜 미리보기도 함께 이동합니다.
        out.start = f(s);
        out.end = f(e);
      }
      if (until) out.repeatUntil = key(until);
    } else {
      // 할 일은 마감일 하나: 기간이면 끝 날짜가 마감일입니다. 반복 할 일은 첫 회차가 마감일(시작일)입니다.
      const due = rangeEnd || date;
      out.date = due ? key(due) : null;
      if (periodSpan) out.periodStart = key(date); // 일정으로 바꾸면 이 날부터 마감일까지 종일 일정
      if (until) out.repeatUntil = key(until);
    }
    // 주 없이 쓴 "월~금"은 매주 반복인지 한 주만인지 헷갈리므로, 어느 쪽으로 만드는지와 다른 쪽으로 쓰는 법을 알려 줍니다.
    if (bareRange && (out.repeat === 'weekly' || bareRange.mode === 'once')) {
      const range = bareRange.text;
      if (bareRange.mode === 'once') out.notice = `“${range}”${topic(range)} 다가오는 한 번으로 만들어요. 매주 반복이면 “매주 ${range} …”처럼 써 주세요.`;
      else out.notice = `“${range}”${topic(range)} 매주 반복으로 만들어요. 한 주만이면 “이번 주 ${range} …”, “다음 주 ${range} …”처럼 주를 붙여 주세요.`;
    }
    // 한 글자 요일을 날짜로 읽었으면 미리보기에서 알립니다("일 9시 시작"의 "일"이 일요일이 아니면 바로 알아챌 수 있게).
    // 다른 날짜가 우선이라 요일이 제목에 남았으면(위의 읽지 못한 말 경고) 읽었다고 하지 않습니다.
    if (leadRead && !title.includes(`${leadRead}요일`)) {
      const said = `“${leadRead}”${topic(leadRead)} ${leadRead}요일로 읽었어요.`;
      out.notice = out.notice ? `${out.notice} ${said}` : said;
    }
    // 반복 종료일까지 회차가 하나뿐이면 날짜를 잘못 읽었을 수 있어 미리보기에서 알립니다(막지는 않음).
    if (out.repeat !== 'none' && out.repeatUntil && Recurrence) {
      const event = out.kind === 'event';
      const first = event ? out.start : out.date;
      const series = { id: 'quick', start: first, end: event ? out.end : out.date, allDay: !event || out.allDay, timeType: out.timeType,
        repeat: out.repeat, repeatInterval: out.repeatInterval, repeatUntil: out.repeatUntil,
        repeatWeekdays: out.repeatWeekdays, repeatLastDay: out.repeatLastDay };
      const u = Recurrence.parseLocal(out.repeatUntil);
      const count = Recurrence.occurrencesInRange(series, Recurrence.parseLocal(first.slice(0, 10)),
        new Date(u.getFullYear(), u.getMonth(), u.getDate() + 1)).length;
      if (count === 1) out.warning = (out.warning ? out.warning + ' ' : '') + '반복이 한 번뿐이에요. 날짜를 확인해 주세요.';
    }
    return out;
  }

  const api = { parse };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.QuickAdd = api;
})(typeof window !== 'undefined' ? window : globalThis);
