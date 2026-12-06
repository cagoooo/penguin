// Lazy AudioContext + tone synthesizer + sound effects.
// Module-level mutedRef survives re-renders and is shared with React state via setMuted.

import { haptic } from '../utils/haptics';

let audioCtx: AudioContext | null = null;

export const mutedRef = { current: false };
export const pausedRef = { current: false };

// ---- 手機音訊解鎖 -------------------------------------------------------
// 手機瀏覽器有三個常見「沒聲音」的原因，這裡一起處理：
// 1. iPhone 側邊「靜音鍵」打開時，Web Audio 會被靜音 → 把音訊類別設成 playback
//    （iOS 17+ 用 navigator.audioSession；舊版改播一段無聲的 <audio> 迴圈）。
// 2. iOS 只認 touchend／click 這類「放開手指」的手勢才允許出聲，按下（pointerdown）不算
//    → 全域監聽放開手勢，每次都補一次解鎖。
// 3. 切到別的 App、來電後回來，AudioContext 會變成 suspended／interrupted
//    → 下一次觸控時自動 resume，並播一段無聲緩衝喚醒（舊版 iOS 需要）。

let silentEl: HTMLAudioElement | null = null;
let primedBuffer = false;

/** 產生一段 0.5 秒無聲 WAV 的 data URI（8 kHz、8-bit、單聲道）。 */
function silentWavUri(): string {
  const samples = 4000;
  const bytes = new Uint8Array(44 + samples);
  const view = new DataView(bytes.buffer);
  const writeStr = (o: number, s: string) => { for (let i = 0; i < s.length; i++) bytes[o + i] = s.charCodeAt(i); };
  writeStr(0, 'RIFF'); view.setUint32(4, 36 + samples, true); writeStr(8, 'WAVE');
  writeStr(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
  view.setUint16(22, 1, true); view.setUint32(24, 8000, true); view.setUint32(28, 8000, true);
  view.setUint16(32, 1, true); view.setUint16(34, 8, true);
  writeStr(36, 'data'); view.setUint32(40, samples, true);
  bytes.fill(128, 44); // 8-bit PCM 的靜音值是 128
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return 'data:audio/wav;base64,' + btoa(bin);
}

const isIOS = (): boolean =>
  typeof navigator !== 'undefined' &&
  (/iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

function bypassSilentSwitch(): void {
  const nav = navigator as Navigator & { audioSession?: { type: string } };
  if (nav.audioSession) {
    try { if (nav.audioSession.type !== 'playback') nav.audioSession.type = 'playback'; } catch { /* ignore */ }
    return;
  }
  if (!isIOS()) return;
  if (!silentEl) {
    silentEl = document.createElement('audio');
    silentEl.src = silentWavUri();
    silentEl.loop = true;
    silentEl.setAttribute('playsinline', '');
    silentEl.setAttribute('x-webkit-airplay', 'deny');
    silentEl.preload = 'auto';
  }
  if (silentEl.paused && document.visibilityState === 'visible') {
    silentEl.play().catch(() => { /* 不是手勢中呼叫時會失敗，下次手勢再試 */ });
  }
}

export const initAudio = (): void => {
  if (typeof window === 'undefined') return;
  try {
    bypassSilentSwitch();
    if (!audioCtx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      audioCtx = new Ctx();
    }
    if (audioCtx.state !== 'running') {
      audioCtx.resume().catch(() => { /* 下次手勢再試 */ });
    }
    if (!primedBuffer) {
      // 在手勢當下播一個無聲樣本，舊版 iOS Safari 才會真正解鎖
      const buf = audioCtx.createBuffer(1, 1, 22050);
      const src = audioCtx.createBufferSource();
      src.buffer = buf;
      src.connect(audioCtx.destination);
      src.start(0);
      primedBuffer = true;
    }
  } catch { /* 音訊失敗不能讓遊戲壞掉 */ }
};

let unlockInstalled = false;
/** 全域安裝：任何觸控／點擊／按鍵都順便確保音訊是開的。只需呼叫一次。 */
export const installAudioUnlock = (): void => {
  if (unlockInstalled || typeof document === 'undefined') return;
  unlockInstalled = true;
  const opts: AddEventListenerOptions = { capture: true, passive: true };
  for (const ev of ['touchend', 'pointerup', 'click', 'keydown'] as const) {
    document.addEventListener(ev, initAudio, opts);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      silentEl?.pause(); // 背景時不要佔著音訊
    } else if (audioCtx && audioCtx.state !== 'running') {
      audioCtx.resume().catch(() => { /* 等下一次手勢 */ });
    }
  });
};

export const playTone = (
  freq: number,
  type: OscillatorType,
  duration: number,
  volume: number = 0.1,
): void => {
  if (!audioCtx || mutedRef.current) return;
  if (audioCtx.state !== 'running') {
    audioCtx.resume().catch(() => { /* 等下一次手勢 */ });
  }
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
  gain.gain.setValueAtTime(volume, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + duration);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start();
  osc.stop(audioCtx.currentTime + duration);
};

export const sounds = {
  jump: () => {
    playTone(400, 'square', 0.2);
    haptic.medium();
  },
  fish: () => {
    playTone(800, 'sine', 0.1);
    setTimeout(() => playTone(1200, 'sine', 0.1), 50);
    haptic.light();
  },
  flag: () => {
    playTone(600, 'square', 0.1);
    setTimeout(() => playTone(900, 'square', 0.1), 50);
    setTimeout(() => playTone(1200, 'square', 0.1), 100);
    haptic.triple();
  },
  powerup: () => {
    for (let i = 0; i < 5; i++) {
      setTimeout(() => playTone(500 + i * 200, 'sawtooth', 0.1, 0.05), i * 50);
    }
    haptic.triple();
  },
  hit: () => {
    playTone(100, 'sawtooth', 0.3, 0.2);
    haptic.strong();
  },
  clear: () => {
    const notes = [523.25, 659.25, 783.99, 1046.50];
    notes.forEach((n, i) => setTimeout(() => playTone(n, 'square', 0.3), i * 150));
    haptic.triple();
  },
  gameOver: () => {
    const notes = [440, 349.23, 329.63, 261.63];
    notes.forEach((n, i) => setTimeout(() => playTone(n, 'sawtooth', 0.5), i * 200));
    haptic.gameOver();
  },
  propeller: () => {
    playTone(60, 'sawtooth', 0.05, 0.15);
    // No haptic — too frequent, would buzz constantly while flying
  },
  start: () => {
    const notes = [523.25, 659.25, 783.99, 1046.50];
    notes.forEach((n, i) => setTimeout(() => playTone(n, 'square', 0.06, 0.06), i * 50));
    setTimeout(() => playTone(783.99, 'square', 0.6, 0.06), 200);
    haptic.light();
  },
  warn: () => {
    playTone(880, 'sine', 0.1, 0.05);
    haptic.light();
  },
};
