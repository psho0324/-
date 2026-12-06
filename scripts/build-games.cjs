// 웹게임 배포: games/<이름>/ 폴더의 공개 파일만 dist/games/<이름>/으로 복사합니다.
// 서비스 워커(sw.js)가 있으면 실제 배포 파일 목록과 내용 해시(버전)를 채웁니다.
// 파일이 하나라도 바뀌면 버전이 바뀌어 설치된 앱(PWA)이 새 파일을 받습니다.
const fs = require('node:fs'),
  path = require('node:path'),
  crypto = require('node:crypto');

/** 각 게임 폴더 맨 위에서 배포하지 않는 개발용 항목 */
const DEV_ONLY = new Set(['package.json', 'README.md', 'templates', 'tools', 'node_modules']);

function listFiles(dir, base = dir) {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((entry) => {
      const full = path.join(dir, entry.name);
      return entry.isDirectory()
        ? listFiles(full, base)
        : [path.relative(base, full).split(path.sep).join('/')];
    })
    .sort();
}

function fillServiceWorker(gameOut) {
  const swPath = path.join(gameOut, 'sw.js');
  if (!fs.existsSync(swPath)) return null;
  const files = listFiles(gameOut).filter((file) => file !== 'sw.js');
  const hash = crypto.createHash('sha256');
  for (const file of files) {
    hash.update(file + '\0');
    hash.update(fs.readFileSync(path.join(gameOut, file)));
  }
  const version = hash.digest('hex').slice(0, 12);
  const source = fs.readFileSync(swPath, 'utf8');
  const filled = source
    .replace("const VERSION = 'dev';", `const VERSION = '${version}';`)
    .replace('const FILES = [];', `const FILES = ${JSON.stringify(['./', ...files])};`);
  if (!filled.includes(version) || filled.includes('const FILES = [];'))
    throw Error(`${swPath}: VERSION/FILES placeholders were not found`);
  fs.writeFileSync(swPath, filled);
  return version;
}

/**
 * @param {{ root: string, out: string }} options out은 배포 폴더(dist)
 * @returns {{ name: string, version: string|null }[]}
 */
function buildGames({ root, out }) {
  const gamesDir = path.join(root, 'games');
  if (!fs.existsSync(gamesDir)) return [];
  const built = [];
  for (const entry of fs.readdirSync(gamesDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    const from = path.join(gamesDir, entry.name);
    const to = path.join(out, 'games', entry.name);
    fs.mkdirSync(to, { recursive: true });
    for (const item of fs.readdirSync(from)) {
      if (DEV_ONLY.has(item) || item.startsWith('.')) continue;
      fs.cpSync(path.join(from, item), path.join(to, item), { recursive: true });
    }
    built.push({ name: entry.name, version: fillServiceWorker(to) });
  }
  return built;
}

module.exports = { buildGames, listFiles, DEV_ONLY };
