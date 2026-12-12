// ¿Quién toca hoy? Solo apodo y color: nada que comparar entre hermanos.
import { h, tap } from '../ui/dom';
import { button, cat, follow, screen, show } from '../ui/common';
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
    tap(b, nuevo);
    return b;
  };
  const found = await store.profiles().catch(() => store.cachedProfiles());
  if (!root.isConnected) return;
  paint(found);
  if (!found.length && store.online) say('Hola. ¿Cómo te llamas?');

  function nuevo() {
    let color = 'luna';
    let busy = false;
    const title = h('h1', {}, '¿Cómo te llamas?');
    const input = h('input', { class: 'campo', placeholder: 'Tu nombre', maxlength: 20, autocomplete: 'off', autocapitalize: 'words' });
    const colors = h('div', { class: 'colores' });
    const preview = avatar({ avatar: color });
    for (const [name, hex] of Object.entries(AVATAR_COLORS)) {
      const b = h('button', { class: name === color ? 'sel' : '', 'aria-label': name });
      b.style.background = hex;
      tap(b, () => {
        color = name;
        colors.querySelectorAll('button').forEach((x) => x.classList.remove('sel'));
        b.classList.add('sel');
        preview.style.background = hex;
      });
      colors.append(b);
    }
    const create = async () => {
      const nick = input.value.trim();
      if (!nick) {
        input.focus();
        return;
      }
      if (busy) return; // un doble toque creaba la cuenta dos veces
      busy = true;
      try {
        await enter(await store.createProfile(nick, color));
      } catch {
        busy = false;
        title.textContent = 'No hay conexión. Prueba otra vez.';
      }
    };
    input.addEventListener('keydown', (e) => e.key === 'Enter' && void create());
    show(screen(h('div', { class: 'perfiles' }, cat('saluda', 150), title, preview, input, colors,
      h('div', { class: 'opciones' }, button('Volver', () => void perfiles(), 'fantasma peque'), button('¡Vamos!', create)))));
    setTimeout(() => input.focus(), 250);
  }
}
