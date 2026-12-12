// Sonido: muestras reales de trompeta (VSCO 2 CE, CC0) transpuestas con playbackRate, y síntesis de reserva.
import { frequency, soundingMidi } from '../music/notes';

const SAMPLE_MIDIS = [53, 57, 60, 63, 67, 70, 74, 77, 81, 84]; // MIDI REAL de cada muestra

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
const buffers = new Map<number, AudioBuffer>();
let loading: Promise<void> | null = null;

export function audio(): AudioContext {
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new Ctor({ latencyHint: 'interactive' });
    master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(ctx.destination);
    setPlaybackSession();
    // iPadOS deja el contexto «interrupted» al volver de otra app: se reintenta en cada toque y al volver.
    // Además, Safari solo acepta arrancar el sonido al LEVANTAR el dedo (touchend/click), no al apoyarlo.
    const wake = (ev: Event) => {
      void resumeAudio();
      // El audio mudo solo puede arrancar al levantar el dedo, y se arranca una única vez.
      if (ev.type === 'touchend' || ev.type === 'click') unmuteSafari();
    };
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') silent?.pause();
      else void resumeAudio();
    });
    for (const type of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) window.addEventListener(type, wake, { capture: true, passive: true });
  }
  return ctx;
}

// Con el iPad en modo silencio, Safari apaga el sonido de Web Audio (las notas) aunque la voz sí se
// oiga. Un <audio> en bucle con silencio hace que el sistema lo trate como música y deje de apagarlo.
// Se usa siempre en iPad/iPhone: `navigator.audioSession` por sí solo no ha bastado en un iPad real.
let silent: HTMLAudioElement | null = null;
let micOpen = false;
/** El micrófono avisa de cuándo está abierto, para no pisarle la sesión de audio. */
export function setMicOpen(open: boolean): void {
  micOpen = open;
}
function unmuteSafari(): void {
  if (!/iPad|iPhone|iPod|Macintosh/.test(navigator.userAgent) || !('ontouchend' in document)) return;
  if (!silent) {
    const rate = 8000;
    const n = rate * 20; // 20 s: un bucle corto reinicia el audio a cada momento
    const wav = new Uint8Array(44 + n).fill(128);
    const v = new DataView(wav.buffer);
    const text = (o: number, s: string) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
    text(0, 'RIFF');
    v.setUint32(4, 36 + n, true);
    text(8, 'WAVEfmt ');
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);
    v.setUint16(22, 1, true);
    v.setUint32(24, rate, true);
    v.setUint32(28, rate, true);
    v.setUint16(32, 1, true);
    v.setUint16(34, 8, true);
    text(36, 'data');
    v.setUint32(40, n, true);
    silent = new Audio(URL.createObjectURL(new Blob([wav], { type: 'audio/wav' })));
    silent.loop = true;
    silent.setAttribute('playsinline', '');
  }
  if (silent.paused) void silent.play().catch(() => undefined);
}

type SessionType = 'playback' | 'play-and-record' | 'auto';
/** En Safari hace que suene aunque el iPad esté en silencio. En otros navegadores no existe y no pasa nada. */
export function setPlaybackSession(type: SessionType = 'playback'): void {
  const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
  // Solo si cambia: reasignar el tipo en cada toque reconfigura la sesión y corta la voz a media frase.
  if (session && session.type !== type) {
    try {
      session.type = type;
    } catch {
      /* tipo no admitido */
    }
  }
}

export async function resumeAudio(): Promise<void> {
  const c = audio();
  if (c.state !== 'running') {
    try {
      await c.resume();
    } catch {
      /* se reintentará en el siguiente toque */
    }
  }
}

/** Llamar dentro del primer toque del usuario. */
export async function unlockAudio(): Promise<void> {
  await resumeAudio();
  void loadSamples();
}

