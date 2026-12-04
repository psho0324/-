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
