// Piezas comunes de las pantallas: navegación, el gato, barra superior, altavoz y confeti.
import { h, tap, clear } from './dom';
import { say, hush } from '../speech';
import { sfx, unlockAudio } from '../audio/player';
import { music } from '../audio/musica';
import { store, type Fur } from '../store';
import { coins } from '../state';
import { instrumentNow, isEuph, type Instrument } from '../music/instrumento';

export type Pose = 'toca' | 'celebra' | 'animo' | 'escucha' | 'senala' | 'duerme' | 'saluda' | 'cara' | 'come' | 'corre' | 'acecha' | 'atrapa';

let cleanup: (() => void) | null = null;

/** Cambia de pantalla. `onLeave` se llama al salir de ella (cerrar micrófono, parar sonido…). */
export function show(screen: HTMLElement, onLeave?: () => void): void {
  const root = document.getElementById('app')!;
  cleanup?.();
  cleanup = onLeave ?? null;
  music(null); // cada pantalla que quiera música la pide después de mostrarse
  hush();
  clear(root);
  root.append(screen);
}

/** Posturas dibujadas con los disfraces. En las demás, con disfraz puesto, sale la de saludar. */
const DRESSED: Pose[] = ['saluda', 'celebra', 'escucha', 'senala', 'toca', 'animo', 'duerme', 'come', 'corre', 'acecha', 'atrapa'];
/** Posturas en las que no lleva la trompeta. */
const NO_HORN: Pose[] = ['cara', 'come', 'corre', 'acecha', 'atrapa'];

/** ¿El animal es el perro? (aún sin disfraces ni trompetas de colores). */
export const isDog = (fur: Fur | undefined = store.profile?.fur): boolean => fur === 'yorkshire';
/** «gato» o «perro», para los textos. */
export const pet = (fur: Fur | undefined = store.profile?.fur): string => (isDog(fur) ? 'perro' : 'gato');

/** Dibujo del gato con el disfraz y la trompeta que lleva puestos. */
export function catSrc(pose: Pose, suit = store.state.suit, horn = store.state.horn, instrument: Instrument = instrumentNow(), fur: Fur = store.profile?.fur ?? 'negro'): string {
  if (isDog(fur)) return `/perro/${instrument === 'bombardino' && !NO_HORN.includes(pose) ? 'bombardino/' : ''}${pose}.webp`;
  let file: string = pose;
  if (suit && pose !== 'cara') file = `${DRESSED.includes(pose) ? pose : 'saluda'}-${suit}`;
  const dir = (fur === 'naranja' ? 'naranja/' : '') + (instrument === 'bombardino' && !NO_HORN.includes(pose) ? 'bombardino/' : '');
  return `/gato/${dir}${file}${horn && !NO_HORN.includes(pose) ? `.${horn}` : ''}.webp`;
}

/** Dibujo del gato con reserva: si esa combinación no carga, enseña otra que siempre está guardada. */
export function catImg(src: string, fallback: string, attrs: Record<string, string> = {}): HTMLImageElement {
  const img = h('img', { src, alt: '', draggable: 'false', ...attrs });
  img.addEventListener('error', () => (img.src = fallback), { once: true });
  return img;
}

export function cat(pose: Pose, size = 160, cls = ''): HTMLImageElement {
  const img = h('img', { class: `gato ${cls}`, src: catSrc(pose), width: size, height: size, alt: '', draggable: 'false' });
  // Sin conexión puede faltar alguna combinación: se enseña el gato de siempre.
  img.addEventListener('error', () => (img.src = catSrc(pose, '', '')), { once: true });
  return img;
}

/** 🎺, o el bombardino dibujado (no tiene emoji). */
export const hornIcon = (): Node =>
  h('img', { class: 'icono-horn', src: isEuph() ? '/gato/bombardino/icono.webp' : '/arte/i/trompeta.webp', alt: '', draggable: 'false' });

/** Dibujo de la colección (comida, juguetes, iconos): /arte/i/<nombre>.webp. */
export const art = (name: string, cls = 'icono-arte'): HTMLElement => h('img', { class: cls, src: `/arte/i/${name}.webp`, alt: '', draggable: 'false' });

/** Moneda dorada dibujada (el emoji de Apple es gris y parece una luna). */
export const coin = (): HTMLElement => h('img', { class: 'moneda-img', src: '/arte/moneda.webp', alt: '', 'aria-hidden': 'true', draggable: 'false' });