export function loadSamples(): Promise<void> {
  loading ??= Promise.all(
    SAMPLE_MIDIS.map(async (m) => {
      try {
        const res = await fetch(`/audio/t${m}.m4a`);
        const data = await res.arrayBuffer();
        buffers.set(m, await audio().decodeAudioData(data));
      } catch {
        /* se usará la síntesis para esta zona */
      }
    }),
  ).then(() => undefined);
  return loading;
}

export interface Playing {
  stop(): void;
  ended: Promise<void>;
}

/** Toca una nota por su MIDI REAL. */
export function playSounding(midiReal: number, seconds = 1.1, when = 0, gain = 1): Playing {
  const c = audio();
  // Tras hablar el gato o volver de otra app, iPadOS puede dejar el contexto interrumpido.
  if (c.state !== 'running') void c.resume().catch(() => undefined);
  const t0 = Math.max(c.currentTime, when || c.currentTime) + 0.01;
  const env = c.createGain();
  env.connect(master!);
  const nearest = SAMPLE_MIDIS.filter((m) => buffers.has(m)).sort((a, b) => Math.abs(a - midiReal) - Math.abs(b - midiReal))[0];
  let node: AudioScheduledSourceNode;
  if (nearest !== undefined && Math.abs(nearest - midiReal) <= 3) {
    const src = c.createBufferSource();
    src.buffer = buffers.get(nearest)!;
    src.playbackRate.value = Math.pow(2, (midiReal - nearest) / 12);
    src.connect(env);
    node = src;
    seconds = Math.min(seconds, src.buffer.duration / src.playbackRate.value - 0.05);
    env.gain.setValueAtTime(gain, t0);
  } else {
    // Reserva: diente de sierra filtrado con ataque de metal.
    const osc = c.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = frequency(midiReal);
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 1.2;
    filter.frequency.setValueAtTime(600, t0);
    filter.frequency.exponentialRampToValueAtTime(2600, t0 + 0.07);
    filter.frequency.exponentialRampToValueAtTime(1500, t0 + seconds);
    osc.connect(filter).connect(env);
    node = osc;
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(0.32 * gain, t0 + 0.04);
  }
  const tEnd = t0 + seconds;
  env.gain.setValueAtTime(env.gain.value || gain, Math.max(t0, tEnd - 0.12));
  env.gain.exponentialRampToValueAtTime(0.0001, tEnd);
  node.start(t0);
  node.stop(tEnd + 0.02);
  const ended = new Promise<void>((resolve) => (node.onended = () => resolve()));
  return {
    stop() {
      try {
        env.gain.cancelScheduledValues(c.currentTime);
        env.gain.setTargetAtTime(0.0001, c.currentTime, 0.03);
        node.stop(c.currentTime + 0.12);
      } catch {
        /* ya había terminado */
      }
    },
    ended,
  };
}

/** Toca una nota por su MIDI ESCRITO (suena un tono por debajo, como la trompeta en Si♭). */
export function playWritten(midiWritten: number, seconds = 1.1, when = 0): Playing {
  return playSounding(soundingMidi(midiWritten), seconds, when);
}

/** Clic de metrónomo. */
export function click(when = 0, accent = false): void {
  const c = audio();
  const t0 = Math.max(c.currentTime, when) + 0.005;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.frequency.value = accent ? 1500 : 1000;
  g.gain.setValueAtTime(0.25, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.05);
  osc.connect(g).connect(master!);
  osc.start(t0);
  osc.stop(t0 + 0.06);
}

/** Sonidos cortos de la interfaz, sintetizados (sin zumbidos de error). */
export function chime(kind: 'ok' | 'soft' | 'win'): void {
  const c = audio();
  const notes = kind === 'ok' ? [76, 83] : kind === 'win' ? [72, 76, 79, 84] : [64];
  notes.forEach((m, i) => {
    const t0 = c.currentTime + 0.01 + i * 0.09;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = 'sine';
    osc.frequency.value = frequency(m);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(kind === 'soft' ? 0.1 : 0.16, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.45);
    osc.connect(g).connect(master!);
    osc.start(t0);
    osc.stop(t0 + 0.5);
  });
}
