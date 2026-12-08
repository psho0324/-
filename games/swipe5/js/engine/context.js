// 미니게임에 주는 도구 ctx와 자동 뒷정리
//
// 두 단계로 움직입니다.
//  1) 준비: 카드가 올라올 때 start(ctx)가 불려 장면을 그립니다. 이때 입력·타이머·움직임은 멈춰 있습니다.
//  2) 시작(go): 지시 단어가 사라지면 엔진이 go()를 부르고, 그때부터 모두 동작합니다.
// 판정이 나면 stop()으로 모든 이벤트·타이머·움직임을 멈추고, 다음 카드로 넘어갈 때 화면을 지웁니다.

import { swipeDirection } from '../lib/geometry.js';
import { levelRatio, lerp, MAX_LEVEL } from './difficulty.js';
import { pick, randomBetween, randomInt, shuffle } from './random.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const isSpace = (event) => event.key === ' ' || event.code === 'Space';

/** 실제 브라우저 시계·타이머. 테스트에서는 같은 모양의 가짜를 넘깁니다. */
export function defaultScheduler() {
  const g = globalThis;
  return {
    now: () => g.performance.now(),
    setTimeout: (fn, ms) => g.setTimeout(fn, ms),
    clearTimeout: (id) => g.clearTimeout(id),
    setInterval: (fn, ms) => g.setInterval(fn, ms),
    clearInterval: (id) => g.clearInterval(id),
    requestAnimationFrame: (fn) => g.requestAnimationFrame(fn),
    cancelAnimationFrame: (id) => g.cancelAnimationFrame(id)
  };
}

/** 게임 파일의 styles를 <head>에 한 번만 넣습니다. */
export function ensureGameStyles(game, doc) {
  if (!game.styles || !doc?.head) return;
  if (doc.head.querySelector(`style[data-game-style="${game.id}"]`)) return;
  const style = doc.createElement('style');
  style.setAttribute('data-game-style', game.id);
  style.textContent = game.styles;
  doc.head.append(style);
}

/**
 * @param {object} o
 * @param {HTMLElement} o.container 카드 안의 무대
 * @param {object} o.game
 * @param {number} o.level
 * @param {number} [o.maxLevel]
 * @param {number} o.duration 이번 판 제한 시간(ms)
 * @param {object} o.judge createJudge() 결과
 * @param {{ play(name: string): unknown }} [o.sound]
 * @param {{ vibrate(name: string): unknown }} [o.haptics]
 * @param {() => number} [o.random]
 * @param {object} [o.scheduler] 배속이면 speed.js의 scaledScheduler(게임 시간이 speed배로 흐름)
 * @param {number} [o.speed] 배속(1 = 보통). 게임 코드는 몰라도 되고 ctx.speed로 읽을 수만 있음
 * @param {(error: unknown) => void} [o.onError]
 */
