// 문제 보고(diagnostics.js) 테스트: 개인 정보가 빠지는지와 최근 오류 기록. node test/diagnostics.test.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { redact, createErrorLog, buildReport, dataSecrets } = require('../diagnostics.js');

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('PASS', name); };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'planner-diag-'));

// 모두 만든 가짜 값입니다.
const EMAIL = 'someone.private@example.com';
const JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NSJ9.c2lnbmF0dXJlLXZhbHVlLXN5bnRoZXRpYw';
const REFRESH = 'r3fr3shT0k3nSynthetic0123456789abcdefABCDEF';
const TITLE = 'Synthetic dentist appointment';
const MEMO = 'Synthetic memo: bring the blue folder';
const USER = 'synthuser';
const data = {
  events: [{ id: 'e1', title: TITLE, memo: MEMO, start: '2026-11-04T10:00', end: '2026-11-04T11:00' }],
  todos: [{ id: 't1', title: 'Synthetic tax paperwork', memo: '' }],
  projects: [{ id: 'p1', title: 'Synthetic marathon goal', memo: 'Synthetic goal memo' }],
  categories: [{ id: 'c1', name: '업무', color: '#3b82f6' }],
};
const options = { userNames: [USER], secrets: dataSecrets(data) };

test('Redaction removes emails, tokens, keys and user names in paths', () => {
  const raw = [
    `login failed for ${EMAIL}`,
    `Authorization: Bearer ${JWT}`,
    `refresh_token=${REFRESH}&code=abc123`,
    '{"access_token":"' + REFRESH + '"}',
    'key sb_secret_SyntheticServerKey123',
    `C:\\Users\\${USER}\\OneDrive\\planner-data.json`,
    `C:/Users/${USER}/AppData/Roaming/my-planner`,
    `/home/${USER}/.config/my-planner and /Users/${USER}/Library`,
    `account 3f2b8c1e-9d4a-4f6b-8e2d-1a2b3c4d5e6f`,
  ].join('\n');
  const out = redact(raw, options);
  for (const secret of [EMAIL, JWT, REFRESH, 'abc123', 'sb_secret_SyntheticServerKey123', USER, '3f2b8c1e-9d4a-4f6b-8e2d-1a2b3c4d5e6f'])
    assert.ok(!out.includes(secret), 'still contains ' + secret + '\n' + out);
  assert.match(out, /C:\\Users\\\[사용자\]\\OneDrive\\planner-data\.json/);
  assert.match(out, /\/home\/\[사용자\]\/\.config\/my-planner/);
});

test('Redaction removes event, task and goal titles and memos', () => {
  const out = redact(`Could not move "${TITLE}" (${MEMO}); Synthetic tax paperwork; Synthetic marathon goal`, options);
  for (const text of [TITLE, MEMO, 'Synthetic tax paperwork', 'Synthetic marathon goal']) assert.ok(!out.includes(text), out);
});

test('The error log keeps only the most recent errors, redacted, across restarts', () => {
  const dir = tmp(), file = path.join(dir, 'planner-error-log.json');
  let clock = Date.UTC(2026, 10, 4, 1, 0, 0);
  const log = createErrorLog({ file, max: 5, now: () => new Date(clock), redactor: text => redact(text, options) });
  for (let i = 0; i < 8; i++) { clock += 1000; log.record('data:save', new Error(`write failed ${i} for ${EMAIL}`)); }
  const list = log.list();
  assert.equal(list.length, 5);
  assert.deepEqual(list.map(e => e.message.match(/write failed (\d)/)[1]), ['3', '4', '5', '6', '7']);
  assert.ok(!fs.readFileSync(file, 'utf8').includes(EMAIL), 'stored log must already be redacted');
  const restarted = createErrorLog({ file, max: 5 });
  assert.equal(restarted.list().length, 5);
});

