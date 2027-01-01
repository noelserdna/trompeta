// Clave secreta de cada cuenta: cuatro dibujos (cada uno es una cifra del 1 al 9). Es opcional y sirve
// para que un hermano no entre en la cuenta del otro, no para proteger secretos: se comprueba en el
// propio dispositivo, así que funciona también sin conexión.
import { h, tap } from './ui/dom';
import { aviso, button, catSrc } from './ui/common';
import { api, isTutor } from './api';
import { store, type Profile } from './store';
import { say } from './speech';

export const DIBUJOS = ['🐟', '☀️', '🌙', '⭐', '🍓', '🎈', '🌈', '🎵', '🐾'];
const OPEN = (id: string) => `trompeta.abierto.${id}`;
const SKIP = (id: string) => `trompeta.sinpin.${id}`;
const FAILS = (id: string) => `trompeta.fallos.${id}`;
/** Al volver de otra app o entrar de nuevo: si lleva más de 5 min sin usarse, se pide. */
export const AWAY_MS = 5 * 60_000;
/** Con la app delante pero sin tocarla: a los 15 min (nunca a mitad de una lección). */
export const IDLE_MS = 15 * 60_000;

import { backoff, hashPin } from './music/clave';
export { backoff, hashPin };

export async function verify(p: Profile, pin: string): Promise<boolean> {
  if (!p.pin) return true;
  const { salt, hash } = JSON.parse(p.pin) as { salt: string; hash: string };
  return (await hashPin(pin, salt)) === hash;
}

export const hasPin = (p: Profile | null): boolean => !!p?.pin;
export const skipped = (id: string): boolean => localStorage.getItem(SKIP(id)) === '1';
export function setSkipped(id: string, on: boolean): void {
  if (on) localStorage.setItem(SKIP(id), '1');
  else localStorage.removeItem(SKIP(id));
}

/** ¿Se puede entrar sin pedirla? Sí si no tiene, si en este dispositivo no se pide o si se usó hace poco. */
export function isOpen(p: Profile, ms = AWAY_MS, now = Date.now()): boolean {
  if (!p.pin || skipped(p.id)) return true;
  const at = Number(localStorage.getItem(OPEN(p.id)) ?? 0);
  return now - at < ms;
}
export const touch = (id: string, now = Date.now()): void => localStorage.setItem(OPEN(id), String(now));
export const close = (id: string): void => localStorage.removeItem(OPEN(id));

const readFails = (id: string): { n: number; until: number } => JSON.parse(localStorage.getItem(FAILS(id)) ?? '{"n":0,"until":0}');

// ───────── Pantallas ─────────

function overlay(...children: Node[]): { el: HTMLElement; close(): void } {
  const card = h('div', { class: 'clave', role: 'dialog', 'aria-modal': 'true' }, ...children);
  const el = h('div', { class: 'velo-clave' }, card);
  document.body.append(el);
  return { el: card, close: () => el.remove() };
}

