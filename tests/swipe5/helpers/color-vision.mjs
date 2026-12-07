// 색약 시뮬레이션과 색 거리 계산(테스트용)
// 색약인 사람 눈에 보이는 색을 계산으로 흉내 내고(Machado 2009, 가장 강한 정도),
// 사람 눈의 차이와 비슷하게 잰 OKLab 거리로 두 색이 얼마나 다르게 보이는지 잽니다.
// 거리 0.02 정도가 겨우 알아챌 만한 차이, 0.1 이상이면 한눈에 다른 색입니다.

const MATRICES = {
  normal: null,
  // 적색약(빨강을 느끼는 세포가 약함)
  protan: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998]
  ],
  // 녹색약(초록을 느끼는 세포가 약함) — 가장 흔한 색약
  deutan: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881]
  ],
  // 청색약(드묾)
  tritan: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039]
  ]
};

export const VISIONS = Object.freeze(Object.keys(MATRICES));

const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const clamp = (v) => Math.min(1, Math.max(0, v));

function linearRgb(hex) {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => toLinear(v / 255));
}

function simulate(rgb, vision) {
  const m = MATRICES[vision];
  if (!m) return rgb;
  return m.map((row) => clamp(row[0] * rgb[0] + row[1] * rgb[1] + row[2] * rgb[2]));
}

function oklab([r, g, b]) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817104205 * g + 0.6299171067 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  ];
}

/** vision('normal'|'protan'|'deutan'|'tritan') 눈으로 본 두 색의 거리 */
export function colorDistance(a, b, vision = 'normal') {
  const p = oklab(simulate(linearRgb(a), vision));
  const q = oklab(simulate(linearRgb(b), vision));
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

/** WCAG 명암비(1~21). 글씨는 4.5 이상이면 잘 읽힙니다. */
export function contrastRatio(a, b) {
  const lum = (hex) => {
    const [r, g, bl] = linearRgb(hex);
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
