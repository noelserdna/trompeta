// ¿Quién toca hoy? Solo apodo y color: nada que comparar entre hermanos.
import { autofocus, h, tap } from '../ui/dom';
import { aviso, button, cat, catSrc, follow, screen, show } from '../ui/common';
import type { Instrument } from '../music/instrumento';
import { isTutorAccount, store, type Fur, type Profile } from '../store';
import { isTutor } from '../api';
import { family, loadFamily } from '../familia-info';
import { familia } from './familia';
import { askCode } from './entrada';
import { say } from '../speech';
import { inicio } from './inicio';
import { crearClave, isOpen, pedirClave, touch } from '../pin';

export const AVATAR_COLORS: Record<string, string> = { luna: '#ffd166', turquesa: '#2ec4b6', rosa: '#f29bab', lila: '#b9a3ff', naranja: '#ff9f5a', verde: '#8fd694' };

export function avatar(p: { avatar: string; fur?: Fur }, cls = ''): HTMLElement {
  const el = h('div', { class: `avatar ${cls}` }, h('img', { src: catSrc('cara', '', '', 'trompeta', p.fur ?? 'negro'), alt: '', draggable: 'false' }));
  el.style.background = AVATAR_COLORS[p.avatar] ?? AVATAR_COLORS.luna;
  return el;
}

