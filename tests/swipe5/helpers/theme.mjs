// 화면 색 읽기(테스트용): app.css의 밝은·어두운 화면 색 변수와 게임 styles의 규칙을 읽어
// 실제로 칠해지는 색(#rrggbb)으로 바꿉니다. 색약 검사(color-vision.mjs)와 같이 씁니다.

import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../../../games/swipe5/css/app.css', import.meta.url), 'utf8');

function variables(block) {
  const out = {};
  for (const [, name, value] of block.matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6})\s*;/gi)) {
    out[name] = value.toLowerCase();
  }
  return out;
}

const light = variables(css.match(/:root\s*\{([^}]*)\}/)[1]);
const dark = variables(css.match(/prefers-color-scheme:\s*dark\)\s*\{\s*:root\s*\{([^}]*)\}/)[1]);

/** 밝은·어두운 화면의 색 변수 { '--bg': '#f6f1e7', ... } */
export const THEMES = Object.freeze({ light, dark: { ...light, ...dark } });

/** '#abc', '#aabbcc', 'hsl(h s% l%)', 'var(--x)', 'var(--x, #fff)'를 그 화면의 #rrggbb로 */
export function resolveColor(value, theme) {
  const text = String(value).trim();
  const ref = text.match(/^var\((--[\w-]+)(?:\s*,\s*(.+))?\)$/);
  if (ref) return resolveColor(theme[ref[1]] ?? ref[2], theme);
  const short = text.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i);
  if (short)
    return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`.toLowerCase();
  if (/^#[0-9a-f]{6}$/i.test(text)) return text.toLowerCase();
  const hsl = text.match(/^hsl\(\s*([\d.]+)\s+([\d.]+)%\s+([\d.]+)%\s*\)$/);
  if (hsl) return hslToHex(...hsl.slice(1).map(Number));
  if (text === 'white') return '#ffffff';
  if (text === 'black') return '#000000';
  throw new Error(`색으로 읽을 수 없음: ${text}`);
}

function hslToHex(h, s, l) {
  const sat = s / 100;
  const light = l / 100;
  const a = sat * Math.min(light, 1 - light);
  const f = (n) => {
    const k = (n + h / 30) % 12;
    return light - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return `#${[f(0), f(8), f(4)]
    .map((v) =>
      Math.round(v * 255)
        .toString(16)
        .padStart(2, '0')
    )
    .join('')}`;
}

/** 반투명 색을 바탕에 섞은 색(캔버스 globalAlpha와 같은 방식) */
export function blend(color, alpha, background) {
  const channels = (hex) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
  const bg = channels(background);
  return `#${channels(color)
    .map((v, i) => Math.round(v * alpha + bg[i] * (1 - alpha)))
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')}`;
}

/** 게임 styles 글에서 선택자 하나의 선언들 { background: '...', color: '...' } */
export function cssRule(styles, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = styles.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
  if (!match) throw new Error(`규칙 없음: ${selector}`);
  const out = {};
  for (const part of match[1].split(';')) {
    const at = part.indexOf(':');
    if (at > 0) out[part.slice(0, at).trim()] = part.slice(at + 1).trim();
  }
  return out;
}
