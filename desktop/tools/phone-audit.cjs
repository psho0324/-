// 휴대폰 크기·손가락 조작 검사(2026-12-24). 지어낸 자료만 쓰고, 화면 파일을 로컬 서버로 띄워 확인합니다.
// 휴대폰 웹앱(docs/mobile-plan.md)은 이 화면을 그대로 다시 쓰므로 지금부터 같은 기준으로 지킵니다.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { chromium, webkit, devices } = require('playwright');
// 기본은 Chromium, PHONE_BROWSER=webkit이면 아이폰 Safari와 같은 엔진(WebKit)으로 검사합니다(CI에서 둘 다 실행).
const useWebkit = process.env.PHONE_BROWSER === 'webkit';
const root = path.resolve(__dirname, '../renderer');
const server = http.createServer((req, res) => {
  const name = new URL(req.url, 'http://localhost').pathname.slice(1) || 'index.html';
  if (!/^[\w.-]+$/.test(name) || !fs.existsSync(path.join(root, name))) { res.writeHead(404).end(); return; }
  res.setHeader('Content-Type', name.endsWith('.js') ? 'text/javascript; charset=utf-8' : name.endsWith('.css') ? 'text/css' : 'text/html; charset=utf-8');
  res.end(fs.readFileSync(path.join(root, name)));
});
const PHONES = { 'iPhone 13': devices['iPhone 13'], 'iPhone SE': devices['iPhone SE'] }; // 390x664, 320x568
// 누르는 칸의 최소 크기(px). 웹 접근성 기준(WCAG 2.2 AA)은 24px입니다. 320px 화면의 달력은 한 주 7칸이라 가로만 32px까지 둡니다.
const MIN_HEIGHT = 36, MIN_WIDTH = 32;
const event = (id, title, start, end, extra = {}) => ({ id, title, allDay: false, timeType: 'range', start, end, repeat: 'none', repeatInterval: 1, repeatUntil: null, exceptions: [], reminder: null, categoryId: 'c1', memo: '', ...extra });
const fixture = () => ({
  categories: [{ id: 'c1', name: 'Synthetic work', color: '#3b82f6' }],
  events: [
    event('e1', 'Synthetic meeting', '2026-12-08T11:00', '2026-12-08T12:30'),
    event('e2', 'Synthetic weekly', '2026-12-01T14:00', '2026-12-01T15:00', { repeat: 'weekly' }),
    event('e3', 'Synthetic past event', '2026-12-04T09:00', '2026-12-04T10:00'),
  ],
  todos: [
    { id: 't1', title: 'Synthetic task today', done: false, due: '2026-12-08', priority: 2, categoryId: 'c1' },
    { id: 't2', title: 'Synthetic late task', done: false, due: '2026-12-01', priority: 1, categoryId: null },
    { id: 't3', title: 'Synthetic daily task', done: false, due: '2026-12-01', repeat: 'daily', repeatInterval: 1, repeatUntil: null, doneOn: {}, priority: 1, categoryId: 'c1', projectId: 'p1' },
  ],
  projects: [
    { id: 'p1', title: 'Synthetic goal', status: 'active', categoryId: 'c1', start: '2026-12-01', due: '2026-12-31', memo: '' },
    { id: 'p2', title: 'Synthetic habit', status: 'active', mode: 'daily', weekdays: [1, 2, 3], startDate: '2026-12-01', due: null, activityId: 'p2', categoryId: 'c1', memo: '' },
  ],
  goalRecords: [], goalDays: [], settings: { taskTrackingSince: '2026-11-01', theme: 'light' },
});

