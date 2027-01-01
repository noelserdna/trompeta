// Sonido: muestras reales (VSCO 2 CE, CC0) transpuestas con playbackRate, y síntesis de reserva.
// La trompeta es trompeta; el bombardino, un trombón suavizado (scripts/sonidos-bombardino.sh).
import { musicMic } from './musica';
import { instrumentNow, type Instrument } from '../music/instrumento';
import { frequency, soundingMidi } from '../music/notes';
import { playFile, playOnce, renderSample, renderTones, unlockFiles } from './fichero';

/** Muestras de cada instrumento: letra del fichero, MIDI REAL de cada una y cuánto se puede estirar. */
const BANKS = {
  trompeta: { file: 't', midis: [53, 57, 60, 63, 67, 70, 74, 77, 81, 84], reach: 3 },
  bombardino: { file: 'b', midis: [41, 45, 48, 51, 55, 58, 62, 65], reach: 5 },
};
const bank = () => BANKS[instrumentNow()];

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
const buffers = new Map<string, AudioBuffer>(); // «t60», «b41»…
const loading: Partial<Record<Instrument, Promise<void>>> = {};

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
    const wake = () => void resumeAudio();
    ctx.addEventListener('statechange', () => trace('estado'));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'hidden') void resumeAudio();
    });
    for (const type of ['touchend', 'click']) window.addEventListener(type, () => mode === 'fichero' && unlockFiles(), { capture: true, passive: true });
    for (const type of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) window.addEventListener(type, wake, { capture: true, passive: true });
  }
  return ctx;
}

/** Vía por la que suenan las notas. Se elige en la prueba de sonido y se recuerda en el dispositivo. */
export type SoundMode = 'fichero' | 'playback' | 'auto' | 'ambient';
const MODE_KEY = 'trompeta.sonido';
const MODES: SoundMode[] = ['fichero', 'playback', 'auto', 'ambient'];
const savedMode = localStorage.getItem(MODE_KEY) as SoundMode | null;
let mode: SoundMode = savedMode && MODES.includes(savedMode) ? savedMode : 'ambient';
export const soundMode = () => mode;
export const soundChosen = () => localStorage.getItem(MODE_KEY) !== null;
/** Llamar dentro de un toque completo (click). */
export function setSoundMode(next: SoundMode, remember: boolean): void {
  mode = next;
  if (remember) localStorage.setItem(MODE_KEY, next);
  audio();
  if (!micOpen) setPlaybackSession();
  if (next === 'fichero') unlockFiles();
}

let micOpen = false;
/** El micrófono avisa de cuándo está abierto, para no pisarle la sesión de audio. */
export function setMicOpen(open: boolean): void {
  micOpen = open;
  musicMic(open);
}

// Registro de lo que pasa con el sonido, para diagnosticar un iPad sin tenerlo delante.
const trail: string[] = [];
const started = Date.now();
export function trace(msg: string): void {
  if (trail.length >= 200) return;
  const ses = (navigator as unknown as { audioSession?: { type: string; state?: string } }).audioSession;
  trail.push(`${((Date.now() - started) / 1000).toFixed(1)} ${msg} | ${mode} ctx=${ctx?.state ?? '-'}@${ctx?.currentTime.toFixed(1) ?? '-'} ses=${ses?.type ?? '-'}/${ses?.state ?? '-'}`);
}
export const takeTrail = (): string[] => trail.splice(0, trail.length);

type SessionType = 'ambient' | 'playback' | 'play-and-record' | 'auto';
/** Tipo de sesión de audio de Safari. Sin argumento, el que corresponde a la vía de sonido elegida. */
export function setPlaybackSession(type: SessionType = mode === 'fichero' ? 'auto' : mode): void {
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
  const { file, midis } = bank();
  return (loading[instrumentNow()] ??= Promise.all(
    midis.map(async (m) => {
      try {
        const res = await fetch(`/audio/${file}${m}.m4a`);
        const data = await res.arrayBuffer();
        buffers.set(`${file}${m}`, await audio().decodeAudioData(data));
      } catch {
        /* se usará la síntesis para esta zona */
      }
    }),
  ).then(() => undefined));
}

export interface Playing {
  stop(): void;
  ended: Promise<void>;
}

const delayUntil = (when: number) => (when ? Math.max(0, (when - audio().currentTime) * 1000) : 0);

