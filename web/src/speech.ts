// La voz del gato: lee las instrucciones para que Laura no dependa de leer texto.
import { soundMode, trace } from './audio/player';
let voice: SpeechSynthesisVoice | null = null;
let enabled = localStorage.getItem('trompeta.voz') !== 'no';

function pickVoice(): void {
  if (!('speechSynthesis' in window)) return;
  const voices = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('es'));
  const prefer = ['Mónica', 'Monica', 'Marisol', 'Paulina', 'Google español'];
  voice =
    voices.find((v) => v.lang === 'es-ES' && prefer.some((p) => v.name.includes(p))) ??
    voices.find((v) => v.lang === 'es-ES') ??
    voices.find((v) => prefer.some((p) => v.name.includes(p))) ??
    voices[0] ??
    null;
}
if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  pickVoice();
  speechSynthesis.addEventListener?.('voiceschanged', pickVoice);
}

const spoken = (text: string) =>
  text
    .replace(/♯/g, ' sostenido')
    .replace(/♭/g, ' bemol')
    .replace(/[«»]/g, '')
    .replace(/\s+/g, ' ');

// Safari no deja hablar hasta que una frase arranca al levantar el dedo. Hasta entonces se guarda la
// última frase pedida y se dice en cuanto llega ese gesto.
let unlocked = false;
let pending = '';
if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  const unlock = () => {
    if (unlocked) return;
    unlocked = true;
    const text = pending;
    pending = '';
    // Con notas por fichero, el desbloqueo de los <audio> ocurre en este mismo toque y cortaría la frase.
    if (text) setTimeout(() => say(text), soundMode() === 'fichero' ? 350 : 0);
    else {
      try {
        const u = new SpeechSynthesisUtterance(' ');
        u.volume = 0;
        speechSynthesis.speak(u);
      } catch {
        /* sin voz */
      }
    }
  };
  for (const type of ['touchend', 'click', 'keydown']) window.addEventListener(type, unlock, { capture: true, passive: true });
}

export function say(text: string, force = false): void {
  if ((!enabled && !force) || !('speechSynthesis' in window)) return;
  if (!unlocked) pending = text;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(spoken(text));
    u.lang = voice?.lang ?? 'es-ES';
    if (voice) u.voice = voice;
    u.onstart = () => trace('voz empieza');
    u.onend = () => trace('voz acaba');
    u.onerror = (e) => trace(`voz error ${e.error}`);
    trace(`decir «${text.slice(0, 24)}» voz=${voice?.name ?? '-'}/${voice?.lang ?? '-'}`);
    u.rate = 0.92;
    u.pitch = 1.15;
    speechSynthesis.speak(u);
  } catch {
    /* sin voz: el texto sigue en pantalla */
  }
}

/**
 * Espera a que el gato termine de hablar. En el iPad la voz baja o corta el resto del sonido, así
 * que una nota que suene a la vez que la frase no se oye: las notas van siempre después.
 */
export async function afterSpeech(maxMs = 8000): Promise<void> {
  if (!enabled || !('speechSynthesis' in window)) return;
  const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
  await pause(200); // la voz tarda un instante en figurar como «hablando»
  const t0 = performance.now();
  while ((speechSynthesis.speaking || speechSynthesis.pending) && performance.now() - t0 < maxMs) await pause(100);
  await pause(250);
}

export function hush(): void {
  if ('speechSynthesis' in window) speechSynthesis.cancel();
}

export const voiceOn = () => enabled;
export function setVoice(on: boolean): void {
  enabled = on;
  localStorage.setItem('trompeta.voz', on ? 'si' : 'no');
  if (!on) hush();
}
