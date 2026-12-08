// 효과음: Web Audio로 직접 합성(소리 파일 없음)
// 브라우저는 사용자가 탭하기 전에는 소리를 막고, 앱이 뒤로 가면 소리를 끊습니다.
// 그래서 탭할 때마다·이어서 하기를 누를 때 unlock()을 불러 다시 켭니다.

/** 음표: freq(Hz), to(끝 주파수: 미끄러지는 소리), at(시작 s), dur(길이 s), type, gain(0~1) */
export const SOUNDS = Object.freeze({
  whoosh: [{ freq: 260, to: 900, dur: 0.12, type: 'sine', gain: 0.05 }],
  tap: [{ freq: 760, dur: 0.04, type: 'square', gain: 0.06 }],
  pop: [{ freq: 950, to: 200, dur: 0.11, type: 'triangle', gain: 0.22 }],
  miss: [{ freq: 190, dur: 0.08, type: 'square', gain: 0.06 }],
  move: [{ freq: 540, dur: 0.03, type: 'triangle', gain: 0.08 }],
  swish: [{ freq: 400, to: 1400, dur: 0.08, type: 'sawtooth', gain: 0.04 }],
  hit: [{ freq: 160, to: 90, dur: 0.12, type: 'square', gain: 0.12 }],
  block: [{ freq: 620, to: 520, dur: 0.07, type: 'square', gain: 0.08 }],
  pour: [{ freq: 300, to: 520, dur: 0.18, type: 'sine', gain: 0.08 }],
  tick: [{ freq: 1320, dur: 0.025, type: 'square', gain: 0.04 }],
  go: [{ freq: 880, dur: 0.05, type: 'triangle', gain: 0.1 }],
  win: [
    { freq: 784, at: 0, dur: 0.08, type: 'square', gain: 0.09 },
    { freq: 1175, at: 0.08, dur: 0.14, type: 'square', gain: 0.09 }
  ],
  lose: [
    { freq: 330, at: 0, dur: 0.12, type: 'sawtooth', gain: 0.08 },
    { freq: 220, at: 0.12, dur: 0.22, type: 'sawtooth', gain: 0.08 }
  ],
  levelup: [
    { freq: 523, at: 0, dur: 0.07, type: 'square', gain: 0.08 },
    { freq: 784, at: 0.07, dur: 0.07, type: 'square', gain: 0.08 },
    { freq: 1047, at: 0.14, dur: 0.16, type: 'square', gain: 0.08 }
  ],
  // 6단계 뒤 배속이 오를 때: 짧게 올라가는 두 음 + 미끄러지는 소리
  speedup: [
    { freq: 660, at: 0, dur: 0.06, type: 'square', gain: 0.08 },
    { freq: 990, at: 0.06, dur: 0.06, type: 'square', gain: 0.08 },
    { freq: 800, to: 1800, at: 0.12, dur: 0.14, type: 'sawtooth', gain: 0.05 }
  ],
  gameover: [
    { freq: 392, at: 0, dur: 0.16, type: 'triangle', gain: 0.18 },
    { freq: 311, at: 0.16, dur: 0.16, type: 'triangle', gain: 0.18 },
    { freq: 233, at: 0.32, dur: 0.4, type: 'triangle', gain: 0.18 }
  ]
});

export const OSCILLATOR_TYPES = Object.freeze(['sine', 'square', 'triangle', 'sawtooth']);

/**
 * @param {object} [options]
 * @param {typeof AudioContext} [options.AudioContextClass]
 */
export function createSound({
  AudioContextClass = globalThis.AudioContext ?? globalThis.webkitAudioContext
} = {}) {
  let audio = null;
  let enabled = true;
  let pitch = 1; // 배속이 오르면 모든 소리를 그만큼 높게(runner가 정함)

  /** 소리 켜기. 탭할 때마다 불러도 됩니다(이미 켜져 있으면 아무 일도 안 함). */
  function unlock() {
    if (!AudioContextClass) return false;
    try {
      if (audio?.state === 'closed') audio = null;
      audio ??= new AudioContextClass();
      // 앱이 뒤로 가면 아이폰은 'interrupted', 다른 브라우저는 'suspended'로 소리를 끊습니다.
      if (audio.state !== 'running') audio.resume().catch(() => {});
      return true;
    } catch {
      audio = null;
      return false;
    }
  }

  /** 재생을 예약했으면 true. 소리를 못 내는 환경에서도 오류를 내지 않습니다. */
  function play(name) {
    const notes = SOUNDS[name];
    if (!notes || !enabled || !audio) return false;
    try {
      const t0 = audio.currentTime + 0.005;
      for (const note of notes) {
        const osc = audio.createOscillator();
        const gain = audio.createGain();
        const start = t0 + (note.at ?? 0);
        const end = start + note.dur;
        osc.type = note.type ?? 'sine';
        osc.frequency.setValueAtTime(note.freq * pitch, start);
        if (note.to) osc.frequency.exponentialRampToValueAtTime(note.to * pitch, end);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(note.gain ?? 0.15, start + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, end);
        osc.connect(gain);
        gain.connect(audio.destination);
        osc.start(start);
        osc.stop(end + 0.02);
      }
      return true;
    } catch {
      return false;
    }
  }

  return {
    unlock,
    play,
    get enabled() {
      return enabled;
    },
    set enabled(value) {
      enabled = Boolean(value);
    },
    /** 소리 높이 배수(1 = 원래). 잘못된 값은 1 */
    get pitch() {
      return pitch;
    },
    set pitch(value) {
      const n = Number(value);
      pitch = Number.isFinite(n) && n > 0 ? n : 1;
    }
  };
}
