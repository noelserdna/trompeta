// «Te estoy escuchando»: una píldora con una oreja y ondas que crecen con el sonido. Se alimenta sola
// de lo que pasa con el micro (listen.ts): pidiendo permiso, silencio, te oigo, nota, cortado.
import { h, svg, tap } from './dom';
import { onMic, restartListening, type MicState } from '../audio/listen';
import { displayName, fromMidi } from '../music/notes';

const TEXT: Record<MicState, string> = {
  pidiendo: 'Pidiendo el micrófono…',
  silencio: 'Te escucho',
  sonido: 'Te oigo',
  denegado: 'No te oigo · toca aquí',
  cortado: 'No te oigo · toca aquí',
  parado: '',
};

export interface Oido {
  el: HTMLElement;
  destroy(): void;
}

export function oido(opts: { compact?: boolean } = {}): Oido {
  const ear = svg('svg', { viewBox: '0 0 48 32', class: 'oreja', 'aria-hidden': 'true' },
    svg('path', { d: 'M8 22c0-9 5-16 12-16s11 5 11 11c0 5-3 7-5 9s-2 5-6 5c-3 0-4-2-4-4', fill: 'none', 'stroke-width': 3, 'stroke-linecap': 'round' }),
    svg('path', { d: 'M15 18c0-4 2-7 5-7s5 2 5 5c0 2-2 3-3 4', fill: 'none', 'stroke-width': 2.5, 'stroke-linecap': 'round' }),
    svg('line', { class: 'tachado', x1: 4, y1: 4, x2: 34, y2: 30, 'stroke-width': 3, 'stroke-linecap': 'round' }),
    ...[0, 1, 2].map((i) => svg('path', { class: `onda o${i}`, d: `M${36 + i * 4} ${10 - i * 2}q${4 + i} ${6 + i * 2} 0 ${12 + i * 4}`, fill: 'none', 'stroke-width': 2.5, 'stroke-linecap': 'round' })));
  const label = h('span', { class: 'oido-texto', 'aria-live': 'polite' });
  const el = h('button', { class: `oido${opts.compact ? ' compacto' : ''}`, type: 'button', 'data-estado': 'parado' }, ear, label);
  let state: MicState = 'parado';
  let flashTimer = 0;
  const setState = (s: MicState) => {
    state = s;
    if (s === 'cortado' || s === 'denegado' || s === 'parado') {
      clearTimeout(flashTimer);
      el.classList.remove('nota');
    }
    el.dataset.estado = s;
    if (!el.classList.contains('nota')) label.textContent = opts.compact && s !== 'denegado' && s !== 'cortado' ? '' : TEXT[s];
  };
  tap(el, () => {
    if (state === 'cortado' || state === 'denegado') {
      setState('pidiendo');
      void restartListening();
    }
  });
  const off = onMic((e) => {
    if ('state' in e) setState(e.state);
    else if ('level' in e) el.style.setProperty('--nivel', e.level.toFixed(3));
    else if ('note' in e && !opts.compact) {
      el.classList.add('nota');
      label.textContent = `Te oigo ${displayName(fromMidi(e.note))}`;
      clearTimeout(flashTimer);
      flashTimer = window.setTimeout(() => {
        el.classList.remove('nota');
        setState(state);
      }, 700);
    }
  });
  return {
    el,
    destroy() {
      off();
      clearTimeout(flashTimer);
    },
  };
}
