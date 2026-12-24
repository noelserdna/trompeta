// Afinador en columna: más agudo arriba, la nota pedida en el centro (verde) y lejos en los extremos.
// La aguja (el gato, o una raya con los cents en el bombardino) se mueve en vivo con lo que suena.
import { h } from './dom';
import { cat } from './common';
import { pos, Smoother, SPAN, zone, type Zona } from '../music/afinacion';
import { sameValveNotes } from '../music/fingerings';
import { displayName, fromMidi } from '../music/notes';
import { isEuph } from '../music/instrumento';
import { onMic, type PitchFrame } from '../audio/listen';

export interface Afinador {
  el: HTMLElement;
  set(targetWritten: number): void;
  push(f: PitchFrame | null): void;
  flash(): void;
  destroy(): void;
}

const yOf = (p: number) => `${50 - p * 46}%`; // deja un margen arriba y abajo para la aguja

export function createAfinador(): Afinador {
  const euph = isEuph();
  const green = h('div', { class: 'af-verde' });
  const marks = h('div', { class: 'af-marcas' });
  const needle = h('div', { class: 'af-aguja' }, euph ? h('span', { class: 'af-raya' }) : cat('cara', 34));
  const cents = h('span', { class: 'af-cents' });
  if (euph) needle.append(cents);
  const up = h('span', { class: 'af-flecha arriba' }, '▲');
  const down = h('span', { class: 'af-flecha abajo' }, '▼');
  const name = h('div', { class: 'af-nota' });
  const col = h('div', { class: 'af-col' }, green, marks, h('div', { class: 'af-centro' }), up, down, needle, name);
  const el = h('div', { class: 'afinador', 'data-zona': 'silencio', role: 'img', 'aria-label': 'Afinador: en el centro, la nota que buscas' }, h('small', { class: 'af-tope' }, 'más aguda'), col, h('small', { class: 'af-tope' }, 'más grave'));
  const h2 = (pos(0.3) * 46 * 2).toFixed(1);
  green.style.height = `${h2}%`;
  green.style.top = `calc(50% - ${(pos(0.3) * 46).toFixed(1)}%)`;

  let target = 0;
  let z: Zona | undefined;
  let quietAt = 0;
  const smooth = new Smoother();
  const place = (d: number) => {
    needle.style.top = yOf(pos(d));
    el.classList.toggle('fuera-arriba', d > SPAN);
    el.classList.toggle('fuera-abajo', d < -SPAN);
  };
  const quiet = () => {
    el.dataset.zona = 'silencio';
    smooth.reset();
    z = undefined;
    place(0);
  };
  const off = onMic((e) => 'state' in e && (e.state === 'cortado' || e.state === 'denegado' || e.state === 'parado') && quiet());
  return {
    el,
    destroy: off,
    set(t) {
      target = t;
      name.textContent = displayName(fromMidi(t));
      marks.replaceChildren(...sameValveNotes(t).filter((m) => Math.abs(m - t) <= SPAN).map((m) => h('span', { class: 'af-marca', style: `top:${yOf(pos(m - t))}`, title: displayName(fromMidi(m)) })));
      smooth.reset();
      z = undefined;
      el.dataset.zona = 'silencio';
      place(0);
    },
    push(f) {
      const now = performance.now();
      if (!f) {
        if (!quietAt) quietAt = now;
        if (now - quietAt > 250 && el.dataset.zona !== 'silencio') quiet(); // con transición lenta en CSS: vuelve despacio al centro
        return;
      }
      quietAt = 0;
      const d = smooth.push(f.written - target, f.t);
      z = zone(d, z);
      if (el.dataset.zona !== z) el.dataset.zona = z;
      place(d);
      if (euph) cents.textContent = Math.abs(d) < 0.5 ? `${d > 0 ? '+' : ''}${Math.round(d * 100)}` : '';
    },
    flash() {
      el.classList.remove('acierto');
      void el.offsetWidth;
      el.classList.add('acierto');
    },
  };
}
