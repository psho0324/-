// 화면 연결: 처음·개별 게임 목록·설정·게임·게임오버 화면과 버튼을 엔진에 이어 줍니다.
// 개별 게임은 예전 이름이 "연습"이라 코드 안 이름(practice)과 저장 자리(swipe5:practice:<id>)는 그대로입니다.

import { MAX_LEVEL } from './engine/difficulty.js';
import { createHaptics } from './engine/haptics.js';
import { MODES } from './engine/modes.js';
import { createRegistry, GAME_TYPES } from './engine/registry.js';
import { overMessage } from './engine/result.js';
import { createRunner } from './engine/runner.js';
import { createSound } from './engine/sound.js';
import { stepsOf } from './engine/speed.js';
import { createStore } from './engine/storage.js';
import { createFeed, showScreen } from './engine/transition.js';
import games from './games/index.js';

const params = new URLSearchParams(location.search);
const TEST_MODE = params.has('test');
const RESTART_GUARD_MS = 600; // 게임오버 직후 실수로 탭해 바로 시작되는 것 막기

const app = document.querySelector('#app');
const $ = (selector) => app.querySelector(selector);
const $$ = (selector) => [...app.querySelectorAll(selector)];

const registry = createRegistry(games);
const store = createStore();
const sound = createSound();
const haptics = createHaptics();
const feed = createFeed({ feed: $('[data-feed]') });

function applySettings(settings) {
  sound.enabled = settings.sound;
  haptics.enabled = settings.vibrate;
  for (const input of $$('[data-setting]'))
    input.checked = Boolean(settings[input.dataset.setting]);
}

const hudEls = {
  lives: $('[data-lives]'),
  score: $('[data-score]'),
  level: $('[data-level]'),
  levelBox: $('[data-level-box]'),
  timer: $('[data-timer]')
};
// 화면의 "속도" 숫자: 1~6단계, 그 뒤로는 빨라질 때마다 7, 8, 9… 더 못 빨라지면 MAX
let shownSpeed = 1;
const hud = {
  update({ lives, maxLives, score, display, top }) {
    hudEls.lives.textContent = '♥'.repeat(lives) + '♡'.repeat(Math.max(0, maxLives - lives));
    hudEls.lives.setAttribute('aria-label', `목숨 ${lives}개`);
    hudEls.score.textContent = String(score);
    hudEls.level.textContent = top ? 'MAX' : String(display);
    if (display !== shownSpeed) {
      hudEls.levelBox.classList.remove('is-up');
      void hudEls.levelBox.offsetWidth;
      hudEls.levelBox.classList.add('is-up');
      shownSpeed = display;
    }
  },
  timer(ratio) {
    const value = Math.max(0, Math.min(1, ratio));
    hudEls.timer.style.transform = `scaleX(${value})`;
    hudEls.timer.classList.toggle('is-low', value < 0.3);
  }
};

const runner = createRunner({ registry, feed, sound, haptics, hud, doc: document });

// ── 화면 ──
function renderBest() {
  for (const el of $$('[data-best]')) el.textContent = String(store.getBest());
}

function renderPracticeList() {
  const list = $('[data-practice-list]');
  list.replaceChildren();
  for (const [type, label] of Object.entries(GAME_TYPES)) {
    const group = registry.list().filter((game) => game.type === type);
    if (group.length === 0) continue;
    const heading = document.createElement('h3');
    heading.className = 'list__heading';
    heading.textContent = label;
    list.append(heading);
    for (const game of group) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'pick';
      button.dataset.practice = game.id;
      button.dataset.type = game.type;
      const best = store.getPracticeBest(game.id);
      button.innerHTML = '<b></b><span></span><em></em>';
      button.querySelector('b').textContent = game.word;
      button.querySelector('span').textContent = game.hint;
      button.querySelector('em').textContent = best > 0 ? `최고 ${best}` : '';
      list.append(button);
    }
  }
}

function go(screen) {
  if (screen === 'home') renderBest();
  if (screen === 'practice') renderPracticeList();
  showScreen(app, screen);
}

// ── 흐름 ──
let lastMode = { kind: 'endless' };
let overAt = 0;

