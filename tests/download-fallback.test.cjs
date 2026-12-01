// 홈페이지 다운로드: 표시 버전과 실제 파일 주소가 같은지, Supabase에 닿지 못해도 카드와 다운로드가 보이는지.
// 실제 Supabase나 GitHub에 요청하지 않습니다(모든 외부 요청을 가로챕니다).
const fs = require('node:fs'),
  path = require('node:path'),
  http = require('node:http'),
  assert = require('node:assert/strict'),
  { chromium } = require('playwright');
const root = path.join(__dirname, '..');
const pinned = (version) =>
  `https://github.com/psho0324/-/releases/download/v${version}/MyPlanner-Setup.exe`;
let passed = 0;

(async () => {
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://localhost'),
      file = path.resolve(root, '.' + (u.pathname === '/' ? '/index.html' : u.pathname));
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404).end();
      return;
    }
    res.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html');
    res.end(fs.readFileSync(file));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_EXECUTABLE || chromium.executablePath(),
    args: ['--no-sandbox']
  });
  // 실제 config.js를 읽고, Supabase 주소만 테스트용으로 바꿉니다.
  const realConfig = fs.readFileSync(path.join(root, 'config.js'), 'utf8');
  // supabase: 'none'(연결 설정 없음) | 'fail'(접속 불가) | 'error'(서버 오류)
  async function open(name, { supabase = 'none', patch = '' } = {}, run) {
    const context = await browser.newContext();
    const errors = [];
    context.on('page', (page) => page.on('pageerror', (e) => errors.push(e.message)));
    await context.route('**/config.js*', (route) =>
      route.fulfill({
        contentType: 'text/javascript',
        body: realConfig + `\nwindow.WORKSPACE_CONFIG.supabaseUrl='${supabase === 'none' ? '' : 'https://workspace-down.supabase.co'}';\n` + patch
      })
    );
    await context.route('https://workspace-down.supabase.co/**', (route) =>
      supabase === 'fail' ? route.abort('connectionrefused') : route.fulfill({ status: 503, body: 'unavailable' })
    );
    await context.route('https://github.com/**', (route) => route.abort());
    const page = await context.newPage();
    try {
      await page.goto(base + '/');
      await run(page);
      assert.deepEqual(errors, [], 'page errors');
      passed++;
      console.log('PASS', name);
    } finally {
      await context.close();
    }
  }
  const version = /downloadVersion:\s*'([^']+)'/.exec(realConfig)[1];

  try {
    await open('The download link is the installer of the displayed config version', {}, async (page) => {
      await page.getByRole('button', { name: '캘린더 앱 다운로드', exact: true }).click();
      const link = page.locator('#download-pc-link');
      await link.waitFor();
      assert.equal(await page.locator('#download-version').textContent(), '버전 ' + version);
      assert.equal(await link.getAttribute('href'), pinned(version));
    });

    await open('A newer config version changes both the label and the file', { patch: "window.WORKSPACE_CONFIG.desktopReleases.calendar.downloadVersion='9.8.7';" }, async (page) => {
      await page.getByRole('button', { name: '캘린더 앱 다운로드', exact: true }).click();
      await page.locator('#download-pc-link').waitFor();
      assert.equal(await page.locator('#download-version').textContent(), '버전 9.8.7');
      assert.equal(await page.locator('#download-pc-link').getAttribute('href'), pinned('9.8.7'));
    });

    for (const supabase of ['fail', 'error']) {
      await open(`Without Supabase (${supabase === 'fail' ? 'unreachable' : 'server error'}) project cards and the download still show`, { supabase }, async (page) => {
        await page.locator('.project-card').first().waitFor({ timeout: 10000 });
        const names = await page.locator('.project-card h3').allTextContents();
        const expected = (await page.evaluate(() => window.projects.filter((p) => p.showInProjects !== false).map((p) => p.name)));
        assert.deepEqual(names, expected);
        assert.match(await page.locator('#project-status').textContent(), /기본 정보/);
        await page.getByRole('button', { name: '캘린더 앱 다운로드', exact: true }).click();
        const link = page.locator('#download-pc-link');
        await link.waitFor({ timeout: 10000 });
        assert.equal(await link.getAttribute('href'), pinned(version));
        assert.equal(await page.locator('#download-version').textContent(), '버전 ' + version);
        assert.equal(await page.locator('#download-status').textContent(), '');
      });
    }
    console.log(`${passed} homepage download checks passed`);
  } finally {
    await browser.close();
    server.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
