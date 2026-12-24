// «Ahora tócalo»: Laura toca con su trompeta las notas de la sesión. El micrófono es opcional,
// nunca cuenta fallos y siempre hay un botón «Ya la toqué».
import { h } from '../ui/dom';
import { button, cat, confettiBurst } from '../ui/common';
import { renderNotes } from '../ui/staff';
import { createValves } from '../ui/valves';
import { playWritten } from '../audio/player';
import { micSupported, startListening, stopListening } from '../audio/listen';
import { say } from '../speech';
import { hornIcon } from '../ui/common';
import { midi, parseNote } from '../music/notes';
import { valvesFor } from '../music/fingerings';
import { advice, classify } from '../music/afinacion';
import { createAfinador } from '../ui/afinador';
import { oido } from '../ui/oido';
import { fullName, valvesText } from './words';

export interface PlayResult {
  notes: string[];
  mic: boolean;
  heard: number;
  secs: number;
}

export function tocar(notes: string[], known: string[], onDone: (r: PlayResult) => void): { el: HTMLElement; stop(): void } {
  const started = Date.now();
  let i = 0;
  let heard = 0;
  let usedMic = false;
  let micOn = false;
  const paper = h('div', { class: 'tarjeta papel' });
  const hands = h('div', { class: 'manos' });
  const el = h('div', { class: 'pregunta' }, paper, hands);
  const valves = createValves();
  valves.lock(true);
  const status = h('div', { class: 'oyendo' });
  const tuner = createAfinador();
  const ear = oido();
  const tip = h('span', {});
  let busy = false; // entre el acierto y la nota siguiente

  const finish = () => {
    ear.destroy();
    tuner.destroy();
    stopListening();
    onDone({ notes, mic: usedMic, heard, secs: Math.round((Date.now() - started) / 1000) });
  };
  const advance = () => {
    i++;
    if (i >= notes.length) finish();
    else render();
  };

  async function enableMic() {
    try {
      await startListening((hd) => {
        if (busy) return;
        const target = midi(parseNote(notes[i]));
        if (hd.written === target) {
          heard++;
          busy = true;
          confettiBurst();
          tuner.flash();
          tip.replaceChildren(`¡Te oigo! ${fullName(notes[i], known)} `, hornIcon());
          setTimeout(() => {
            busy = false;
            advance();
          }, 900);
        } else if (hd.written >= 40 && hd.written <= 90) {
          tip.textContent = advice(classify(hd.written, target, hd.cents), hd.written, target);
        }
      }, undefined, { onPitch: (f) => tuner.push(f) });
      micOn = true;
      usedMic = true;
      render();
    } catch {
      status.replaceChildren(h('span', {}, 'No puedo usar el micrófono. Toca y pulsa «Ya la toqué».'));
    }
  }

  function render() {
    const id = notes[i];
    const v = valvesFor(parseNote(id));
    valves.set(v);
    paper.replaceChildren(renderNotes({ notes: [parseNote(id)] }).el, h('div', { class: 'nombre-nota' }, fullName(id, known)));
    tuner.set(midi(parseNote(id)));
    tip.textContent = micOn ? 'Toca una nota larga: el afinador te dice si vas aguda o grave.' : '';
    status.replaceChildren(...(micOn ? [tuner.el, h('div', { class: 'oyendo-texto' }, ear.el, tip)] : []));
    hands.replaceChildren(
      h('div', { class: 'enunciado' }, cat('toca', 90), h('div', {}, `Toca ${fullName(id, known)}`, h('small', {}, `${i + 1} de ${notes.length} · ${valvesText(id)}`))),
      valves.el,
      status,
      h('div', { class: 'opciones' },
        button('🔊 Oírla', () => playWritten(midi(parseNote(id)), 1.4), 'claro peque'),
        !micOn && micSupported() ? button('🎤 Escúchame', enableMic, 'turquesa peque') : null,
        button('Ya la toqué', advance, 'peque'),
      ),
    );
    say(`Toca ${fullName(id, known)}.`);
  }
  render();
  return {
    el,
    stop: () => {
      ear.destroy();
      tuner.destroy();
      stopListening();
    },
  };
}