/** Toca una nota por su MIDI REAL. */
export function playSounding(midiReal: number, seconds = 1.1, when = 0, gain = 1): Playing {
  const c = audio();
  trace(`nota ${midiReal} muestras=${buffers.size}`);
  // Tras hablar el gato o volver de otra app, iPadOS puede dejar el contexto interrumpido.
  if (c.state !== 'running') void c.resume().catch(() => undefined);
  const { file, midis, reach } = bank();
  const nearest = midis.filter((m) => buffers.has(file + m)).sort((a, b) => Math.abs(a - midiReal) - Math.abs(b - midiReal))[0];
  if (mode === 'fichero') {
    const sampled = nearest !== undefined && Math.abs(nearest - midiReal) <= reach;
    return playFile(
      `${sampled ? file : 's'}${midiReal}:${seconds.toFixed(2)}:${gain}`,
      () => (sampled ? renderSample(buffers.get(file + nearest)!, Math.pow(2, (midiReal - nearest) / 12), seconds, gain * 0.9) : renderTones([{ hz: frequency(midiReal), at: 0, dur: seconds, gain: 0.5 * gain }])),
      delayUntil(when),
      (e) => trace(`fichero error ${e}`),
    );
  }
  const t0 = Math.max(c.currentTime, when || c.currentTime) + 0.01;
  const env = c.createGain();
  env.connect(master!);
  let node: AudioScheduledSourceNode;
  if (nearest !== undefined && Math.abs(nearest - midiReal) <= reach) {
    const src = c.createBufferSource();
    src.buffer = buffers.get(file + nearest)!;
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

/** Toca una nota por su MIDI ESCRITO (suena un tono por debajo en la trompeta y una novena en el bombardino). */
export function playWritten(midiWritten: number, seconds = 1.1, when = 0): Playing {
  return playSounding(soundingMidi(midiWritten), seconds, when);
}

/** Clic de metrónomo. */
export function click(when = 0, accent = false): void {
  const c = audio();
  if (mode === 'fichero') {
    playFile(`clic${accent}`, () => renderTones([{ hz: accent ? 1500 : 1000, at: 0, dur: 0.06, gain: 0.35 }]), delayUntil(when), () => undefined);
    return;
  }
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
  if (mode === 'fichero') {
    playFile(`aviso${kind}`, () => renderTones(notes.map((m, i) => ({ hz: frequency(m), at: i * 0.09, dur: 0.5, gain: kind === 'soft' ? 0.1 : 0.16 }))), 0, () => undefined);
    return;
  }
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

// ───────── Efectos de la interfaz (dibujados con ForgeGUI): public/audio/sfx/<nombre>.m4a ─────────
export type Sfx = 'moneda' | 'acierto' | 'timbre' | 'regalo' | 'toque' | 'pestana' | 'disfraz' | 'candado' | 'comer' | 'pelota' | 'cascabel' | 'fanfarria';
const SFX_FALLBACK: Record<Sfx, 'ok' | 'soft' | 'win' | null> = { moneda: 'ok', acierto: 'ok', timbre: 'soft', regalo: 'win', toque: null, pestana: null, disfraz: 'ok', candado: 'soft', comer: null, pelota: null, cascabel: null, fanfarria: 'win' };
const sfxBuffers = new Map<string, AudioBuffer | null>();

async function sfxBuffer(name: Sfx): Promise<AudioBuffer | null> {
  if (sfxBuffers.has(name)) return sfxBuffers.get(name)!;
  try {
    const res = await fetch(`/audio/sfx/${name}.m4a`);
    if (!res.ok) throw new Error(String(res.status));
    const buf = await audio().decodeAudioData(await res.arrayBuffer());
    sfxBuffers.set(name, buf);
    return buf;
  } catch {
    return null; // sin conexión la primera vez: se usa el tono sintetizado y se reintenta la próxima
  }
}

/**
 * Un efecto corto. Nunca suena con el micrófono abierto: el afinador y las palmas lo oirían.
 * Si el fichero no está, suena el tono de siempre.
 */
export function sfx(name: Sfx, gain = 0.7): void {
  if (micOpen) return;
  void sfxBuffer(name).then((buf) => {
    if (micOpen) return;
    if (!buf) {
      const f = SFX_FALLBACK[name];
      if (f) chime(f);
      return;
    }
    trace(`efecto ${name}`);
    if (mode === 'fichero') {
      playFile(`sfx-${name}`, () => renderSample(buf, 1, buf.duration, gain), 0, (e) => trace(`efecto ${name}: ${e}`));
      return;
    }
    const c = audio();
    const src = c.createBufferSource();
    const g = c.createGain();
    g.gain.value = gain;
    src.buffer = buf;
    src.connect(g).connect(master!);
    src.start();
  });
}

// ───────── Voz del gato: grabaciones reales (scripts/sonidos-gato.sh); la del perro, de ForgeGUI ─────────
const VOICES = { gato: ['miau1', 'miau2', 'miau3', 'miau4', 'miau5', 'ronroneo'], perro: ['guau1', 'guau2', 'guau3', 'guau4', 'guau5', 'contento'] };
let voice: keyof typeof VOICES = 'gato';
const catBuffers = new Map<string, AudioBuffer>();
const catLoading = new Map<string, Promise<unknown>>();

/** Maúlla o ladra, según el animal de la cuenta. */
export function petVoice(dog: boolean): void {
  voice = dog ? 'perro' : 'gato';
}

export function loadCat(): Promise<unknown> {
  const v = voice;
  let p = catLoading.get(v);
  if (!p) {
    p = Promise.all(
      VOICES[v].map(async (name) => {
        const res = await fetch(`/audio/${name}.m4a`);
        catBuffers.set(name, await audio().decodeAudioData(await res.arrayBuffer()));
      }),
    ).catch((e) => {
      catLoading.delete(v); // sin conexión la primera vez: se reintenta al volver a hacer falta
      trace(`gato sin sonidos: ${(e as Error).message}`);
    });
    catLoading.set(v, p);
  }
  return p;
}

async function playCat(name: string, gain: number): Promise<void> {
  await loadCat();
  const buf = catBuffers.get(name);
  if (!buf) return;
  trace(`gato ${name}`);
  if (mode === 'fichero') {
    playFile(`gato-${name}`, () => renderSample(buf, 1, buf.duration, gain), 0, (e) => trace(`gato ${name}: ${e}`));
    return;
  }
  const c = audio();
  const src = c.createBufferSource();
  const g = c.createGain();
  g.gain.value = gain;
  src.buffer = buf;
  src.connect(g).connect(master!);
  src.start();
}

let lastMeow = 0;
let meowAt = -9999;
/** Un maullido distinto del anterior. `gapMs`: no maúlla si lo ha hecho hace menos de ese tiempo. */
export function meow(gapMs = 700): void {
  if (performance.now() - meowAt < gapMs) return;
  meowAt = performance.now();
  lastMeow = (lastMeow + 1 + Math.floor(Math.random() * 4)) % 5;
  void playCat(`${voice === 'perro' ? 'guau' : 'miau'}${lastMeow + 1}`, 0.8);
}

let purrAt = -9999;
/** Ronroneo de unos cinco segundos; si ya está ronroneando, sigue con el mismo. */
export function purr(): void {
  if (performance.now() - purrAt < 4700) return;
  purrAt = performance.now();
  void playCat(voice === 'perro' ? 'contento' : 'ronroneo', 1);
}

/** Algo que suena dentro de una secuencia: una nota (MIDI real) o un clic, `at` segundos tras el inicio. */
export interface SeqItem {
  at: number;
  midi?: number;
  dur?: number;
  click?: 'fuerte' | 'flojo';
}

/**
 * Toca una secuencia entera y devuelve cuándo empieza A OÍRSE, con el reloj de performance.now (s).
 * Con Web Audio se programa con precisión y se suma el retraso de la salida; con la vía de ficheros
 * se monta en un solo WAV y se mide cuándo arranca de verdad.
 */
export async function playSequence(items: SeqItem[], lead = 0.25): Promise<{ start: number; stop(): void }> {
  const c = audio();
  if (c.state !== 'running') await c.resume().catch(() => undefined);
  if (mode !== 'fichero') {
    const t0 = c.currentTime + lead;
    const playing: Playing[] = [];
    for (const it of items) {
      if (it.click) click(t0 + it.at, it.click === 'fuerte');
      else playing.push(playSounding(it.midi!, it.dur ?? 0.3, t0 + it.at, 0.9));
    }
    const out = (c.baseLatency || 0) + ((c as AudioContext & { outputLatency?: number }).outputLatency || 0);
    return { start: performance.now() / 1000 + lead + out, stop: () => playing.forEach((p) => p.stop()) };
  }
  const { file, midis, reach } = bank();
  const end = Math.max(...items.map((it) => it.at + (it.click ? 0.08 : (it.dur ?? 0.3)))) + 0.1;
  const RATE = 24000;
  const mix = new Float32Array(Math.ceil((end + lead) * RATE));
  const add = (data: Float32Array, at: number) => {
    const from = Math.round((at + lead) * RATE);
    for (let i = 0; i < data.length && from + i < mix.length; i++) mix[from + i] += data[i];
  };
  for (const it of items) {
    if (it.click) {
      add(renderTones([{ hz: it.click === 'fuerte' ? 1500 : 1000, at: 0, dur: 0.06, gain: 0.35 }]), it.at);
      continue;
    }
    const m = it.midi!;
    const near = midis.filter((x) => buffers.has(file + x)).sort((a, b) => Math.abs(a - m) - Math.abs(b - m))[0];
    add(near !== undefined && Math.abs(near - m) <= reach ? renderSample(buffers.get(file + near)!, Math.pow(2, (m - near) / 12), it.dur ?? 0.3, 0.8) : renderTones([{ hz: frequency(m), at: 0, dur: it.dur ?? 0.3, gain: 0.45 }]), it.at);
  }
  const once = playOnce(mix);
  const begun = await once.started;
  return { start: begun + lead, stop: once.stop };
}
