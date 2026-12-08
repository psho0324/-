// 실제 브라우저에서 미니게임을 "직접 플레이"하는 방법 모음
// win: 이기는 조작, lose: 지는 조작(+ 기대하는 실패 문구). 게임 안 상태는 ?test 주소의 __swipe5.state()로 읽습니다.
// t: { page, state(), stage(), run(ms), until(fn, arg), idle(), at(x, y)→화면 좌표, click(x, y), clickEl(선택자),
//      drag(points), press(), release() }
// 주의: 개별 게임·도전 모드는 판정 뒤 다음 판으로 넘어가므로, 기다릴 때는 run(긴 시간) 대신 idle()을 씁니다.

const decided = (t) => t.page.evaluate(() => window.__swipe5.verdict !== null);

const midOf = ([a, b]) => (a + b) / 2;

export const solvers = {
  cut: {
    async win(t) {
      const { center } = await t.state();
      await t.drag([
        { x: center.x - 70, y: center.y + 8 },
        { x: center.x, y: center.y },
        { x: center.x + 70, y: center.y - 8 }
      ]);
    },
    async lose(t) {
      await t.drag([
        { x: 10, y: 6 },
        { x: 200, y: 6 }
      ]);
    },
    loseDetail: '안 잘렸어요'
  },

  pour: {
    async win(t) {
      await t.press();
      const { band } = await t.state();
      await t.until((mid) => window.__swipe5.state().level >= mid, midOf(band));
      await t.release();
      await t.idle();
    },
    async lose(t) {
      await t.press();
      await t.run(64);
      await t.release();
      await t.idle();
    },
    loseDetail: '모자라요'
  },

  dodge: {
    async win(t) {
      const box = await t.stage();
      let finger = { x: box.width / 2, y: box.height * 0.6 };
      await t.page.mouse.move(...t.at(finger.x, finger.y));
      await t.page.mouse.down();
      for (let i = 0; i < 400; i += 1) {
        const done = await t.page.evaluate(() => window.__swipe5.verdict !== null);
        if (done) break;
        const move = await t.page.evaluate(() => {
          const { player, balls, width } = window.__swipe5.state();
          const danger = (x) =>
            balls.some(
              (b) =>
                b.y < player.y + 10 &&
                player.y - b.y < 330 &&
                Math.abs(b.x - x) < b.r + player.r + 14
            );
          if (!danger(player.x)) return 0;
          const options = [];
          for (let x = player.r + 2; x <= width - player.r - 2; x += 6)
            if (!danger(x)) options.push(x);
          if (options.length === 0) return 0;
          const room = (x) =>
            Math.min(...balls.map((b) => Math.abs(b.x - x))) - 0.3 * Math.abs(x - player.x);
          const target = options.reduce((a, b) => (room(b) > room(a) ? b : a));
          return (target - player.x) / 1.15;
        });
        if (move !== 0) {
          finger = { x: finger.x + move, y: finger.y };
          await t.page.mouse.move(...t.at(finger.x, finger.y));
        }
        await t.run(16);
      }
      await t.page.mouse.up();
    },
    async lose(t) {
      await t.idle();
    },
    loseDetail: '맞았어요'
  },

  pump: {
    async win(t) {
      const { needed } = await t.state();
      for (let i = 0; i < needed + 6 && !(await decided(t)); i += 1) {
        await t.click(100, 100);
        await t.run(50);
      }
    },
    async lose(t) {
      await t.click(100, 100);
      await t.idle();
    },
    loseDetail: /^1 \/ \d+$/
  },

  stop: {
    async win(t) {
      const { zone } = await t.state();
      await t.until(
        ([a, b]) => {
          const { angle } = window.__swipe5.state();
          return angle > a + 1 && angle < b - 1;
        },
        zone,
        { step: 8 }
      );
      await t.page.keyboard.press('Space');
    },
    async lose(t) {
      await t.run(32);
      await t.click(50, 50);
    },
    loseDetail: '빨랐어요'
  },

  wait: {
    async win(t) {
      await t.until(() => window.__swipe5.state().green);
      await t.run(150);
      await t.click(50, 50);
    },
    async lose(t) {
      await t.run(50);
      await t.click(50, 50);
    },
    loseDetail: '너무 빨라요'
  },

  pick: {
    async win(t) {
      const { odd } = await t.state();
      await t.clickEl(`[data-cell="${odd}"]`);
    },
    async lose(t) {
      const { odd } = await t.state();
      await t.clickEl(`[data-cell="${odd === 0 ? 1 : 0}"]`);
    },
    loseDetail: '여기 있었어요'
  },

  math: {
    async win(t) {
      const { answer } = await t.state();
      await t.clickEl(`[data-option="${answer}"]`);
    },
    async lose(t) {
      const { answer, options } = await t.state();
      await t.clickEl(`[data-option="${options.find((n) => n !== answer)}"]`);
    },
    loseDetail: /^정답은 \d+$/
  },

  bigger: {
    async win(t) {
      const { answer } = await t.state();
      await t.clickEl(`.bigger-side.is-${answer}`);
    },
    async lose(t) {
      const { answer } = await t.state();
      await t.page.keyboard.press(answer === 'left' ? 'ArrowRight' : 'ArrowLeft');
    },
    loseDetail: /^큰 쪽은 /
  },

  color: {
    async win(t) {
      const { ink } = await t.state();
      await t.clickEl(`[data-color="${ink}"]`);
    },
    async lose(t) {
      const { word } = await t.state();
      await t.clickEl(`[data-color="${word}"]`);
    },
    loseDetail: /^글자 색은 /
  },

  memory: {
    async win(t) {
      await t.until(() => window.__swipe5.state().ready);
      const { sequence } = await t.state();
      for (const i of sequence) {
        await t.clickEl(`[data-cell="${i}"]`);
        await t.run(60);
      }
    },
    async lose(t) {
      await t.until(() => window.__swipe5.state().ready);
      const { sequence } = await t.state();
      await t.clickEl(`[data-cell="${sequence[1]}"]`);
    },
    loseDetail: '순서가 달라요'
  },

  pop: {
    async win(t) {
      const { total } = await t.state();
      for (let i = 0; i < total; i += 1) {
        await t.clickEl(`[data-bubble="${i}"]`);
        await t.run(40);
      }
    },
    async lose(t) {
      await t.clickEl('[data-bubble="0"]');
      await t.idle();
    },
    loseDetail: /^1 \/ \d+$/
  },

  block: {
    // 다음에 올 공 쪽 방향키를 누르고 있다가, 다음 공이 반대쪽이면 바꿔 누르기
    async win(t) {
      const key = { left: 'ArrowLeft', right: 'ArrowRight' };
      let held = null;
      for (let i = 0; i < 300 && !(await decided(t)); i += 1) {
        const { balls } = await t.state();
        const next = balls.find((b) => b.state === 'flying');
        if (next && next.side !== held) {
          if (held) await t.page.keyboard.up(key[held]);
          await t.page.keyboard.down(key[next.side]);
          held = next.side;
        }
        await t.run(16);
      }
      if (held) await t.page.keyboard.up(key[held]);
    },
    async lose(t) {
      await t.idle();
    },
    loseDetail: '막지 못했어요'
  },

  dart: {
    async win(t) {
      await t.until(
        () => {
          const s = window.__swipe5.state();
          return Math.abs(s.arrivalX - s.centerX) < s.target.r * 0.4;
        },
        undefined,
        { step: 8 }
      );
      await t.page.keyboard.press('Space');
    },
    async lose(t) {
      await t.until(() => {
        const s = window.__swipe5.state();
        return Math.abs(s.arrivalX - s.centerX) > s.target.r * 2.5;
      });
      await t.click(40, 40);
      await t.idle();
    },
    loseDetail: '빗나갔어요'
  },

  pull: {
    async win(t) {
      await t.press();
      await t.until(
        () => {
          const { power, zone } = window.__swipe5.state();
          return power > zone[0] + 0.02 && power < zone[1] - 0.02;
        },
        undefined,
        { step: 8 }
      );
      await t.release();
    },
    async lose(t) {
      await t.press();
      await t.run(32);
      await t.release();
    },
    loseDetail: '꿈쩍도 안 해요'
  },

  circle: {
    async win(t) {
      const box = await t.stage();
      const ring = Array.from({ length: 41 }, (_, i) => {
        const a = (i / 40) * Math.PI * 2;
        return { x: box.width / 2 + Math.cos(a) * 110, y: box.height / 2 + Math.sin(a) * 110 };
      });
      await t.drag(ring);
    },
    async lose(t) {
      const box = await t.stage();
      const arc = Array.from({ length: 21 }, (_, i) => {
        const a = (i / 40) * Math.PI * 2;
        return { x: box.width / 2 + Math.cos(a) * 110, y: box.height / 2 + Math.sin(a) * 110 };
      });
      await t.drag(arc);
    },
    loseDetail: '한 바퀴 다 그려요'
  },

  catch: {
    async win(t) {
      const box = await t.stage();
      let finger = box.width / 2;
      await t.page.mouse.move(...t.at(finger, box.height * 0.6));
      await t.page.mouse.down();
      for (let i = 0; i < 400 && !(await decided(t)); i += 1) {
        const move = await t.page.evaluate(() => {
          const { basket, fruits } = window.__swipe5.state();
          const next = fruits
            .filter((f) => f.state === 'falling')
            .sort((a, b) => a.landAt - b.landAt)[0];
          return next ? (next.x - basket.x) / 1.1 : 0;
        });
        if (Math.abs(move) > 0.5) {
          finger += move;
          await t.page.mouse.move(...t.at(finger, box.height * 0.6));
        }
        await t.run(16);
      }
      await t.page.mouse.up();
    },
    async lose(t) {
      await t.idle();
    },
    loseDetail: '놓쳤어요'
  },

  shadow: {
    async win(t) {
      // 별 쪽으로 가되(한 번에 8px), 잔상이 90px 안이면 잔상 반대쪽으로 비켜 감
      const box = await t.stage();
      const { scale } = await t.state();
      let finger = { x: box.width / 2, y: box.height / 2 };
      await t.page.mouse.move(...t.at(finger.x, finger.y));
      await t.page.mouse.down();
      for (let i = 0; i < 400 && !(await decided(t)); i += 1) {
        const { player, star, shadow: ghost } = await t.state();
        if (star) {
          const toStar = Math.hypot(star.x - player.x, star.y - player.y) || 1;
          let want = { x: (star.x - player.x) / toStar, y: (star.y - player.y) / toStar };
          const d = ghost ? Math.hypot(player.x - ghost.x, player.y - ghost.y) : Infinity;
          if (d > 0 && d < 90) {
            const k = ((90 - d) / 90) * 2;
            want = {
              x: want.x + ((player.x - ghost.x) / d) * k,
              y: want.y + ((player.y - ghost.y) / d) * k
            };
          }
          const n = Math.hypot(want.x, want.y) || 1;
          const step = Math.min(8, toStar);
          finger = {
            x: finger.x + ((want.x / n) * step) / scale,
            y: finger.y + ((want.y / n) * step) / scale
          };
          await t.page.mouse.move(...t.at(finger.x, finger.y));
        }
        await t.run(16);
      }
      await t.page.mouse.up();
    },
    async lose(t) {
      await t.idle();
    },
    loseDetail: '잡혔어요'
  },

  swipe: {
    async win(t) {
      const box = await t.stage();
      const { arrows } = await t.state();
      const delta = { up: [0, -70], down: [0, 70], left: [-70, 0], right: [70, 0] };
      for (const dir of arrows) {
        const [dx, dy] = delta[dir];
        await t.drag([
          { x: box.width / 2, y: box.height / 2 },
          { x: box.width / 2 + dx, y: box.height / 2 + dy }
        ]);
        await t.run(40);
      }
    },
    async lose(t) {
      const { arrows } = await t.state();
      const wrong = { up: 'ArrowDown', down: 'ArrowUp', left: 'ArrowRight', right: 'ArrowLeft' };
      await t.page.keyboard.press(wrong[arrows[0]]);
    },
    loseDetail: '방향이 달라요'
  },

  shoot: {
    async win(t) {
      await t.until(
        () => {
          const s = window.__swipe5.state();
          return Math.abs(s.arrivalGoalX - s.ball.x) < s.goal.w * 0.2;
        },
        undefined,
        { step: 8 }
      );
      const { ball } = await t.state();
      await t.drag([
        { x: ball.x, y: ball.y },
        { x: ball.x, y: ball.y - 80 }
      ]);
      await t.idle();
    },
    async lose(t) {
      const { ball } = await t.state();
      await t.drag([
        { x: ball.x, y: ball.y },
        { x: ball.x + 70, y: ball.y - 60 }
      ]);
      await t.idle();
    },
    loseDetail: '빗나갔어요'
  },

  dial: {
    // 다이얼 가장자리를 잡고 빨간 숫자가 ▼에 오도록 돌린 뒤 떼기(숫자 수만큼)
    async win(t) {
      for (let i = 0; i < 3 && !(await decided(t)); i += 1) {
        const { center, offset } = await t.state();
        const deg = -offset;
        const steps = Math.max(2, Math.ceil(Math.abs(deg) / 6));
        const points = Array.from({ length: steps + 1 }, (_, k) => {
          const a = -Math.PI / 2 + (((deg * k) / steps) * Math.PI) / 180;
          return { x: center.x + Math.cos(a) * 110, y: center.y + Math.sin(a) * 110 };
        });
        await t.drag(points);
        await t.run(16);
      }
    },
    async lose(t) {
      await t.idle();
    },
    loseDetail: '못 열었어요'
  }
};
