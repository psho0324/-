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
  assert.match(release, /태그는 사용자나 Codex가/, 'the tag step names who pushes tags');
  for (const command of ['npm test', 'npm run test:renderer', 'npm run test:planner-sync', 'npm run build'])
    assert.ok(text.includes(command), 'missing command: ' + command);
  for (const folder of ['desktop/', 'supabase/migrations/', 'tests/', '.github/workflows/'])
    assert.ok(text.includes(folder), 'missing folder: ' + folder);
});

// 12/4 통합 결정: CLAUDE.md는 첫 줄에서 AGENTS.md를 불러오고, main에 12/3 추가된 작업 지침도 함께 둡니다.
// 배포 승인 문장은 AGENTS.md에만 있어야 합니다(아래 검사).
test('CLAUDE.md imports AGENTS.md first and keeps the 12/3 work guidance', () => {
  assert.ok(exists('CLAUDE.md'), 'CLAUDE.md is missing');
  const text = read('CLAUDE.md');
  assert.equal(text.split('\n')[0], '@AGENTS.md', 'CLAUDE.md must import AGENTS.md on its first line');
  for (const heading of ['## 절대 규칙', '## 작업 방식', '## 문서 갱신'])
    assert.ok(text.includes(heading), 'CLAUDE.md lost the 12/3 guidance section: ' + heading);
});

test('README, SETUP and CHANGES point to AGENTS.md instead of repeating the release rule', () => {
  for (const file of ['README.md', 'SETUP.md', 'desktop/README.md', 'desktop/CHANGES.md', 'desktop/docs/auto-update.md'])
    assert.match(read(file), /AGENTS\.md/, file + ' does not point to AGENTS.md');
  const tracked = execFileSync('git', ['ls-files', '*.md'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
  const repeats = tracked.filter((file) => file !== 'AGENTS.md' && read(file).includes(RULE));
  assert.deepEqual(repeats, [], 'only AGENTS.md states the release rule');
});

// GitHub Actions의 Node.js 20 지원 종료: 아래 메이저 버전부터 node24로 실행됩니다.
// 2026-12-01 각 저장소의 action.yml(runs.using)에서 확인했습니다. upload-pages-artifact는
// composite이므로 내부에서 쓰는 upload-artifact가 node24인 v5부터 해당합니다.
const NODE24_FROM = {
  'actions/checkout': 5,
  'actions/setup-node': 5,
  'actions/upload-artifact': 6,
  'actions/download-artifact': 7,
  'actions/upload-pages-artifact': 5,
  'actions/deploy-pages': 5
};
test('Workflows use action versions that run on Node.js 24', () => {
  const dir = path.join(root, '.github/workflows');
  const old = [];
  for (const file of fs.readdirSync(dir).filter((name) => /\.ya?ml$/.test(name))) {
    for (const [, action, major] of read('.github/workflows/' + file).matchAll(/uses:\s*([\w.-]+\/[\w.-]+)@v(\d+)/g)) {
      assert.ok(action in NODE24_FROM, `${file}: ${action} is not in the checked list`);
      if (Number(major) < NODE24_FROM[action]) old.push(`${file}: ${action}@v${major}`);
    }
  }
  assert.deepEqual(old, [], 'actions still on Node.js 20');
});

console.log(`${passed} repository rule checks passed`);
