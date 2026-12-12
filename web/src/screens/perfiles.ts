// ¿Quién toca hoy? Solo apodo y color: nada que comparar entre hermanos.
import { h, tap } from '../ui/dom';
import { aviso, button, cat, catSrc, follow, screen, show } from '../ui/common';
import { renderNotes } from '../ui/staff';
import { setInstrument, type Clef, type Instrument } from '../music/instrumento';
import { parseNote } from '../music/notes';
import { store, type Profile } from '../store';
import { say } from '../speech';
import { inicio } from './inicio';

export const AVATAR_COLORS: Record<string, string> = { luna: '#ffd166', turquesa: '#2ec4b6', rosa: '#f29bab', lila: '#b9a3ff', naranja: '#ff9f5a', verde: '#8fd694' };

export function avatar(p: { avatar: string }, cls = ''): HTMLElement {
  const el = h('div', { class: `avatar ${cls}` }, h('img', { src: '/gato/cara.webp', alt: '', draggable: 'false' }));
  el.style.background = AVATAR_COLORS[p.avatar] ?? AVATAR_COLORS.luna;
  return el;
}

export async function perfiles(): Promise<void> {
  const list = h('div', { class: 'lista' });
  const root = screen(h('div', { class: 'perfiles' }, h('h1', {}, '¿Quién toca hoy?'), list));
  show(root);
  const enter = async (p: Profile) => {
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
    list.replaceChildren(
      ...profiles.map((p) => {
        const b = h('button', { class: 'perfil' }, avatar(p), p.nick);
        tap(b, () => !b.classList.contains('ocupado') && follow(b, enter(p)));
        return b;
      }),
      ...(store.online ? [plus()] : []),
    );
  };
  const plus = () => {
    const b = h('button', { class: 'perfil' }, h('div', { class: 'avatar nuevo' }, '+'), 'Nuevo');
    tap(b, () => nuevo());
    return b;
  };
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
        const b = h('button', { class: 'tarjeta eleccion', 'data-inst': id }, h('img', { src: catSrc('toca', '', '', id), alt: '', draggable: 'false' }), label);
        tap(b, () => (id === 'bombardino' ? pickClef(nick) : follow(b, create(nick, id, 'sol'))));
        return b;
      };
      ask('¿Qué tocas?', '', [card('trompeta', 'Trompeta'), card('bombardino', 'Bombardino')], () => nuevo(nick, color));
    };
    const pickClef = (nick: string) => {
      const card = (id: Clef, label: string, small: string) => {
        setInstrument('bombardino', id); // solo para dibujar la clave de la tarjeta
        const b = h('button', { class: 'tarjeta eleccion', 'data-clave': id }, renderNotes({ notes: [parseNote('Sol4')] }).el, label, h('small', {}, small));
        setInstrument();
        tap(b, () => follow(b, create(nick, 'bombardino', id)));
        return b;
      };
      ask('¿Cómo son tus partituras?', 'Mira el dibujo con el que empieza cada línea. Un mayor puede cambiarlo después.',
        [card('fa', 'Clave de fa', 'La más habitual'), card('sol', 'Clave de sol', 'Se lee como la trompeta')], () => pickInstrument(nick));
    };
    /** Pregunta con tarjetas grandes: tocar una es contestar. */
    const ask = (question: string, small: string, cards: HTMLElement[], goBack: () => void) => {
      say(question);
      show(screen(h('div', { class: 'perfiles' }, h('h1', {}, question), small ? h('p', { class: 'aviso-nube' }, small) : null,
        h('div', { class: 'elecciones' }, ...cards), button('Volver', goBack, 'fantasma peque'))));
    };
    const create = async (nick: string, instrument: Instrument, clef: Clef) => {
      if (busy) return; // un doble toque creaba la cuenta dos veces
      busy = true;
      try {
        await enter(await store.createProfile(nick, color, instrument, clef));
      } catch {
        busy = false;
        aviso('No hay conexión. Prueba otra vez.');
      }
    };
    input.addEventListener('keydown', (e) => e.key === 'Enter' && onward());
    show(screen(h('div', { class: 'perfiles' }, cat('saluda', 150), title, preview, input, colors,
      h('div', { class: 'opciones' }, button('Volver', () => void perfiles(), 'fantasma peque'), button('¡Vamos!', onward)))));
    setTimeout(() => input.focus(), 250);
  }
}