export function createGameContext({
  container,
  game,
  level,
  maxLevel = MAX_LEVEL,
  duration,
  judge,
  sound,
  haptics,
  random = Math.random,
  scheduler = defaultScheduler(),
  speed = 1,
  onError = (error) => console.error(error)
}) {
  const doc = container.ownerDocument;
  const root = doc.createElement('div');
  root.className = `game game--${game.id}`;
  container.append(root);
  const box = container.getBoundingClientRect();
  const width = Math.round(box.width) || 360;
  const height = Math.round(box.height) || 600;
  const t = levelRatio(level, maxLevel);

  let armed = false;
  let stopped = false;
  let goAt = 0;
  let exposed = null;
  let timeoutHook = null;
  const cleanups = [];
  const waiting = []; // go 전에 만든 타이머
  const frames = [];
  let rafId = null;
  let lastFrame = 0;

  const active = () => armed && !stopped && !judge.done;

  /** 정리 함수를 등록하고, 한 번만 실행되는 취소 함수를 돌려줍니다. */
  function track(cleanup) {
    let done = false;
    const cancel = () => {
      if (done) return;
      done = true;
      try {
        cleanup();
      } catch (error) {
        onError(error);
      }
    };
    cleanups.push(cancel);
    return cancel;
  }

  /** 게임 코드의 오류는 실패로 처리해 전체 진행이 멈추지 않게 합니다. */
  function run(fn, ...args) {
    try {
      fn(...args);
    } catch (error) {
      onError(error);
      judge.lose('오류');
    }
  }
  const guard =
    (fn) =>
    (...args) => {
      if (active()) run(fn, ...args);
    };

  // ── 시간 ──
  function schedule(entry) {
    const fn = guard(entry.fn);
    entry.id =
      entry.kind === 'after'
        ? scheduler.setTimeout(fn, entry.ms)
        : scheduler.setInterval(fn, Math.max(1, entry.ms));
  }

  function timer(kind, ms, fn) {
    const entry = { kind, ms, fn, id: null };
    if (armed) schedule(entry);
    else waiting.push(entry);
    return track(() => {
      entry.cancelled = true;
      if (entry.id === null) return;
      if (kind === 'after') scheduler.clearTimeout(entry.id);
      else scheduler.clearInterval(entry.id);
    });
  }

  function loop() {
    rafId = null;
    if (!active()) return;
    const now = scheduler.now();
    // 화면이 잠깐 멈춰도 한 번에 너무 멀리 움직이지 않게(배속이면 그만큼 넉넉히)
    const dt = Math.min(0.05 * speed, Math.max(0, (now - lastFrame) / 1000));
    lastFrame = now;
    for (const entry of [...frames]) if (!entry.cancelled && active()) run(entry.fn, dt);
    if (active() && frames.some((entry) => !entry.cancelled))
      rafId = scheduler.requestAnimationFrame(loop);
  }

  function startLoop() {
    if (rafId !== null || !active()) return;
    lastFrame = scheduler.now();
    rafId = scheduler.requestAnimationFrame(loop);
  }

  /** 화면이 갱신될 때마다 fn(dt). dt는 지난 갱신 뒤 흐른 게임 시간 초(최대 0.05×배속) */
  function frame(fn) {
    const entry = { fn, cancelled: false };
    frames.push(entry);
    if (armed) startLoop();
    return track(() => (entry.cancelled = true));
  }

  track(() => {
    if (rafId !== null) scheduler.cancelAnimationFrame(rafId);
    rafId = null;
  });

  // ── 입력 ──
  function on(target, type, handler, options) {
    const wrapped = guard(handler);
    target.addEventListener(type, wrapped, options);
    return track(() => target.removeEventListener(type, wrapped, options));
  }

  /** 이벤트 위치 → 무대 왼쪽 위 기준 좌표(px) */
  function pointOf(event) {
    const r = root.getBoundingClientRect();
    return { x: event.clientX - r.left, y: event.clientY - r.top };
  }

  function capture(event) {
    event.preventDefault?.();
    try {
      root.setPointerCapture?.(event.pointerId);
    } catch {
      // 이미 떼어진 포인터 등은 무시
    }
  }

  const all =
    (...cancels) =>
    () =>
      cancels.forEach((cancel) => cancel());

  // 미리 대고 있던 손가락: 지시 단어가 보이는 동안(go 전) 화면에 대고 있던 손가락·스페이스바를
  // 기억했다가, 시작(go)할 때 드래그·누르기·스와이프가 이어받습니다.
  // 탭은 이어받지 않습니다(미리 누른 것이 탭으로 세어지면 "너무 빨라요" 같은 억울한 판정이 나므로).
  const heldPointers = new Map(); // pointerId → 마지막 위치
  let spaceHeld = false;
  const adopters = []; // go 때 부를 이어받기 함수
  function watch(target, type, handler) {
    target.addEventListener(type, handler);
    track(() => target.removeEventListener(type, handler));
  }
  watch(root, 'pointerdown', (event) => heldPointers.set(event.pointerId, pointOf(event)));
  watch(root, 'pointermove', (event) => {
    if (heldPointers.has(event.pointerId)) heldPointers.set(event.pointerId, pointOf(event));
  });
  const forget = (event) => heldPointers.delete(event.pointerId);
  watch(root, 'pointerup', forget);
  watch(root, 'pointercancel', forget);
  watch(doc, 'keydown', (event) => {
    if (isSpace(event)) spaceHeld = true;
  });
  watch(doc, 'keyup', (event) => {
    if (isSpace(event)) spaceHeld = false;
  });
  /** 지금 대고 있는 손가락 중 마지막에 댄 것: { id, point } 또는 null */
  function heldPointer() {
    const last = [...heldPointers].at(-1);
    return last ? { id: last[0], point: last[1] } : null;
  }
  function adopt(fn) {
    adopters.push(fn);
    return track(() => adopters.splice(adopters.indexOf(fn), 1));
  }
  function captureHeld(id) {
    try {
      root.setPointerCapture?.(id);
    } catch {
      // 이미 떼어진 포인터 등은 무시
    }
  }

  /** 위치가 필요한 탭(손가락·마우스만) */
  function onPointerDown(fn) {
    return on(root, 'pointerdown', (event) => {
      event.preventDefault?.();
      fn(pointOf(event), event);
    });
  }

  /** 어디든 탭 또는 스페이스·엔터. 키보드일 때 point는 null */
  function onTap(fn) {
    return all(
      onPointerDown(fn),
      on(doc, 'keydown', (event) => {
        if (event.repeat || !(isSpace(event) || event.key === 'Enter')) return;
        event.preventDefault();
        fn(null, event);
      })
    );
  }

  // 누르기·떼기: 손가락 하나 또는 스페이스바 하나만 따라갑니다.
  const press = { source: null, at: 0, down: [], up: [], ready: false };
  function setupPress() {
    if (press.ready) return;
    press.ready = true;
    const begin = (source, point, event) => {
      if (press.source) return;
      press.source = source;
      press.at = scheduler.now();
      for (const fn of [...press.down]) fn(point, event);
    };
    const end = (source, event) => {
      if (press.source !== source) return;
      press.source = null;
      const held = scheduler.now() - press.at;
      for (const fn of [...press.up]) fn(held, event);
    };
    adopt(() => {
      if (press.source) return;
      const held = heldPointer();
      if (held) {
        captureHeld(held.id);
        begin(`p${held.id}`, held.point, null);
      } else if (spaceHeld) begin('key', null, null);
    });
    on(root, 'pointerdown', (event) => {
      capture(event);
      begin(`p${event.pointerId}`, pointOf(event), event);
    });
    on(root, 'pointerup', (event) => end(`p${event.pointerId}`, event));
    on(root, 'pointercancel', (event) => end(`p${event.pointerId}`, event));
    on(doc, 'keydown', (event) => {
      if (!isSpace(event)) return;
      event.preventDefault();
      if (!event.repeat) begin('key', null, event);
    });
    on(doc, 'keyup', (event) => {
      if (!isSpace(event)) return;
      event.preventDefault();
      end('key', event);
    });
  }
  function onPress(fn) {
    setupPress();
    press.down.push(fn);
    return track(() => press.down.splice(press.down.indexOf(fn), 1));
  }
  function onRelease(fn) {
    setupPress();
    press.up.push(fn);
    return track(() => press.up.splice(press.up.indexOf(fn), 1));
  }

  /** 드래그: start(p) → move(p, 이전 p) → end(p). 손가락 하나만 따라갑니다. */
  function onDrag({ start, move, end } = {}) {
    let id = null;
    let last = null;
    const finish = (event) => {
      if (event.pointerId !== id) return;
      id = null;
      end?.(pointOf(event), event);
    };
    return all(
      adopt(() => {
        const held = heldPointer();
        if (id !== null || !held) return;
        captureHeld(held.id);
        id = held.id;
        last = held.point;
        start?.(last, null);
      }),
      on(root, 'pointerdown', (event) => {
        capture(event);
        if (id !== null) return;
        id = event.pointerId;
        last = pointOf(event);
        start?.(last, event);
      }),
      on(root, 'pointermove', (event) => {
        if (event.pointerId !== id) return;
        const events = event.getCoalescedEvents?.() ?? [];
        for (const e of events.length > 0 ? events : [event]) {
          const p = pointOf(e);
          move?.(p, last, event);
          last = p;
        }
      }),
      on(root, 'pointerup', finish),
      on(root, 'pointercancel', finish)
    );
  }

  /** 스와이프: 손가락이 min(px) 이상 움직이는 순간 방향을 알려 줍니다. 방향키도 됩니다. */
  function onSwipe(fn, { min = 28 } = {}) {
    let id = null;
    let origin = null;
    let startedAt = 0;
    let fired = false;
    const check = (event) => {
      if (event.pointerId !== id || fired) return;
      const p = pointOf(event);
      const dx = p.x - origin.x;
      const dy = p.y - origin.y;
      const dir = swipeDirection(dx, dy, min);
      if (!dir) return;
      fired = true;
      fn(dir, { from: origin, to: p, dx, dy, ms: scheduler.now() - startedAt });
    };
    const arrows = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
    return all(
      adopt(() => {
        const held = heldPointer();
        if (id !== null || !held) return;
        captureHeld(held.id);
        id = held.id;
        origin = held.point;
        startedAt = scheduler.now();
        fired = false;
      }),
      on(root, 'pointerdown', (event) => {
        capture(event);
        id = event.pointerId;
        origin = pointOf(event);
        startedAt = scheduler.now();
        fired = false;
      }),
      on(root, 'pointermove', check),
      on(root, 'pointerup', (event) => {
        check(event);
        if (event.pointerId === id) id = null;
      }),
      on(doc, 'keydown', (event) => {
        const dir = arrows[event.key];
        if (!dir || event.repeat) return;
        event.preventDefault();
        fn(dir, { key: true, dx: 0, dy: 0, ms: 0 });
      })
    );
  }

  function onKey(keys, fn) {
    const list = Array.isArray(keys) ? keys : [keys];
    return on(doc, 'keydown', (event) => {
      if (event.repeat || !list.includes(event.key)) return;
      event.preventDefault();
      fn(event);
    });
  }

  /** 키를 뗄 때(onKey와 짝: 누르고 있는 동안만 하는 동작에) */
  function onKeyUp(keys, fn) {
    const list = Array.isArray(keys) ? keys : [keys];
    return on(doc, 'keyup', (event) => {
      if (!list.includes(event.key)) return;
      event.preventDefault();
      fn(event);
    });
  }

  // ── 그리기 ──
  function applyOptions(node, options, isSvg) {
    if (options.className) {
      if (isSvg) node.setAttribute('class', options.className);
      else node.className = options.className;
    }
    if (options.text !== undefined) node.textContent = String(options.text);
    for (const [key, value] of Object.entries(options.style ?? {})) {
      if (key.startsWith('--')) node.style.setProperty(key, String(value));
      else node.style[key] = value;
    }
    for (const [key, value] of Object.entries(options.attrs ?? {}))
      node.setAttribute(key, String(value));
  }

  /** HTML 요소: ctx.el('button', { className, text, style, attrs }, parent) */
  function el(tag, options = {}, parent = root) {
    const node = doc.createElement(tag);
    applyOptions(node, options, false);
    parent.append(node);
    return node;
  }

  /** SVG 요소: ctx.svg('circle', { cx: 10, cy: 10, r: 5, class: 'dot' }, parent) */
  function svg(tag, attrs = {}, parent = root) {
    const node = doc.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
    parent.append(node);
    return node;
  }

  /** 무대 크기 SVG 하나(좌표 = px) */
  function scene(className = 'scene') {
    return svg('svg', {
      class: className,
      viewBox: `0 0 ${width} ${height}`,
      width,
      height,
      'aria-hidden': 'true'
    });
  }

  /** 무대 크기 캔버스. 화면 배율(레티나)을 맞춘 2D 붓을 돌려줍니다. */
  function canvas() {
    const node = doc.createElement('canvas');
    node.className = 'scene';
    const ratio = Math.min(3, doc.defaultView?.devicePixelRatio || 1);
    node.width = Math.round(width * ratio);
    node.height = Math.round(height * ratio);
    root.append(node);
    const g = node.getContext('2d');
    g.scale(ratio, ratio);
    return g;
  }

  /** CSS 색 변수 값(밝게/어둡게 모드에 맞춰). 예: ctx.color('--ink') */
  function color(name, fallback = '#888') {
    const value = doc.defaultView?.getComputedStyle?.(root)?.getPropertyValue(name)?.trim();
    return value || fallback;
  }

  const ctx = Object.freeze({
    stage: root,
    width,
    height,
    level,
    maxLevel,
    duration,
    /** 배속(1 = 보통). 시간은 엔진이 알아서 빠르게 흘리므로 게임은 보통 읽을 필요가 없음 */
    speed,
    /** 0(쉬움) ~ 1(어려움) */
    difficulty: t,
    /** 단계에 맞춘 값: 1단계는 easy, 최고 단계는 hard, 그 사이는 비례 */
    tune: (easy, hard) => lerp(easy, hard, t),
    tuneInt: (easy, hard) => Math.round(lerp(easy, hard, t)),
    /** 단계별 목록에서 고르기: byLevel(['정수', '세 자리', '소수']) */
    byLevel: (list) => list[Math.min(level, list.length) - 1],
    win: (detail) => armed && !stopped && judge.win(detail),
    lose: (detail) => armed && !stopped && judge.lose(detail),
    get done() {
      return !active();
    },
    get pressing() {
      return press.source !== null;
    },
    /** 시작(go) 뒤 흐른 시간(ms) */
    elapsed: () => (armed ? scheduler.now() - goAt : 0),
    timeLeft: () => (armed ? Math.max(0, duration - (scheduler.now() - goAt)) : duration),
    /** 시간이 다 됐을 때 직접 판정하고 싶으면(부르지 않으면 timeoutResult) */
    onTimeout: (fn) => (timeoutHook = fn),
    el,
    svg,
    scene,
    canvas,
    color,
    on,
    onTap,
    onPointerDown,
    onPress,
    onRelease,
    onDrag,
    onSwipe,
    onKey,
    onKeyUp,
    after: (ms, fn) => timer('after', ms, fn),
    every: (ms, fn) => timer('every', ms, fn),
    frame,
    random: (min = 0, max = 1) => randomBetween(random, min, max),
    randomInt: (min, max) => randomInt(random, min, max),
    pick: (list) => pick(random, list),
    shuffle: (list) => shuffle(random, list),
    chance: (p) => random() < p,
    sound: (name) => sound?.play(name),
    vibrate: (name) => haptics?.vibrate(name),
    /** 테스트용: 게임 안 상태를 보여 줍니다(?test 주소에서만 읽힘) */
    expose: (getter) => (exposed = getter),
    onCleanup: (fn) => track(fn)
  });

  return {
    ctx,
    root,
    /** 시작: 기다리던 타이머·움직임을 출발시킵니다. */
    go() {
      if (armed || stopped) return;
      armed = true;
      goAt = scheduler.now();
      for (const entry of waiting.splice(0)) if (!entry.cancelled) schedule(entry);
      for (const fn of [...adopters]) if (active()) run(fn); // 미리 대고 있던 손가락 이어받기
      if (frames.length > 0) startLoop();
    },
    /** 시간 초과: 게임이 등록한 판정을 먼저 묻고, 없으면 timeoutResult */
    timeout() {
      if (timeoutHook && active()) run(timeoutHook);
      judge.timeout();
    },
    /** 이벤트·타이머·움직임을 모두 멈춥니다(화면은 그대로). 여러 번 불러도 안전 */
    stop() {
      stopped = true;
      while (cleanups.length > 0) cleanups.pop()();
    },
    clear() {
      root.remove();
    },
    state() {
      try {
        return exposed?.() ?? null;
      } catch {
        return null;
      }
    }
  };
}
