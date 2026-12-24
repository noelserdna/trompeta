// Escuchar el instrumento: devuelve notas guardadas (escritas como para trompeta), ya mantenidas un rato.
import { Mic } from './mic';
import { ClapDetector } from './claps';
import { NoteTracker, Reattack } from './pitch';
import { LevelMeter } from './nivel';
import { midiFromFrequency } from '../music/notes';
import { isEuph, transposition } from '../music/instrumento';

export interface Heard {
  written: number; // MIDI escrito
  cents: number;
}

const mic = new Mic();
let tracker: NoteTracker | null = null;

export const a4 = () => Number(localStorage.getItem('trompeta.la') ?? 440) || 440;
export const setA4 = (hz: number) => localStorage.setItem('trompeta.la', String(hz));

export const micSupported = () => !!navigator.mediaDevices?.getUserMedia;
export const listening = () => mic.active;

/** Lo que se enseña de la escucha: el estado del micro, el nivel y las notas oídas. */
export type MicState = 'pidiendo' | 'silencio' | 'sonido' | 'denegado' | 'cortado' | 'parado';
export type MicEvent = { state: MicState } | { level: number; loud: boolean } | { note: number };
const watchers = new Set<(e: MicEvent) => void>();
let micState: MicState = 'parado';
const emit = (e: MicEvent) => {
  if ('state' in e) micState = e.state;
  watchers.forEach((w) => w(e));
};
/** Se apunta a lo que pasa con el micro; devuelve cómo borrarse. Recibe el estado actual al momento. */
export function onMic(cb: (e: MicEvent) => void): () => void {
  watchers.add(cb);
  cb({ state: micState });
  return () => watchers.delete(cb);
}

/** Lectura continua de la altura, para el afinador: MIDI escrito con decimales. */
export interface PitchFrame {
  written: number;
  clarity: number;
  level: number;
  t: number;
}

type ListenArgs = [onNote: (h: Heard) => void, onLevel?: (level: number, sounding: boolean) => void, opts?: ListenOpts];
interface ListenOpts {
  repeat?: boolean;
  onPitch?: (f: PitchFrame | null) => void;
}
let lastArgs: ListenArgs | null = null;

/**
 * Abre el micrófono y avisa de cada nota mantenida. La misma nota no se repite hasta que haya
 * un silencio u otra nota en medio (o, con `repeat`, un golpe de lengua). Lanza un error si no hay permiso.
 */
export async function startListening(...args: ListenArgs): Promise<void> {
  const [onNote, onLevel, opts = {}] = args;
  stopListening();
  lastArgs = args;
  tracker = new NoteTracker(opts.repeat ? 200 : 280, a4());
  const tongue = opts.repeat ? new Reattack() : null;
  const meter = new LevelMeter();
  const shift = transposition();
  const ref = a4();
  let last = -1;
  let shown: MicState = 'silencio';
  emit({ state: 'pidiendo' });
  mic.onEnd = () => emit({ state: 'cortado' });
  try {
    await mic.start((r, level, _clipped, t) => {
      onLevel?.(level, !!r);
      const m = meter.push(level, t);
      emit({ level: m.unit, loud: m.loud || !!r });
      const now: MicState = m.loud || r ? 'sonido' : 'silencio';
      if (now !== shown) emit({ state: (shown = now) });
      opts.onPitch?.(r && r.clarity >= 0.85 ? { written: midiFromFrequency(r.freq, ref) + shift, clarity: r.clarity, level, t } : null);
      // Nota picada otra vez (con `repeat`): se vuelve a escuchar desde cero para poder avisar de nuevo.
      if (tongue?.push(level, t)) {
        tracker!.reset();
        last = -1;
      }
      const stable = tracker!.push(r, t);
      if (!r) last = -1;
      if (stable && stable.midi !== last) {
        last = stable.midi;
        emit({ note: stable.midi + shift });
        onNote({ written: stable.midi + shift, cents: stable.cents });
      }
    }, isEuph() ? 'grave' : 'normal');
  } catch (err) {
    emit({ state: 'denegado' });
    throw err;
  }
  emit({ state: 'silencio' });
}

/** Vuelve a abrir el micro con lo mismo que la última vez (tras un corte). */
export async function restartListening(): Promise<boolean> {
  if (!lastArgs) return false;
  try {
    await startListening(...lastArgs);
    return true;
  } catch {
    return false;
  }
}

export function stopListening(): void {
  mic.onBuffer = null;
  mic.onEnd = null;
  if (mic.active) mic.stop();
  tracker = null;
  if (micState !== 'parado' && micState !== 'denegado' && micState !== 'cortado') emit({ state: 'parado' });
}

/**
 * Abre el micrófono para oír palmadas de verdad. `onClap` recibe el instante de cada una con el
 * reloj de la pantalla (segundos de performance.now), ya descontado el retraso de la entrada.
 */
export async function startClaps(onClap: (t: number) => void): Promise<void> {
  stopListening();
  const det = new ClapDetector();
  mic.onBuffer = (buf, sr, now) => det.push(buf, sr, now).forEach((t) => onClap(t - inputLatency()));
  try {
    await mic.start(() => undefined);
  } catch (err) {
    mic.onBuffer = null;
    throw err;
  }
}
const inputLatency = () => Number((mic.info?.settings as MediaTrackSettings & { latency?: number })?.latency) || 0.02;

export const stopClaps = (): void => stopListening();
