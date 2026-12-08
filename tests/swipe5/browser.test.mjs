// 넘기는 5초 게임 — 실제 브라우저(Chromium) 검사
// 배포 빌드(dist/games/swipe5와 같은 파일)를 GitHub Pages와 같은 /-/games/swipe5/ 주소로 띄우고 직접 플레이합니다.
// Playwright 가짜 시계(page.clock)로 시간을 빨리 감아 실제로 기다리지 않습니다.

import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, existsSync, statSync } from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { chromium } from 'playwright';

import games from '../../games/swipe5/js/games/index.js';
import { solvers } from './helpers/solvers.mjs';

const require = createRequire(import.meta.url);
const { buildGames } = require('../../scripts/build-games.cjs');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json'
};

let out;
let server;
let browser;
let base;

before(async () => {
  out = mkdtempSync(path.join(os.tmpdir(), 'swipe5-site-'));
  buildGames({ root, out });
  server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    if (!url.pathname.startsWith('/-/')) return res.writeHead(404).end();
    let file = path.join(out, decodeURIComponent(url.pathname.slice(3)));
    if (!file.startsWith(out)) return res.writeHead(403).end();
    if (existsSync(file) && statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!existsSync(file)) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
    res.end(readFileSync(file));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}/-/games/swipe5/`;
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE || undefined });
});

after(async () => {
  await browser?.close();
  await new Promise((resolve) => (server ? server.close(resolve) : resolve()));
  if (out) rmSync(out, { recursive: true, force: true });
});

/** 휴대폰 크기 새 창(시계 멈춤). problems에 오류·실패한 요청이 모입니다. */
// 가짜 시계는 CSS 움직임(카드 넘김)까지 멈추지 못하므로, 기본은 '동작 줄이기'로 열어 카드가 바로 제자리에 오게 합니다.
async function open(
  query = '',
  { viewport = { width: 390, height: 780 }, colorScheme, reducedMotion = 'reduce', init } = {}
) {
  const ctx = await browser.newContext({ viewport, colorScheme, reducedMotion, hasTouch: true });
  const page = await ctx.newPage();
  if (init) await page.addInitScript(init); // 페이지 스크립트보다 먼저 실행(가짜 소리 장치 등)
  const problems = [];
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
  page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`));
  page.on('response', (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`));
  await page.clock.install({ time: 0 });
  await page.goto(base + query);
  await page.clock.pauseAt(10_000);
  const t = tools(page);
  return { page, problems, t, context: ctx, close: () => ctx.close() };
}

function tools(page) {
  let box = null;
  const t = {
    page,
    run: (ms) => page.clock.runFor(ms),
    async until(fn, arg, { step = 16, max = 20_000 } = {}) {
      for (let elapsed = 0; elapsed <= max; elapsed += step) {
        if (await page.evaluate(fn, arg)) return elapsed;
        await page.clock.runFor(step);
      }
      throw new Error(`가짜 시간 ${max}ms 안에 조건이 맞지 않음: ${fn}`);
    },
    state: () => page.evaluate(() => window.__swipe5.state()),
    async stage() {
      box = await page.evaluate(() => window.__swipe5.stage());
      return box;
    },
    at: (x, y) => [box.x + x, box.y + y],
    async click(x, y) {
      await t.stage();
      await page.mouse.click(...t.at(x, y));
    },
    /** 요소 가운데를 클릭(가짜 시계에서는 page.click의 '움직임 멈춤' 기다리기가 끝나지 않아 좌표로 누름) */
    async clickEl(selector) {
      const b = await page.locator(`.card.is-current ${selector}`).first().boundingBox();
      await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    },
    async drag(points) {
      await t.stage();
      await page.mouse.move(...t.at(points[0].x, points[0].y));
      await page.mouse.down();
      for (const p of points.slice(1)) await page.mouse.move(...t.at(p.x, p.y), { steps: 4 });
      await page.mouse.up();
    },
    async press() {
      const b = await t.stage();
      await page.mouse.move(...t.at(b.width / 2, b.height / 2));
      await page.mouse.down();
    },
    release: () => page.mouse.up(),
    phase: () => page.evaluate(() => window.__swipe5.phase),
    verdict: () => page.evaluate(() => window.__swipe5.verdict),
    /** 다음 카드가 시작(go)될 때까지 */
    async waitPlay() {
      await t.until(() => window.__swipe5.phase === 'play');
      await t.stage();
    },
    /** 아무것도 하지 않고 이번 판 판정이 날 때까지(다음 판으로 넘어가기 전에 멈춤) */
    idle: (max = 8000) => t.until(() => window.__swipe5.verdict !== null, undefined, { max }),
    async waitVerdict(max = 8000) {
      await t.until(() => window.__swipe5.verdict !== null, undefined, { max });
      return t.verdict();
    }
  };
  return t;
}

const visible = (page, screen) =>
  page.evaluate((name) => !document.querySelector(`[data-screen="${name}"]`).hidden, screen);

describe('처음 화면·개별 게임 목록', () => {
  test('오류 없이 열리고 모든 미니게임이 종류별 개별 게임 목록에 있다', async () => {
    const { page, problems, close } = await open();
    assert.equal(await visible(page, 'home'), true);
    assert.equal(await page.locator('[data-boot-warning]').count(), 0);
    assert.equal(await page.textContent('[data-screen="home"] [data-best]'), '0');
    assert.equal(
      await page.evaluate(() => typeof window.__swipe5),
      'undefined',
      '?test 없이는 숨김'
    );
    assert.equal(
      (await page.textContent('[data-screen="home"] [data-action="practice"]')).trim(),
      '개별 게임'
    );
    await page.click('[data-action="practice"]');
    assert.equal(await page.textContent('[data-screen="practice"] h2'), '개별 게임');
    const words = await page.locator('[data-practice] b').allTextContents();
    assert.deepEqual([...words].sort(), games.map((g) => g.word).sort());
    assert.ok((await page.locator('.list__heading').count()) >= 1);
    assert.deepEqual(problems, []);
    await close();
  });

  test('모바일: 확대 금지, 길게 누르기 메뉴·글자 선택 막기, 게임 영역 스크롤 막기', async () => {
    const { page, close } = await open('?test&game=cut');
    const viewport = await page.getAttribute('meta[name="viewport"]', 'content');
    assert.match(viewport, /user-scalable=no/);
    const css = await page.evaluate(() => {
      const body = getComputedStyle(document.body);
      return {
        select: body.userSelect || body.webkitUserSelect,
        overscroll: body.overscrollBehaviorY
      };
    });
    assert.equal(css.select, 'none');
    assert.equal(css.overscroll, 'none');
    const prevented = await page.evaluate(() => {
      const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
      document.body.dispatchEvent(event);
      return event.defaultPrevented;
    });
    assert.equal(prevented, true);
    const t = tools(page);
    await t.waitPlay();
    assert.equal(
      await page.evaluate(() => getComputedStyle(document.querySelector('.game')).touchAction),
      'none'
    );
    await close();
  });

  test('쇼츠처럼 다음 카드가 아래에서 올라오고 이전 카드는 위로 밀려난다', async () => {
    const { page, t, close } = await open('?test&game=stop&seed=3', {
      reducedMotion: 'no-preference'
    });
    await t.waitPlay();
    assert.equal(
      await page.evaluate(
        () => getComputedStyle(document.querySelector('.card')).transitionDuration
      ),
      '0.28s'
    );
    await page.keyboard.press('Space'); // 일부러 실패 → 다음 카드
    await t.until(() => window.__swipe5.phase === 'slide');
    const classes = await page.evaluate(() =>
      [...document.querySelectorAll('.card')].map((card) => [...card.classList].sort().join(' '))
    );
    assert.deepEqual(classes, ['card is-above is-go is-lose', 'card is-current']);
    const before = await page.evaluate(() => {
      const r = document.querySelectorAll('.card')[1].getBoundingClientRect();
      return r.top;
    });
    await page.waitForTimeout(400); // CSS 움직임은 실제 시간으로 흐름
    const after = await page.evaluate(
      () => document.querySelector('.card.is-current').getBoundingClientRect().top
    );
    assert.ok(after < before || before < 100, `카드가 위로 올라옴: ${before} → ${after}`);
    await t.waitPlay();
    assert.equal(await page.locator('.card').count(), 1, '지나간 카드는 지워짐');
    await close();
  });

  test('다크 모드는 기기 설정을 따른다', async () => {
    const light = await open();
    const dark = await open('', { colorScheme: 'dark' });
    const bg = (p) => p.page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    assert.equal(await bg(light), 'rgb(246, 241, 231)');
    assert.equal(await bg(dark), 'rgb(15, 17, 24)');
    await light.close();
    await dark.close();
  });
});

describe('미니게임마다 실제 플레이: 성공과 실패', () => {
  for (const game of games) {
    const solver = solvers[game.id];
    test(`${game.word} (${game.id})`, { skip: !solver && '풀이 없음' }, async () => {
      for (const kind of ['win', 'lose']) {
        const { page, problems, t, close } = await open(`?test&game=${game.id}&level=1&seed=7`);
        await t.waitPlay();
        // 지시 단어·힌트가 카드에 있었고 시작 뒤 걷혔다
        assert.equal(await page.textContent('.card.is-current .cue__word'), game.word);
        assert.ok(
          await page.evaluate(() =>
            document.querySelector('.card.is-current').classList.contains('is-go')
          )
        );
        await solver[kind](t);
        const verdict = await t.waitVerdict();
        assert.equal(verdict.result, kind, `${game.id} ${kind}: ${JSON.stringify(verdict)}`);
        if (kind === 'lose' && solver.loseDetail) {
          if (solver.loseDetail instanceof RegExp) assert.match(verdict.detail, solver.loseDetail);
          else assert.equal(verdict.detail, solver.loseDetail);
        }
        // 결과 표시: 성공!/실패! + 문구
        await t.run(30);
        const title = await page.textContent('.card.is-current .result__title');
        assert.equal(title, kind === 'win' ? '성공!' : '실패!');
        const score = await page.textContent('[data-score]');
        assert.equal(score, kind === 'win' ? '1' : '0');
        assert.deepEqual(problems, []);
        await close();
      }
    });
  }
});

describe('배속', () => {
  test('확인용 주소 ?speed=1.3: 6단계·1.3배로 시작, 제한 시간이 실제로 짧고, 끝 화면에 최고 속도', async () => {
    const { page, problems, t, close } = await open('?test&game=bigger&level=6&speed=1.3&seed=2');
    await t.waitPlay();
    assert.equal(await page.evaluate(() => window.__swipe5.speed), 1.3);
    assert.equal(await page.evaluate(() => window.__swipe5.level), 6);
    const duration = await page.evaluate(() => window.__swipe5.duration);
    const waited = await t.until(() => window.__swipe5.verdict !== null);
    assert.ok(
      Math.abs(waited - duration / 1.3) <= 48,
      `가만히 있으면 ${duration}ms가 아니라 약 ${Math.round(duration / 1.3)}ms 뒤 시간 초과: ${waited}ms`
    );
    await t.until(() => !document.querySelector('[data-screen="over"]').hidden, undefined, {
      max: 40_000
    });
    assert.equal(await page.textContent('[data-over-speed]'), '최고 속도 9 · 1.3배');
    assert.deepEqual(problems, []);
    await close();
  });
});

describe('도전 모드 한 판', () => {
  test('무작위 순서로 여러 게임을 이기고, 목숨 3개를 잃으면 게임오버 → 최고 기록 저장 → 탭 한 번 재시작', async () => {
    const { page, problems, t, close, context } = await open('?test');
    await page.click('[data-action="start"]');
    const played = [];
    // 처음 5판은 이기고
    for (let i = 0; i < 5; i += 1) {
      await t.waitPlay();
      const id = await page.evaluate(() => window.__swipe5.game);
      played.push(id);
      if (!solvers[id]) break;
      await solvers[id].win(t);
      const verdict = await t.waitVerdict();
      assert.equal(verdict.result, 'win', `${id}: ${verdict.detail}`);
      await t.until(() => window.__swipe5.phase !== 'result');
    }
    const wins = played.filter((id) => solvers[id]).length;
    assert.equal(
      new Set(played).size,
      played.length,
      '한 바퀴 안에서는 같은 게임이 다시 나오지 않음'
    );
    // 그다음은 가만히 있어서 지기(목숨 3개)
    await t.until(() => !document.querySelector('[data-screen="over"]').hidden, undefined, {
      max: 40_000
    });
    assert.equal(await page.textContent('[data-final-score]'), String(wins));
    assert.equal(
      await page.textContent('[data-over-message]'),
      wins > 0 ? '첫 기록!' : '1점부터 시작해 봐요!'
    );
    assert.equal(await page.locator('[data-history] li').count(), wins + 3);
    assert.equal(await page.textContent('[data-lives]'), '♡♡♡');

    // 바로 탭하면 무시(실수 방지), 잠시 뒤 탭하면 즉시 재시작
    await page.mouse.click(195, 300);
    assert.equal(await visible(page, 'over'), true);
    await t.run(700);
    await page.mouse.click(195, 300);
    assert.equal(await visible(page, 'play'), true);
    assert.equal(await page.textContent('[data-score]'), '0');
    assert.equal(await page.textContent('[data-lives]'), '♥♥♥');
    await page.click('[data-action="quit"]');
    assert.equal(await visible(page, 'home'), true);
    assert.equal(await page.textContent('[data-screen="home"] [data-best]'), String(wins));

    // 다시 열어도 기록이 남아 있음(기기 저장)
    const again = await context.newPage();
    await again.goto(base);
    assert.equal(await again.textContent('[data-screen="home"] [data-best]'), String(wins));
    assert.deepEqual(problems, []);
    await close();
  });

  test('개별 게임: 세 판마다 속도 단계가 오르고, 게임별 최고 기록이 목록에 남는다', async () => {
    // 이름을 바꾸기 전(연습)에 저장된 기록도 그대로 보여야 함
    const { page, t, close } = await open('?test', {
      init: () => {
        if (!localStorage.getItem('swipe5:practice:cut'))
          localStorage.setItem('swipe5:practice:cut', '2');
      }
    });
    await page.click('[data-action="practice"]');
    assert.equal(await page.textContent('[data-practice="cut"] em'), '최고 2');
    await page.click('[data-practice="pump"]');
    assert.equal(await page.textContent('[data-mode-label]'), '개별 · 눌러!');
    for (let i = 0; i < 4; i += 1) {
      await t.waitPlay();
      assert.equal(await page.evaluate(() => window.__swipe5.level), i < 3 ? 1 : 2);
      await solvers.pump.win(t);
      assert.equal((await t.waitVerdict()).result, 'win');
      if (i === 2) {
        await t.until(() => document.querySelector('.cue__badge')?.textContent === '속도 2단계!');
        assert.equal(await page.textContent('[data-level]'), '2');
      }
      await t.until(() => window.__swipe5.phase !== 'result');
    }
    await t.until(() => !document.querySelector('[data-screen="over"]').hidden, undefined, {
      max: 40_000
    });
    assert.equal(await page.textContent('[data-final-score]'), '4');
    assert.equal(await page.textContent('[data-over-title]'), '개별 게임 · 눌러!');
    assert.equal((await page.textContent('[data-over-practice]')).trim(), '게임 목록');
    await page.click('[data-over-practice]');
    assert.equal(await page.textContent('[data-practice="pump"] em'), '최고 4');
    await close();
  });

  test('앱을 잠깐 나갔다 오면 멈춤 화면: 이어서 하기는 점수·목숨 그대로 같은 게임부터, 그만하기는 처음 화면', async () => {
    const { page, problems, t, close } = await open('?test');
    const setHidden = (hidden) =>
      page.evaluate((value) => {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => value });
        Object.defineProperty(document, 'visibilityState', {
          configurable: true,
          get: () => (value ? 'hidden' : 'visible')
        });
        document.dispatchEvent(new Event('visibilitychange'));
      }, hidden);
    const pauseShown = () => page.evaluate(() => !document.querySelector('[data-pause]').hidden);

    await page.click('[data-action="start"]');
    await t.waitPlay();
    const first = await page.evaluate(() => window.__swipe5.game);
    await solvers[first].win(t);
    assert.equal((await t.waitVerdict()).result, 'win');
    await t.until(() => window.__swipe5.phase !== 'result');
    await t.waitPlay();
    const interrupted = await page.evaluate(() => window.__swipe5.game);

    await setHidden(true); // 전화·다른 앱으로 나감
    assert.equal(await t.phase(), 'paused');
    assert.equal(await pauseShown(), true);
    await t.run(5000);
    assert.equal(await t.phase(), 'paused', '나가 있는 동안 시간이 흘러도 지지 않음');
    await setHidden(false);
    assert.equal(await pauseShown(), true, '돌아와도 누를 때까지 기다림');
    assert.equal(await page.textContent('[data-score]'), '1');
    assert.equal(await page.textContent('[data-lives]'), '♥♥♥');

    await page.click('[data-pause] [data-action="resume"]');
    assert.equal(await pauseShown(), false);
    await t.waitPlay();
    assert.equal(await page.evaluate(() => window.__swipe5.game), interrupted, '같은 게임부터');
    assert.equal(await page.textContent('[data-score]'), '1');

    await setHidden(true);
    await page.click('[data-pause] [data-action="quit"]');
    assert.equal(await visible(page, 'home'), true);
    assert.equal(await pauseShown(), false);
    assert.equal(await t.phase(), 'idle');
    assert.deepEqual(problems, []);
    await close();
  });

  test('앱을 나갔다 와서 이어서 하기를 누르면 끊겼던 소리가 다시 난다(아이폰 interrupted)', async () => {
    // 가짜 소리 장치: 소리마다 그때 장치 상태를 기록(running이어야 실제로 들림)
    const fakeAudio = () => {
      const log = { contexts: [], played: [] };
      window.__audio = log;
      const param = () => ({ setValueAtTime() {}, exponentialRampToValueAtTime() {} });
      window.AudioContext = class {
        constructor() {
          this.state = 'suspended';
          this.currentTime = 0;
          this.destination = {};
          log.contexts.push(this);
        }
        resume() {
          this.state = 'running';
          return Promise.resolve();
        }
        createOscillator() {
          return {
            frequency: param(),
            connect() {},
            start: () => log.played.push(this.state),
            stop() {}
          };
        }
        createGain() {
          return { gain: param(), connect() {} };
        }
      };
    };
    const { page, problems, t, close } = await open('?test', { init: fakeAudio });
    const setHidden = (hidden) =>
      page.evaluate((value) => {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => value });
        document.dispatchEvent(new Event('visibilitychange'));
        // 아이폰은 앱이 뒤로 가면 소리 장치를 끊김(interrupted)으로 바꾼다
        if (value) for (const c of window.__audio.contexts) c.state = 'interrupted';
      }, hidden);

    await page.click('[data-action="start"]');
    await t.waitPlay();
    assert.ok(
      await page.evaluate(() => window.__audio.played.includes('running')),
      '처음엔 소리 남'
    );

    await setHidden(true);
    await setHidden(false);
    const before = await page.evaluate(() => window.__audio.played.length);
    await page.click('[data-pause] [data-action="resume"]');
    await t.waitPlay();
    const after = await page.evaluate((n) => window.__audio.played.slice(n), before);
    assert.ok(after.length > 0, '이어서 한 뒤에도 소리를 냄');
    assert.deepEqual([...new Set(after)], ['running'], '끊긴 장치가 아니라 켜진 장치에서');
    assert.deepEqual(problems, []);
    await close();
  });

  test('Esc(또는 ✕)로 그만두면 기록하지 않고 처음 화면으로', async () => {
    const { page, t, close } = await open('?test');
    await page.click('[data-action="start"]');
    await t.waitPlay();
    await page.keyboard.press('Escape');
    assert.equal(await visible(page, 'home'), true);
    assert.equal(await page.evaluate(() => document.querySelectorAll('.card').length), 0);
    assert.equal(await page.evaluate(() => window.__swipe5.phase), 'idle');
    await close();
  });
});

describe('설치·오프라인(PWA)', () => {
  test('앱 정보(manifest)·아이콘이 있고, 한 번 연 뒤에는 인터넷 없이도 열린다', async () => {
    const context = await browser.newContext({ viewport: { width: 390, height: 780 } });
    const page = await context.newPage();
    await page.goto(base);
    const manifest = await page.evaluate(async () => {
      const link = document.querySelector('link[rel="manifest"]');
      return (await fetch(link.href)).json();
    });
    assert.equal(manifest.display, 'standalone');
    assert.equal(manifest.start_url, './');
    for (const icon of manifest.icons) {
      const res = await page.request.get(new URL(icon.src, base).href);
      assert.equal(res.status(), 200, icon.src);
    }
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    assert.ok(
      await page.evaluate(() => !!navigator.serviceWorker.controller),
      '서비스 워커가 화면을 맡음'
    );
    await context.setOffline(true);
    await page.goto(base + '?test&game=stop');
    assert.equal(await page.evaluate(() => typeof window.__swipe5), 'object');
    await page.waitForFunction(() => window.__swipe5.phase === 'play');
    await context.setOffline(false);
    await context.close();
  });

  test('서비스 워커를 막아 둔 곳(미리보기 창·일부 브라우저)에서도 게임은 시작된다', async () => {
    const context = await browser.newContext({ viewport: { width: 390, height: 780 } });
    // 샌드박스 iframe 등에서는 navigator.serviceWorker를 읽기만 해도 SecurityError가 납니다.
    await context.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, 'serviceWorker', {
        configurable: true,
        get() {
          throw new DOMException('The document is sandboxed', 'SecurityError');
        }
      });
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(base);
    await page.waitForLoadState('load');
    assert.deepEqual(errors, []);
    assert.equal(await page.locator('[data-boot-warning]').count(), 0);
    assert.equal(await visible(page, 'home'), true);
    await context.close();
  });
});
