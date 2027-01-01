// Música de fondo para «Mi gato», el juego y las visitas. Nunca en las lecciones ni con el
// micrófono abierto. El volumen va bajado en el propio fichero, porque en el iPad un <audio> no
// deja cambiarlo: así suena igual de suave en todas partes y la voz del gato se sigue oyendo.
export type Track = 'gato' | 'nana';

const KEY = 'trompeta.musica';
let el: HTMLAudioElement | null = null;
let want: Track | null = null;
let micOpen = false;

export const musicOn = (): boolean => localStorage.getItem(KEY) !== 'no';
export function setMusic(on: boolean): void {
  localStorage.setItem(KEY, on ? 'si' : 'no');
  apply();
}

/** Pide una pista (o silencio con null). Se recuerda aunque ahora no pueda sonar. */
export function music(track: Track | null): void {
  want = track;
  apply();
}

export function musicMic(open: boolean): void {
  micOpen = open;
  apply();
}

function apply(): void {
  const track = musicOn() && !micOpen && !document.hidden ? want : null;
  if (!track) {
    el?.pause();
    return;
  }
  const src = `/audio/musica/${track}.m4a`;
  if (!el) {
    el = new Audio();
    el.loop = true;
    el.preload = 'auto';
  }
  if (!el.src.endsWith(src)) el.src = src;
  void el.play().catch(() => undefined); // sin gesto todavía: sonará al próximo toque
}

document.addEventListener('visibilitychange', apply);
// El navegador solo deja empezar a sonar tras un toque: si se quedó esperando, lo intenta entonces.
document.addEventListener('pointerdown', () => {
  if (el?.paused && want) apply();
});

// Para las pruebas automáticas: qué está sonando.
if (localStorage.getItem('trompeta.debug')) (window as unknown as { __musica: () => unknown }).__musica = () => ({ want, src: el?.src ?? null, paused: el?.paused ?? true });