export async function perfiles(): Promise<void> {
  const list = h('div', { class: 'lista' });
  const root = screen(h('div', { class: 'perfiles' }, h('h1', {}, '¿Quién toca hoy?'), list));
  show(root);
  const enter = async (p: Profile) => {
    if (isTutorAccount(p)) {
      await store.select(p);
      return familia(() => {
        store.leave();
        void perfiles();
      });
    }
    if (!isOpen(p) && !(await pedirClave(p))) return;
    touch(p.id);
    await store.select(p);
    void inicio();
  };
  const note = h('p', { class: 'aviso-nube' }, 'Buscando las cuentas…');
  root.firstElementChild!.append(note);
  const paint = (profiles: Profile[]) => {
    note.replaceChildren();
    if (!store.online) {
      note.append('Sin conexión: estas son las últimas cuentas que se vieron. ', button('Reintentar', () => void perfiles(), 'claro peque'));
    }
    const kids = profiles.filter((p) => !isTutorAccount(p));
    const tutors = profiles.filter(isTutorAccount);
    tutorRow.replaceChildren(...tutors.map((p) => {
      const b = h('button', { class: 'perfil-tutor' }, '👪 ', p.nick);
      tap(b, () => !b.classList.contains('ocupado') && follow(b, enter(p)));
      return b;
    }), button('Otra familia', () => askCode('Escribe el código (o pega el enlace) de la otra familia. Lo de esta se queda guardado en la nube.', () => location.reload(), () => void perfiles()), 'fantasma peque'));
    list.replaceChildren(
      ...kids.map((p) => {
        const b = h('button', { class: 'perfil' }, avatar(p), h('span', {}, p.nick, p.pin ? h('span', { class: 'candado', 'aria-label': 'con clave' }, ' 🔒') : null));
        tap(b, () => !b.classList.contains('ocupado') && follow(b, enter(p)));
        return b;
      }),
      ...(store.online ? [plus()] : []),
    );
  };
  const plus = () => {
    const b = h('button', { class: 'perfil' }, h('div', { class: 'avatar nuevo' }, '+'), 'Nuevo');
    tap(b, () => (family()?.altaLibre === false && !isTutor() ? aviso('Pide a tu tutor que te cree la cuenta') : nuevo()));
    return b;
  };
  const tutorRow = h('div', { class: 'fila-tutor' });
  root.firstElementChild!.append(tutorRow);
  void loadFamily();
  const found = await store.profiles().catch(() => store.cachedProfiles());
  if (!root.isConnected) return;
  paint(found);
  if (!found.length && store.online) say('Hola. ¿Cómo te llamas?');

  function nuevo(name = '', chosen = 'luna') {
    let color = chosen;
    let busy = false;
    const title = h('h1', {}, '¿Cómo te llamas?');
    const input = h('input', { class: 'campo', placeholder: 'Tu nombre', maxlength: 20, autocomplete: 'off', autocapitalize: 'words', value: name });
    const colors = h('div', { class: 'colores' });
    const preview = avatar({ avatar: color });
    for (const [id, hex] of Object.entries(AVATAR_COLORS)) {
      const b = h('button', { class: id === color ? 'sel' : '', 'aria-label': id });
      b.style.background = hex;
      tap(b, () => {
        color = id;
        colors.querySelectorAll('button').forEach((x) => x.classList.remove('sel'));
        b.classList.add('sel');
        preview.style.background = hex;
      });
      colors.append(b);
    }
    /** Nombre puesto: ahora, qué toca. */
    const onward = () => {
      const nick = input.value.trim();
      if (!nick) {
        input.focus();
        return aviso('Escribe tu nombre');
      }
      input.blur();
      pickInstrument(nick);
    };
    const pickInstrument = (nick: string) => {
      const card = (id: Instrument, label: string) => {
        const b = h('button', { class: 'tarjeta eleccion', 'data-inst': id }, h('img', { src: catSrc('toca', '', '', id, 'negro'), alt: '', draggable: 'false' }), label);
        tap(b, () => pickCat(nick, id));
        return b;
      };
      ask('¿Qué tocas?', '', [card('trompeta', 'Trompeta'), card('bombardino', 'Bombardino')], () => nuevo(nick, color));
    };
    const pickCat = (nick: string, instrument: Instrument) => {
      const card = (id: Fur, label: string) => {
        const b = h('button', { class: 'tarjeta eleccion', 'data-gato': id }, h('img', { src: catSrc('saluda', '', '', instrument, id), alt: '', draggable: 'false' }), label);
        // El bombardino se lee en clave de fa; si su profesor usa la de sol, se cambia en la Zona del tutor.
        tap(b, () => follow(b, create(nick, instrument, id)));
        return b;
      };
      ask('¿Quién toca contigo?', 'Luego lo puedes cambiar en su casa.', [card('negro', 'Gato negro'), card('naranja', 'Gato naranja'), card('yorkshire', 'Perro yorkshire')], () => pickInstrument(nick));
    };
    /** Última pregunta, opcional: una clave para que nadie más entre en su cuenta. */
    const offerPin = (p: Profile) => {
      say('¿Quieres una clave secreta, para que nadie más entre en tu cuenta?');
      show(screen(h('div', { class: 'perfiles' }, cat('saluda', 150), h('h1', {}, '¿Quieres una clave secreta?'),
        h('p', { class: 'aviso-nube' }, 'Cuatro dibujos que solo sabes tú, para que nadie más entre en tu cuenta. También se puede poner luego en «Mis ajustes» (⚙️).'),
        h('div', { class: 'opciones' }, button('Ahora no', () => enter(p), 'fantasma'), button('🔒 Sí, poner clave', async () => {
          await crearClave(p);
          await enter(p);
        })))));
    };
    /** Pregunta con tarjetas grandes: tocar una es contestar. */
    const ask = (question: string, small: string, cards: HTMLElement[], goBack: () => void) => {
      say(question);
      show(screen(h('div', { class: 'perfiles' }, h('h1', {}, question), small ? h('p', { class: 'aviso-nube' }, small) : null,
        h('div', { class: 'elecciones' }, ...cards), button('Volver', goBack, 'fantasma peque'))));
    };
    const create = async (nick: string, instrument: Instrument, fur: Fur) => {
      if (busy) return; // un doble toque creaba la cuenta dos veces
      busy = true;
      try {
        const p = await store.createProfile(nick, color, instrument, instrument === 'bombardino' ? 'fa' : 'sol', fur);
        offerPin(p);
      } catch (e) {
        busy = false;
        aviso((e as { status?: number }).status === 403 ? 'Pide a tu tutor que te cree la cuenta' : 'No hay conexión. Prueba otra vez.');
      }
    };
    input.addEventListener('keydown', (e) => e.key === 'Enter' && onward());
    show(screen(h('div', { class: 'perfiles' }, cat('saluda', 150), title, preview, input, colors,
      h('div', { class: 'opciones' }, button('Volver', () => void perfiles(), 'fantasma peque'), button('¡Vamos!', onward)))));
    autofocus(input);
  }
}
