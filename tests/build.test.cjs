const fs = require('node:fs'),
  path = require('node:path'),
  http = require('node:http'),
  assert = require('node:assert/strict'),
  { spawn } = require('node:child_process');
const root = path.join(__dirname, '..');
(async () => {
  const server = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    if (req.url.endsWith('workspace_public_list'))
      res.end(JSON.stringify({ total: 1, items: [{ id: 'safe-app', data: { name: 'Public' } }] }));
    else
      res.end(
        JSON.stringify({
          id: 'safe-app',
          data: {
            name: '<script>unsafe</script>',
            description: 'A "quoted" description',
            note: 'Public detail only',
            url: 'javascript:alert(1)'
          }
        })
      );
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const child = spawn(process.execPath, ['scripts/build.cjs'], {
      cwd: root,
      env: {
        ...process.env,
        WORKSPACE_SNAPSHOT: '1',
        WORKSPACE_BUILD_API: 'http://127.0.0.1:' + server.address().port,
        WORKSPACE_BUILD_KEY: 'sb_publishable_test'
      },
      stdio: 'pipe'
    });
    let output = '';
    child.stderr.on('data', (b) => (output += b));
    const code = await new Promise((r) => child.on('exit', r));
    assert.equal(code, 0, output);
    const html = fs.readFileSync(path.join(root, 'dist/projects/safe-app/index.html'), 'utf8');
    assert(html.includes('&lt;script&gt;unsafe&lt;/script&gt;'));
    assert(!html.includes('href="javascript:'));
    assert(html.includes('property="og:title"'));
    assert(html.includes('Public detail only'));
    assert(
      fs.readFileSync(path.join(root, 'dist/sitemap.xml'), 'utf8').includes('projects/safe-app/')
    );
    assert(!fs.existsSync(path.join(root, 'dist/tests')));
    assert(!fs.existsSync(path.join(root, 'dist/.git')));

    // 웹게임(games/<이름>/): 공개 파일만 배포하고, 서비스 워커에 실제 파일 목록과 내용 버전을 채웁니다.
    const game = path.join(root, 'dist/games/swipe5');
    for (const file of ['index.html', 'manifest.webmanifest', 'sw.js', 'js/main.js', 'css/app.css'])
      assert(fs.existsSync(path.join(game, file)), 'game file missing from dist: ' + file);
    for (const file of ['package.json', 'README.md', 'templates', 'tools'])
      assert(!fs.existsSync(path.join(game, file)), 'development file deployed: ' + file);
    const listed = (dir, base = dir) =>
      fs
        .readdirSync(dir, { withFileTypes: true })
        .flatMap((e) =>
          e.isDirectory()
            ? listed(path.join(dir, e.name), base)
            : [path.relative(base, path.join(dir, e.name)).split(path.sep).join('/')]
        );
    const sw = fs.readFileSync(path.join(game, 'sw.js'), 'utf8');
    const version = sw.match(/const VERSION = '([a-f0-9]{12})';/);
    assert(version, 'service worker version was not filled in');
    const files = JSON.parse(sw.match(/const FILES = (\[.*?\]);/s)[1]);
    assert.deepEqual(
      files.filter((f) => f !== './').sort(),
      listed(game)
        .filter((f) => f !== 'sw.js')
        .sort(),
      'service worker file list must match the deployed game files'
    );
    assert(files.includes('./'), 'start URL is cached for offline launch');
    assert(
      fs.readFileSync(path.join(root, 'dist/sitemap.xml'), 'utf8').includes('games/swipe5/'),
      'game page is listed in the sitemap'
    );
    console.log(
      'PASS: published-only static detail build, escaped user content, safe links, metadata, sitemap, no test or Git files in deployment, web game with filled service worker.'
    );
  } finally {
    await new Promise((r) => server.close(r));
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
