import './style.css';
import { guard, isOpen, pedirClave, touch } from './pin';
import { api, captureCodeFromUrl, familyCode, setFamilyCode } from './api';
import { h } from './ui/dom';
import { button, cat, screen, show } from './ui/common';
import { store } from './store';
import { audio, soundChosen, soundMode, takeTrail, unlockAudio } from './audio/player';
import { perfiles } from './screens/perfiles';
import { inicio } from './screens/inicio';
import { sonido } from './screens/sonido';

captureCodeFromUrl();

// El audio solo puede arrancar dentro de un toque: se aprovecha el primero, sea donde sea.
for (const type of ['pointerdown', 'touchend', 'click']) window.addEventListener(type, () => void unlockAudio(), { once: true, capture: true });
// Sin zoom por pellizco ni menú contextual: los dedos son para jugar.
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('gesturechange', (e) => e.preventDefault());
document.addEventListener('touchmove', (e) => e.touches.length > 1 && e.cancelable && e.preventDefault(), { passive: false });
document.addEventListener('dblclick', (e) => e.preventDefault());
// Si aun así la página queda ampliada, se devuelve a su tamaño al levantar los dedos.
const viewportMeta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
const viewportContent = viewportMeta?.content ?? '';
window.visualViewport?.addEventListener('resize', () => {
  if (!viewportMeta || (window.visualViewport?.scale ?? 1) < 1.02) return;
  viewportMeta.content = 'width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=1';
  requestAnimationFrame(() => (viewportMeta.content = viewportContent));
});
document.addEventListener('contextmenu', (e) => e.preventDefault());

function askCode(message = ''): void {
  const input = h('input', { class: 'campo', placeholder: 'Código de familia', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
  const go = async () => {
    setFamilyCode(input.value);
    await boot();
  };
  input.addEventListener('keydown', (e) => e.key === 'Enter' && void go());
  show(screen(h('div', { class: 'perfiles' }, cat('saluda', 170), h('h1', {}, 'Trompeta'),
    h('p', { style: 'font-size:22px;font-weight:700;max-width:560px;text-align:center' }, message || 'Pide a un mayor que abra el enlace de la familia, o escribe aquí el código.'),
    input, button('Entrar', go))));
}

async function boot(): Promise<void> {
  if (!familyCode()) return askCode();
  try {
    await api('/ping');
  } catch (err) {
    if ((err as { status?: number }).status === 401) return askCode('Ese código no es el de la familia. Prueba otra vez.');
    if ((err as { status?: number }).status === 429) return askCode('Demasiados intentos. Espera un minuto.');
    // Sin conexión: se sigue con lo guardado en el dispositivo.
  }
  // En Safari (iPad, iPhone y Mac) la primera vez se elige la vía por la que de verdad se oyen las
  // notas: Web Audio puede figurar en marcha y no oírse. Chrome no lo necesita.
  if (!soundChosen() && ('ongesturestart' in window || 'audioSession' in navigator)) return sonido(() => void enter());
  return enter();
}

async function enter(): Promise<void> {
  const last = store.lastProfileId();
  // Se entra directo en la última cuenta solo si sigue existiendo en la nube.
  const known = last ? (await store.profiles().catch(() => [])).find((p) => p.id === last) : undefined;
  if (known && (isOpen(known) || (await pedirClave(known, 'No soy yo')))) {
    touch(known.id);
    await store.select(known);
    return inicio();
  }
  return perfiles();
}

guard(() => {
  store.leave();
  void perfiles();
});

void boot();

// Una vez por versión: tras el primer toque, manda al servidor de la familia qué dispositivo es y
// si el sonido ha arrancado, para poder diagnosticar el iPad sin tenerlo delante.
// Registro del sonido: hasta cuatro envíos por arranque, cada 25 s si hay algo que contar.
let trailSends = 0;
setInterval(() => {
  if (trailSends >= 4 || !familyCode()) return;
  const log = takeTrail();
  if (log.length < 4) return;
  trailSends++;
  void api('/diag', { method: 'POST', body: JSON.stringify({ kind: 'traza', v: 6, mode: soundMode(), log }) }).catch(() => undefined);
}, 25000);

const DIAG = 'trompeta.diag.v5';
if (!localStorage.getItem(DIAG)) {
  const report = () => {
    window.removeEventListener('touchend', report, true);
    window.removeEventListener('click', report, true);
    setTimeout(() => {
      if (!familyCode() || localStorage.getItem(DIAG)) return;
      const nav = navigator as Navigator & { standalone?: boolean };
      const data = {
        kind: 'arranque',
        audioSession: 'audioSession' in navigator,
        ctx: audio().state,
        sessionType: (navigator as unknown as { audioSession?: { type: string } }).audioSession?.type ?? null,
        sampleRate: audio().sampleRate,
        voices: 'speechSynthesis' in window ? speechSynthesis.getVoices().filter((v) => v.lang.startsWith('es')).length : -1,
        standalone: !!nav.standalone,
        screen: [innerWidth, innerHeight, devicePixelRatio],
        touch: navigator.maxTouchPoints,
        pending: store.pending(),
      };
      void api('/diag', { method: 'POST', body: JSON.stringify(data) }).then(() => localStorage.setItem(DIAG, '1'), () => undefined);
    }, 4000);
  };
  window.addEventListener('touchend', report, true);
  window.addEventListener('click', report, true);
}
// Si el enlace de la familia se abre con la app ya cargada, solo cambia el «#»: se recoge igual.
window.addEventListener('hashchange', () => {
  if (/[#&]k=/.test(location.hash)) {
    captureCodeFromUrl();
    void boot();
  }
});

if ('serviceWorker' in navigator && location.hostname !== 'localhost') {
  window.addEventListener('load', () => void navigator.serviceWorker.register('/sw.js').catch(() => undefined));
  // Al volver a la app se busca versión nueva; cuando llega, se recarga sin cortar una pregunta.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void navigator.serviceWorker.getRegistration().then((r) => r?.update()).catch(() => undefined);
  });
  let hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) { hadController = true; return; }
    const reloadWhenFree = () => (document.querySelector('.progreso') ? setTimeout(reloadWhenFree, 2000) : location.reload());
    reloadWhenFree();
  });
}