/** Teclado de nueve dibujos. Devuelve los cuatro elegidos, o null si se pulsa el botón de salir. */
function keypad(opts: { nick: string; fur?: Profile['fur']; title: string; sub?: string; exit: string; extra?: { label: string; fn: (done: (v: string | null) => void) => void }; check?: (pin: string) => Promise<string | null>; lockId?: string }): Promise<string | null> {
  return new Promise((resolve) => {
    let typed = '';
    let busy = false;
    const dots = h('div', { class: 'clave-puntos', 'aria-label': 'Dibujos puestos' }, ...[0, 1, 2, 3].map(() => h('span', {})));
    const msg = h('p', { class: 'clave-msg', 'aria-live': 'polite' }, opts.sub ?? '');
    const grid = h('div', { class: 'clave-teclas' });
    const paint = () => [...dots.children].forEach((d, i) => d.classList.toggle('lleno', i < typed.length));
    const waitMsg = () => {
      if (!opts.lockId) return false;
      const f = readFails(opts.lockId);
      const left = f.until - Date.now();
      if (left <= 0) return false;
      msg.textContent = `Espera ${Math.ceil(left / 1000)} s y prueba otra vez.`;
      setTimeout(() => !busy && waitMsg() === false && (msg.textContent = opts.sub ?? ''), Math.min(left, 1000) + 50);
      return true;
    };
    const done = (v: string | null) => {
      ui.close();
      resolve(v);
    };
    const press = async (d: number) => {
      if (busy || typed.length >= 4 || waitMsg()) return;
      typed += String(d);
      paint();
      if (typed.length < 4) return;
      busy = true;
      const err = opts.check ? await opts.check(typed) : null;
      if (!err) return done(typed);
      ui.el.classList.remove('temblor');
      void ui.el.offsetWidth;
      ui.el.classList.add('temblor');
      msg.textContent = err;
      setTimeout(() => {
        typed = '';
        paint();
        busy = false;
      }, 450);
    };
    DIBUJOS.forEach((e, i) => {
      const b = h('button', { class: 'clave-tecla', 'aria-label': `dibujo ${i + 1}` }, e);
      tap(b, () => void press(i + 1));
      grid.append(b);
    });
    const del = h('button', { class: 'clave-borrar', 'aria-label': 'Borrar' }, '⌫');
    tap(del, () => {
      if (busy) return;
      typed = typed.slice(0, -1);
      paint();
    });
    const ui = overlay(
      h('img', { class: 'clave-gato', src: catSrc('cara', '', '', 'trompeta', opts.fur ?? 'negro'), alt: '' }),
      h('h2', {}, opts.title),
      h('div', { class: 'clave-fila' }, dots, del),
      msg,
      grid,
      h('div', { class: 'opciones' }, opts.extra ? button(opts.extra.label, () => opts.extra!.fn(done), 'claro peque') : null, button(opts.exit, () => done(null), 'fantasma peque')),
    );
    waitMsg();
  });
}

/**
 * Pide la clave de la cuenta. `exit` es el texto del botón de salir («Volver», «No soy yo»).
 * Si se le olvidó, el tutor puede quitarla con su código (hace falta conexión).
 */
export async function pedirClave(p: Profile, exit = 'Volver'): Promise<boolean> {
  say(`Hola, ${p.nick}. Pon tu clave secreta.`);
  const got = await keypad({
    nick: p.nick,
    fur: p.fur,
    title: `Clave secreta de ${p.nick}`,
    sub: 'Toca tus cuatro dibujos.',
    exit,
    lockId: p.id,
    check: async (pin) => {
      if (await verify(p, pin)) {
        localStorage.removeItem(FAILS(p.id));
        return null;
      }
      const f = readFails(p.id);
      f.n++;
      f.until = Date.now() + backoff(f.n);
      localStorage.setItem(FAILS(p.id), JSON.stringify(f));
      return backoff(f.n) ? `Esa no es. Espera ${backoff(f.n) / 1000} s y prueba otra vez.` : 'Esa no es. Prueba otra vez.';
    },
    extra: { label: '¡Se me olvidó!', fn: (done) => void forgot(p).then((ok) => ok && done('ok')) },
  });
  if (got === null) return false;
  touch(p.id);
  return true;
}

/** El tutor quita la clave olvidada: con su permiso, si ya lo tiene aquí, o escribiendo su código. */
function forgot(p: Profile): Promise<boolean> {
  if (isTutor()) {
    return api(`/profiles/${p.id}/pin`, { method: 'DELETE', body: '{}' }).then(() => {
      savePin(p, null);
      aviso('Clave quitada');
      return true;
    }, () => {
      aviso('Hace falta conexión');
      return false;
    });
  }
  return new Promise((resolve) => {
    const field = h('input', { class: 'campo', type: 'password', inputmode: 'numeric', autocomplete: 'off', maxlength: '6', placeholder: 'Código del tutor' }) as HTMLInputElement;
    const ui = overlay(
      h('h2', {}, '¿Se te olvidó?'),
      h('p', {}, 'Pide a tu tutor (tu padre, tu madre o tu profe) que escriba su código: así se quita la clave y luego puedes poner otra.'),
      field,
      h('div', { class: 'opciones' },
        button('Quitar la clave', async () => {
          try {
            await api(`/profiles/${p.id}/pin`, { method: 'DELETE', body: JSON.stringify({ mayores: field.value.trim() }) });
          } catch (e) {
            const st = (e as { status?: number }).status;
            return aviso(st === 403 ? 'Ese no es el código del tutor' : st === 429 ? 'Demasiados intentos. Espera un poco.' : 'Hace falta conexión');
          }
          savePin(p, null);
          ui.close();
          aviso('Clave quitada');
          resolve(true);
        }),
        button('Volver', () => {
          ui.close();
          resolve(false);
        }, 'fantasma peque'),
      ),
    );
    setTimeout(() => field.focus(), 200);
  });
}

