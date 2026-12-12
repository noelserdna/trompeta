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
import { displayName, fromMidi, midi, parseNote } from '../music/notes';
import { sameValves, valvesFor, valvesForMidi } from '../music/fingerings';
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

  const finish = () => {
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
        const target = midi(parseNote(notes[i]));
        if (hd.written === target) {
          heard++;
          confettiBurst();
          status.replaceChildren(h('span', {}, `¡Te oigo! ${fullName(notes[i], known)} `, hornIcon()));
          setTimeout(advance, 900);
        } else if (hd.written >= 54 && hd.written <= 84 && sameValves(valvesForMidi(hd.written), valvesFor(parseNote(notes[i])))) {
          // Misma posición, otro «piso»: los dedos están bien, falta ajustar el aire.
          const msg = hd.written > target ? 'Pistones bien. Sopla más suave y relajada.' : 'Pistones bien. Sopla con un poco más de aire.';
          status.replaceChildren(h('span', {}, msg));
        } else {
          status.replaceChildren(h('span', {}, `Te oigo ${displayName(fromMidi(hd.written))}. Mira los pistones.`));
        }
      });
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
    status.replaceChildren(micOn ? h('span', { class: 'punto' }) : '', micOn ? h('span', {}, 'Te escucho… toca una nota larga.') : '');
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
  return { el, stop: stopListening };
}
