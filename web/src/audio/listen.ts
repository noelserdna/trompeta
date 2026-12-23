// Escuchar el instrumento: devuelve notas guardadas (escritas como para trompeta), ya mantenidas un rato.
import { Mic } from './mic';
import { ClapDetector } from './claps';
import { NoteTracker, Reattack } from './pitch';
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

/**
 * Abre el micrófono y avisa de cada nota mantenida. La misma nota no se repite hasta que haya
 * un silencio u otra nota en medio. Lanza un error si no hay permiso.
 */
export async function startListening(
  onNote: (h: Heard) => void,
  onLevel?: (level: number, sounding: boolean) => void,
  opts: { repeat?: boolean } = {},
): Promise<void> {
  stopListening();
  tracker = new NoteTracker(opts.repeat ? 200 : 280, a4());
  const tongue = opts.repeat ? new Reattack() : null;
  let last = -1;
  await mic.start((r, level, _clipped, t) => {
    onLevel?.(level, !!r);
    // Nota picada otra vez (con `repeat`): se vuelve a escuchar desde cero para poder avisar de nuevo.
    if (tongue?.push(level, t)) {
      tracker!.reset();
      last = -1;
    }
    const stable = tracker!.push(r, t);
    if (!r) last = -1;
    if (stable && stable.midi !== last) {
      last = stable.midi;
      onNote({ written: stable.midi + transposition(), cents: stable.cents });
    }
  }, isEuph() ? 'grave' : 'normal');
}

export function stopListening(): void {
  mic.onBuffer = null;
  if (mic.active) mic.stop();
  tracker = null;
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