test('Repeated identical errors are counted instead of filling the log', () => {
  const log = createErrorLog({ file: path.join(tmp(), 'log.json'), max: 3 });
  for (let i = 0; i < 10; i++) log.record('sync', Object.assign(new Error('Network unavailable'), { code: 'PLANNER_SYNC_RETRY' }));
  log.record('reminders', 'Notification failed');
  assert.deepEqual(log.list().map(e => [e.source, e.code, e.count]), [['sync', 'PLANNER_SYNC_RETRY', 10], ['reminders', null, 1]]);
});

test('A corrupt or unreadable log file starts empty instead of failing', () => {
  const file = path.join(tmp(), 'log.json');
  fs.writeFileSync(file, '{broken');
  const log = createErrorLog({ file });
  assert.deepEqual(log.list(), []);
  log.record('app', new Error('after corruption'));
  assert.equal(createErrorLog({ file }).list().length, 1);
});

test('The report has versions, storage mode, sync state and errors without personal data', () => {
  const text = buildReport({
    generatedAt: new Date(Date.UTC(2026, 10, 4, 1, 2, 3)),
    appVersion: '0.1.6', platform: 'win32', systemVersion: '10.0.22631', arch: 'x64',
    storage: { custom: true, problem: `저장 폴더를 찾을 수 없어요(C:\\Users\\${USER}\\OneDrive\\Planner)` },
    sync: { configured: true, connected: true, status: 'retry', pending: 3, conflictCount: 1, catchingUp: false,
      lastSyncAt: '2026-11-04T00:59:00.000Z', user: { id: '3f2b8c1e-9d4a-4f6b-8e2d-1a2b3c4d5e6f', email: EMAIL },
      oversizedItems: [{ kind: 'events', label: TITLE }], error: { code: 'PLANNER_SYNC_RETRY', message: '잠시 후 다시 시도해요.' } },
    update: { status: 'error', issue: 'network', version: '0.1.7' },
    errors: [{ at: '2026-11-04T01:00:00.000Z', source: 'data:save', code: 'EPERM', message: `EPERM C:\\Users\\${USER}\\x for ${TITLE}`, count: 2 }],
  }, options);
  for (const expected of ['0.1.6', '10.0.22631', 'x64', '동기화 폴더', '계정 동기화', 'retry', '대기 3', '충돌 1', '보류 1', 'PLANNER_SYNC_RETRY', 'data:save', 'EPERM', '2회', 'network'])
    assert.ok(text.includes(expected), 'missing ' + expected + '\n' + text);
  for (const secret of [EMAIL, TITLE, USER, '3f2b8c1e-9d4a-4f6b-8e2d-1a2b3c4d5e6f'])
    assert.ok(!text.includes(secret), 'report contains ' + secret + '\n' + text);
});

test('The report names the default folder when no sync folder or account is used', () => {
  const text = buildReport({ generatedAt: new Date(0), appVersion: '0.1.6', platform: 'win32', systemVersion: '10.0.19045', arch: 'x64',
    storage: { custom: false }, sync: { configured: true, connected: false, status: 'disconnected' }, update: null, errors: [] }, options);
  assert.match(text, /저장 방식: 기본 폴더/);
  assert.match(text, /계정 동기화: 사용 안 함/);
  assert.match(text, /최근 오류: 없음/);
});

test('Packaged and account-test apps include every local module main.js loads', () => {
  const root = path.join(__dirname, '..');
  const main = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
  const local = [...main.matchAll(/require\('\.\/([\w.-]+)'\)/g)].map(m => m[1].endsWith('.js') || m[1].endsWith('.json') ? m[1] : m[1] + '.js');
  assert.ok(local.includes('diagnostics.js'));
  const files = require('../package.json').build.files;
  const check = fs.readFileSync(path.join(root, 'tools/check-package.cjs'), 'utf8');
  const accountTest = fs.readFileSync(path.join(root, 'tools/build-account-test.cjs'), 'utf8');
  for (const file of local) {
    assert.ok(files.includes(file), 'package.json build.files is missing ' + file);
    assert.ok(check.includes(`'${file}'`), 'check-package.cjs does not require ' + file);
    assert.ok(accountTest.includes(`'${file}'`), 'build-account-test.cjs does not copy ' + file);
  }
});

console.log(`\n${passed} problem report checks passed`);
