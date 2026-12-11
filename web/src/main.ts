import './style.css';
import { api, captureCodeFromUrl, familyCode, setFamilyCode } from './api';
import { h } from './ui/dom';
import { button, cat, screen, show } from './ui/common';
import { store } from './store';
import { unlockAudio } from './audio/player';
import { perfiles } from './screens/perfiles';
import { inicio } from './screens/inicio';

captureCodeFromUrl();

// El audio solo puede arrancar dentro de un toque: se aprovecha el primero, sea donde sea.
window.addEventListener('pointerdown', () => void unlockAudio(), { once: true, capture: true });
// Sin zoom por pellizco ni menú contextual: los dedos son para jugar.
document.addEventListener('gesturestart', (e) => e.preventDefault());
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
    input, button('Entrar', () => void go()))));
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
  const last = store.lastProfileId();
  const cached = store.cachedProfiles().find((p) => p.id === last);
  if (cached) {
    await store.select(cached);
    return inicio();
  }
  return perfiles();
}

void boot();
// Si el enlace de la familia se abre con la app ya cargada, solo cambia el «#»: se recoge igual.
window.addEventListener('hashchange', () => {
  if (/[#&]k=/.test(location.hash)) {
    captureCodeFromUrl();
    void boot();
  }
});

if ('serviceWorker' in navigator && location.hostname !== 'localhost') {
  window.addEventListener('load', () => void navigator.serviceWorker.register('/sw.js').catch(() => undefined));
}
