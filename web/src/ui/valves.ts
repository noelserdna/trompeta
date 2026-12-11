// Los tres pistones. Cada toque sube o baja un pistón (se quedan como los dejas), así se puede
// usar un solo dedo con la trompeta en la otra mano; con varios dedos a la vez también funciona.
import { h } from './dom';
import type { Valves } from '../music/fingerings';

export interface ValvesUI {
  el: HTMLElement;
  get(): Valves;
  set(v: Valves): void;
  hint(v: Valves | null): void;
  lock(locked: boolean): void;
}

export function createValves(onChange?: (v: Valves) => void): ValvesUI {
  const down = new Set<number>();
  let locked = false;
  const pistons = [1, 2, 3].map((n) =>
    h('div', { class: 'piston', role: 'button', 'aria-label': `Pistón ${n}`, 'aria-pressed': 'false', 'data-piston': n },
      h('div', { class: 'tubo' }), h('div', { class: 'vastago' }), h('div', { class: 'boton' }, String(n))),
  );
  const el = h('div', { class: 'pistones' }, ...pistons);
  const paint = () =>
    pistons.forEach((p, i) => {
      p.classList.toggle('abajo', down.has(i + 1));
      p.setAttribute('aria-pressed', String(down.has(i + 1)));
    });
  pistons.forEach((p, i) =>
    p.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      if (locked) return;
      const n = i + 1;
      if (down.has(n)) down.delete(n);
      else down.add(n);
      paint();
      onChange?.([...down].sort());
    }),
  );
  return {
    el,
    get: () => [...down].sort(),
    set(v) {
      down.clear();
      v.forEach((x) => down.add(x));
      paint();
    },
    hint(v) {
      pistons.forEach((p, i) => p.classList.toggle('pista', !!v && v.includes(i + 1)));
    },
    lock(l) {
      locked = l;
    },
  };
}
