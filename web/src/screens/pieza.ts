// Partitura con cursor: escuchar a tempo, seguirla con los pistones o tocarla con la trompeta.
import { h } from '../ui/dom';
import { button, cat, confetti, screen, show, topBar } from '../ui/common';
import { renderScore, type ScoreView } from '../ui/staff';
import { createValves } from '../ui/valves';
import { timeline, type Score, type TimedEv } from '../music/score';
import { displayName, fromMidi, midi } from '../music/notes';
import { sameValves, soundingWith, valvesFor, valvesForMidi, valvesLabel } from '../music/fingerings';
import { audio, chime, click, playWritten, type Playing } from '../audio/player';
import { micSupported, startListening, stopListening } from '../audio/listen';
import { MAX_PLAY_MIDI } from '../music/curriculum';
import { store } from '../store';
import { say } from '../speech';

export interface PieceOptions {
  score: Score;
  title?: string;
  tempo?: number;
  doneKey?: string; // clave con la que se apunta como completada
  onExit: () => void;
}

type Mode = 'oir' | 'pistones' | 'trompeta';

export function pieza(opts: PieceOptions): void {
  const { score } = opts;
  const events = timeline(score);
  const sounding = events.filter((e) => e.ev.note);
  let tempo = opts.tempo ?? score.tempo;
  let mode: Mode = 'oir';
  let view: ScoreView;
  let timer = 0;
  let playing: Playing[] = [];
  let step = 0; // posición dentro de `sounding` en los modos paso a paso
  const started = Date.now();
  let done = false;

  const paper = h('div', { class: 'tarjeta papel-partitura' });
  const controls = h('div', { class: 'controles' });
  const status = h('div', { class: 'oyendo', style: 'justify-content:center' });
  const pulse = h('div', { class: 'pulso' }, ...Array.from({ length: score.time[0] }, () => h('i')));
  const root = screen(topBar(opts.title ?? score.title, () => opts.onExit(), pulse), paper, status, controls);

  const stopAll = () => {
    clearTimeout(timer);
    playing.forEach((p) => p.stop());
    playing = [];
    stopListening();
    pulse.querySelectorAll('i').forEach((i) => i.classList.remove('on'));
  };
  show(root, stopAll);

  const draw = () => {
    view = renderScore(score, { width: Math.max(700, Math.min(1100, paper.clientWidth || 1000)), s: 12 });
    paper.replaceChildren(view.el);
  };
  draw();

  const follow = (index: number) => {
    view.setCursor(index);
    const g = view.el.querySelector(`[data-i="${index}"]`);
    g?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };

  function complete() {
    if (done) return;
    done = true;
    store.emit('piece', { piece: opts.doneKey ?? score.id, mode, secs: Math.round((Date.now() - started) / 1000) });
    chime('win');
    confetti(root);
    status.replaceChildren(cat('celebra', 70), h('span', {}, '¡De principio a fin!'));
    say('¡De principio a fin!');
    void store.flush();
  }

  // Escuchar a tempo, con claqueta de un compás y pulso visible.
  function listen(withSound: boolean) {
    stopAll();
    const c = audio();
    const beat = 60 / tempo;
    const lead = score.time[0];
    const t0 = c.currentTime + 0.15;
    for (let b = 0; b < lead; b++) click(t0 + b * beat, b === 0);
    const start = t0 + lead * beat;
    if (withSound) for (const e of sounding) playing.push(playWritten(midi(e.ev.note!), Math.max(0.12, e.ev.beats * beat * 0.92), start + e.start * beat));
    const total = events.length ? events[events.length - 1].start + events[events.length - 1].ev.beats : 0;
    let lastBeat = -99;
    const tick = () => {
      const pos = (c.currentTime - start) / beat;
      const b = Math.floor(pos + lead + 1e-3);
      if (b !== lastBeat) {
        lastBeat = b;
        pulse.querySelectorAll('i').forEach((i, k) => i.classList.toggle('on', k === ((b % lead) + lead) % lead));
      }
      if (pos >= 0) {
        let cur: TimedEv | undefined;
        for (const e of events) if (e.start <= pos + 1e-3) cur = e;
        if (cur) follow(cur.index);
      }
      if (pos < total + 0.3) timer = window.setTimeout(tick, 30);
      else {
        view.setCursor(-1);
        renderControls();
      }
    };
    tick();
    renderControls(true);
  }

  // Paso a paso con los pistones: no hay prisa, cada nota espera a que acierte.
  function stepValves() {
    stopAll();
    mode = 'pistones';
    step = 0;
    const valves = createValves();
    const target = () => sounding[step];
    const paint = () => {
      follow(target().index);
      status.replaceChildren(h('span', {}, `${displayName(target().ev.note!)} · ${step + 1} de ${sounding.length}`));
    };
    const blow = button('💨 Soplar', () => {
      const t = target();
      const want = valvesFor(t.ev.note!);
      const got = valves.get();
      if (sameValves(got, want)) {
        playWritten(midi(t.ev.note!), 0.7);
        view.mark(t.index, 'bien');
        step++;
        if (step >= sounding.length) {
          view.setCursor(-1);
          complete();
          renderControls();
          return;
        }
        // Se dejan puestos solo los pistones que repiten en la nota siguiente: como en la trompeta.
        paint();
      } else {
        view.mark(t.index, 'casi');
        const other = soundingWith(got, midi(t.ev.note!));
        playWritten(other, 0.7);
        valves.hint(want.length ? want : null);
        status.replaceChildren(h('span', {}, `Casi: ${displayName(t.ev.note!)} es ${valvesLabel(want)}${want.length ? '' : ' (al aire)'}.`));
        setTimeout(() => valves.hint(null), 1800);
      }
    }, 'turquesa');
    controls.replaceChildren(valves.el, blow, button('Parar', () => renderControls(), 'fantasma peque'));
    paint();
  }

  // Con la trompeta: el micrófono escucha y el cursor avanza cuando suena la nota. Nunca cuenta fallos.
  async function stepTrumpet() {
    stopAll();
    mode = 'trompeta';
    step = 0;
    const target = () => sounding[step];
    const skip = () => {
      step++;
      if (step >= sounding.length) {
        view.setCursor(-1);
        complete();
        renderControls();
      } else paint();
    };
    const paint = () => {
      follow(target().index);
      const n = target().ev.note!;
      status.replaceChildren(h('span', { class: 'punto' }), h('span', {}, `Toca ${displayName(n)} · pistones ${valvesLabel(valvesFor(n))}`));
    };
    controls.replaceChildren(button('Ya la toqué', skip, 'peque'), button('Parar', () => renderControls(), 'fantasma peque'));
    try {
      await startListening((hd) => {
        if (mode !== 'trompeta' || step >= sounding.length) return;
        const n = target().ev.note!;
        const want = midi(n);
        if (hd.written === want) {
          view.mark(target().index, 'bien');
          skip();
        } else if (hd.written >= 54 && hd.written <= 84 && sameValves(valvesForMidi(hd.written), valvesFor(n))) {
          status.replaceChildren(h('span', {}, hd.written > want ? 'Pistones bien. Sopla más suave.' : 'Pistones bien. Un poco más de aire.'));
        } else {
          status.replaceChildren(h('span', {}, `Te oigo ${displayName(fromMidi(hd.written))}. Busca ${displayName(n)} (${valvesLabel(valvesFor(n))}).`));
        }
      });
      paint();
    } catch {
      status.replaceChildren(h('span', {}, 'No puedo usar el micrófono. Puedes tocar y pulsar «Ya la toqué».'));
      paint();
    }
  }

  function renderControls(isPlaying = false) {
    if (!isPlaying) stopAll();
    const tempoLabel = h('span', {}, `♩ = ${tempo}`);
    const slider = h('input', { type: 'range', min: 40, max: 120, step: 2, value: tempo, 'aria-label': 'Velocidad' });
    slider.addEventListener('input', () => {
      tempo = Number(slider.value);
      tempoLabel.textContent = `♩ = ${tempo}`;
    });
    const canPlay = sounding.every((e) => midi(e.ev.note!) <= MAX_PLAY_MIDI);
    if (!isPlaying) status.replaceChildren(done ? h('span', {}, '¡Completada! Puedes repetirla cuando quieras.') : h('span', {}, 'Primero escucha. Luego, los pistones. Después, tu trompeta.'));
    const items: (Node | null)[] = [
      isPlaying
        ? button('■ Parar', () => renderControls(), 'claro peque')
        : button('▶ Escuchar', () => {
            mode = 'oir';
            listen(true);
          }, 'claro peque'),
      button('🥁 Solo pulso', () => {
        mode = 'oir';
        listen(false);
      }, 'fantasma peque'),
      h('label', { class: 'deslizador' }, '🐢', slider, '🐇', tempoLabel),
      button('🎹 Con pistones', stepValves, 'turquesa peque'),
      canPlay && micSupported() ? button('🎺 Con mi trompeta', () => void stepTrumpet(), 'peque') : null,
    ];
    controls.replaceChildren(...items.filter((x): x is Node => !!x));
  }
  renderControls();
}
