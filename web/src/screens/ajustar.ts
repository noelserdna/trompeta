// Ajustar el iPad a quien toca: sonido, micrófono, cómo lee las notas (bombardino) y pistones.
// Todo lo que se elige aquí se guarda: la vía de sonido en el iPad y la clave en su cuenta.
import { h } from '../ui/dom';
import { aviso, button, cat, screen, show, topBar } from '../ui/common';
import { createValves } from '../ui/valves';
import { a4, setA4, startListening, stopListening } from '../audio/listen';
import { soundChosen, soundMode } from '../audio/player';
import { displayName, fromMidi } from '../music/notes';
import { valvesForMidi, valvesLabel } from '../music/fingerings';
import { clefLabel, clefNow, isEuph, transposition, type Clef } from '../music/instrumento';
import { api } from '../api';
import { store } from '../store';
import { sonido } from './sonido';
import { dragScroll } from './familia';

const PC = ['Do', 'Do♯', 'Re', 'Mi♭', 'Mi', 'Fa', 'Fa♯', 'Sol', 'La♭', 'La', 'Si♭', 'Si'];
const SOUND_NAMES: Record<string, string> = { fichero: 'altavoz 1', playback: 'altavoz 2', auto: 'altavoz 3', ambient: 'altavoz 4' };
const pcName = (m: number) => PC[((m % 12) + 12) % 12];

const result: Record<string, unknown> = { kind: 'ajustar' };

