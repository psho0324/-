// 순수 계산 모음: 화면과 상관없이 숫자만 다루므로 Node 테스트로 정확히 검사합니다.
// 점은 { x, y } (화면 좌표: x는 오른쪽, y는 아래쪽이 +)

export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** 다각형 넓이(꼭짓점 순서와 상관없이 양수) */
export function polygonArea(points) {
  let sum = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

export function centroid(points) {
  const n = points.length;
  return {
    x: points.reduce((s, p) => s + p.x, 0) / n,
    y: points.reduce((s, p) => s + p.y, 0) / n
  };
}

/** 정다각형 꼭짓점. rotation은 라디안 */
export function regularPolygon(cx, cy, radius, sides, rotation = 0) {
  return Array.from({ length: sides }, (_, i) => {
    const angle = rotation + (i / sides) * Math.PI * 2 - Math.PI / 2;
    return { x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius };
  });
}

/** 점 p가 직선 a→b의 어느 쪽인지(양수/음수/0) */
function side(a, b, p) {
  return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
}

/** 직선 a→b의 한쪽(sign = 1 또는 -1)에 있는 부분만 남깁니다(서덜랜드–호지먼 방식). */
export function clipByLine(points, a, b, sign) {
  const out = [];
  for (let i = 0; i < points.length; i += 1) {
    const cur = points[i];
    const next = points[(i + 1) % points.length];
    const sc = side(a, b, cur) * sign;
    const sn = side(a, b, next) * sign;
    if (sc >= 0) out.push(cur);
    if ((sc > 0 && sn < 0) || (sc < 0 && sn > 0)) {
      const t = sc / (sc - sn);
      out.push({ x: cur.x + (next.x - cur.x) * t, y: cur.y + (next.y - cur.y) * t });
    }
  }
  return out;
}

/**
 * 볼록 다각형을 직선 a–b(양쪽으로 끝없이 늘린 선)로 자릅니다.
 * @returns {{ cut: boolean, pieces: {x:number,y:number}[][], smallShare: number }}
 *   smallShare: 작은 조각이 전체에서 차지하는 비율(0~0.5). cut이 false면 0.
 */
export function splitPolygon(points, a, b) {
  if (distance(a, b) < 1e-6) return { cut: false, pieces: [points], smallShare: 0 };
  const left = clipByLine(points, a, b, 1);
  const right = clipByLine(points, a, b, -1);
  const total = polygonArea(points);
  const areaLeft = left.length >= 3 ? polygonArea(left) : 0;
  const areaRight = right.length >= 3 ? polygonArea(right) : 0;
  const minArea = total * 0.001;
  if (areaLeft < minArea || areaRight < minArea)
    return { cut: false, pieces: [points], smallShare: 0 };
  return { cut: true, pieces: [left, right], smallShare: Math.min(areaLeft, areaRight) / total };
}

/** 두 각도의 차이(라디안)를 -π ~ π로 */
export function angleDelta(from, to) {
  let d = to - from;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d <= -Math.PI) d += Math.PI * 2;
  return d;
}

/** 중심에서 본 점의 각도(라디안). 화면 좌표라 값이 커지면 시계 방향입니다. */
export function angleOf(center, p) {
  return Math.atan2(p.y - center.y, p.x - center.x);
}

/**
 * 손가락이 움직인 거리로 스와이프 방향을 정합니다. 짧으면 null.
 * @returns {'up'|'down'|'left'|'right'|null}
 */
export function swipeDirection(dx, dy, minDistance = 28) {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < minDistance) return null;
  if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 'right' : 'left';
  return dy > 0 ? 'down' : 'up';
}

/** 선을 따라 같은 간격으로 n개 점을 다시 뽑습니다(빠르게 그린 곳과 느리게 그린 곳의 차이 제거). */
export function resample(points, n = 64) {
  if (points.length < 2) return points.slice();
  const lengths = [0];
  for (let i = 1; i < points.length; i += 1)
    lengths.push(lengths[i - 1] + distance(points[i - 1], points[i]));
  const total = lengths.at(-1);
  if (total === 0) return Array.from({ length: n }, () => ({ ...points[0] }));
  const out = [];
  let j = 1;
  for (let k = 0; k < n; k += 1) {
    const target = (total * k) / (n - 1);
    while (j < points.length - 1 && lengths[j] < target) j += 1;
    const span = lengths[j] - lengths[j - 1] || 1;
    const t = (target - lengths[j - 1]) / span;
    out.push({
      x: points[j - 1].x + (points[j].x - points[j - 1].x) * t,
      y: points[j - 1].y + (points[j].y - points[j - 1].y) * t
    });
  }
  return out;
}

/**
 * 한 번에 그린 선이 얼마나 동그란지 계산합니다.
 * @returns {{ accuracy: number, coverage: number, radius: number, center: {x:number,y:number} }}
 *   accuracy: 0~100(%), coverage: 중심을 몇 도 감았는지
 */
export function circleScore(points) {
  if (points.length < 8)
    return { accuracy: 0, coverage: 0, radius: 0, center: points[0] ?? { x: 0, y: 0 } };
  // 같은 간격으로 다시 뽑은 뒤 마지막 점은 뺍니다(닫힌 원이면 첫 점과 겹쳐 중심이 치우침).
  const pts = resample(points, 73).slice(0, -1);
  const center = centroid(pts);
  const radii = pts.map((p) => distance(p, center));
  const radius = radii.reduce((s, r) => s + r, 0) / radii.length;
  if (radius < 1e-6) return { accuracy: 0, coverage: 0, radius: 0, center };
  const sd = Math.sqrt(radii.reduce((s, r) => s + (r - radius) ** 2, 0) / radii.length);
  let turn = 0;
  for (let i = 1; i < pts.length; i += 1)
    turn += angleDelta(angleOf(center, pts[i - 1]), angleOf(center, pts[i]));
  const coverage = Math.abs((turn * 180) / Math.PI);
  const accuracy = clamp(Math.round((1 - (sd / radius) * 3) * 100), 0, 100);
  return { accuracy, coverage, radius, center };
}

/** 원과 원이 닿았는지 */
export function circlesTouch(a, b) {
  return distance(a, b) < a.r + b.r;
}
