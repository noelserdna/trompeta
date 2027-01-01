// Mis ajustes: lo que cada alumno decide por sí mismo, sin código del tutor. Su clave secreta, la voz
// del gato, la música y dejar el iPad a punto. Lo demás (deberes, instrumento, borrar la cuenta) está
// en la Zona del tutor, a la que se llega desde aquí con el código.
import { h } from '../ui/dom';
import { pet, button, screen, show, topBar } from '../ui/common';
import { musicOn, setMusic } from '../audio/musica';
import { setVoice, voiceOn } from '../speech';
import { store } from '../store';
import { crearClave, quitarClave } from '../pin';
import { dragScroll, familia } from './familia';
import { inicio } from './inicio';
import { ajustar } from './ajustar';
import { sonido } from './sonido';

export function misAjustes(): void {
  const p = store.profile!;
  const body = h('div', { class: 'mayores mis-ajustes', style: 'flex:1;min-height:0;padding:4px' });
  dragScroll(body);
  show(screen(topBar('Mis ajustes', () => void inicio()), body));

  const lock = h('section', { class: 'tarjeta' });
  const paintLock = () => {
    const cur = store.profile!;
    lock.replaceChildren(
      h('h2', {}, '🔒 Mi clave secreta'),
      h('p', {}, cur.pin
        ? 'Tienes clave: cuatro dibujos que solo sabes tú. Se pide al entrar y al volver a la app después de un rato.'
        : 'No tienes clave: cualquiera puede entrar en tu cuenta. Con cuatro dibujos secretos, solo entras tú.'),
      h('div', { class: 'chips', style: 'align-items:center' },
        button(cur.pin ? 'Cambiar mi clave' : 'Poner una clave', async () => {
          await crearClave(cur);
          paintLock();
        }, 'peque'),
        cur.pin ? button('Quitar mi clave', async () => {
          await quitarClave(cur);
          paintLock();
        }, 'fantasma peque') : null,
      ),
    );
  };
  paintLock();

  const sound = h('section', { class: 'tarjeta' },
    h('h2', {}, '🔊 Sonido'),
    h('div', { class: 'chips', style: 'align-items:center' },
      button(voiceOn() ? `Voz del ${pet()}: sí` : `Voz del ${pet()}: no`, () => {
        setVoice(!voiceOn());
        misAjustes();
      }, 'claro peque'),
      button(musicOn() ? `Música en «Mi ${pet()}»: sí` : `Música en «Mi ${pet()}»: no`, () => {
        setMusic(!musicOn());
        misAjustes();
      }, 'claro peque'),
      button('🔈 Prueba de sonido', () => sonido(() => misAjustes()), 'claro peque'),
      button('🛠️ Ajustar el iPad', () => ajustar(() => misAjustes()), 'peque'),
    ),
  );

  const tutor = h('section', { class: 'tarjeta' },
    h('h2', {}, '👪 Zona del tutor'),
    h('p', {}, 'Los deberes, el informe para el profesor y el resto de ajustes. Entra tu padre, tu madre o tu profe con su código.'),
    h('div', { class: 'chips' }, button('Abrir la Zona del tutor', () => void familia(() => misAjustes()), 'claro peque')),
  );

  body.replaceChildren(h('p', { class: 'saludo-ajustes' }, `Hola, ${p.nick}. Esto lo cambias tú.`), lock, sound, tutor);
}
