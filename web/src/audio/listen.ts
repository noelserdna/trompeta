// Escuchar el instrumento: devuelve notas guardadas (escritas como para trompeta), ya mantenidas un rato.
import { Mic } from './mic';
import { NoteTracker } from './pitch';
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
export async function startListening(onNote: (h: Heard) => void, onLevel?: (level: number, sounding: boolean) => void): Promise<void> {
  stopListening();
  tracker = new NoteTracker(280, a4());
  let last = -1;
  await mic.start((r, level, _clipped, t) => {
    onLevel?.(level, !!r);
    const stable = tracker!.push(r, t);
    if (!r) last = -1;
    if (stable && stable.midi !== last) {
      last = stable.midi;
      onNote({ written: stable.midi + transposition(), cents: stable.cents });
    }
  }, isEuph() ? 'grave' : 'normal');
}

export function stopListening(): void {
  if (mic.active) mic.stop();
  tracker = null;
}