async function start(mode) {
  lastMode = mode;
  sound.unlock();
  const practice = mode.kind === 'practice';
  const config = practice ? MODES.practice : MODES.endless;
  $('[data-mode-label]').textContent = practice ? `개별 · ${registry.get(mode.gameId).word}` : '';
  const startSpeedSteps = mode.startSpeedSteps ?? 0;
  shownSpeed = startSpeedSteps > 0 ? MAX_LEVEL + startSpeedSteps : (mode.startLevel ?? 1);
  showPause(false);
  showScreen(app, 'play');
  const result = await runner.run({
    gameIds: practice ? [mode.gameId] : registry.ids(),
    lives: config.lives,
    levelEvery: config.levelEvery,
    speedEvery: config.speedEvery,
    minPool: config.minPool,
    startLevel: mode.startLevel ?? 1,
    startSpeedSteps,
    seed: mode.seed
  });
  if (!result.aborted) {
    showPause(false); // 마지막 결과를 보여 주다 멈췄어도 게임오버 화면으로
    showOver(mode, result);
  }
}

// 멈춤 화면: 앱을 잠깐 나가면(전화·다른 앱) 하던 판만 무효로 하고, 이어서 하기를 기다립니다.
function showPause(shown) {
  $('[data-pause]').hidden = !shown;
}
function pauseGame() {
  if (runner.pause()) showPause(true);
}
function resumeGame() {
  sound.unlock(); // 앱이 뒤로 가 있는 동안 끊긴 소리를 다시 켬(누르는 순간이어야 허용됨)
  showPause(false);
  runner.resume();
}

function showOver(mode, result) {
  const practice = mode.kind === 'practice';
  const game = practice ? registry.get(mode.gameId) : null;
  const previous = practice ? store.getPracticeBest(game.id) : store.getBest();
  if (practice) store.savePracticeBest(game.id, result.score);
  else store.saveBest(result.score);
  $('[data-over-title]').textContent = practice ? `개별 게임 · ${game.word}` : '게임 오버';
  $('[data-final-score]').textContent = String(result.score);
  $('[data-over-message]').textContent = overMessage(result.score, previous);
  $('[data-over-message]').classList.toggle('is-record', result.score > previous);
  // 이번 판에서 닿은 최고 속도(속도는 내려가지 않으므로 끝났을 때 속도가 최고)
  $('[data-over-speed]').textContent =
    `최고 속도 ${result.display}` + (result.speedSteps > 0 ? ` · ${result.speed}배` : '');
  $('[data-over-practice]').hidden = !practice;
  const history = $('[data-history]');
  history.replaceChildren();
  for (const item of result.history) {
    const li = document.createElement('li');
    li.className = item.result === 'win' ? 'is-win' : 'is-lose';
    li.textContent = registry.get(item.id).word.replace(/!$/, '');
    li.title = item.detail;
    history.append(li);
  }
  renderBest();
  showScreen(app, 'over');
  overAt = performance.now();
}

function quit() {
  showPause(false);
  runner.stop();
  go(lastMode.kind === 'practice' ? 'practice' : 'home');
}

// ── 입력 ──
app.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (button?.dataset.practice) {
    start({ kind: 'practice', gameId: button.dataset.practice });
    return;
  }
  const action = button?.dataset.action;
  if (action === 'start') start({ kind: 'endless' });
  else if (action === 'practice') go('practice');
  else if (action === 'settings') go('settings');
  else if (action === 'home') go('home');
  else if (action === 'quit') quit();
  else if (action === 'resume') resumeGame();
  else if (action === 'install') installPrompt?.prompt();
});

// 게임오버 화면: 버튼이 아닌 곳을 탭하면 바로 다시 시작
$('[data-restart]').addEventListener('pointerdown', (event) => {
  if (event.target.closest('button')) return;
  if (performance.now() - overAt < RESTART_GUARD_MS) return;
  event.preventDefault();
  start(lastMode);
});

document.addEventListener('keydown', (event) => {
  const over = !$('[data-screen="over"]').hidden;
  if (event.key === 'Escape' && runner.running) quit();
  else if (over && (event.key === ' ' || event.key === 'Enter')) {
    event.preventDefault();
    if (performance.now() - overAt >= RESTART_GUARD_MS) start(lastMode);
  }
});

