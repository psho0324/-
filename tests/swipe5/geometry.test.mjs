// 도형·각도·원 계산 검사(잘라!·그려!·돌려!·밀어!가 씀)

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  angleDelta,
  circleScore,
  polygonArea,
  regularPolygon,
  resample,
  splitPolygon,
  swipeDirection
} from '../../games/swipe5/js/lib/geometry.js';

const square = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 100 },
  { x: 0, y: 100 }
];

describe('넓이·자르기', () => {
  test('정사각형 넓이', () => {
    assert.equal(polygonArea(square), 10000);
  });

  test('가운데를 지나는 선은 50:50, 짧게 그어도 끝없이 늘린 선으로 자른다', () => {
    const split = splitPolygon(square, { x: 40, y: 50 }, { x: 60, y: 50 });
    assert.equal(split.cut, true);
    assert.equal(split.smallShare, 0.5);
  });

  test('한쪽으로 치우친 선은 작은 조각 비율', () => {
    const split = splitPolygon(square, { x: 0, y: 20 }, { x: 100, y: 20 });
    assert.ok(Math.abs(split.smallShare - 0.2) < 1e-9);
  });

  test('도형을 비껴간 선·점은 자르지 못한다', () => {
    assert.equal(splitPolygon(square, { x: 0, y: 150 }, { x: 100, y: 150 }).cut, false);
    assert.equal(splitPolygon(square, { x: 50, y: 50 }, { x: 50, y: 50 }).cut, false);
  });

  test('정육각형은 중심을 지나는 어떤 선이든 반반', () => {
    const hex = regularPolygon(0, 0, 50, 6, 0.3);
    for (const angle of [0, 0.5, 1.2, 2.8]) {
      const a = { x: -Math.cos(angle), y: -Math.sin(angle) };
      const b = { x: Math.cos(angle), y: Math.sin(angle) };
      assert.ok(Math.abs(splitPolygon(hex, a, b).smallShare - 0.5) < 1e-9);
    }
  });
});

describe('각도·스와이프', () => {
  test('각도 차이는 -π~π', () => {
    assert.ok(Math.abs(angleDelta(3, -3) - (2 * Math.PI - 6)) < 1e-9);
    assert.ok(Math.abs(angleDelta(-3, 3) + (2 * Math.PI - 6)) < 1e-9);
  });

  test('스와이프 방향과 최소 거리', () => {
    assert.equal(swipeDirection(40, 5), 'right');
    assert.equal(swipeDirection(-40, 5), 'left');
    assert.equal(swipeDirection(5, -40), 'up');
    assert.equal(swipeDirection(5, 40), 'down');
    assert.equal(swipeDirection(10, 10), null);
  });
});

describe('동그라미 정확도', () => {
  const circle = (n, r = 80, wobble = 0) =>
    Array.from({ length: n }, (_, i) => {
      const a = (i / (n - 1)) * Math.PI * 2;
      const rr = r + (i % 2 ? wobble : -wobble);
      return { x: 200 + Math.cos(a) * rr, y: 200 + Math.sin(a) * rr };
    });

  test('정확한 원은 거의 100%, 한 바퀴(360°)', () => {
    const score = circleScore(circle(60));
    assert.ok(score.accuracy >= 98, String(score.accuracy));
    assert.ok(score.coverage > 350);
    assert.ok(Math.abs(score.radius - 80) < 2);
  });

  test('찌그러진 원·직선은 낮다', () => {
    assert.ok(circleScore(circle(60, 80, 20)).accuracy < 70);
    const line = Array.from({ length: 30 }, (_, i) => ({ x: i * 10, y: 0 }));
    const score = circleScore(line);
    assert.ok(score.accuracy < 30 || score.coverage < 200);
  });

  test('반 바퀴만 그리면 coverage가 모자란다', () => {
    const half = circle(60).slice(0, 30);
    assert.ok(circleScore(half).coverage < 300);
  });

  test('다시 뽑기는 같은 간격 n개', () => {
    const pts = resample(
      [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 100, y: 0 }
      ],
      11
    );
    assert.equal(pts.length, 11);
    assert.ok(Math.abs(pts[5].x - 50) < 1e-9);
  });
});
