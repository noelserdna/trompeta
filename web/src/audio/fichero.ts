// Vía alternativa para las notas: en lugar de Web Audio, cada nota se convierte en un pequeño WAV y
// la toca un elemento <audio>. En algunos iPad es la única que sale por el altavoz.
const RATE = 24000;
const POOL = 6;
let pool: HTMLAudioElement[] = [];
let turn = 0;
let unlocked = false;
const cache = new Map<string, string>();

export function toWav(data: Float32Array, rate = RATE): Blob {
  const v = new DataView(new ArrayBuffer(44 + data.length * 2));
  const text = (o: number, s: string) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
  text(0, 'RIFF');
  v.setUint32(4, 36 + data.length * 2, true);
  text(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  text(36, 'data');
  v.setUint32(40, data.length * 2, true);
  for (let i = 0; i < data.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, data[i])) * 32767, true);
  return new Blob([v.buffer as ArrayBuffer], { type: 'audio/wav' });
}

/** Copia una muestra cambiándole la altura (`ratio`), con final suave. */
export function renderSample(buf: AudioBuffer, ratio: number, seconds: number, gain: number): Float32Array {
  const src = buf.getChannelData(0);
  const step = (ratio * buf.sampleRate) / RATE;
  const n = Math.min(Math.floor(seconds * RATE), Math.floor((src.length - 2) / step));
  const out = new Float32Array(Math.max(1, n));
  const fade = 0.12 * RATE;
  for (let i = 0; i < n; i++) {
    const p = i * step;
    const k = Math.floor(p);
    out[i] = (src[k] + (src[k + 1] - src[k]) * (p - k)) * gain * Math.min(1, (n - i) / fade);
  }
  return out;
}

/** Tonos sencillos: cada parte es frecuencia, inicio y duración en segundos. */
export function renderTones(parts: { hz: number; at: number; dur: number; gain: number }[]): Float32Array {
  const out = new Float32Array(Math.ceil(Math.max(...parts.map((p) => p.at + p.dur)) * RATE));
  for (const p of parts) {
    const n = Math.floor(p.dur * RATE);
    const from = Math.floor(p.at * RATE);
    for (let i = 0; i < n && from + i < out.length; i++) out[from + i] += Math.sin((2 * Math.PI * p.hz * i) / RATE) * p.gain * Math.min(1, i / 60) * Math.exp((-5 * i) / n);
  }
  return out;
}

/** Llamar al LEVANTAR el dedo: Safari solo deja sonar después a los elementos que arrancaron en un toque. */
export function unlockFiles(): void {
  if (unlocked) return;
  unlocked = true;
  const silence = URL.createObjectURL(toWav(new Float32Array(RATE / 20)));
  pool = Array.from({ length: POOL }, () => {
    const el = new Audio(silence);
    el.setAttribute('playsinline', '');
    void el.play().catch(() => (unlocked = false));
    return el;
  });
}

export function playFile(key: string, render: () => Float32Array, delayMs: number, onError: (msg: string) => void): { stop(): void; ended: Promise<void> } {
  let url = cache.get(key);
  if (!url) cache.set(key, (url = URL.createObjectURL(toWav(render()))));
  if (!pool.length) pool = Array.from({ length: POOL }, () => new Audio());
  let el: HTMLAudioElement | null = null;
  let done: () => void = () => undefined;
  const ended = new Promise<void>((r) => (done = r));
  const timer = setTimeout(() => {
    el = pool[turn++ % pool.length];
    el.onended = () => done();
    el.src = url!;
    el.play().catch((e: Error) => {
      onError(e.name);
      done();
    });
  }, Math.max(0, delayMs));
  return {
    stop() {
      clearTimeout(timer);
      if (el && el.src === url) el.pause();
      done();
    },
    ended,
  };
}

/**
 * Toca de una vez un sonido ya montado y avisa de cuándo ha empezado a sonar de verdad (segundos de
 * performance.now). Safari tarda un rato variable en arrancar un <audio>: sin medirlo, un ritmo que
 * dependa de la claqueta se descuadra.
 */
export function playOnce(data: Float32Array): { started: Promise<number>; stop(): void } {
  const url = URL.createObjectURL(toWav(data));
  if (!pool.length) pool = Array.from({ length: POOL }, () => new Audio());
  const el = pool[turn++ % pool.length];
  el.onended = () => URL.revokeObjectURL(url);
  el.src = url;
  const now = () => performance.now() / 1000;
  const asked = now();
  const started = new Promise<number>((resolve) => {
    let raf = 0;
    const give = (t: number) => {
      cancelAnimationFrame(raf);
      resolve(t);
    };
    const watch = () => {
      if (el.currentTime > 0) return give(now() - el.currentTime);
      if (now() - asked > 2) return give(now()); // no ha dicho nada: mejor seguir que esperar siempre
      raf = requestAnimationFrame(watch);
    };
    el.play().then(watch, () => give(now()));
  });
  return {
    started,
    stop() {
      if (el.src === url) el.pause();
    },
  };
}
