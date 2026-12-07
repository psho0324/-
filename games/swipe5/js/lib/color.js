// 색 계산: OKLCH(사람 눈에 고르게 맞춘 밝기·채도·색상) → 화면 색 #rrggbb
// HSL은 같은 "밝기 10%"라도 노랑과 파랑에서 눈에 보이는 차이가 몇 배씩 다릅니다.
// OKLCH 밝기(0~1)로 차이를 주면 어떤 색상이든 비슷하게 달라 보입니다.

function toLinearRgb(l, c, h) {
  const rad = (h * Math.PI) / 180;
  const a = c * Math.cos(rad);
  const b = c * Math.sin(rad);
  const lc = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const mc = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const sc = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * lc - 3.3077115913 * mc + 0.2309699292 * sc,
    -1.2684380046 * lc + 2.6097574011 * mc - 0.3413193965 * sc,
    -0.0041960863 * lc - 0.7034186147 * mc + 1.707614701 * sc
  ];
}

const encode = (x) => {
  const v = x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055;
  return Math.round(Math.min(1, Math.max(0, v)) * 255);
};

/** 화면(sRGB)에 그대로 표시할 수 있는 색인지 */
export function inGamut(l, c, h) {
  return toLinearRgb(l, c, h).every((v) => v >= -0.0001 && v <= 1.0001);
}

/** OKLCH → '#rrggbb' (밝기 l 0~1, 채도 c 0~0.37, 색상 h 0~360) */
export function oklchToHex(l, c, h) {
  return `#${toLinearRgb(l, c, h)
    .map((v) => encode(v).toString(16).padStart(2, '0'))
    .join('')}`;
}

/**
 * 같은 색상·같은 채도에서 밝기만 다른 색들. 모두 화면에 표시되도록 필요하면 채도를 낮춥니다.
 * 채도와 색상이 같으므로 눈에 보이는 차이는 밝기 차이와 같습니다.
 */
export function sameHue(lights, hue, chroma) {
  let c = chroma;
  while (c > 0 && !lights.every((l) => inGamut(l, c, hue))) c = Math.max(0, c - 0.005);
  return lights.map((l) => oklchToHex(l, c, hue));
}