let browser, failures = 0;
async function scenario(name, run, { chromiumOnly = false } = {}) {
  if (chromiumOnly && useWebkit) { console.log('SKIP', '[WebKit]', name); return; }
  await Promise.all(Object.entries(PHONES).map(async ([phone, device]) => {
    const { defaultBrowserType, ...options } = device;
    const ctx = await browser.newContext({ ...options, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
    const page = await ctx.newPage();
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.clock.setFixedTime(new Date('2026-12-08T10:00:00+09:00'));
    await page.addInitScript(data => { if (!localStorage.getItem('planner-data')) localStorage.setItem('planner-data', JSON.stringify(data)); }, fixture());
    try {
      await page.goto('http://127.0.0.1:' + server.address().port);
      await page.waitForSelector('#homeBody .home');
      assert(await page.evaluate(() => matchMedia('(pointer: coarse)').matches), 'The phone must report a finger as its pointer');
      await run(page, ctx);
      assert.deepEqual(errors, [], 'Uncaught renderer errors');
      console.log('PASS', `[${phone}]`, name);
    } catch (error) { failures++; console.error('FAIL', `[${phone}]`, name, error.message, JSON.stringify(errors)); }
    finally { await ctx.close(); }
  }));
}
const nav = (page, name) => page.locator(`[data-nav="${name}"]`).first().tap();
const saved = page => page.evaluate(() => JSON.parse(localStorage.getItem('planner-data')));
// 손가락으로 밀기: 실제 터치 이벤트를 보내 브라우저가 스크롤로 처리하는지까지 봅니다.
async function swipe(ctx, page, x, y, dx, dy) {
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let i = 1; i <= 12; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (dx * i) / 12, y: y + (dy * i) / 12 }] });
    await page.waitForTimeout(16);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(300);
}
const none = (found, message) => assert(!Object.keys(found).length, message + ': ' + JSON.stringify(found));
// 주요 화면과 편집 창을 차례로 열고 check를 부릅니다.
async function eachScreen(page, check) {
  await check('home');
  await nav(page, 'calendar');
  for (const view of ['week', 'day', 'month']) { await page.locator(`[data-view="${view}"]`).tap(); await check('calendar ' + view); }
  await page.locator('.agenda-add').first().tap(); await check('new event'); await page.keyboard.press('Escape');
  await page.locator('.agenda .chip', { hasText: 'Synthetic weekly' }).tap(); await check('repeating event'); await page.keyboard.press('Escape');
  await nav(page, 'todos'); await check('tasks');
  await page.locator('[data-filter="late"]').tap(); await check('late tasks');
  await page.locator('#lateAllBtn').tap(); await check('move-all question'); await page.keyboard.press('Escape');
  await page.locator('#todo-create').tap(); await check('new task'); await page.keyboard.press('Escape');
  await nav(page, 'goals'); await check('goals');
  await nav(page, 'stats'); await check('stats');
  await nav(page, 'settings'); await check('settings');
  await page.locator('#quickOpen').tap(); await page.locator('#quickInput').fill('금 3시 리뷰'); await check('quick add'); await page.keyboard.press('Escape');
}

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  browser = useWebkit ? await webkit.launch() : await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined), args: ['--no-sandbox'] });

  await scenario('Swiping over an event scrolls the day and week views without moving the event', async (page, ctx) => {
    for (const view of ['day', 'week']) {
      await nav(page, 'calendar');
      await page.locator(`[data-view="${view}"]`).tap();
      const target = page.locator('.tg-event', { hasText: 'Synthetic meeting' });
      const top = () => page.evaluate(() => document.querySelector('.tg-body').scrollTop + document.querySelector('.app').scrollTop);
      await target.evaluate(el => el.scrollIntoView({ block: 'center' }));
      const box = await target.boundingBox();
      assert(await target.evaluate((el, p) => el.contains(document.elementFromPoint(p.x, p.y)), { x: box.x + box.width / 2, y: box.y + box.height / 2 }), `${view}: the swipe must start on the event`);
      const before = await top();
      await swipe(ctx, page, box.x + box.width / 2, box.y + box.height / 2, 0, -120);
      assert.equal((await saved(page)).events[0].start, '2026-12-08T11:00', `${view}: a swipe must never change the event`);
      assert(await top() > before + 40, `${view}: the screen must scroll (${before} -> ${await top()})`);
    }
  }, { chromiumOnly: true }); // 손가락 밀기는 Chromium의 실제 터치 입력으로만 흉내 낼 수 있습니다. 아이폰 확인은 실기기에서 합니다.

  await scenario('Month dots stay round for tasks as well as events', async page => {
    await nav(page, 'calendar');
    await page.locator('[data-view="month"]').tap();
    const dots = await page.locator('.cell.mini .dot').evaluateAll(all => all.map(el => { const b = el.getBoundingClientRect(); return { todo: el.classList.contains('todo'), w: b.width, h: b.height }; }));
    assert(dots.some(d => d.todo) && dots.some(d => !d.todo), 'The month must show both kinds of dots');
    const bad = dots.filter(d => Math.abs(d.w - d.h) > 0.5 || d.w > 8);
    assert.deepEqual(bad.slice(0, 2), [], `${bad.length} stretched dots`);
  });

  await scenario('Focusing a field does not make iPhone Safari zoom in', async page => {
    const small = {};
    await eachScreen(page, async where => {
      const found = await page.evaluate(() => [...(document.querySelector('dialog[open]') || document.body).querySelectorAll('input:not([type=checkbox]):not([type=radio]), select, textarea')]
        .filter(el => el.offsetParent && parseFloat(getComputedStyle(el).fontSize) < 16)
        .map(el => `${el.id || el.className || el.type}=${getComputedStyle(el).fontSize}`));
      if (found.length) small[where] = found;
    });
    none(small, 'Fields under 16px');
  });

  await scenario('Everything tappable is big enough for a finger and stays on screen', async page => {
    const small = {};
    await eachScreen(page, async where => {
      const found = await page.evaluate(([minW, minH]) => {
        const top = document.querySelector('dialog[open]') || document.body, out = [], seen = new Set();
        if (document.documentElement.scrollWidth > document.documentElement.clientWidth) out.push('sideways scroll');
        for (const el of top.querySelectorAll('button, select, summary, input:not([type=hidden])')) {
          if (!el.offsetParent || getComputedStyle(el).opacity === '0') continue; // 날짜 고르기용 숨은 입력칸
          const boxes = [el, el.closest('label')].filter(Boolean).map(x => x.getBoundingClientRect()).filter(b => b.width);
          const w = Math.max(...boxes.map(b => b.width)), h = Math.max(...boxes.map(b => b.height)), b = el.getBoundingClientRect();
          const name = `${el.id || el.className || el.type || el.tagName} ${Math.round(w)}x${Math.round(h)}`;
          const off = b.left < -1 || b.right > innerWidth + 1;
          if ((w < minW || h < minH || off) && !seen.has(name)) { seen.add(name); out.push(off ? name + ' off screen' : name); }
        }
        return out;
      }, [MIN_WIDTH, MIN_HEIGHT]);
      if (found.length) small[where] = found;
    });
    none(small, 'Targets too small');
  });

  await scenario('Ticking a task beside its box works and does not open the editor', async page => {
    // 브라우저가 가까운 칸으로 눌림을 옮겨 주는 보정에 기대지 않도록, 그 자리가 정말 체크 칸의 라벨인지도 봅니다.
    const hits = (x, y) => page.evaluate(p => !!document.elementFromPoint(p.x, p.y)?.closest('label')?.querySelector('input[type=checkbox]'), { x, y });
    await nav(page, 'todos');
    const input = page.locator('#todoList .todo', { hasText: 'Synthetic task today' }).locator('input');
    await input.evaluate(el => el.scrollIntoView({ block: 'center' }));
    const box = await input.boundingBox();
    assert(await hits(box.x + box.width / 2 + 16, box.y + box.height / 2), 'The area beside the box must belong to it');
    await page.touchscreen.tap(box.x + box.width / 2 + 16, box.y + box.height / 2); // 칸 중심에서 16px 옆
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('planner-data')).todos.find(t => t.id === 't1').done, null, { timeout: 3000 });
    await nav(page, 'home');
    const row = page.locator('.sch', { hasText: 'Synthetic meeting' });
    await row.evaluate(el => el.scrollIntoView({ block: 'center' }));
    const tick = await row.locator('input').boundingBox();
    assert(await hits(tick.x + tick.width / 2, tick.y + tick.height / 2 + 15), 'The area below the box must belong to it');
    await page.touchscreen.tap(tick.x + tick.width / 2, tick.y + tick.height / 2 + 15);
    await page.waitForFunction(() => { const e = JSON.parse(localStorage.getItem('planner-data')).events.find(x => x.id === 'e1'); return e.done || (e.doneOn && e.doneOn['2026-12-08']); }, null, { timeout: 3000 });
    assert.equal(await page.locator('dialog[open]').count(), 0, 'Ticking must not open the editor');
  });

  await scenario('Editor buttons stay reachable without scrolling the dialog', async page => {
    const hidden = {};
    await eachScreen(page, async where => {
      const bad = await page.evaluate(() => {
        const dialog = document.querySelector('dialog[open]');
        if (!dialog) return null;
        const row = dialog.querySelector('.dlg-actions');
        const bottom = Math.min(innerHeight, dialog.getBoundingClientRect().bottom), b = row.getBoundingClientRect();
        return b.bottom > bottom + 1 || b.top < dialog.getBoundingClientRect().top ? `${Math.round(b.top)}~${Math.round(b.bottom)} of ${Math.round(bottom)}` : null;
      });
      if (bad) hidden[where] = bad;
    });
    none(hidden, 'Buttons below the fold');
  });
  if (failures) process.exitCode = 1;
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
  await browser?.close(); await new Promise(r => server.close(r));
});