export function ajustar(back: () => void): void {
  const p = store.profile!;
  const body = h('div', { class: 'mayores ajustar', style: 'flex:1;min-height:0;padding:4px' });
  dragScroll(body);
  const leave = () => {
    stopListening();
    void api('/diag', { method: 'POST', body: JSON.stringify({ ...result, nick: p.nick, clef: clefNow(), sound: soundMode(), ua: navigator.userAgent }) }).catch(() => undefined);
  };
  show(screen(topBar(`Ajustar el iPad · ${p.nick}`, back), body), leave);

  const ok = (el: HTMLElement, done: boolean, text: string) => {
    el.className = done ? 'estado-ajuste hecho' : 'estado-ajuste';
    el.textContent = (done ? '✓ ' : '') + text;
  };
  const step = (n: number, title: string, explain: string, ...kids: (Node | null)[]) =>
    h('section', { class: 'tarjeta paso-ajuste' }, h('h2', {}, `${n} · ${title}`), h('p', {}, explain), ...kids);

  // Una sola escucha para toda la pantalla; cada paso dice qué hacer con lo que oye.
  let onHeard: ((written: number, cents: number) => void) | null = null;
  const meters: HTMLElement[] = [];
  const listen = async (handler: (written: number, cents: number) => void, status: HTMLElement) => {
    onHeard = handler;
    try {
      await startListening((hd) => onHeard?.(hd.written, hd.cents), (level) => meters.forEach((m) => (m.style.width = Math.min(100, level * 300) + '%')));
      return true;
    } catch {
      ok(status, false, 'No puedo abrir el micrófono. Da permiso en Ajustes del iPad → Safari → Micrófono.');
      result.micError = true;
      return false;
    }
  };
  const meter = () => {
    const bar = h('i');
    meters.push(bar);
    return h('div', { class: 'medidor' }, bar);
  };

  // 1 · Sonido
  const soundStatus = h('p');
  ok(soundStatus, soundChosen(), soundChosen() ? `Elegido el ${SOUND_NAMES[soundMode()]}.` : 'Todavía sin elegir.');
  const s1 = step(1, 'Sonido', 'Elige el altavoz con el que se oyen las notas del gato. Se guarda en este iPad.',
    soundStatus, button('🔊 Probar los altavoces', () => sonido(() => ajustar(back)), 'claro peque'));

  // 2 · Micrófono
  const micStatus = h('p');
  ok(micStatus, false, 'Abre el micrófono y toca una nota larga.');
  const bigName = h('div', { class: 'nota-ajuste' }, '—');
  let heardMic = 0;
  const s2 = step(2, 'Micrófono', `Comprueba que el iPad oye ${isEuph() ? 'el bombardino' : 'la trompeta'} y cómo llama a cada nota.`,
    meter(), bigName, micStatus,
    button('🎤 Abrir el micrófono', async () => {
      const opened = await listen((w, cents) => {
        bigName.textContent = `${displayName(fromMidi(w))} · ${valvesForMidi(w).length ? 'pistones ' + valvesLabel(valvesForMidi(w)) : 'sin pistones'}`;
        if (++heardMic >= 1) ok(micStatus, true, `Te oigo bien${Math.abs(cents) > 30 ? ' (esa nota sale un poco desafinada)' : ''}.`);
        result.mic = true;
      }, micStatus);
      if (opened) ok(micStatus, false, 'Escuchando… toca una nota larga.');
    }, 'claro peque'));

  // 3 · Cómo lee las notas
  let s3: HTMLElement;
  if (isEuph()) {
    const clefStatus = h('p');
    ok(clefStatus, true, `Ahora: ${clefLabel()}.`);
    const ask = h('div', { class: 'chips', style: 'margin-top:10px' });
    const save = async (to: Clef) => {
      ask.replaceChildren();
      stopListening();
      result.clef = to;
      if (to === clefNow()) return ok(clefStatus, true, `Se queda en ${clefLabel()}. Ya estaba bien.`);
      const r = await store.changeClef(to).then(() => 'ok', (e: { status?: number }) => (e?.status === 403 ? 'tutor' : 'red'));
      ok(clefStatus, r === 'ok', r === 'ok' ? `Guardado: ${clefLabel()}. Las notas se llamarán como en sus partituras.` : r === 'tutor' ? 'Esto lo cambia el tutor: pídeselo, o ábrelo antes en la Zona del tutor.' : 'Hace falta conexión para guardarlo.');
    };
    const whichClef = () => {
      ask.replaceChildren(h('p', { style: 'width:100%' }, '¿Qué clave lleva su partitura al principio de cada línea?'),
        button('𝄢 Clave de fa', () => void save('faSib'), 'claro peque'),
        button('𝄞 Clave de sol', () => void save('sol'), 'claro peque'));
    };
    const byHand = () => {
      ask.replaceChildren(h('p', { style: 'width:100%' }, 'Sin pistones, la nota grave más fácil se llama en sus partituras…'),
        button('Si♭ (clave de fa)', () => void save('fa'), 'claro peque'),
        button('Do', whichClef, 'claro peque'));
    };
    const listenClef = async () => {
          ask.replaceChildren(h('p', {}, 'Escuchando… toca sin pistones una nota grave y larga.'));
          await listen((w) => {
            const real = w - transposition(); // lo que suena
            const asTrumpet = pcName(w); // como se llama leyendo «como la trompeta»
            const asConcert = pcName(real); // como se llama leyendo la nota real
            onHeard = null;
            result.clefNote = { real, asTrumpet, asConcert };
            ask.replaceChildren(h('p', { style: 'width:100%' }, `He oído una nota. ¿Cómo se llama en sus partituras?`),
              button(asTrumpet, whichClef, 'claro peque'),
              button(asConcert, () => void save('fa'), 'claro peque'),
              button('Otra vez', () => void (s3.querySelector('.btn-escuchar') as HTMLElement | null)?.click(), 'fantasma peque'));
          }, clefStatus);
    };
    s3 = step(3, 'Cómo lee las notas', 'El bombardino se escribe de tres maneras. Toca sin pistones una nota grave y larga, y di cómo se llama en sus partituras.',
      clefStatus, ask,
      h('div', { class: 'chips' },
        button('🎤 Escuchar la nota', () => void listenClef(), 'claro peque'),
        button('Elegir sin micrófono', byHand, 'claro peque')));
  } else {
    s3 = step(3, 'Cómo lee las notas', 'La trompeta se lee en clave de sol: no hay nada que elegir.', h('p', { class: 'estado-ajuste hecho' }, '✓ Trompeta, clave de sol.'));
  }

  // 4 · Pistones
  const vStatus = h('p');
  ok(vStatus, false, 'Pulsa los tres pistones a la vez, con tres dedos.');
  const valves = createValves((v) => {
    const n = v.length;
    if (n >= 3) {
      ok(vStatus, true, 'Los tres dedos funcionan a la vez.');
      result.valves = 3;
    } else if (!vStatus.classList.contains('hecho')) ok(vStatus, false, `Ahora: ${valvesLabel(v)}. Prueba los tres a la vez.`);
  });
  const s4 = step(4, 'Pistones', 'Si al pulsar con varios dedos el iPad cambia de app, desactiva los gestos con varios dedos en Ajustes del iPad → Multitarea.', valves.el, vStatus);

  // 5 · Afinación
  const tuneBtn = button(`La = ${a4()} Hz`, () => {
    setA4(a4() === 440 ? 442 : 440);
    tuneBtn.textContent = `La = ${a4()} Hz`;
    aviso(`Afinación: La = ${a4()} ✓`);
  }, 'claro peque');
  const s5 = step(5, 'Afinación', 'Casi todas las bandas afinan en La = 440. Cámbialo solo si su profesor afina en 442.', tuneBtn);

  body.append(h('div', { class: 'enunciado', style: 'margin-bottom:12px' }, cat('senala', 90), h('div', {}, 'Cinco pasos, unos dos minutos', h('small', {}, 'Mejor con el instrumento en la mano. Todo se guarda solo.'))),
    s1, s2, s3, s4, s5, h('div', { class: 'chips', style: 'margin:8px 0 24px' }, button('Listo', back)));
}
