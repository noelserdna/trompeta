// La voz del gato: lee las instrucciones para que Laura no dependa de leer texto.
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

export function say(text: string, force = false): void {
  if ((!enabled && !force) || !('speechSynthesis' in window)) return;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(spoken(text));
    u.lang = voice?.lang ?? 'es-ES';
    if (voice) u.voice = voice;
    u.rate = 0.92;
    u.pitch = 1.15;
    speechSynthesis.speak(u);
  } catch {
    /* sin voz: el texto sigue en pantalla */
  }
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