function savePin(p: Profile, pin: string | null): void {
  p.pin = pin;
  store.setPinLocal(p.id, pin);
  localStorage.removeItem(FAILS(p.id));
  if (pin) touch(p.id);
}

/** Poner o cambiar la clave: si ya tiene, primero la de ahora; luego la nueva dos veces. */
export async function crearClave(p: Profile): Promise<boolean> {
  let actual: string | undefined;
  if (p.pin) {
    const now = await keypad({ nick: p.nick, fur: p.fur, title: 'Primero, tu clave de ahora', exit: 'Volver', lockId: p.id, check: async (pin) => ((await verify(p, pin)) ? null : 'Esa no es. Prueba otra vez.') });
    if (now === null) return false;
    actual = now;
  }
  for (;;) {
    say('Elige cuatro dibujos. Acuérdate de ellos.');
    const first = await keypad({ nick: p.nick, fur: p.fur, title: 'Elige tu clave secreta', sub: 'Cuatro dibujos. ¡Acuérdate de ellos!', exit: 'Ahora no' });
    if (first === null) return false;
    const again = await keypad({ nick: p.nick, fur: p.fur, title: 'Otra vez, para comprobar', sub: first.split('').map((d) => DIBUJOS[+d - 1]).join(' '), exit: 'Volver' });
    if (again === null) return false;
    if (again !== first) {
      aviso('No eran iguales. Vamos otra vez.');
      continue;
    }
    try {
      const r = await api<{ pin: string }>(`/profiles/${p.id}/pin`, { method: 'PUT', body: JSON.stringify({ nuevo: first, actual }) });
      savePin(p, r.pin);
      say('¡Clave guardada!');
      aviso('Clave secreta guardada ✓');
      return true;
    } catch {
      aviso('Hace falta conexión para guardar la clave');
      return false;
    }
  }
}

/** Quitar la clave: con la de ahora, o con el código del tutor si se olvidó. */
export async function quitarClave(p: Profile): Promise<boolean> {
  let removed = false;
  const now = await keypad({
    nick: p.nick,
    fur: p.fur,
    title: 'Para quitarla, tu clave de ahora',
    exit: 'Volver',
    lockId: p.id,
    check: async (pin) => ((await verify(p, pin)) ? null : 'Esa no es. Prueba otra vez.'),
    extra: { label: '¡Se me olvidó!', fn: (done) => void forgot(p).then((ok) => ok && ((removed = true), done(null))) },
  });
  if (removed) return true;
  if (now === null) return false;
  try {
    await api(`/profiles/${p.id}/pin`, { method: 'DELETE', body: JSON.stringify({ actual: now }) });
    savePin(p, null);
    aviso('Clave quitada');
    return true;
  } catch {
    aviso('Hace falta conexión para quitar la clave');
    return false;
  }
}

/**
 * Vigila la cuenta abierta: al volver de otra app tras 5 min, o tras 15 min quieta (nunca a mitad de
 * una lección), vuelve a pedir la clave. «No soy yo» sale a la lista de cuentas.
 */
export function guard(leave: () => void): void {
  let asking = false;
  let lastTouch = 0;
  const check = async (ms: number) => {
    const p = store.profile;
    if (!p || asking || isOpen(p, ms) || document.querySelector('.velo-clave')) return;
    if (ms === IDLE_MS && document.querySelector('.progreso')) return;
    asking = true;
    const ok = await pedirClave(p, 'No soy yo');
    asking = false;
    if (!ok) leave();
  };
  window.addEventListener('pointerdown', () => {
    const p = store.profile;
    if (!p || asking || Date.now() - lastTouch < 5000) return;
    if (!isOpen(p, AWAY_MS)) return; // ya caducó: que la pida en vez de renovarla
    lastTouch = Date.now();
    touch(p.id);
  }, true);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void check(AWAY_MS));
  setInterval(() => document.visibilityState === 'visible' && void check(IDLE_MS), 30_000);
}
