// La escalera de pistones de «Técnica básica»: 0 – 2 – 1 – 12 – 23 – 13 – 123.
// Cada peldaño alarga el tubo y baja la nota un escalón pequeño (un semitono).
import { h } from '../ui/dom';
import { button, cat, confetti, screen, show, topBar, confettiBurst } from '../ui/common';
import { renderNotes } from '../ui/staff';
import { createValves } from '../ui/valves';
import { VALVE_LADDER, sameValves, valvesLabel } from '../music/fingerings';
import { displayName, fromMidi } from '../music/notes';
import { playWritten } from '../audio/player';
import { store } from '../store';
import { say } from '../speech';

export function escalera(onExit: () => void): void {
  const TOP = 67; // se baja desde Sol
  let i = 0;
  let round = 0; // 0 = con pista, 1 = de memoria
  const paper = h('div', { class: 'tarjeta papel' });
  const rungs = h('div', { class: 'fichas' });
  const valves = createValves();
  const msg = h('div', { class: 'enunciado' });
  const blow = button('💨 Soplar', () => {
    const want = VALVE_LADDER[i];
    if (sameValves(valves.get(), want)) {
      playWritten(TOP - i, 0.8);
      i++;
      if (i >= VALVE_LADDER.length) {
        confettiBurst();
        if (round === 0) {
          round = 1;
          i = 0;
          valves.set([]);
          say('¡Bien! Ahora de memoria, sin pistas.');
          paint('¡Ahora de memoria!');
        } else {
          confetti(root);
          store.emit('piece', { piece: 'escalera', mode: 'pistones' });
          say('¡Te sabes la escalera entera!');
          msg.replaceChildren(cat('celebra', 100), h('div', {}, '¡Te sabes la escalera entera!'));
          blow.replaceWith(button('Terminar', onExit));
        }
        return;
      }
      paint();
    } else {
      valves.hint(want.length ? want : null);
      msg.replaceChildren(cat('animo', 90), h('div', {}, `Casi. El peldaño ${i + 1} es ${valvesLabel(want)}.`));
      setTimeout(() => valves.hint(null), 1800);
    }
  }, 'turquesa');
  const root = screen(topBar('La escalera de pistones', onExit), h('div', { class: 'pregunta' }, paper, h('div', { class: 'manos' }, msg, rungs, valves.el, blow)));
  show(root);

  function paint(text?: string) {
    const target = fromMidi(TOP - i, 'flat');
    paper.replaceChildren(renderNotes({ notes: [target] }).el, h('div', { class: 'nombre-nota' }, displayName(target)));
    rungs.replaceChildren(...VALVE_LADDER.map((v, k) => {
      const f = h('div', { class: 'ficha' }, k < i || round === 0 ? valvesLabel(v) : '?');
      f.style.opacity = k === i ? '1' : k < i ? '0.75' : '0.4';
      if (k === i) f.style.background = 'var(--luna)';
      return f;
    }));
    msg.replaceChildren(cat('senala', 90), h('div', {}, text ?? `Peldaño ${i + 1} de 7`, h('small', {}, 'Cada peldaño baja un escalón pequeño.')));
    if (round === 0) valves.hint(VALVE_LADDER[i].length ? VALVE_LADDER[i] : null);
    else valves.hint(null);
  }
  say('Cada peldaño baja un escalón pequeño. Cero, dos, uno, uno y dos, dos y tres, uno y tres, y los tres.');
  paint();
}
