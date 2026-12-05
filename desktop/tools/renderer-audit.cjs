// Actual renderer/CSP regression checks with isolated synthetic data.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '../renderer');
const server = http.createServer((req, res) => {
  const name = new URL(req.url, 'http://localhost').pathname.slice(1) || 'index.html';
  if (!/^[\w.-]+$/.test(name) || !fs.existsSync(path.join(root, name))) { res.writeHead(404).end(); return; }
  res.setHeader('Content-Type', name.endsWith('.js') ? 'text/javascript; charset=utf-8' : name.endsWith('.css') ? 'text/css' : 'text/html; charset=utf-8');
  res.end(fs.readFileSync(path.join(root, name)));
});
const blank = () => ({ events: [], todos: [], projects: [], categories: [], settings: { taskTrackingSince: '2026-01-01' } });
let browser, failures = 0;
async function scenario(name, fixture, run, native = false) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(({fixture, native}) => {
    window.__persisted = fixture;
    if (native) {
      window.plannerApp = { getVersion: async () => '0.1.1' };
      window.storage = {
        load: async () => fixture,
        save: async value => { window.__persisted = value; return true; },
        info: async () => ({ dataFile: 'fixture/planner-data.json' }),
        listBackups: async () => [{ name: 'backup.json', date: '2026-11-11', time: '120000', counts: {events: 0, todos: 0, projects: 0} }],
        openFolder: async () => 'Synthetic shell failure',
        openBackupFolder: async () => { throw Error('Synthetic shell failure'); },
        backupNow: async () => { throw Error('Synthetic backup failure'); },
        chooseFolder: async () => { throw Error('Synthetic folder failure'); },
        resetFolder: async () => { throw Error('Synthetic reset failure'); },
        restoreBackup: async () => { throw Error('Synthetic restore failure'); },
        onExternalChange: () => {},
        onSaveBackup: cb => { window.__saveBackup = cb; },
      };
    } else localStorage.setItem('planner-data', JSON.stringify(fixture));
  }, {fixture, native});
  try {
    await page.goto('http://127.0.0.1:' + server.address().port);
    await page.waitForSelector('#homeBody .home', {timeout: 4000});
    await run(page);
    assert.deepEqual(errors, [], 'Uncaught renderer errors');
    console.log('PASS', name);
  } catch (error) { failures++; console.error('FAIL', name, error.message, JSON.stringify(errors)); }
  finally { await ctx.close(); }
}
(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined), args: ['--no-sandbox'] });
  await scenario('Malformed settings do not prevent startup/calendar/import', {
    ...blank(), settings: { hiddenCategories: 'not-an-array', weekStart: 99, taskTrackingSince: {} },
  }, async page => {
    await page.locator('[data-nav="calendar"]').click();
    assert.equal(await page.locator('.cell').count(), 42);
    await page.locator('[data-nav="settings"]').click();
    await page.locator('#set-importBox').fill(JSON.stringify({...blank(), settings: { hiddenCategories: 7, weekStart: 'bad' }}));
    await page.locator('#set-import').click(); await page.locator('#set-import').click();
    await page.locator('[data-nav="calendar"]').click();
    assert.equal(await page.locator('.cell').count(), 42);
  });
  await scenario('Malformed memo remains editable and searchable', {
    ...blank(), todos: [{id:'t1', title:'Synthetic task', memo:{bad:true}, due:null}],
    projects:[{id:'p1',title:'Synthetic goal',memo:['bad']}],
    events:[{id:'e1',title:'Synthetic event',memo:17,start:'2026-11-11T10:00',end:'2026-11-11T11:00'}],
  }, async page => {
    await page.locator('[data-nav="todos"]').click();
    await page.locator('#searchBox').fill('not present');
    assert.equal(await page.locator('#todoList .todo').count(), 0);
    await page.locator('[data-nav="goals"]').click();
    await page.locator('[data-nav="calendar"]').click();
  });
  await scenario('Imported goal IDs are treated as data, not CSS selectors', {
    ...blank(), projects:[{id:'goal-"quoted]',title:'Synthetic goal',status:'active'}],
  }, async page => {
    await page.locator('[data-nav="goals"]').click();
    await page.locator('[data-padd]').fill('Synthetic linked task');
    await page.locator('[data-padd]').press('Enter');
    assert.equal(await page.locator('.mini-title').textContent(), 'Synthetic linked task');
    assert(await page.locator('[data-padd]').evaluate(el => el === document.activeElement));
  });
  await scenario('Editing completed event date preserves its completion', {
    ...blank(), events:[{id:'e1',title:'Completed synthetic event',start:'2026-11-11T10:00',end:'2026-11-11T11:00',repeat:'none',doneOn:{'2026-11-11':1794355200000}}],
  }, async page => {
    await page.locator('[data-nav="calendar"]').click();
    await page.locator('#dp-year').selectOption('2026'); await page.locator('#dp-month').selectOption('10');
    await page.locator('.chip', {hasText:'Completed synthetic event'}).first().click();
    await page.locator('#ev-start-date').fill('2026-11-12'); await page.locator('#ev-start-date').dispatchEvent('change');
    await page.locator('#eventForm button[type="submit"]').click();
    assert(await page.locator('.chip.done', {hasText:'Completed synthetic event'}).count());
  });
  await scenario('Editing an event or a task keeps fields this version does not know', {
    ...blank(), settings:{taskTrackingSince:'2099-01-01'},
    events:[{id:'f1',title:'Synthetic future event',start:'2026-11-11T10:00',end:'2026-11-11T11:00',repeat:'weekly',repeatInterval:1,exceptions:[],
      futureField:{note:'synthetic'},futureList:[2,4]}],
    todos:[{id:'t1',title:'Synthetic future task',due:'2026-11-11',done:false,priority:1,futureField:{note:'synthetic'}}],
  }, async page => {
    await page.clock.setFixedTime(new Date('2026-11-10T09:00:00+09:00'));
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('planner-data')));
    await page.locator('[data-nav="calendar"]').click();
    await page.locator('#dp-year').selectOption('2026'); await page.locator('#dp-month').selectOption('10');
    await page.locator('.chip', {hasText:'Synthetic future event'}).first().click();
    await page.locator('#ev-title').fill('Synthetic future event edited');
    await page.locator('#eventForm button[type="submit"]').click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('planner-data')).events[0].title.endsWith('edited'));
    const ev = (await saved()).events[0];
    assert.deepEqual([ev.futureField, ev.futureList], [{note:'synthetic'}, [2,4]], 'Unknown event fields were dropped: ' + JSON.stringify(ev));
    await page.locator('.chip', {hasText:'Synthetic future task'}).first().click();
    await page.locator('#td-title').fill('Synthetic future task edited');
    await page.locator('#todoForm button[type="submit"]').click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('planner-data')).todos[0].title.endsWith('edited'));
    assert.deepEqual((await saved()).todos[0].futureField, {note:'synthetic'}, 'Unknown task fields were dropped');
  });
  await scenario('Saving a moved multi-weekday event keeps unknown fields, aligns the start and moves occurrences per weekday', {
    ...blank(), settings:{taskTrackingSince:'2099-01-01'},
    events:[{id:'m1',title:'Synthetic MWF class',start:'2026-11-02T10:00',end:'2026-11-02T11:00',repeat:'weekly',repeatInterval:1,repeatWeekdays:[1,3,5],
      exceptions:['2026-11-04'],doneOn:{'2026-11-06':1794000000001,'2026-11-09':1794000000002},futureField:{note:'synthetic'},futureList:[2,4]}],
  }, async page => {
    await page.clock.setFixedTime(new Date('2026-11-01T09:00:00+09:00'));
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('planner-data')).events[0]);
    await page.locator('[data-nav="calendar"]').click();
    await page.locator('#dp-year').selectOption('2026'); await page.locator('#dp-month').selectOption('10');
    await page.locator('.cell[data-date="2026-11-02"] .chip', {hasText:'Synthetic MWF class'}).click();
    // 고르지 않은 요일(화요일)로 옮기면 고른 요일 중 첫 날(수요일)로 맞춰 저장
    await page.locator('#ev-start-date').fill('2026-11-10'); await page.locator('#ev-start-date').dispatchEvent('change');
    await page.locator('#eventForm button[type="submit"]').click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('planner-data')).events[0].start !== '2026-11-02T10:00');
    const ev = await saved();
    assert.deepEqual([ev.start, ev.end, ev.repeatWeekdays], ['2026-11-11T10:00', '2026-11-11T11:00', [1,3,5]], 'Start not aligned to a picked weekday');
    assert.deepEqual([ev.futureField, ev.futureList], [{note:'synthetic'}, [2,4]], 'Unknown event fields were dropped: ' + JSON.stringify(ev));
    // 첫 수요일 삭제 → 새 첫 수요일, 첫 금요일 완료 → 새 첫 금요일, 둘째 월요일 완료 → 새 둘째 월요일
    assert.deepEqual(ev.exceptions, ['2026-11-11'], 'Deleted occurrence did not move per weekday');
    assert.deepEqual(ev.doneOn, {'2026-11-13':1794000000001, '2026-11-23':1794000000002}, 'Completions did not move per weekday');
    const chip = date => page.locator(`.cell[data-date="${date}"] .chip`, {hasText:'Synthetic MWF class'});
    assert.deepEqual([await chip('2026-11-11').count(), await chip('2026-11-13').count(), await chip('2026-11-16').count()], [0, 1, 1]);
    assert(await chip('2026-11-13').evaluate(e => e.classList.contains('done')), 'Moved completion not shown on the calendar');
  });
  await scenario('Turning repeat off after deleting the first occurrence keeps the event in calendar and search', {
    // 지난 비반복 일정은 달력에 흐리게(밀린 일) 표시되므로 실행 날짜와 무관하도록 추적 시작일을 미래로 둡니다.
    ...blank(), settings:{taskTrackingSince:'2099-01-01'},
    events:[{id:'w1',title:'Synthetic weekly event',start:'2026-11-11T10:00',end:'2026-11-11T11:00',repeat:'weekly',repeatInterval:1,exceptions:[]}],
  }, async page => {
    await page.locator('[data-nav="calendar"]').click();
    await page.locator('#dp-year').selectOption('2026'); await page.locator('#dp-month').selectOption('10');
    const chips = page.locator('.chip', {hasText:'Synthetic weekly event'});
    const shown = await chips.count();
    await chips.first().click(); // 11/11 첫 회차
    await page.locator('#ev-delete-one').click();
    assert.equal(await chips.count(), shown - 1);
    await chips.first().click(); // 11/18 회차에서 반복 끄기
    await page.locator('#ev-repeat').selectOption('none');
    await page.locator('#eventForm button[type="submit"]').click();
    assert.equal(await chips.count(), 1, 'Event disappeared after turning repeat off');
    await page.locator('#searchBox').fill('Synthetic weekly');
    assert.equal(await chips.count(), 1, 'Event missing from search');
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('planner-data')).events[0].repeat === 'none');
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('planner-data')).events[0].exceptions), [], 'Stale exceptions saved');
  });
  await scenario('Moving a weekly series to another weekday keeps its deleted and completed occurrences', {
    ...blank(), settings:{taskTrackingSince:'2099-01-01'},
    events:[{id:'w2',title:'Synthetic moved series',start:'2026-11-02T10:00',end:'2026-11-02T11:00',repeat:'weekly',repeatInterval:1,
      exceptions:['2026-11-16'],doneOn:{'2026-11-09':1794355200000}}],
  }, async page => {
    await page.locator('[data-nav="calendar"]').click();
    await page.locator('#dp-year').selectOption('2026'); await page.locator('#dp-month').selectOption('10');
    await page.locator('.chip', {hasText:'Synthetic moved series'}).first().click();
    await page.locator('#ev-start-date').fill('2026-11-03'); await page.locator('#ev-start-date').dispatchEvent('change');
    await page.locator('#eventForm button[type="submit"]').click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('planner-data')).events[0].start.startsWith('2026-11-03'));
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('planner-data')).events[0]);
    assert.deepEqual(saved.exceptions, ['2026-11-17']);
    assert.deepEqual(Object.keys(saved.doneOn), ['2026-11-10']);
    assert.equal(await page.locator('.cell[data-date="2026-11-17"] .chip', {hasText:'Synthetic moved series'}).count(), 0, 'Deleted occurrence came back');
    assert.equal(await page.locator('.cell[data-date="2026-11-10"] .chip.done', {hasText:'Synthetic moved series'}).count(), 1, 'Completion lost');
  });
  {
    // 실행 날짜 기준 이틀 전, 체크하지 않은 일정(지난 일정)
    const d = new Date(); d.setDate(d.getDate() - 2);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    await scenario('An unchecked past event stays dimmed on the calendar and in the home backlog', {
      ...blank(), events:[{id:'p1',title:'Synthetic missed event',start:key + 'T10:00',end:key + 'T11:00',repeat:'none'},
        {id:'p2',title:'Synthetic checked event',start:key + 'T12:00',end:key + 'T13:00',repeat:'none',doneOn:{[key]:1794355200000}}],
    }, async page => {
      assert(await page.locator('#homeBody .late', {hasText:'Synthetic missed event'}).count(), 'Missing from the home backlog');
      await page.locator('[data-nav="calendar"]').click();
      await page.locator('#dp-year').selectOption(String(d.getFullYear())); await page.locator('#dp-month').selectOption(String(d.getMonth()));
      const missed = page.locator(`.cell[data-date="${key}"] .chip`, {hasText:'Synthetic missed event'});
      assert.equal(await missed.count(), 1, 'Past event hidden from the month view');
      assert.match(await missed.getAttribute('class'), /\bpast\b/);
      assert(Number(await missed.evaluate(el => getComputedStyle(el).opacity)) < 0.7, 'Past event is not dimmed');
      const checked = page.locator(`.cell[data-date="${key}"] .chip`, {hasText:'Synthetic checked event'});
      assert.doesNotMatch(await checked.getAttribute('class'), /\bpast\b/);
      await page.locator('[data-view="day"]').click();
      await page.locator('#dp-year').selectOption(String(d.getFullYear())); await page.locator('#dp-month').selectOption(String(d.getMonth()));
      await page.locator('#dp-day').selectOption(String(d.getDate()));
      assert.equal(await page.locator('.tg-event.past', {hasText:'Synthetic missed event'}).count(), 1, 'Past event hidden from the day view');
      assert.equal(await page.locator('.tg-event.past', {hasText:'Synthetic checked event'}).count(), 0);
    });
  }
  await scenario('Quick add uses the Monday week start for "this week Sunday"', {...blank(), settings:{taskTrackingSince:'2099-01-01', weekStart:1}}, async page => {
    await page.clock.setFixedTime(new Date('2026-11-04T14:00:00+09:00')); // 수요일(일요일에는 두 설정의 답이 같음)
    await page.locator('#quickOpen').click();
    await page.locator('#quickInput').fill('이번주 일요일 종일 Synthetic hike');
    await page.locator('#quickOk').click();
    await page.waitForFunction(() => (JSON.parse(localStorage.getItem('planner-data')).events || []).length === 1);
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('planner-data')).events[0].start), '2026-11-08');
  });
  await scenario('Quick add saves repeats with an end date and reads 담주·금욜', blank(), async page => {
    await page.clock.setFixedTime(new Date('2026-12-02T15:00:00+09:00')); // 수요일
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('planner-data')));
    await page.locator('#quickOpen').click();
    await page.locator('#quickInput').fill('오늘부터 1월1일까지 매일 7시에 Synthetic wake');
    const preview = await page.locator('#quickPreview').textContent();
    assert(preview.includes('매일 반복') && preview.includes('1/1'), 'Repeat missing from preview: ' + preview);
    await page.locator('#quickOk').click();
    await page.waitForFunction(() => (JSON.parse(localStorage.getItem('planner-data')).events || []).length === 1);
    const ev = (await saved()).events[0];
    assert.deepEqual([ev.title, ev.start, ev.repeat, ev.repeatInterval, ev.repeatUntil], ['Synthetic wake', '2026-12-02T07:00', 'daily', 1, '2027-01-01']);
    await page.locator('#quickOpen').click();
    await page.locator('#quickInput').fill('담주 금욜까지 Synthetic report');
    assert((await page.locator('#quickPreview').textContent()).includes('12/11'), 'Next-week Friday not read');
    await page.locator('#quickOk').click();
    await page.waitForFunction(() => (JSON.parse(localStorage.getItem('planner-data')).todos || []).some(t => t.title === 'Synthetic report'));
    assert.equal((await saved()).todos.find(t => t.title === 'Synthetic report').due, '2026-12-11');
    await page.locator('#quickOpen').click();
    // 반복도 할 일로 만들 수 있지만(12/4 결정 3), 시각이 있는 반복은 할 일로 바꿀 수 없어요.
    await page.locator('#quickInput').fill('매일 9시 Synthetic habit');
    await page.locator('[data-qkind="todo"]').click();
    assert(await page.locator('#quickOk').isDisabled(), 'A timed repeat was allowed as a task');
    assert((await page.locator('#quickPreview').textContent()).includes('시간을 지정한'));
    await page.locator('[data-qkind="auto"]').click();
    await page.locator('#quickInput').fill('주말 Synthetic groceries');
    const weekend = await page.locator('#quickPreview').textContent();
    assert(weekend.includes('12/5') && weekend.includes('12/6') && weekend.includes('종일'), 'Weekend not read as Sat–Sun: ' + weekend);
    assert.equal(await page.locator('#quickPreview .qk-warning').count(), 0, 'A read weekend must not warn');
    // 월초 = 1~10일(이미 시작했으면 오늘부터). 지정이 없으면 10일 마감 할 일, 종일·일정이면 기간 종일 일정.
    await page.locator('#quickInput').fill('월초 Synthetic groceries');
    const monthStart = await page.locator('#quickPreview').textContent();
    assert(monthStart.startsWith('할 일') && monthStart.includes('12/10') && !monthStart.includes('종일'), '월초 not a task due on the 10th: ' + monthStart);
    assert.equal(await page.locator('#quickPreview .qk-warning').count(), 0, 'A read 월초 must not warn');
    await page.locator('#quickInput').fill('월초 종일 Synthetic groceries');
    const allDayStart = await page.locator('#quickPreview').textContent();
    assert(allDayStart.startsWith('일정') && allDayStart.includes('12/2') && allDayStart.includes('12/10') && allDayStart.includes('종일'), '월초 종일 not the 1st-10th: ' + allDayStart);
    await page.locator('#quickInput').fill('월초 Synthetic groceries');
    await page.locator('[data-qkind="event"]').click();
    const toggled = await page.locator('#quickPreview').textContent();
    assert(toggled.includes('12/2') && toggled.includes('12/10') && toggled.includes('종일'), 'Switching 월초 to an event lost the period: ' + toggled);
    await page.locator('[data-qkind="auto"]').click();
    await page.locator('#quickInput').fill('연초 Synthetic groceries');
    assert(!(await page.locator('#quickOk').isDisabled()), 'An unread word must warn, not block');
    assert.equal(await page.locator('#quickPreview .qk-warning').textContent(), '날짜로 읽지 못한 말: “연초”. 날짜를 확인해 주세요.');
    // 0.1.8: 요일만 붙여 쓴 "월수금"은 경고에 쓰는 법을 함께 보여 주고, 안내의 예시는 하나씩 따옴표로 묶어요.
    await page.locator('#quickInput').fill('월수금 Synthetic gym');
    assert(!(await page.locator('#quickOk').isDisabled()), '월수금 must warn, not block');
    assert.equal(await page.locator('#quickPreview .qk-warning').textContent(), '“월수금”은 날짜로 읽지 못했어요. 매주 반복이면 “매주 월수금 …”처럼 써 주세요.');
    // 0.1.8 사용자 결정: 안내는 늘 보이지 않게 "설명서"로 접어 두고, 읽고 싶을 때만 펼쳐요. 창을 다시 열면 다시 접혀요.
    assert.equal(await page.locator('#quickDialog .note').count(), 0, 'The long always-visible help must be gone');
    assert(await page.locator('#quickGuide dl').isHidden(), 'The guide must start folded');
    await page.locator('#quickGuide summary').click();
    assert(await page.locator('#quickGuide dl').isVisible(), 'Clicking 설명서 must open the guide');
    const help = await page.locator('#quickGuide').textContent();
    for (const e of ['“매일 7시 기상”', '“매주 월요일”', '“매주 월수금”', '“평일마다”', '“월~금 9시 출근” (매주)', '“오늘부터 1월 1일까지”', '“다음 주 월~금 출장” (그 주만)'])
      assert(help.replace(/\s+/g, ' ').includes(e), `Quick add guide lacks ${e}: ${help}`);
    const rowLefts = await page.locator('#quickGuide dt').evaluateAll(els => els.map(e => Math.round(e.getBoundingClientRect().left)));
    assert.equal(new Set(rowLefts).size, 1, 'Guide labels must line up in one column');
    const rowEnds = await page.locator('#quickGuide dd').evaluateAll(els => els.map(e => e.textContent.trim()));
    assert(rowEnds.every(t => t.endsWith(' 등')), 'Every guide row must end with 등: ' + rowEnds.join(' | '));
    await page.locator('#quickCancel').click();
    await page.locator('#quickOpen').click();
    assert(await page.locator('#quickGuide dl').isHidden(), 'The guide must be folded again when the dialog reopens');
    // 일정으로 바꿔 저장하면 기간 종일 일정, 지정 없이 저장하면 말일 마감 할 일
    await page.locator('#quickInput').fill('월중 Synthetic period event');
    await page.locator('[data-qkind="event"]').click();
    await page.locator('#quickOk').click();
    await page.waitForFunction(() => (JSON.parse(localStorage.getItem('planner-data')).events || []).some(e => e.title === 'Synthetic period event'));
    const pe = (await saved()).events.find(e => e.title === 'Synthetic period event');
    assert.deepEqual([pe.allDay, pe.start, pe.end, 'periodStart' in pe], [true, '2026-12-11', '2026-12-20', false]);
    await page.locator('#quickOpen').click();
    await page.locator('#quickInput').fill('월말 Synthetic period task');
    await page.locator('#quickOk').click();
    await page.waitForFunction(() => (JSON.parse(localStorage.getItem('planner-data')).todos || []).some(t => t.title === 'Synthetic period task'));
    const pt = (await saved()).todos.find(t => t.title === 'Synthetic period task');
    assert.deepEqual([pt.due, 'periodStart' in pt, 'repeat' in pt], ['2026-12-31', false, false]);
  });
  await scenario('Quick add makes untimed repeats repeating tasks and reads 월수금·평일마다·말일', blank(), async page => {
    await page.clock.setFixedTime(new Date('2026-11-04T14:00:00+09:00')); // 수요일, 이번 달은 30일까지
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('planner-data')));
    const add = async (text, kind) => {
      await page.locator('#quickOpen').click();
      await page.locator('#quickInput').fill(text);
      if (kind) await page.locator(`[data-qkind="${kind}"]`).click();
      const preview = await page.locator('#quickPreview').textContent();
      assert(!(await page.locator('#quickOk').isDisabled()), `"${text}" blocked: ${preview}`);
      await page.locator('#quickOk').click();
      const title = text.replace(/^.*Synthetic/, 'Synthetic');
      await page.waitForFunction((t) => { const d = JSON.parse(localStorage.getItem('planner-data') || '{}');
        return [...(d.todos || []), ...(d.events || [])].some((x) => x.title === t); }, title);
      return preview;
    };
    let preview = await add('매일 Synthetic stretch');
    assert(preview.startsWith('할 일') && preview.includes('매일 반복'), 'Untimed daily repeat preview: ' + preview);
    let todo = (await saved()).todos.find(t => t.title === 'Synthetic stretch');
    assert.deepEqual([todo.due, todo.repeat, todo.repeatInterval, todo.repeatUntil, todo.done, todo.doneOn], ['2026-11-04', 'daily', 1, null, false, {}]);
    assert.equal((await saved()).events.length, 0, 'An untimed repeat must not become an event');

    preview = await add('할 일: 매주 월수금 Synthetic gym');
    assert(preview.includes('매주 월·수·금 반복'), 'Weekday list preview: ' + preview);
    todo = (await saved()).todos.find(t => t.title === 'Synthetic gym');
    assert.deepEqual([todo.due, todo.repeat, todo.repeatWeekdays], ['2026-11-04', 'weekly', [1, 3, 5]]);

    preview = await add('매달 말일 Synthetic card bill');
    assert(preview.includes('매달 말일 반복'), 'Month-end preview: ' + preview);
    todo = (await saved()).todos.find(t => t.title === 'Synthetic card bill');
    assert.deepEqual([todo.due, todo.repeat, todo.repeatLastDay], ['2026-11-30', 'monthly', true]);

    preview = await add('평일마다 7시 Synthetic wake');
    assert(preview.startsWith('일정') && preview.includes('매주 평일 반복'), 'Weekday repeat preview: ' + preview);
    const ev = (await saved()).events.find(e => e.title === 'Synthetic wake');
    assert.deepEqual([ev.start, ev.repeat, ev.repeatWeekdays, ev.repeatLastDay], ['2026-11-04T07:00', 'weekly', [1, 2, 3, 4, 5], undefined]);

    // 종일 반복 일정도 "할 일"을 고르면 반복 할 일로 저장해요.
    await add('매주 월요일 종일 Synthetic retreat', 'todo');
    todo = (await saved()).todos.find(t => t.title === 'Synthetic retreat');
    assert.deepEqual([todo.due, todo.repeat, todo.repeatWeekdays], ['2026-11-09', 'weekly', undefined]);

    // 0.1.8: 주를 붙이지 않은 요일 범위는 그 요일들의 매주 반복이에요("매일"이 같이 있어도 같음). 12/4에는 막았어요.
    // 매주 반복인지 한 주만인지 헷갈리므로 미리보기에 안내(경고가 아님)로 알려 주고, "매주"를 직접 쓰면 안내하지 않아요.
    await page.locator('#quickOpen').click();
    await page.locator('#quickInput').fill('월~금 9시 Synthetic notice');
    assert(!(await page.locator('#quickOk').isDisabled()), 'A bare weekday range must not be blocked');
    assert.equal(await page.locator('#quickPreview .qk-notice').textContent(),
      '“월~금”은 매주 반복으로 만들어요. 한 주만이면 “이번 주 월~금 …”, “다음 주 월~금 …”처럼 주를 붙여 주세요.');
    assert.equal(await page.locator('#quickPreview .qk-warning').count(), 0, 'The weekly notice is not a warning');
    await page.locator('#quickInput').fill('매주 월~금 9시 Synthetic notice');
    assert.equal(await page.locator('#quickPreview .qk-notice').count(), 0, 'An explicit 매주 needs no notice');
    await page.locator('#quickCancel').click();
    preview = await add('월~금 Synthetic commute');
    assert(preview.startsWith('할 일') && preview.includes('매주 평일 반복'), 'Bare weekday range preview: ' + preview);
    todo = (await saved()).todos.find(t => t.title === 'Synthetic commute');
    assert.deepEqual([todo.due, todo.repeat, todo.repeatWeekdays], ['2026-11-04', 'weekly', [1, 2, 3, 4, 5]]);
    // 안내·경고는 미리보기에만 보이고 저장 자료에는 들어가지 않아요(저장 형식 그대로).
    assert(!('notice' in todo) && !('warning' in todo), 'Preview notice must not be saved: ' + JSON.stringify(todo));
    preview = await add('월부터 금욜까지 매일 9시 Synthetic shift');
    assert(preview.startsWith('일정') && preview.includes('매주 평일 반복'), 'One-letter weekday range preview: ' + preview);
    const shift = (await saved()).events.find(e => e.title === 'Synthetic shift');
    assert.deepEqual([shift.start, shift.repeat, shift.repeatWeekdays], ['2026-11-04T09:00', 'weekly', [1, 2, 3, 4, 5]]);
    assert(!('notice' in shift) && !('warning' in shift), 'Preview notice must not be saved: ' + JSON.stringify(shift));
    // 0.1.8: 기간 + 시각 하나는 기간 안에 매일 그 시각이에요. 12/4까지는 "매일"을 넣으라고 막았어요.
    preview = await add('12월 24일부터 26일까지 10시 Synthetic conference');
    assert(preview.startsWith('일정') && preview.includes('매일 반복'), 'Range with one time preview: ' + preview);
    const conf = (await saved()).events.find(e => e.title === 'Synthetic conference');
    assert.deepEqual([conf.start, conf.repeat, conf.repeatInterval, conf.repeatUntil], ['2026-12-24T10:00', 'daily', 1, '2026-12-26']);
    // 0.1.8: 반복 종료일까지 회차가 하나뿐이면 미리보기에서 알려요(막지는 않음).
    await page.locator('#quickOpen').click();
    await page.locator('#quickInput').fill('11월 10일까지 매주 화요일 Synthetic once');
    assert(!(await page.locator('#quickOk').isDisabled()), 'A repeat with one occurrence must warn, not block');
    assert.equal(await page.locator('#quickPreview .qk-warning').textContent(), '반복이 한 번뿐이에요. 날짜를 확인해 주세요.');
    await page.locator('#quickInput').fill('11월 17일까지 매주 화요일 Synthetic twice');
    assert.equal(await page.locator('#quickPreview .qk-warning').count(), 0, 'Two occurrences must not warn');
    await page.locator('#quickCancel').click();
    await add('11월 10일까지 매주 화요일 Synthetic once');
    const once = (await saved()).todos.find(t => t.title === 'Synthetic once');
    assert.deepEqual([once.repeat, once.repeatUntil], ['weekly', '2026-11-10']);
    assert(!('notice' in once) && !('warning' in once), 'Preview warning must not be saved: ' + JSON.stringify(once));
  });
  await scenario('Extending an ended habit goal lets today be recorded', {
    ...blank(), projects:[{id:'g1',title:'Synthetic habit',mode:'daily',startDate:'2026-11-02',due:'2026-11-09',weekdays:[0,1,2,3,4,5,6],activityId:'g1',status:'active'}],
    goalRecords:[], goalDays:[],
  }, async page => {
    await page.clock.setFixedTime(new Date('2026-11-12T14:00:00+09:00'));
    await page.locator('[data-nav="goals"]').click();
    await page.locator('[data-goal-id="g1"] .habit-heading').click();
    await page.locator('#pj-due').fill('2026-11-30');
    await page.locator('#projForm button[type="submit"]').click();
    await page.locator('[data-goal-id="g1"] .habit-record-date').fill('2026-11-12');
    await page.locator('[data-record="g1"]').click();
    assert(await page.locator('[data-goal-id="g1"] .habit-record-error').isHidden(), 'Recording today was rejected');
    await page.waitForFunction(() => (JSON.parse(localStorage.getItem('planner-data')).goalRecords || []).some(r => r.date === '2026-11-12'));
  });
  await scenario('Unknown top-level data from a newer version survives a save', {
    ...blank(), futureFeature: { notes: [{ id: 'n1', text: 'Synthetic newer-version note' }] }, futureVersion: 3,
  }, async page => {
    await page.locator('[data-nav="settings"]').click();
    await page.locator('#set-weekStart').selectOption('1');
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('planner-data')).settings.weekStart === 1);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('planner-data')));
    assert.deepEqual(saved.futureFeature, { notes: [{ id: 'n1', text: 'Synthetic newer-version note' }] });
    assert.equal(saved.futureVersion, 3);
  });
  await scenario('Importing a backup keeps its newer-version data but not export metadata', blank(), async page => {
    await page.locator('[data-nav="settings"]').click();
    await page.locator('#set-importBox').fill(JSON.stringify({ app: '내 플래너', exportedAt: '2026-11-04T00:00:00.000Z', ...blank(), futureFeature: [1, 2] }));
    await page.locator('#set-import').click(); await page.locator('#set-import').click();
    await page.waitForFunction(() => 'futureFeature' in JSON.parse(localStorage.getItem('planner-data')));
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('planner-data')));
    assert.deepEqual(saved.futureFeature, [1, 2]);
    assert(!('app' in saved) && !('exportedAt' in saved), 'Export metadata stored as data');
  });
  await scenario('Backup export keeps newer-version data', {...blank(), futureFeature:{notes:[{id:'n1'}]}}, async page => {
    await page.locator('[data-nav="settings"]').click();
    await page.locator('#set-copy').click();
    await page.waitForFunction(() => document.querySelector('#set-exportBox').value.length > 0);
    const exported = JSON.parse(await page.locator('#set-exportBox').inputValue());
    assert.deepEqual(exported.futureFeature, {notes:[{id:'n1'}]}, 'Export dropped newer-version data');
    assert.equal(exported.app, '내 플래너');
    assert(Array.isArray(exported.events) && Array.isArray(exported.goalRecords));
  });
  await scenario('The event editor repeats on several weekdays and keeps a plain weekly series compatible', {...blank(), settings:{taskTrackingSince:'2099-01-01'}}, async page => {
    await page.clock.setFixedTime(new Date('2026-11-10T08:00:00+09:00')); // 화요일
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('planner-data')).events);
    await page.locator('[data-nav="calendar"]').click();
    await page.locator('#newEvent').click();
    await page.locator('#ev-title').fill('Synthetic MWF class');
    await page.locator('#ev-start-date').fill('2026-11-10'); await page.locator('#ev-start-date').dispatchEvent('change');
    assert(await page.locator('#ev-weekdays-row').isHidden(), 'Weekday picker shown without a weekly repeat');
    await page.locator('#ev-repeat').selectOption('weekly');
    assert(await page.locator('#ev-weekdays-row').isVisible(), 'Weekday picker missing for a weekly repeat');
    const box = d => page.locator(`#ev-weekdays input[value="${d}"]`);
    assert(await box(2).isChecked(), 'The start weekday must be preselected');
    await box(2).uncheck();
    for (const d of [1, 3, 5]) await box(d).check();
    await page.locator('#eventForm button[type="submit"]').click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('planner-data')).events.length === 1);
    let ev = (await saved())[0];
    // 시작일(화)이 고른 요일이 아니면 그 뒤 첫 요일(수)로 맞춥니다. 0.1.6은 시작 요일(수)에만 보여 줍니다.
    assert.deepEqual([ev.repeat, ev.repeatWeekdays, ev.start.slice(0, 10)], ['weekly', [1, 3, 5], '2026-11-11']);
    await page.locator('#dp-year').selectOption('2026'); await page.locator('#dp-month').selectOption('10');
    const on = async date => page.locator(`.cell[data-date="${date}"] .chip`, {hasText:'Synthetic MWF class'}).count();
    assert.deepEqual([await on('2026-11-09'), await on('2026-11-10'), await on('2026-11-11'), await on('2026-11-12'), await on('2026-11-13'), await on('2026-11-16')], [0, 0, 1, 0, 1, 1],
      'Expected Mon/Wed/Fri from 11/11');
    // 다시 열면 고른 요일이 보이고, 시작 요일 하나만 남기면 예전과 같은 매주 반복으로 저장합니다.
    await page.locator('.chip', {hasText:'Synthetic MWF class'}).first().click();
    for (const d of [1, 3, 5]) assert(await box(d).isChecked(), 'Saved weekday not shown: ' + d);
    await box(1).uncheck(); await box(5).uncheck();
    await page.locator('#eventForm button[type="submit"]').click();
    await page.waitForFunction(() => !('repeatWeekdays' in JSON.parse(localStorage.getItem('planner-data')).events[0]));
    ev = (await saved())[0];
    assert.deepEqual([ev.repeat, ev.start.slice(0, 10)], ['weekly', '2026-11-11']);
    // 요일을 하나도 고르지 않으면 저장하지 않음
    await page.locator('.chip', {hasText:'Synthetic MWF class'}).first().click();
    await box(3).uncheck();
    await page.locator('#eventForm button[type="submit"]').click();
    assert((await page.locator('#ev-error').textContent()).includes('요일'), 'Empty weekday selection was saved');
  });
  await scenario('The event editor repeats on the last day of every month', {...blank(), settings:{taskTrackingSince:'2099-01-01'}}, async page => {
    await page.clock.setFixedTime(new Date('2026-11-10T08:00:00+09:00'));
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('planner-data')).events);
    await page.locator('[data-nav="calendar"]').click();
    await page.locator('#newEvent').click();
    await page.locator('#ev-title').fill('Synthetic card bill');
    await page.locator('#ev-allday').check();
    await page.locator('#ev-start-date').fill('2026-11-10'); await page.locator('#ev-start-date').dispatchEvent('change');
    assert(await page.locator('#ev-lastday-row').isHidden(), 'Month-end option shown without a monthly repeat');
    await page.locator('#ev-repeat').selectOption('monthly');
    assert(await page.locator('#ev-lastday-row').isVisible(), 'Month-end option missing for a monthly repeat');
    await page.locator('#ev-lastday').check();
    await page.locator('#eventForm button[type="submit"]').click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('planner-data')).events.length === 1);
    let ev = (await saved())[0];
    // 첫 회는 이번 달(30일까지) 말일, 0.1.6은 시작 날짜(30일)에 보여 줍니다.
    assert.deepEqual([ev.repeat, ev.repeatLastDay, ev.start, ev.end], ['monthly', true, '2026-11-30', '2026-11-30']);
    await page.locator('#dp-year').selectOption('2026'); await page.locator('#dp-month').selectOption('11');
    const on = async date => page.locator(`.cell[data-date="${date}"] .chip`, {hasText:'Synthetic card bill'}).count();
    assert.deepEqual([await on('2026-11-30'), await on('2026-12-30'), await on('2026-12-31')], [1, 0, 1]);
    await page.locator(`.cell[data-date="2026-12-31"] .chip`, {hasText:'Synthetic card bill'}).click();
    assert(await page.locator('#ev-lastday').isChecked(), 'Saved month-end option not shown');
    await page.locator('#ev-lastday').uncheck();
    await page.locator('#eventForm button[type="submit"]').click();
    await page.waitForFunction(() => !('repeatLastDay' in JSON.parse(localStorage.getItem('planner-data')).events[0]));
    ev = (await saved())[0];
    assert.deepEqual([ev.repeat, ev.start], ['monthly', '2026-11-30']);
  });
  await scenario('The editors and quick add repeat on the Nth weekday of every month', {...blank(), settings:{taskTrackingSince:'2099-01-01'}}, async page => {
    await page.clock.setFixedTime(new Date('2026-11-10T08:00:00+09:00')); // 화요일(11월 둘째 화요일)
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('planner-data')));
    await page.locator('[data-nav="calendar"]').click();
    await page.locator('#newEvent').click();
    await page.locator('#ev-title').fill('Synthetic team sync');
    await page.locator('#ev-start-date').fill('2026-11-10'); await page.locator('#ev-start-date').dispatchEvent('change');
    await page.locator('#ev-start-time').fill('10:00'); await page.locator('#ev-end-time').fill('11:00');
    assert(await page.locator('#ev-nth-row').isHidden(), 'Nth weekday option shown without a monthly repeat');
    await page.locator('#ev-repeat').selectOption('monthly');
    assert(await page.locator('#ev-nth-row').isVisible(), 'Nth weekday option missing for a monthly repeat');
    assert.equal(await page.locator('#ev-nth option[value="1"]').textContent(), '첫 번째 화요일');
    assert.equal(await page.locator('#ev-nth option[value="-1"]').textContent(), '마지막 화요일');
    await page.locator('#ev-nth').selectOption('2');
    assert.equal(await page.locator('#ev-nth-note').textContent(), '매달 두 번째 화요일에 반복해요.');
    await page.locator('#ev-nth').selectOption('1');
    assert.match(await page.locator('#ev-nth-note').textContent(), /시작 날짜는 두 번째 화요일[\s\S]*첫 번째 화요일부터/);
    await page.locator('#eventForm button[type="submit"]').click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('planner-data')).events.length === 1);
    let ev = (await saved()).events[0];
    // 11월 첫째 화요일(11/3)은 지나서 12월 첫째 화요일부터. repeat 값은 그대로 monthly
    assert.deepEqual([ev.repeat, ev.repeatNth, ev.start, ev.end], ['monthly', 1, '2026-12-01T10:00', '2026-12-01T11:00']);
    await page.locator('#dp-year').selectOption('2027'); await page.locator('#dp-month').selectOption('0');
    const on = async (date, title) => page.locator(`.cell[data-date="${date}"] .chip`, {hasText:title}).count();
    assert.deepEqual([await on('2027-01-05', 'Synthetic team sync'), await on('2027-01-01', 'Synthetic team sync')], [1, 0]);
    await page.locator(`.cell[data-date="2027-01-05"] .chip`, {hasText:'Synthetic team sync'}).click();
    assert.equal(await page.locator('#ev-nth').inputValue(), '1', 'Saved Nth weekday not shown');
    // 말일을 켜면 요일 선택은 사라지고 말일 반복으로 저장
    await page.locator('#ev-lastday').check();
    assert(await page.locator('#ev-nth-row').isHidden(), 'Nth weekday still offered with month-end');
    await page.locator('#eventForm button[type="submit"]').click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('planner-data')).events[0].repeatLastDay === true);
    ev = (await saved()).events[0];
    assert.equal('repeatNth' in ev, false);
    // 할 일: 매달 마지막 금요일
    await page.locator('[data-nav="todos"]').click();
    await page.locator('#todo-create').click();
    await page.locator('#td-title').fill('Synthetic book club');
    await page.locator('#td-due').fill('2026-11-27'); await page.locator('#td-due').dispatchEvent('change');
    await page.locator('#td-repeat').selectOption('monthly');
    assert.equal(await page.locator('#td-nth option[value="-1"]').textContent(), '마지막 금요일');
    await page.locator('#td-nth').selectOption('-1');
    assert.equal(await page.locator('#td-nth-note').textContent(), '매달 마지막 금요일에 반복해요.');
    await page.locator('#todoForm button[type="submit"]').click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('planner-data')).todos.some(t => t.title === 'Synthetic book club'));
    let club = (await saved()).todos.find(t => t.title === 'Synthetic book club');
    assert.deepEqual([club.due, club.repeat, club.repeatNth, club.repeatInterval], ['2026-11-27', 'monthly', -1, 1]);
    await page.locator('.todo-title', {hasText:'Synthetic book club'}).click();
    assert.equal(await page.locator('#td-nth').inputValue(), '-1');
    await page.locator('#td-repeat').selectOption('none');
    await page.locator('#todoForm button[type="submit"]').click();
    await page.waitForFunction(() => !('repeat' in JSON.parse(localStorage.getItem('planner-data')).todos.find(t => t.title === 'Synthetic book club')));
    club = (await saved()).todos.find(t => t.title === 'Synthetic book club');
    assert.equal('repeatNth' in club, false);
    // 빠른 추가: 미리보기에 "매달 첫 번째 월요일"이 보이고 그대로 저장
    await page.locator('#quickOpen').click();
    await page.locator('#quickInput').fill('매달 첫째 주 월요일 Synthetic report');
    assert.match(await page.locator('#quickPreview').textContent(), /매달 첫 번째 월요일 반복/);
    await page.locator('#quickOk').click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('planner-data')).todos.some(t => t.title === 'Synthetic report'));
    const report = (await saved()).todos.find(t => t.title === 'Synthetic report');
    assert.deepEqual([report.due, report.repeat, report.repeatNth], ['2026-12-07', 'monthly', 1]);
  });
  await scenario('The editors and quick add repeat every year on a lunar date', {...blank(), settings:{taskTrackingSince:'2099-01-01'}}, async page => {
    await page.clock.setFixedTime(new Date('2026-11-04T09:00:00+09:00')); // 음력 2026년 9월 25일
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('planner-data')));
    await page.locator('[data-nav="calendar"]').click();
    await page.locator('#newEvent').click();
    await page.locator('#ev-title').fill('Synthetic family dinner');
    await page.locator('#ev-allday').check();
    await page.locator('#ev-start-date').fill('2027-04-09'); await page.locator('#ev-start-date').dispatchEvent('change'); // 음력 3월 3일
    assert(await page.locator('#ev-lunar-row').isHidden(), 'Lunar option shown without a yearly repeat');
    await page.locator('#ev-repeat').selectOption('yearly');
    assert(await page.locator('#ev-lunar-row').isVisible(), 'Lunar option missing for a yearly repeat');
    assert.equal(await page.locator('#ev-lunar-date').textContent(), '음력 3월 3일');
    await page.locator('#ev-lunar').check();
    assert.match(await page.locator('#ev-lunar-note').textContent(), /2050년/);
    await page.locator('#eventForm button[type="submit"]').click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('planner-data')).events.length === 1);
    let ev = (await saved()).events[0];
    assert.deepEqual([ev.repeat, ev.repeatLunar, ev.start], ['yearly', true, '2027-04-09']);
    // 다음 해는 음력 3월 3일의 양력 날짜(2028-03-28)에, 양력 같은 날(2028-04-09)에는 없음
    await page.locator('#dp-year').selectOption('2028'); await page.locator('#dp-month').selectOption('2');
    const on = async (date, title) => page.locator(`.cell[data-date="${date}"] .chip`, {hasText:title}).count();
    assert.equal(await on('2028-03-28', 'Synthetic family dinner'), 1);
    await page.locator('#dp-month').selectOption('3');
    assert.equal(await on('2028-04-09', 'Synthetic family dinner'), 0);
    await page.locator('#dp-month').selectOption('2');
    await page.locator(`.cell[data-date="2028-03-28"] .chip`, {hasText:'Synthetic family dinner'}).click();
    assert(await page.locator('#ev-lunar').isChecked(), 'Saved lunar option not shown');
    await page.locator('#ev-lunar').uncheck();
    await page.locator('#eventForm button[type="submit"]').click();
    await page.waitForFunction(() => !('repeatLunar' in JSON.parse(localStorage.getItem('planner-data')).events[0]));
    // 윤달 날짜는 평달에 반복한다고 알려 줌(2025년 윤6월 10일)
    await page.locator('#newEvent').click();
    await page.locator('#ev-start-date').fill('2025-08-03'); await page.locator('#ev-start-date').dispatchEvent('change');
    await page.locator('#ev-repeat').selectOption('yearly');
    assert.equal(await page.locator('#ev-lunar-date').textContent(), '음력 윤6월 10일');
    await page.locator('#ev-lunar').check();
    assert.match(await page.locator('#ev-lunar-note').textContent(), /평달 6월 10일/);
    await page.locator('#ev-cancel').click();
    // 할 일: 매년 음력 반복, 반복을 끄면 칸이 남지 않음
    await page.locator('[data-nav="todos"]').click();
    await page.locator('#todo-create').click();
    await page.locator('#td-title').fill('Synthetic memorial');
    await page.locator('#td-due').fill('2027-04-09'); await page.locator('#td-due').dispatchEvent('change');
    await page.locator('#td-repeat').selectOption('yearly');
    assert.equal(await page.locator('#td-lunar-date').textContent(), '음력 3월 3일');
    await page.locator('#td-lunar').check();
    await page.locator('#todoForm button[type="submit"]').click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('planner-data')).todos.some(t => t.title === 'Synthetic memorial'));
    let memo = (await saved()).todos.find(t => t.title === 'Synthetic memorial');
    assert.deepEqual([memo.due, memo.repeat, memo.repeatLunar], ['2027-04-09', 'yearly', true]);
    await page.locator('.todo-title', {hasText:'Synthetic memorial'}).click();
    assert(await page.locator('#td-lunar').isChecked());
    await page.locator('#td-repeat').selectOption('none');
    await page.locator('#todoForm button[type="submit"]').click();
    await page.waitForFunction(() => !('repeat' in JSON.parse(localStorage.getItem('planner-data')).todos.find(t => t.title === 'Synthetic memorial')));
    memo = (await saved()).todos.find(t => t.title === 'Synthetic memorial');
    assert.equal('repeatLunar' in memo, false);
    // 빠른 추가: "매년 음력 3월 3일"은 음력 반복, "음력 3월 3일"은 한 번만 + 안내
    await page.locator('#quickOpen').click();
    await page.locator('#quickInput').fill('매년 음력 3월 3일 Synthetic birthday');
    assert.match(await page.locator('#quickPreview').textContent(), /매년 음력 3월 3일 반복/);
    await page.locator('#quickOk').click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('planner-data')).todos.some(t => t.title === 'Synthetic birthday'));
    const bday = (await saved()).todos.find(t => t.title === 'Synthetic birthday');
    assert.deepEqual([bday.due, bday.repeat, bday.repeatLunar], ['2027-04-09', 'yearly', true]);
    await page.locator('#quickOpen').click();
    await page.locator('#quickInput').fill('음력 3월 3일 Synthetic visit');
    assert.match(await page.locator('#quickPreview').textContent(), /한 번만 만들어요[\s\S]*매년 음력 3월 3일/);
    await page.locator('#quickOk').click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('planner-data')).todos.some(t => t.title === 'Synthetic visit'));
    const visit = (await saved()).todos.find(t => t.title === 'Synthetic visit');
    assert.deepEqual([visit.due, 'repeat' in visit, 'repeatLunar' in visit], ['2027-04-09', false, false]);
  });
  await scenario('Lunar dates show small beside calendar dates only after turning them on', {...blank(), settings:{taskTrackingSince:'2099-01-01'}}, async page => {
    await page.clock.setFixedTime(new Date('2026-12-05T09:00:00+09:00'));
    await page.locator('[data-nav="calendar"]').click();
    await page.locator('#dp-year').selectOption('2026'); await page.locator('#dp-month').selectOption('11');
    assert.equal(await page.locator('.lunar-day').count(), 0, 'Lunar dates shown by default');
    await page.locator('[data-nav="settings"]').click();
    assert.equal(await page.locator('#set-lunar').isChecked(), false, 'Lunar display must be off by default');
    assert.match(await page.locator('#set-lunar').locator('xpath=..').textContent(), /음력 표시/);
    await page.locator('#set-lunar').check();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('planner-data')).settings.lunarDisplay === true);
    await page.locator('[data-nav="calendar"]').click();
    const lunarOf = date => page.locator(`.cell[data-date="${date}"] .lunar-day`);
    assert.equal(await lunarOf('2026-12-05').textContent(), '10.27');
    assert.equal(await lunarOf('2026-12-09').textContent(), '11.1');
    assert.equal(await lunarOf('2026-12-09').getAttribute('title'), '음력 11월 1일');
    assert.equal(await page.locator('.cell .lunar-day').count(), 42, 'Every date shows its lunar date');
    // 날짜 숫자·공휴일 이름과 겹치지 않음(성탄절 칸 포함)
    for (const date of ['2026-12-05', '2026-12-25']) {
      const num = await page.locator(`.cell[data-date="${date}"] .num`).boundingBox();
      const lunar = await lunarOf(date).boundingBox();
      assert(num.x + num.width <= lunar.x + 0.5 || lunar.x + lunar.width <= num.x + 0.5, 'Lunar date overlaps the day number: ' + date);
      const hol = page.locator(`.cell[data-date="${date}"] .hol-name`);
      if (await hol.count()) {
        const hb = await hol.boundingBox();
        assert(hb.x + hb.width <= lunar.x + 0.5 || lunar.x + lunar.width <= hb.x + 0.5, 'Lunar date overlaps the holiday name');
      }
    }
    // 주 보기 머리글에도 표시
    await page.locator('[data-view="week"]').click();
    assert.equal(await page.locator('.tg-dayhead .lunar-day').count(), 7);
    // 좁은 화면(월 보기가 점으로 바뀌는 760px 이하)에서는 숨김
    await page.setViewportSize({ width: 390, height: 800 });
    await page.locator('[data-view="month"]').click();
    assert.equal(await page.locator('.lunar-day:visible').count(), 0, 'Lunar dates shown on a narrow screen');
    await page.setViewportSize({ width: 1440, height: 900 });
    // 다시 끄면 사라짐
    await page.locator('[data-nav="settings"]').click();
    await page.locator('#set-lunar').uncheck();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('planner-data')).settings.lunarDisplay === false);
    await page.locator('[data-nav="calendar"]').click();
    assert.equal(await page.locator('.lunar-day').count(), 0);
  });
  await scenario('A repeating task is checked per day, shows on its days and home, and never piles up as overdue', {
    ...blank(), settings:{taskTrackingSince:'2026-11-01'},
    todos:[
      {id:'r1',title:'Synthetic stretch',due:'2026-11-02',repeat:'daily',repeatInterval:1,done:false,priority:1,doneOn:{'2026-11-09':1794000000000}},
      {id:'r2',title:'Synthetic MWF review',due:'2026-11-02',repeat:'weekly',repeatInterval:1,repeatWeekdays:[1,3,5],done:false,priority:1},
      {id:'n1',title:'Synthetic old task',due:'2026-11-05',done:false,priority:1},
    ],
  }, async page => {
    await page.clock.setFixedTime(new Date('2026-11-10T09:00:00+09:00')); // 화요일
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('planner-data')).todos);
    await page.locator('[data-nav="todos"]').click(); await page.locator('[data-nav="home"]').click(); // 고정 시각으로 다시 그림
    // 홈 오늘 목록: 매일 반복은 있고, 월수금 반복은 화요일이라 없음. 밀린 할 일에는 반복 할 일이 쌓이지 않음
    const home = page.locator('#homeBody');
    assert.equal(await home.locator('.todo:not(.late)', {hasText:'Synthetic stretch'}).count(), 1, 'Daily task missing from today');
    assert.equal(await home.locator('.todo', {hasText:'Synthetic MWF review'}).count(), 0, 'Weekday task shown on a day it does not repeat');
    assert.equal(await home.locator('.late', {hasText:'Synthetic stretch'}).count(), 0, 'Repeating task piled up as overdue');
    assert.equal(await home.locator('.late', {hasText:'Synthetic old task'}).count(), 1, 'Ordinary overdue task missing');
    await home.locator('.todo:not(.late)', {hasText:'Synthetic stretch'}).locator('input[type="checkbox"]').check();
    await page.waitForFunction(() => !!JSON.parse(localStorage.getItem('planner-data')).todos[0].doneOn['2026-11-10']);
    let r1 = (await saved())[0];
    assert.deepEqual([r1.done, Object.keys(r1.doneOn).sort()], [false, ['2026-11-09', '2026-11-10']], 'Completion must be per day');
    // 달력: 날짜마다 따로 체크
    await page.locator('[data-nav="calendar"]').click();
    await page.locator('#dp-year').selectOption('2026'); await page.locator('#dp-month').selectOption('10');
    const chip = (date, title) => page.locator(`.cell[data-date="${date}"] .chip`, {hasText:title});
    assert.deepEqual([await chip('2026-11-10','Synthetic stretch').count(), await chip('2026-11-10','Synthetic stretch').first().evaluate(e => e.classList.contains('done'))], [1, true]);
    assert.equal(await chip('2026-11-11','Synthetic stretch').first().evaluate(e => e.classList.contains('done')), false);
    assert.deepEqual([await chip('2026-11-11','Synthetic MWF review').count(), await chip('2026-11-12','Synthetic MWF review').count(), await chip('2026-11-13','Synthetic MWF review').count()], [1, 0, 1]);
    // 회차에서 열면 반복 설정과 그 날 완료가 보임
    await chip('2026-11-11','Synthetic MWF review').click();
    assert.equal(await page.locator('#td-repeat').inputValue(), 'weekly');
    for (const d of [1, 3, 5]) assert(await page.locator(`#td-weekdays input[value="${d}"]`).isChecked(), 'Saved weekday not shown: ' + d);
    assert((await page.locator('#td-done-row').textContent()).includes('11/11'), 'Per-day completion label missing');
    await page.locator('#td-done').check();
    await page.locator('#todoForm button[type="submit"]').click();
    await page.waitForFunction(() => !!(JSON.parse(localStorage.getItem('planner-data')).todos[1].doneOn || {})['2026-11-11']);
    assert.equal((await saved())[1].done, false);
    // 할 일 탭의 밀린 일 수에는 반복 할 일이 없음
    await page.locator('[data-nav="todos"]').click();
    assert.equal(await page.locator('#lateTabCount').textContent(), '1');
    // 새 반복 할 일: 매달 말일, 시작은 이번 달 말일
    await page.locator('#todo-create').click();
    await page.locator('#td-title').fill('Synthetic rent');
    await page.locator('#td-due').fill('2026-11-10');
    await page.locator('#td-repeat').selectOption('monthly');
    await page.locator('#td-lastday').check();
    await page.locator('#todoForm button[type="submit"]').click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('planner-data')).todos.some(t => t.title === 'Synthetic rent'));
    const rent = (await saved()).find(t => t.title === 'Synthetic rent');
    assert.deepEqual([rent.due, rent.repeat, rent.repeatLastDay, rent.repeatInterval, rent.done], ['2026-11-30', 'monthly', true, 1, false]);
    // 반복을 끄면 예전과 같은 할 일 칸만 남음
    await page.locator('.todo-title', {hasText:'Synthetic rent'}).click();
    await page.locator('#td-repeat').selectOption('none');
    await page.locator('#todoForm button[type="submit"]').click();
    await page.waitForFunction(() => !('repeat' in JSON.parse(localStorage.getItem('planner-data')).todos.find(t => t.title === 'Synthetic rent')));
    const plain = (await saved()).find(t => t.title === 'Synthetic rent');
    assert.deepEqual(['repeatInterval','repeatUntil','repeatWeekdays','repeatLastDay'].filter(k => k in plain), []);
  });
  await scenario('Moving a repeating task start moves its per-day completions the way events do', {
    ...blank(), settings:{taskTrackingSince:'2026-11-01'},
    todos:[
      {id:'d1',title:'Synthetic daily walk',due:'2026-11-02',repeat:'daily',repeatInterval:1,done:false,priority:1,doneOn:{'2026-11-03':1794000000000}},
      {id:'w1',title:'Synthetic MWF drill',due:'2026-11-02',repeat:'weekly',repeatInterval:1,repeatWeekdays:[1,3,5],done:false,priority:1,
        doneOn:{'2026-11-04':1794000000001,'2026-11-09':1794000000002}},
    ],
  }, async page => {
    await page.clock.setFixedTime(new Date('2026-11-04T09:00:00+09:00')); // 수요일
    const saved = (id) => page.evaluate((id) => JSON.parse(localStorage.getItem('planner-data')).todos.find(t => t.id === id), id);
    // 매일: 11/4 회차에서 열어 그 날 완료를 체크하고 시작일을 하루 미룸 → 체크는 원래 회차에 붙은 뒤 같은 번째 회차로 옮겨짐
    await page.locator('[data-nav="calendar"]').click();
    await page.locator('#dp-year').selectOption('2026'); await page.locator('#dp-month').selectOption('10');
    await page.locator('.cell[data-date="2026-11-04"] .chip', {hasText:'Synthetic daily walk'}).click();
    await page.locator('#td-done').check();
    await page.locator('#td-due').fill('2026-11-05');
    await page.locator('#todoForm button[type="submit"]').click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('planner-data')).todos[0].due === '2026-11-05');
    const daily = await saved('d1');
    assert.deepEqual(Object.keys(daily.doneOn).sort(), ['2026-11-06', '2026-11-07'], 'Daily completions must follow the moved start');
    assert.equal(daily.doneOn['2026-11-06'], 1794000000000, 'Moved completion keeps its time');
    // 월수금: 시작일을 다음 주 월요일로 → 요일마다 같은 번째 회차로
    await page.locator('[data-nav="todos"]').click();
    await page.locator('#todoList .todo-title', {hasText:'Synthetic MWF drill'}).click();
    await page.locator('#td-due').fill('2026-11-09');
    await page.locator('#todoForm button[type="submit"]').click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('planner-data')).todos[1].due === '2026-11-09');
    const mwf = await saved('w1');
    assert.deepEqual(mwf.doneOn, {'2026-11-11':1794000000001, '2026-11-16':1794000000002}, 'Weekday completions must move per weekday');
  });
  await scenario('All-day reminder options name the actual 09:00-based alert time', {...blank(), settings:{taskTrackingSince:'2099-01-01'}}, async page => {
    await page.locator('[data-nav="calendar"]').click();
    await page.locator('#newEvent').click();
    const label = v => page.locator(`#ev-reminder option[value="${v}"]`).textContent();
    assert.equal(await label('0'), '시작 시각');
    await page.locator('#ev-allday').check();
    assert.equal(await label('0'), '당일 오전 9시');
    assert.equal(await label('60'), '당일 오전 8시');
    assert.equal(await label('1440'), '전날 오전 9시');
    await page.locator('#ev-allday').uncheck();
    assert.equal(await label('0'), '시작 시각');
    assert.equal(await label('1440'), '1일 전');
  });
  await scenario('Invalid quick-add dates keep the input and block creation', blank(), async page => {
    await page.locator('#quickOpen').click();
    await page.locator('#quickInput').fill('2026-02-30 오후 3시 Synthetic event');
    assert(await page.locator('#quickOk').isDisabled());
    assert((await page.locator('#quickPreview').textContent()).includes('확인'));
    await page.locator('#quickInput').press('Enter');
    assert(await page.locator('#quickDialog').isVisible());
    assert.equal(await page.locator('#quickInput').inputValue(), '2026-02-30 오후 3시 Synthetic event');
  });
  await scenario('Legacy event completion without timestamp is excluded from checked-day statistics', {
    ...blank(), events:[{id:'legacy',title:'Synthetic legacy completion',start:'2026-11-11T10:00',end:'2026-11-11T11:00',doneOn:{'2026-11-11':true}}],
  }, async page => {
    await page.locator('[data-nav="stats"]').click();
    await page.locator('[data-stat="month"]').click();
    assert.equal(await page.locator('.stats-tiles .stat-num').first().textContent(), '0');
  });
  await scenario('Goals fit a 320px screen', {...blank(), projects:[{id:'p1',title:'Synthetic narrow goal'}]}, async page => {
    await page.setViewportSize({width:320,height:800});
    await page.locator('[data-nav="goals"]').click();
    assert(await page.locator('#projList').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  });
  for (const width of [390, 320]) for (const colorScheme of ['light', 'dark']) {
    await scenario(`Settings controls stay beside their labels at ${width}px ${colorScheme}`, blank(), async page => {
      await page.setViewportSize({width, height: 850});
      await page.emulateMedia({colorScheme});
      await page.locator('[data-nav="settings"]').click();
      for (const id of ['set-theme', 'set-weekStart', 'set-holidays', 'set-notify', 'set-keep', 'set-autostart', 'app-version']) {
        const layout = await page.locator('#' + id).evaluate(control => {
          const row = control.closest('.set-row'), label = row.firstElementChild;
          const a = label.getBoundingClientRect(), b = control.getBoundingClientRect(), r = row.getBoundingClientRect();
          return {direction: getComputedStyle(row).flexDirection, labelRight: a.right, controlLeft: b.left,
            controlRight: b.right, rowRight: r.right, centers: Math.abs(a.y + a.height / 2 - b.y - b.height / 2)};
        });
        assert.equal(layout.direction, 'row', id + ' moved under its label');
        assert(layout.controlLeft >= layout.labelRight - 1, id + ' overlaps its label');
        assert(layout.controlRight <= layout.rowRight + 1, id + ' overflows its row');
        assert(layout.centers <= 1, id + ' is not vertically centered');
      }
      assert(await page.locator('#page-settings').evaluate(el => el.scrollWidth <= el.clientWidth + 1), 'Settings overflow horizontally');
      const out = path.resolve(__dirname, '../test-results/review-settings');
      fs.mkdirSync(out, {recursive: true});
      await page.screenshot({path: path.join(out, `settings-${width}-${colorScheme}.png`), fullPage: true});
    }, true);
  }
  await scenario('A backup made right before overwriting another PC\'s file is announced', blank(), async page => {
    await page.evaluate(() => window.__saveBackup({ name: 'planner-2026-11-04-101530.json' }));
    assert(await page.locator('#toast').isVisible(), 'Backup notice not shown');
    assert.match(await page.locator('#toast').textContent(), /다른 PC[\s\S]*백업/);
    await page.locator('#toast .toast-btn').click();
    assert(await page.locator('#page-settings').isVisible(), 'Backup action did not open settings');
  }, true);
  await scenario('Settings creates a problem report file through the native app', blank(), async page => {
    await page.evaluate(() => {
      window.__reports = 0;
      window.plannerDiagnostics = { saveReport: async () => { window.__reports++; return { saved: true, name: '내플래너-문제보고-20261104-1000.txt' }; }, reportError() {} };
    });
    await page.locator('[data-nav="settings"]').click();
    const button = page.locator('#set-report');
    assert(await button.isVisible(), 'Problem report button is not shown');
    assert.match(await page.locator('#set-reportRow').textContent(), /제목·메모[\s\S]*이메일[\s\S]*토큰[\s\S]*사용자 이름/);
    await button.click();
    await page.waitForFunction(() => document.querySelector('#set-reportMsg').textContent.includes('문제보고'));
    assert.equal(await page.evaluate(() => window.__reports), 1);
    await page.evaluate(() => { window.plannerDiagnostics.saveReport = async () => { throw new Error('Synthetic failure'); }; });
    await button.click();
    await page.waitForFunction(() => document.querySelector('#set-reportMsg').classList.contains('err'));
  }, true);
  await scenario('Rejected native backup/folder/restore calls show recoverable feedback', blank(), async page => {
    await page.locator('[data-nav="settings"]').click();
    await page.locator('#set-folderOpen').click();
    await page.waitForFunction(() => document.querySelector('#set-folderMsg').textContent.includes('열지 못했어요'));
    await page.locator('#set-backupOpen').click();
    await page.waitForFunction(() => document.querySelector('#set-backupMsg').textContent.includes('열지 못했어요'));
    await page.locator('#set-backupNow').click();
    await page.waitForFunction(() => document.querySelector('#set-backupMsg').classList.contains('err'));
    await page.locator('#set-folder').click();
    await page.waitForFunction(() => document.querySelector('#set-folderMsg').classList.contains('err'));
    assert.match(await page.locator('#set-folderMsg').textContent(), /최근 변경을 보호[\s\S]*다시 시도[\s\S]*내보내/);
    const restore = page.locator('.bk-row button');
    await restore.click(); await restore.click();
    await page.waitForFunction(() => document.querySelector('#set-backupMsg').textContent.includes('복원'));
    assert(!(await page.locator('#set-backupNow').isDisabled()));
    assert(!(await page.locator('#set-folder').isDisabled()));
  }, true);
  if (failures) process.exitCode = 1;
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
  await browser?.close(); await new Promise(r => server.close(r));
});