/** Monedero: lo que tiene para gastar en el gato. */
export const purse = (): HTMLElement => h('div', { class: 'monedero', 'aria-label': `${coins(store.state)} monedas` }, coin(), String(coins(store.state)));

/**
 * Lo que devuelve la acción decide cómo se ve el botón: si es una promesa, gira una rueda y no
 * admite otro toque hasta que acabe; si es un sonido, se queda encendido mientras suena.
 */
export function follow(b: HTMLElement, result: unknown): void {
  if (result instanceof Promise) {
    b.classList.add('ocupado');
    b.setAttribute('aria-busy', 'true');
    const free = () => {
      b.classList.remove('ocupado');
      b.removeAttribute('aria-busy');
    };
    result.then(free, free);
  } else if (result && typeof result === 'object' && 'ended' in result) {
    const turn = String(Number(b.dataset.turno ?? 0) + 1);
    b.dataset.turno = turn;
    b.classList.add('sonando');
    void (result as { ended: Promise<void> }).ended.then(() => b.dataset.turno === turn && b.classList.remove('sonando'));
  }
}

export function button(label: string | Node | (string | Node)[], fn: () => unknown, cls = ''): HTMLButtonElement {
  const b = h('button', { class: `btn ${cls}` }, ...(Array.isArray(label) ? label : [label]));
  tap(b, () => {
    if (b.classList.contains('ocupado')) return;
    void unlockAudio();
    follow(b, fn());
  });
  return b;
}

/** Aviso breve abajo del todo: «Guardado ✓», «Primero termina Mi»… Se va solo. */
export function aviso(text: string): void {
  document.querySelector('.aviso')?.remove();
  const el = h('div', { class: 'aviso', role: 'status' }, text);
  document.getElementById('app')!.append(el);
  setTimeout(() => el.remove(), 2600);
}

/** Algo cerrado con candado: al tocarlo se mueve y dice qué falta para abrirlo. */
export function locked(el: HTMLElement, why: string): void {
  tap(el, () => {
    el.classList.remove('no-abre');
    void el.offsetWidth; // reinicia la animación si se toca otra vez
    el.classList.add('no-abre');
    sfx('candado', 0.6);
    aviso(why);
  });
}

export function roundButton(icon: string, label: string, fn: () => void): HTMLButtonElement {
  const b = h('button', { class: 'btn-redondo', 'aria-label': label }, icon);
  tap(b, () => {
    void unlockAudio();
    fn();
  });
  return b;
}

/** Botón de altavoz: repite la instrucción en voz alta. */
export function speaker(text: () => string): HTMLButtonElement {
  return roundButton('🔊', 'Escuchar la instrucción', () => say(text(), true));
}

export function topBar(title: string, onBack: (() => void) | null, ...right: Node[]): HTMLElement {
  return h('div', { class: 'barra-sup' }, onBack ? roundButton('←', 'Volver', () => {
    sfx('toque', 0.5);
    onBack();
  }) : null, h('h1', {}, title), ...right);
}

export function screen(...children: (Node | null)[]): HTMLElement {
  return h('div', { class: 'pantalla' }, ...children);
}

/** Acierto: confeti breve y sin ningún sonido, para que se oiga bien la nota. */
export const confettiBurst = (): void => confetti(document.getElementById('app')!, true);

export function confetti(parent: HTMLElement, brief = false): void {
  const colors = ['#ffd166', '#2ec4b6', '#f29bab', '#fff6df', '#7fe3d8'];
  const box = h('div', { class: `confeti${brief ? ' breve' : ''}` });
  const pics = ['nota', 'estrella', 'huella'];
  for (let i = 0; i < 36; i++) {
    // Uno de cada tres es una nota, una estrella o una huella dibujadas; el resto, papelitos de colores.
    const p = i % 3 === 0 ? h('img', { class: 'pieza', src: `/arte/confeti-${pics[(i / 3) % 3]}.webp`, alt: '' }) : h('i');
    p.style.left = Math.random() * 100 + '%';
    if (i % 3) p.style.background = colors[i % colors.length];
    p.style.animationDelay = Math.random() * (brief ? 0.25 : 0.5) + 's';
    box.append(p);
  }
  parent.append(box);
  setTimeout(() => box.remove(), brief ? 1300 : 2400);
}

export const pickOne = <T>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
