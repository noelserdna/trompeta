// Toco libre: el gato dice qué nota suena. Sin aciertos ni fallos; sirve para explorar y afinar el oído.
import { h } from '../ui/dom';
import { button, cat, screen, show, topBar } from '../ui/common';
import { renderNotes } from '../ui/staff';
import { createValves } from '../ui/valves';
import { startListening, stopListening } from '../audio/listen';
import { displayName, fromMidi } from '../music/notes';
import { valvesForMidi, valvesLabel } from '../music/fingerings';
import { inicio } from './inicio';

export function libre(): void {
  const paper = h('div', { class: 'tarjeta papel' }, renderNotes({}).el);
  const valves = createValves();
  valves.lock(true);
  const msg = h('div', { class: 'enunciado' }, cat('escucha', 110), h('div', {}, 'Encendiendo el micrófono…'));
  const hands = h('div', { class: 'manos' }, msg, valves.el);
  show(screen(topBar('Toco libre', () => void inicio()), h('div', { class: 'pregunta' }, paper, hands)), stopListening);
  const begin = async () => {
    try {
      await startListening((hd) => {
        if (hd.written < 54 || hd.written > 84) return;
        const n = fromMidi(hd.written);
        const v = valvesForMidi(hd.written);
        valves.set(v);
        paper.replaceChildren(renderNotes({ notes: [n] }).el, h('div', { class: 'nombre-nota' }, displayName(n)));
        const tune = Math.abs(hd.cents) < 20 ? 'Afinada' : hd.cents > 0 ? 'Un pelín alta' : 'Un pelín baja';
        msg.replaceChildren(cat('escucha', 110), h('div', {}, `${displayName(n)} · ${valvesLabel(v)}`, h('small', {}, tune)));
      });
      if (!valves.el.isConnected) return stopListening(); // ha salido mientras se pedía permiso
      msg.replaceChildren(cat('escucha', 110), h('div', {}, h('span', { class: 'oyendo', style: 'min-height:0;justify-content:center;font-size:inherit' }, h('span', { class: 'punto' }), 'Te escucho'), h('small', {}, 'Toca una nota larga: te digo cuál es y qué pistones lleva.')));
    } catch {
      msg.replaceChildren(cat('animo', 110), h('div', {}, 'No puedo usar el micrófono', h('small', {}, 'Pide a un mayor que dé permiso.')));
      hands.querySelector('.btn')?.remove();
      hands.append(button('Probar otra vez', begin, 'peque'));
    }
  };
  void begin();
}
