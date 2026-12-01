// Repository rule files: AGENTS.md is the single source for work and release rules.
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict'),
  { execFileSync } = require('node:child_process');
const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const exists = (file) => fs.existsSync(path.join(root, file));
let passed = 0;
const test = (name, fn) => {
  fn();
  passed++;
  console.log('PASS', name);
};
const RULE = '모든 배포는 사용자가 확인하고 승인한 뒤에만 진행한다';

test('AGENTS.md holds work rules, release procedure, folder layout and test commands', () => {
  assert.ok(exists('AGENTS.md'), 'AGENTS.md is missing');
  const text = read('AGENTS.md');
  for (const heading of ['## 작업 규칙', '## 배포 절차', '## 폴더 구조', '## 테스트 명령'])
    assert.ok(text.includes(heading), 'missing section: ' + heading);
  assert.ok(text.includes(RULE), 'release approval rule');
  for (const rule of ['배포해', '운영 Supabase', '마이그레이션', '비밀 키', '실패하는 테스트', '커밋'])
    assert.ok(text.includes(rule), 'missing work rule about: ' + rule);
  // 배포 절차의 번호 단계: 검사 → 사용자 승인 → 버전 변경 → 태그 → 공개 파일 크기·해시 확인 → 홈페이지 다운로드 버전 갱신
  const release = text.slice(text.indexOf('## 배포 절차'), text.indexOf('\n## ', text.indexOf('## 배포 절차')));
  const steps = [...release.matchAll(/^(\d+)\. \*\*(.+?)\*\*/gm)].map((m) => m[2]);
  const expected = ['검사', '승인', '버전', '태그', '크기·해시', '홈페이지'];
  assert.equal(steps.length, expected.length, 'release steps: ' + steps.join(' / '));
  steps.forEach((step, i) => assert.ok(step.includes(expected[i]), `step ${i + 1} should be about ${expected[i]}: ${step}`));
  for (const command of ['npm test', 'npm run test:renderer', 'npm run test:planner-sync', 'npm run build'])
    assert.ok(text.includes(command), 'missing command: ' + command);
  for (const folder of ['desktop/', 'supabase/migrations/', 'tests/', '.github/workflows/'])
    assert.ok(text.includes(folder), 'missing folder: ' + folder);
});

test('CLAUDE.md only imports AGENTS.md', () => {
  assert.ok(exists('CLAUDE.md'), 'CLAUDE.md is missing');
  assert.equal(read('CLAUDE.md').trim(), '@AGENTS.md');
});

test('README, SETUP and CHANGES point to AGENTS.md instead of repeating the release rule', () => {
  for (const file of ['README.md', 'SETUP.md', 'desktop/README.md', 'desktop/CHANGES.md', 'desktop/docs/auto-update.md'])
    assert.match(read(file), /AGENTS\.md/, file + ' does not point to AGENTS.md');
  const tracked = execFileSync('git', ['ls-files', '*.md'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
  const repeats = tracked.filter((file) => file !== 'AGENTS.md' && read(file).includes(RULE));
  assert.deepEqual(repeats, [], 'only AGENTS.md states the release rule');
});

console.log(`${passed} repository rule checks passed`);
