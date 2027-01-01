// Teclado numérico en pantalla para el código del tutor. No usa el teclado del sistema: en el iPad
// los campos de contraseña a veces no lo sacan, y aquí los botones grandes funcionan siempre.
// También se puede escribir con un teclado físico.
import { h, tap } from './dom';
import { button } from './common';

export interface NumPadOptions {
  title: string;
  sub?: string;
  min?: number;
  max?: number;
  ok?: string;
  /** Comprueba lo escrito: devuelve un mensaje si no vale (se borra y tiembla) o null si vale. */
  check?: (value: string) => Promise<string | null>;
  extra?: Node | null;
}

/** Pide un número de `min` a `max` cifras. Devuelve null si se cierra con «Volver». */
export function pedirNumero(o: NumPadOptions): Promise<string | null> {
  const min = o.min ?? 4;
  const max = o.max ?? 6;
  return new Promise((resolve) => {
    let typed = '';
    let busy = false;
    const dots = h('div', { class: 'clave-puntos', 'aria-label': 'Cifras puestas' }, ...Array.from({ length: max }, () => h('span', {})));
    const msg = h('p', { class: 'clave-msg', 'aria-live': 'polite' }, o.sub ?? '');
    const okBtn = button(o.ok ?? 'Aceptar', () => void submit(), 'peque');
    const paint = () => {
      [...dots.children].forEach((d, i) => d.classList.toggle('lleno', i < typed.length));
      okBtn.toggleAttribute('disabled', typed.length < min);
      okBtn.style.opacity = typed.length < min ? '0.45' : '1';
    };
    const close = (v: string | null) => {
      removeEventListener('keydown', onKey, true);
      veil.remove();
      resolve(v);
    };
    const press = (d: string) => {
      if (busy || typed.length >= max) return;
      typed += d;
      paint();
    };
    const back = () => {
      if (busy) return;
      typed = typed.slice(0, -1);
      paint();
    };
    const submit = async () => {
      if (busy || typed.length < min) return;
      busy = true;
      const err = o.check ? await o.check(typed) : null;
      if (!err) return close(typed);
      card.classList.remove('temblor');
      void card.offsetWidth;
      card.classList.add('temblor');
      msg.textContent = err;
      setTimeout(() => {
        typed = '';
        busy = false;
        paint();
      }, 450);
    };
    const key = (label: string, fn: () => void, aria = label) => {
      const b = h('button', { class: 'clave-tecla tecla-num', 'aria-label': aria }, label);
      tap(b, fn);
      return b;
    };
    const grid = h('div', { class: 'clave-teclas' },
      ...'123456789'.split('').map((d) => key(d, () => press(d))),
      key('⌫', back, 'Borrar'), key('0', () => press('0')), key('✓', () => void submit(), 'Aceptar'));
    const card = h('div', { class: 'clave teclado-num', role: 'dialog', 'aria-modal': 'true' },
      h('h2', {}, o.title), dots, msg, grid, o.extra ?? null,
      h('div', { class: 'opciones' }, button('Volver', () => close(null), 'fantasma peque'), okBtn));
    const veil = h('div', { class: 'velo-clave' }, card);
    const onKey = (e: KeyboardEvent) => {
      if (!veil.isConnected) return removeEventListener('keydown', onKey, true);
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === 'Backspace') back();
      else if (e.key === 'Enter') void submit();
      else if (e.key === 'Escape') close(null);
      else return;
      e.preventDefault();
    };
    addEventListener('keydown', onKey, true);
    document.body.append(veil);
    paint();
  });
}