for (const input of $$('[data-setting]')) {
  input.addEventListener('change', () => {
    applySettings(store.saveSettings({ [input.dataset.setting]: input.checked }));
    sound.unlock();
    if (input.dataset.setting === 'vibrate' && input.checked) haptics.vibrate('tap');
    if (input.dataset.setting === 'sound' && input.checked) sound.play('win');
  });
}

// 터치·키 입력 때마다 소리를 깨웁니다(브라우저 정책). 앱을 나갔다 와서 끊긴 소리도 다시 켜집니다.
const unlock = () => sound.unlock();
document.addEventListener('pointerdown', unlock, { capture: true });
document.addEventListener('keydown', unlock, { capture: true });

// 모바일: 확대·길게 누르기 메뉴·텍스트 선택·당겨서 새로고침 막기(게임 목록·설정만 스크롤 허용)
const stop = (event) => event.preventDefault();
document.addEventListener('contextmenu', stop);
document.addEventListener('gesturestart', stop);
document.addEventListener('dblclick', stop);
document.addEventListener('selectstart', stop);
document.addEventListener(
  'touchmove',
  (event) => {
    if (!event.target.closest?.('.list')) event.preventDefault();
  },
  { passive: false }
);

// 앱이 백그라운드로 가면 멈춥니다: 시간이 흘러 억울하게 지지 않도록 하던 판만 무효로 하고,
// 점수·목숨은 그대로 둔 채 돌아와서 "이어서 하기"를 누르면 같은 게임부터 다시 합니다.
document.addEventListener('visibilitychange', () => {
  if (document.hidden && runner.running) pauseGame();
});

// 안드로이드 크롬: 설치 버튼
let installPrompt = null;
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  installPrompt = event;
  $('[data-action="install"]').hidden = false;
});
window.addEventListener('appinstalled', () => ($('[data-action="install"]').hidden = true));

// 오프라인 실행(서비스 워커). 홈페이지에는 영향 없도록 이 폴더 범위에서만 동작합니다.
// 미리보기 창(샌드박스 iframe) 등에서는 읽기만 해도 오류가 나므로, 실패해도 게임은 그대로 시작합니다.
try {
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
} catch {
  // 오프라인 실행만 빠집니다.
}

// 테스트·디버그: ?test 주소에서만 상태를 보여 줍니다.
if (TEST_MODE) {
  window.__swipe5 = {
    get phase() {
      return runner.debug.phase;
    },
    get game() {
      return runner.debug.game;
    },
    get level() {
      return runner.debug.level;
    },
    get speed() {
      return runner.debug.speed;
    },
    get duration() {
      return runner.debug.duration;
    },
    get verdict() {
      return runner.debug.verdict;
    },
    get history() {
      return runner.debug.history;
    },
    state: () => runner.debug.session?.state() ?? null,
    stage() {
      const r = runner.debug.session?.root.getBoundingClientRect();
      return r ? { x: r.left, y: r.top, width: r.width, height: r.height } : null;
    }
  };
}

// ── 시작 ──
$('[data-boot-warning]').remove();
$('[data-vibrate-note]').textContent = haptics.supported ? '' : '(이 기기는 지원하지 않아요)';
applySettings(store.getSettings());
const direct = params.get('game');
if (direct && registry.has(direct)) {
  // ?game=cut&level=3&seed=7 : 그 게임을 개별 게임으로 바로 시작(개발·휴대폰 확인용)
  // &speed=1.5 를 붙이면 6단계·1.5배에서 시작(그 게임의 최고 배속과 상관없이 확인용)
  const level = Math.min(MAX_LEVEL, Math.max(1, Number(params.get('level')) || 1));
  const seed = params.has('seed') ? Number(params.get('seed')) : undefined;
  const startSpeedSteps = params.has('speed') ? stepsOf(params.get('speed')) : 0;
  start({ kind: 'practice', gameId: direct, startLevel: level, startSpeedSteps, seed });
} else {
  go('home');
}
