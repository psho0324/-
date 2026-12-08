// 사람 흉내 봇: 가짜 DOM·가짜 시계(harness)에서 사람처럼 미니게임을 합니다.
// 시간은 모두 사람 기준(실제 시간)입니다. 배속이면 게임 시계만 빨라지고, 반응·탭 간격·손가락 속도는 그대로입니다.
// 게임별 최고 배속(speedCap)을 재고 검사하는 데 씁니다(tests/swipe5/speed-caps.test.mjs, README 표).
//
// 사람 값(HUMAN): 반응 0.26초(±0.05), 연속 탭 0.15초 간격, 손가락 최대 2.2px/ms, 예측 타이밍 오차 ±35ms,
// 문제 풀이 생각 시간(골라 0.75초·맞혀 1.1초·큰 거 0.7초·색깔 0.85초)과 가끔 하는 실수.
// 브라우저 확인용 조작(solvers.mjs의 win/lose)을 page·mouse·keyboard 흉내로 그대로 씁니다.

import { setupGame } from './harness.mjs';
import { solvers } from './solvers.mjs';

export const STAGE = Object.freeze({ width: 390, height: 680 }); // 휴대폰 무대 크기(px)
const SIZE = STAGE;

// ── 난수(판마다 같은 씨앗이면 같은 사람) ──
function mulberry32(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
let rng = mulberry32(1); // 판마다 playHuman이 씨앗으로 다시 정함
const gauss = (mu, sd) => {
  const u = 1 - rng();
  const v = rng();
  return mu + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
};
const pos = (mu, sd, min = 0) => Math.max(min, Math.round(gauss(mu, sd)));

// ── 사람 흉내 값(ms·px) ──
// ── 사람 흉내 값(ms·px) ──
export const HUMAN = Object.freeze({
  react: [260, 50], // 갑자기 나타난 것에 반응
  switchSide: [220, 50], // 막아!: 다음 공 쪽으로 옮기기
  antSd: 35, // 예측해서 맞추는 타이밍 오차(표준편차)
  tap: [150, 30], // 연속 탭 간격(초당 약 6~7번)
  jitter: 5, // 터치 위치 오차
  reach: 70, // 손가락이 목표로 다가가는 시간 상수(ms)
  speed: 2.2, // 손가락 최대 속도(px/ms)
  aimSd: 7, // 따라가기 목표 오차(px)
  cutSd: 6, // 잘라!: 반으로 나누는 위치를 눈으로 어림하는 오차(px)
  think: { pick: [750, 250], math: [1100, 300], bigger: [700, 200], color: [850, 250] },
  mistake: { pick: 0.03, math: 0.05, bigger: 0.03, color: 0.06, memory: 0.05, swipe: 0.03 }
});
const H = HUMAN;

// 봇 코드는 브라우저에서 쓰던 그대로 window.__swipe5를 읽습니다. 여기서는 이 모듈 안의 가짜 window입니다.
const window = { __swipe5: null };
const decided = (t) => t.h.judge.done;
const still = async (t, ms) => {
  await t.run(ms);
  return !decided(t);
};
const shake = (p, s = H.jitter) => ({ x: p.x + gauss(0, s), y: p.y + gauss(0, s) });

/**
 * 예측해서 맞추기: 오차(metric)가 0이 되는 순간을 속도로 예측하고, 그 순간 ± 타이밍 오차에 act.
 * metric이 움직이지 않으면(고정 목표) 반응 시간 뒤 바로 act.
 */
async function anticipate(t, metric, act, { staticOk = null, max = 6000, early = 0 } = {}) {
  // 사람의 타이밍 오차 e를 먼저 정해 두고(정규분포), "실제로 맞는 순간 + e"에 누르도록 합니다.
  // 예측은 가까워질수록 다시 계산하므로 봇 자체의 예측 오차는 거의 없고, 오차는 e만 남습니다.
  const e = gauss(0, H.antSd);
  const step = 16;
  const hist = [];
  for (let el = 0; el < max; el += step) {
    if (await decided(t)) return;
    const m = await t.page.evaluate(metric);
    if (m === null) return;
    hist.push(m);
    if (hist.length > 3) hist.shift();
    if (hist.length === 3) {
      const v = (hist[2] - hist[1]) / step;
      const steady = (hist[1] - hist[0]) * (hist[2] - hist[1]) > 0; // 튕기는 중이면 기다림
      if (Math.abs(v) < 1e-7 && staticOk !== null && Math.abs(m) <= staticOk) {
        await t.run(pos(...H.react));
        return act();
      }
      if (steady && Math.abs(v) >= 1e-7) {
        const eta = -m / v - early;
        // 일찍 누르는 경우(e<0)는 맞는 순간보다 |e| 앞에서, 늦게 누르는 경우는 맞는 순간 직전에 정하고 e만큼 더 기다림
        if (eta + early >= 0 && eta + Math.min(e, 0) <= step) {
          await t.run(Math.max(0, eta + e));
          if (await decided(t)) return;
          return act();
        }
      }
    }
    await t.run(step);
  }
}

/** 손가락: 원하는 곳으로 한 프레임에 남은 거리의 일부만, 최대 속도 안에서 움직임(사람 팔 움직임 흉내) */
function finger(t, start) {
  const f = { x: start.x, y: start.y };
  return {
    pos: f,
    async down() {
      await t.page.mouse.move(...t.at(f.x, f.y));
      await t.page.mouse.down();
    },
    async toward(x, y, dt = 16) {
      const k = 1 - Math.exp(-dt / H.reach);
      let dx = (x - f.x) * k;
      let dy = (y - f.y) * k;
      const len = Math.hypot(dx, dy);
      const cap = H.speed * dt;
      if (len > cap) {
        dx *= cap / len;
        dy *= cap / len;
      }
      if (len < 0.3) return;
      f.x += dx;
      f.y += dy;
      await t.page.mouse.move(...t.at(f.x, f.y));
    }
  };
}

// 도형 넓이·무게중심·반으로 나누는 위치(사람이 눈으로 어림하는 정답)
const areaOf = (pts) =>
  pts.reduce((sum, p, i) => {
    const q = pts[(i + 1) % pts.length];
    return sum + p.x * q.y - q.x * p.y;
  }, 0) / 2;
function centroidOf(pts) {
  let cx = 0,
    cy = 0;
  const A = areaOf(pts);
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length];
    const f = p.x * q.y - q.x * p.y;
    cx += (p.x + q.x) * f;
    cy += (p.y + q.y) * f;
  });
  return { x: cx / (6 * A), y: cy / (6 * A) };
}
function clipHalf(pts, c, n) {
  // n 쪽(점·n >= 0) 반평면으로 자르기
  const side = (p) => (p.x - c.x) * n.x + (p.y - c.y) * n.y;
  const out = [];
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length];
    const sp = side(p),
      sq = side(q);
    if (sp >= 0) out.push(p);
    if (sp * sq < 0) {
      const k = sp / (sp - sq);
      out.push({ x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k });
    }
  });
  return out;
}
function bisect(pts, c, n) {
  const total = Math.abs(areaOf(pts));
  let lo = -200,
    hi = 200;
  for (let i = 0; i < 50; i += 1) {
    const mid = (lo + hi) / 2;
    const part = clipHalf(pts, { x: c.x + n.x * mid, y: c.y + n.y * mid }, n);
    const share = part.length > 2 ? Math.abs(areaOf(part)) / total : 0;
    if (share > 0.5) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

const quiz = (id) => async (t) => {
  await t.run(pos(...H.think[id], 250));
  if (await decided(t)) return;
  if (rng() < H.mistake[id]) {
    t.note = '실수';
    await solvers[id].lose(t);
  } else await solvers[id].win(t);
};

const human = {
  pick: quiz('pick'),
  math: quiz('math'),
  bigger: quiz('bigger'),
  color: quiz('color'),

  async stop(t) {
    await anticipate(
      t,
      () => {
        const s = window.__swipe5.state();
        return s ? s.angle - (s.zone[0] + s.zone[1]) / 2 : null;
      },
      () => t.page.keyboard.press('Space')
    );
  },
  async dart(t) {
    await anticipate(
      t,
      () => {
        const s = window.__swipe5.state();
        return s ? s.arrivalX - s.centerX : null;
      },
      () => t.page.keyboard.press('Space'),
      { staticOk: 4 }
    );
  },
  async pull(t) {
    if (!(await still(t, pos(200, 50)))) return;
    await t.press();
    await anticipate(
      t,
      () => {
        const s = window.__swipe5.state();
        return s ? s.power - (s.zone[0] + s.zone[1]) / 2 : null;
      },
      () => t.release()
    );
  },
  async pour(t) {
    if (!(await still(t, pos(200, 50)))) return;
    await t.press();
    await anticipate(
      t,
      () => {
        const s = window.__swipe5.state();
        return s ? s.level - (s.band[0] + s.band[1]) / 2 : null;
      },
      () => t.release()
    );
  },
  async shoot(t) {
    await anticipate(
      t,
      () => {
        const s = window.__swipe5.state();
        return s ? s.arrivalGoalX - s.ball.x : null;
      },
      async () => {
        const { ball } = await t.state();
        const from = shake(ball);
        await t.slowDrag([from, { x: from.x + gauss(0, 6), y: from.y - 80 }], 90);
      },
      { staticOk: 30, early: 90 }
    );
  },

  async wait(t) {
    await t.until(() => window.__swipe5.state().green, undefined, { step: 8 });
    await t.run(pos(...H.react, 120));
    await t.click(...Object.values(shake({ x: 180, y: 300 })));
  },

  async memory(t) {
    await t.until(() => window.__swipe5.state().ready);
    // 눈으로 보기: 한 칸이 켜져 있는 실제 시간이 90ms보다 짧으면 놓치기 시작(45ms면 항상 놓침)
    const { interval } = await t.state();
    const speed = await t.page.evaluate(() => window.__swipe5.speed);
    const litMs = (interval * 0.7) / speed;
    const missSee = Math.min(1, Math.max(0, (90 - litMs) / 45));
    if (rng() < missSee) {
      t.note = '못 봄';
      const { sequence } = await t.state();
      return t.clickEl(`[data-cell="${sequence[1]}"]`); // 순서를 틀림
    }
    if (rng() < H.mistake.memory) {
      t.note = '실수';
      const { sequence } = await t.state();
      return t.clickEl(`[data-cell="${sequence[1]}"]`);
    }
    const { sequence } = await t.state();
    for (const i of sequence) {
      await t.run(pos(300, 70, 120));
      if (await decided(t)) return;
      await t.clickEl(`[data-cell="${i}"]`);
    }
  },
  async pop(t) {
    const { total } = await t.state();
    for (let i = 0; i < total && !(await decided(t)); i += 1) {
      await t.run(pos(...H.tap, 90));
      await t.clickEl(`[data-bubble="${i}"]`);
    }
  },
  async pump(t) {
    await t.run(pos(150, 40));
    for (let i = 0; i < 80 && !(await decided(t)); i += 1) {
      await t.click(100 + gauss(0, 8), 100 + gauss(0, 8));
      await t.run(pos(140, 25, 90));
    }
  },
  async swipe(t) {
    const box = await t.stage();
    const { arrows } = await t.state();
    if (rng() < H.mistake.swipe) {
      t.note = '실수';
      return solvers.swipe.lose(t);
    }
    const delta = { up: [0, -70], down: [0, 70], left: [-70, 0], right: [70, 0] };
    for (const dir of arrows) {
      await t.run(pos(300, 70, 150));
      if (await decided(t)) return;
      const [dx, dy] = delta[dir];
      const from = shake({ x: box.width / 2, y: box.height / 2 }, 12);
      await t.slowDrag(
        [from, { x: from.x + dx + gauss(0, 10), y: from.y + dy + gauss(0, 10) }],
        80
      );
    }
  },

  async block(t) {
    const key = { left: 'ArrowLeft', right: 'ArrowRight' };
    let held = null;
    let want = null;
    let switchAt = 0;
    for (let i = 0; i < 400 && !(await decided(t)); i += 1) {
      const { balls } = await t.state();
      const next = balls.find((b) => b.state === 'flying');
      if (next && next.side !== want) {
        want = next.side;
        switchAt = t.now + pos(...(held === null ? H.react : H.switchSide), 100);
      }
      if (want && want !== held && t.now >= switchAt) {
        if (held) await t.page.keyboard.up(key[held]);
        await t.page.keyboard.down(key[want]);
        held = want;
      }
      await t.run(16);
    }
    if (held) await t.page.keyboard.up(key[held]);
  },

  async cut(t) {
    for (let k = 0; k < 8 && !(await decided(t)); k += 1) {
      if (!(await still(t, pos(k === 0 ? 300 : 200, 70)))) return;
      const { shape, retrying } = await t.state();
      if (retrying) {
        await t.run(100);
        continue;
      }
      const a = rng() * Math.PI;
      const u = { x: Math.cos(a), y: Math.sin(a) };
      const n = { x: -u.y, y: u.x };
      const c0 = centroidOf(shape);
      const d = bisect(shape, c0, n) + gauss(0, k === 0 ? H.cutSd : H.cutSd * 0.75); // 다시 할 땐 조금 더 정확히
      const c = { x: c0.x + n.x * d, y: c0.y + n.y * d };
      await t.slowDrag(
        [-110, 0, 110].map((s) => shake({ x: c.x + u.x * s, y: c.y + u.y * s }, 1.5)),
        220
      );
      await t.run(pos(...H.react, 150)); // 결과를 보고 다시 그을 때까지(사람 반응)
    }
  },
  async circle(t) {
    const box = await t.stage();
    for (let k = 0; k < 6 && !(await decided(t)); k += 1) {
      if (!(await still(t, pos(250, 60)))) return;
      const c = shake({ x: box.width / 2, y: box.height / 2 }, 10);
      const R = gauss(110, 15);
      const [a2, a3] = [gauss(0, 0.045), gauss(0, 0.03)];
      const [p2, p3, start] = [rng() * 6.28, rng() * 6.28, rng() * 6.28];
      const sweep = Math.PI * 2 * (1.03 + rng() * 0.08);
      const pts = Array.from({ length: 41 }, (_, i) => {
        const th = start + (i / 40) * sweep;
        const r = R * (1 + a2 * Math.sin(2 * th + p2) + a3 * Math.sin(3 * th + p3));
        return shake({ x: c.x + Math.cos(th) * r, y: c.y + Math.sin(th) * r }, 1.5);
      });
      await t.slowDrag(pts, pos(750, 120, 400));
      await t.run(pos(...H.react, 150)); // 결과를 보고 다시 그을 때까지(사람 반응)
      // 결과 글이 떠 있는 동안 그린 것은 무시되므로, 사라질 때까지 기다림
      for (let w = 0; w < 200 && !(await decided(t)) && (await t.state()).retrying; w += 1)
        await t.run(16);
    }
  },
  async dial(t) {
    for (let k = 0; k < 10 && !(await decided(t)); k += 1) {
      if (!(await still(t, pos(k === 0 ? 220 : 180, 50)))) return;
      const { center, offset } = await t.state();
      const deg = -offset + gauss(0, k === 0 ? 7 : 3.5);
      const steps = Math.max(3, Math.ceil(Math.abs(deg) / 8));
      const pts = Array.from({ length: steps + 1 }, (_, i) => {
        const a = -Math.PI / 2 + (((deg * i) / steps) * Math.PI) / 180;
        return { x: center.x + Math.cos(a) * 120, y: center.y + Math.sin(a) * 120 };
      });
      await t.slowDrag(pts, Math.max(120, (Math.abs(deg) / 360) * 900));
    }
  },

  // 피해!: 공은 나타나고 반응 시간이 지나야 보임. 보인 공들이 내 줄을 지나는 동안(0.9초 앞까지)
  // 맞지 않는 가장 가까운 곳을 0.1초마다 다시 골라 그쪽으로 감(캐릭터 최대 650px/초).
  // 겨냥은 손 떨림만큼 어긋남. 공 속도는 게임 시간 기준이라 배속을 곱해 실제 시간으로 바꿈
  async dodge(t) {
    const CAP = 650;
    const speed = window.__swipe5.speed;
    const safeTo = (player, balls, x) => {
      let px = player.x;
      const moving = balls.map((ball) => ({ ...ball }));
      for (let s = 0; s < 0.9; s += 0.016) {
        px += Math.max(-CAP * 0.016, Math.min(CAP * 0.016, x - px));
        for (const ball of moving) {
          ball.y += ball.vy * speed * 0.016;
          if (Math.hypot(ball.x - px, ball.y - player.y) < ball.r + player.r + 3) return false;
        }
      }
      return true;
    };
    const box = await t.stage();
    let fingerX = box.width / 2;
    await t.page.mouse.move(fingerX, 400);
    await t.page.mouse.down();
    const seen = new Map(); // 공(x 위치로 구분) → 보이기 시작하는 시각
    let target = null;
    for (let i = 0; i < 1000 && !decided(t); i += 1) {
      const { player, balls, width } = await t.state();
      for (const ball of balls) {
        const key = ball.x.toFixed(2);
        if (!seen.has(key)) seen.set(key, t.now + pos(...H.react, 120));
      }
      const known = balls.filter((ball) => t.now >= seen.get(ball.x.toFixed(2)));
      if (i % 6 === 0 && !safeTo(player, known, target ?? player.x)) {
        const options = [];
        for (let x = player.r; x <= width - player.r; x += 6)
          if (safeTo(player, known, x)) options.push(x);
        const near = (p, q) => (Math.abs(q - player.x) < Math.abs(p - player.x) ? q : p);
        target = options.length > 0 ? options.reduce(near) + gauss(0, H.aimSd) : null;
      }
      if (target !== null) {
        fingerX += Math.max(-CAP * 0.016, Math.min(CAP * 0.016, target - player.x)) / 1.15;
        await t.page.mouse.move(fingerX, 400);
      }
      await t.run(16);
    }
    await t.page.mouse.up();
  },
  async catch(t) {
    const box = await t.stage();
    const f = finger(t, { x: box.width / 2, y: box.height * 0.6 });
    await f.down();
    const seen = new Map();
    const aim = new Map();
    for (let i = 0; i < 600 && !(await decided(t)); i += 1) {
      const { basket, fruits } = await t.state();
      for (const fr of fruits)
        if (fr.y > -18 && !seen.has(fr.landAt)) {
          seen.set(fr.landAt, t.now + pos(...H.react, 120));
          aim.set(fr.landAt, fr.x + gauss(0, H.aimSd));
        }
      const next = fruits
        .filter(
          (fr) => fr.state === 'falling' && seen.has(fr.landAt) && t.now >= seen.get(fr.landAt)
        )
        .sort((a, b) => a.landAt - b.landAt)[0];
      if (next) await f.toward(f.pos.x + (aim.get(next.landAt) - basket.x) / 1.1, f.pos.y);
      await t.run(16);
    }
    await t.page.mouse.up();
  },
  async shadow(t) {
    // 사람처럼 별 쫓기: 피해!·받아!와 같은 손가락 모델(반응 시간, 최대 속도, 다가가는 시간 상수).
    // 새 별은 반응 시간 뒤에야 쫓고, 잔상이 90px 안에 들어오면 잔상 반대쪽으로 비켜 감.
    const box = await t.stage();
    const { scale } = await t.state();
    const f = finger(t, { x: box.width / 2, y: box.height / 2 });
    await f.down();
    let seen = null;
    let turnAt = Infinity;
    let aim = null;
    for (let i = 0; i < 600 && !(await decided(t)); i += 1) {
      const { player, star, shadow: ghost } = await t.state();
      if (star && (!seen || star.x !== seen.x || star.y !== seen.y)) {
        seen = star;
        turnAt = t.now + pos(...H.react, 120);
        aim = shake(star, H.aimSd);
      }
      if (aim && t.now >= turnAt) {
        let goal = { ...aim };
        // 별에 거의 닿았는데 아직 안 먹혔으면 정확히 별로
        if (Math.hypot(aim.x - player.x, aim.y - player.y) < 6) goal = { ...star };
        const d = ghost ? Math.hypot(player.x - ghost.x, player.y - ghost.y) : Infinity;
        if (d > 0 && d < 90) {
          const k = ((90 - d) / 90) * 80;
          goal = {
            x: goal.x + ((player.x - ghost.x) / d) * k,
            y: goal.y + ((player.y - ghost.y) / d) * k
          };
        }
        await f.toward(
          f.pos.x + (goal.x - player.x) / scale,
          f.pos.y + (goal.y - player.y) / scale
        );
      }
      await t.run(16);
    }
    await t.page.mouse.up();
  }
};

// ── 브라우저 도구(page·mouse·keyboard) 흉내: 가짜 DOM에 이벤트를 보냄 ──
const KEY = (k) => (k === 'Space' ? ' ' : k);
function makeT(h) {
  const mouse = { x: SIZE.width / 2, y: SIZE.height / 2, down: false };
  window.__swipe5 = {
    state: () => h.state(),
    get speed() {
      return h.speed;
    },
    get verdict() {
      return h.judge.verdict ?? null;
    },
    phase: 'play',
    history: []
  };
  const tapEl = (selector) => {
    // 큰 거!는 무대 왼쪽·오른쪽 절반을 탭해서 고름
    if (selector.startsWith('.bigger-side')) {
      const x = selector.includes('is-left') ? SIZE.width * 0.25 : SIZE.width * 0.75;
      h.down(x, SIZE.height / 2);
      h.up(x, SIZE.height / 2);
      return;
    }
    const el = h.root.querySelector(selector);
    if (!el) throw new Error('없는 요소 ' + selector);
    el.dispatch('pointerdown', {
      clientX: 0,
      clientY: 0,
      pointerId: 1,
      button: 0,
      isPrimary: true
    });
    el.dispatch('pointerup', { clientX: 0, clientY: 0, pointerId: 1, button: 0, isPrimary: true });
  };
  const t = {
    h,
    now: 0,
    round: 0,
    note: '',
    guard: true,
    page: {
      evaluate: async (fn, arg) => fn(arg),
      keyboard: {
        press: async (k) => {
          h.key(KEY(k));
          h.key(KEY(k), 'keyup');
        },
        down: async (k) => h.key(KEY(k)),
        up: async (k) => h.key(KEY(k), 'keyup')
      },
      mouse: {
        move: async (x, y) => {
          mouse.x = x;
          mouse.y = y;
          h.move(x, y);
        },
        down: async () => {
          mouse.down = true;
          h.down(mouse.x, mouse.y);
        },
        up: async () => {
          if (mouse.down) {
            mouse.down = false;
            h.up(mouse.x, mouse.y);
          }
        },
        click: async (x, y) => {
          mouse.x = x;
          mouse.y = y;
          h.down(x, y);
          h.up(x, y);
        }
      }
    },
    async run(ms) {
      ms = Math.max(0, Math.round(ms));
      while (ms > 0 && !h.judge.done) {
        const c = Math.min(16, ms);
        h.advance(c);
        t.now += c;
        ms -= c;
      }
    },
    async until(fn, arg, { step = 16, max = 20_000 } = {}) {
      for (let elapsed = 0; elapsed <= max; elapsed += step) {
        if (fn(arg)) return elapsed;
        if (h.judge.done) throw new Error('판정 남');
        await t.run(step);
      }
      throw new Error('시간 안에 조건이 맞지 않음');
    },
    state: async () => h.state(),
    stage: async () => ({ x: 0, y: 0, ...SIZE }),
    at: (x, y) => [x, y],
    async click(x, y) {
      await t.page.mouse.click(x, y);
    },
    async clickEl(selector) {
      tapEl(selector);
    },
    async drag(points) {
      await t.page.mouse.move(points[0].x, points[0].y);
      await t.page.mouse.down();
      for (const p of points.slice(1)) await t.page.mouse.move(p.x, p.y);
      await t.page.mouse.up();
    },
    async slowDrag(points, ms) {
      await t.page.mouse.move(points[0].x, points[0].y);
      await t.page.mouse.down();
      const each = ms / Math.max(1, points.length - 1);
      for (const p of points.slice(1)) {
        await t.page.mouse.move(p.x, p.y);
        await t.run(each);
      }
      await t.page.mouse.up();
    },
    async press() {
      await t.page.mouse.move(SIZE.width / 2, SIZE.height / 2);
      await t.page.mouse.down();
    },
    release: () => t.page.mouse.up(),
    idle: (max = 8000) => t.until(() => h.judge.done, undefined, { max })
  };
  return t;
}

/**
 * 사람 흉내로 한 판 하기. 판정 결과({ result, detail })를 돌려줍니다.
 * @param {object} game 미니게임
 * @param {{ level?: number, speed?: number, seed?: number }} [o]
 */
export async function playHuman(game, { level = 6, speed = 1, seed = 1 } = {}) {
  rng = mulberry32(seed * 7919 + 17);
  const h = setupGame(game, { level, seed, speed, size: SIZE });
  h.go();
  const t = makeT(h);
  try {
    await human[game.id](t);
  } catch (error) {
    if (!h.judge.done && !/조건이 맞지 않음|판정 남/.test(error.message)) throw error;
  }
  await t.page.mouse.up();
  for (let i = 0; i < 2000 && !h.judge.done; i += 1) h.advance(16);
  if (h.errors.length > 0) throw h.errors[0];
  return h.judge.verdict;
}

/** 씨앗 1..runs로 여러 판 해서 성공 비율(0~1) */
export async function humanRate(game, { level = 6, speed = 1, runs = 200, from = 1 } = {}) {
  let wins = 0;
  for (let seed = from; seed < from + runs; seed += 1)
    if ((await playHuman(game, { level, speed, seed })).result === 'win') wins += 1;
  return wins / runs;
}
