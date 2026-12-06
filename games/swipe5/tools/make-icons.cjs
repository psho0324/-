// 앱 아이콘 PNG 만들기: icons/icon.svg → 192·512·maskable 512·apple-touch-icon(180)
// 아이콘 그림을 바꾼 뒤 저장소 맨 위에서 한 번 실행하고, 만들어진 PNG를 함께 커밋합니다.
//   node games/swipe5/tools/make-icons.cjs
// (Playwright Chromium 필요. CHROMIUM_EXECUTABLE로 경로 지정 가능)

const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const dir = path.join(__dirname, '..', 'icons');
const svg = fs.readFileSync(path.join(dir, 'icon.svg'), 'utf8');
const BG = '#ff5a1f';

const targets = [
  { file: 'icon-192.png', size: 192, inset: 0, round: true },
  { file: 'icon-512.png', size: 512, inset: 0, round: true },
  // maskable: 휴대폰이 모양을 잘라 쓰므로 가장자리까지 배경을 채우고 그림은 가운데 80% 안에
  { file: 'icon-maskable-512.png', size: 512, inset: 0.1, round: false },
  // 아이폰은 모서리를 직접 둥글게 자릅니다
  { file: 'apple-touch-icon.png', size: 180, inset: 0, round: false }
];

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_EXECUTABLE || undefined
  });
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  for (const { file, size, inset, round } of targets) {
    const art = round ? svg : svg.replace(/rx="112"/, 'rx="0"');
    const pad = Math.round(size * inset);
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(
      `<body style="margin:0;background:${round ? 'transparent' : BG}">` +
        `<div style="width:${size}px;height:${size}px;padding:${pad}px;box-sizing:border-box">` +
        art.replace('<svg ', `<svg width="${size - pad * 2}" height="${size - pad * 2}" `) +
        '</div></body>'
    );
    await page.screenshot({ path: path.join(dir, file), omitBackground: round });
    console.log('made', file);
  }
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
