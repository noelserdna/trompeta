// Teclado de nombres: siempre las siete notas (recordar, no elegir entre dos opciones).
import { h, tap } from '../ui/dom';
import { LETTER_NAMES, type Accidental } from '../music/notes';

export interface NameKeyboard {
  el: HTMLElement;
  flash(letter: number, cls: 'bien' | 'casi'): void;
  lock(locked: boolean): void;
}

export function nameKeyboard(withAccidentals: boolean, onPick: (letter: number, acc: Accidental) => void): NameKeyboard {
  let acc: Accidental = 0;
  let locked = false;
  const keys = LETTER_NAMES.map((name, letter) => {
    const b = h('button', { class: 'tecla' }, name);
    tap(b, () => {
      if (locked) return;
      onPick(letter, acc);
    });
    return b;
  });
  const accKeys: HTMLButtonElement[] = [];
  const setAcc = (a: Accidental) => {
    acc = acc === a ? 0 : a;
    accKeys.forEach((k) => k.classList.toggle('sel', Number(k.dataset.acc) === acc));
    keys.forEach((k, i) => (k.textContent = LETTER_NAMES[i] + (acc === 1 ? '♯' : acc === -1 ? '♭' : '')));
  };
  if (withAccidentals) {
    for (const [a, label, aria] of [[1, '♯', 'Sostenido'], [-1, '♭', 'Bemol']] as const) {
      const b = h('button', { class: 'tecla alt', 'data-acc': a, 'aria-label': aria }, label);
      tap(b, () => !locked && setAcc(a));
      accKeys.push(b);
    }
  }
  const el = h('div', { class: 'teclado' }, ...keys, ...(withAccidentals ? [] : [h('span')]), ...accKeys);
  if (withAccidentals) el.style.gridTemplateColumns = 'repeat(3, 1fr)';
  return {
    el,
    flash(letter, cls) {
      keys[letter].classList.add(cls);
      setTimeout(() => keys[letter].classList.remove(cls), 900);
    },
    lock(l) {
      locked = l;
    },
  };
}
