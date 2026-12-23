// Partitura en tres pasos: 1 escucharla, 2 hacerla con los pistones, 3 tocarla. Siempre hay uno
// recomendado, pero se puede entrar en cualquiera. Tocando una nota se oye y se ve cómo se hace.
import { h, tap } from '../ui/dom';
import { hornIcon, button, cat, coin, confetti, follow as whilePlaying, screen, show, topBar, type Pose } from '../ui/common';
import { renderScore, type ScoreView } from '../ui/staff';
import { createValves } from '../ui/valves';
import { timeline, type Score, type TimedEv } from '../music/score';
import { instrumentNow } from '../music/instrumento';
import { displayName, fromMidi, midi } from '../music/notes';
import { sameValves, soundingWith, valvesFor, valvesForMidi, valvesLabel } from '../music/fingerings';
import { audio, click, playWritten, unlockAudio, type Playing } from '../audio/player';
import { startListening, stopListening } from '../audio/listen';
import { MAX_PLAY_MIDI } from '../music/curriculum';
import { rewardNow, type PieceStep } from '../state';
import { store } from '../store';
import { say } from '../speech';

export interface PieceOptions {
  score: Score;
  title?: string;
  tempo?: number;
  doneKey?: string; // clave con la que se apunta como completada
  onExit: () => void;
}

export function pieza(opts: PieceOptions): void {
  const { score } = opts;
  const events = timeline(score);
  const sounding = events.filter((e) => e.ev.note);
  let tempo = opts.tempo ?? score.tempo;
  const key = opts.doneKey ?? score.id;
  let mode: PieceStep | null = null; // null = eligiendo paso
  let withSound = true;
  let view: ScoreView;
  let timer = 0;
  let playing: Playing[] = [];
  let step = 0; // posición dentro de `sounding` en los modos paso a paso
  const started = Date.now();
  const finished = new Set<PieceStep>(); // en esta visita, para no apuntarlo dos veces

  const paper = h('div', { class: 'tarjeta papel-partitura' });
  const controls = h('div', { class: 'controles' });
  const status = h('div', { class: 'oyendo', style: 'justify-content:center' });
  const pulse = h('div', { class: 'pulso' }, ...Array.from({ length: score.time[0] }, () => h('i')));
  const count = h('div', { class: 'cuenta-atras' });
  const root = screen(topBar(opts.title ?? score.title, () => opts.onExit(), pulse), paper, status, controls, count);

  const stopAll = () => {
    clearTimeout(timer);
    playing.forEach((p) => p.stop());
    playing = [];
    stopListening();
    count.textContent = '';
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

  const steps = () => store.state.pieceSteps[key] ?? [];
  const canPlay = sounding.every((e) => midi(e.ev.note!) <= MAX_PLAY_MIDI);
  const STEPS: { id: PieceStep; icon: string | Node; name: string; small: string; go: () => unknown }[] = [
    { id: 'oir', icon: '👂', name: 'Escucha', small: 'Síguela con los ojos', go: () => listen() },
    { id: 'pistones', icon: '🎹', name: 'Pistones', small: 'Nota a nota, sin prisa', go: () => stepValves() },
    ...(canPlay ? [{ id: 'trompeta' as const, icon: hornIcon(), name: 'Tócala', small: `Con tu ${instrumentNow()}`, go: () => stepTrumpet() }] : []),
  ];
  /** El paso que falta después del último hecho; si no hay, el primero que falte. */
  const nextStep = () => {
    const missing = STEPS.filter((s) => !steps().includes(s.id));
    const last = STEPS.reduce((m, s, i) => (steps().includes(s.id) ? i : m), -1);
    return missing.find((s) => STEPS.indexOf(s) > last) ?? missing[0];
  };

  const tell = (pose: Pose, text: string, small = '') =>
    status.replaceChildren(h('div', { class: 'enunciado guia' }, cat(pose, 64), h('div', {}, text, small ? h('small', {}, small) : null)));

  function complete(step: PieceStep) {
    let won = 0;
    const finishedNow = !finished.has(step);
    if (!finished.has(step)) {
      finished.add(step);
      const secs = Math.round((Date.now() - started) / 1000);
      if (step === 'oir') store.emit('heard', { piece: key, secs });
      else {
        won = rewardNow(store.state, 'piece');
        store.emit('piece', { piece: key, mode: step, secs });
      }
      void store.flush();
    }
    stopAll();
    mode = null;
    view.setCursor(-1);
    const next = nextStep();
    const text = step === 'oir' ? '¡Ya la has escuchado!' : '¡De principio a fin!';
    if (step !== 'oir') confetti(root);
    const small = next ? `Ahora: ${next.name.toLowerCase()}.` : 'Ya has hecho todos los pasos. ¡Esta pieza es tuya!';
    tell('celebra', text, small);
    if (won) status.append(h('div', { class: 'premio chico' }, `+${won} `, coin()));
    else if (step !== 'oir' && finishedNow) status.append(h('div', { class: 'hucha-llena' }, '🐷 La hucha del gato está llena por hoy. ¡Mañana vuelve a dar monedas!'));
    say(`${text} ${small}`);
    paintSteps();
  }

  /** Los pasos en grande: hecho (✓), el que toca ahora (resaltado) y los demás. */
  function paintSteps() {
    const next = nextStep();
    controls.replaceChildren(...STEPS.map((s, i) => {
      const done = steps().includes(s.id);
      const b = h('button', { class: `paso${done ? ' hecho' : ''}${s === next ? ' actual' : ''}`, 'data-paso': s.id },
        h('span', { class: 'num' }, done ? '✓' : String(i + 1)),
        h('span', { class: 'icono' }, s.icon),
        h('span', { class: 'texto' }, h('b', {}, s.name), h('small', {}, s.small)));
      tap(b, () => {
        void unlockAudio();
        whilePlaying(b, s.go());
      });
      return b;
    }));
  }

  function choose() {
    stopAll();
    mode = null;
    view.setCursor(-1);
    const next = nextStep();
    tell('senala', next ? (steps().length ? `Sigue con «${next.name}»` : 'Empieza por «Escucha»') : '¡Esta ya es tuya! Repite lo que quieras', 'O toca una nota para oírla.');
    paintSteps();
  }
  const back = () => button('← Pasos', choose, 'fantasma peque');

  // Una nota suelta: se oye y se dice cómo se hace. Solo cuando no está sonando ni tocando.
  paper.addEventListener('click', (ev) => {
    if (mode) return;
    let best: TimedEv | undefined;
    let dist = 60;
    for (const e of sounding) {
      const r = view.el.querySelector(`[data-i="${e.index}"]`)!.getBoundingClientRect();
      const dx = Math.max(r.left - ev.clientX, 0, ev.clientX - r.right);
      const dy = Math.max(r.top - ev.clientY, 0, ev.clientY - r.bottom);
      const d = Math.hypot(dx, dy);
      if (d < dist) {
        dist = d;
        best = e;
      }
    }
    if (!best) return;
    void unlockAudio();
    const n = best.ev.note!;
    playing.forEach((p) => p.stop());
    playing = [playWritten(midi(n), 0.9)];
    view.setCursor(best.index);
    tell('escucha', displayName(n), `Pistones: ${valvesFor(n).length ? valvesLabel(valvesFor(n)) : 'ninguno, al aire'}`);
  });

  // Escuchar a tempo, con claqueta de un compás y pulso visible.
  function listen() {
    stopAll();
    view.setCursor(-1);
    mode = 'oir';
    const c = audio();
    const beat = 60 / tempo;
    const lead = score.time[0];
    const t0 = c.currentTime + 0.15;
    for (let b = 0; b < lead; b++) click(t0 + b * beat, b === 0);
    const start = t0 + lead * beat;
    const heard = withSound;
    if (heard) for (const e of sounding) playing.push(playWritten(midi(e.ev.note!), Math.max(0.12, e.ev.beats * beat * 0.92), start + e.start * beat));
    const total = events.length ? events[events.length - 1].start + events[events.length - 1].ev.beats : 0;
    let lastBeat = -99;
    const tick = () => {
      const pos = (c.currentTime - start) / beat;
      const b = Math.floor(pos + lead + 1e-3);
      if (b !== lastBeat) {
        lastBeat = b;
        pulse.querySelectorAll('i').forEach((i, k) => i.classList.toggle('on', k === ((b % lead) + lead) % lead));
        count.textContent = b < lead ? String(lead - Math.max(0, b)) : '';
      }
      if (pos >= 0) {
        let cur: TimedEv | undefined;
        for (const e of events) if (e.start <= pos + 1e-3) cur = e;
        if (cur) follow(cur.index);
      }
      if (pos < total + 0.3) timer = window.setTimeout(tick, 30);
      else if (heard) complete('oir');
      else {
        view.setCursor(-1);
        stopAll();
        mode = null;
        listenControls(false);
      }
    };
    tick();
    listenControls(true);
  }

  function listenControls(isPlaying: boolean) {
    tell('escucha', withSound ? 'Síguela con los ojos' : 'Solo el pulso: cántala tú', 'Cuenta hasta que empiece y sigue la nota naranja.');
    const tempoLabel = h('span', {}, `♩ = ${tempo}`);
    const slider = h('input', { type: 'range', min: 40, max: 120, step: 2, value: tempo, 'aria-label': 'Velocidad' });
    slider.addEventListener('input', () => {
      tempo = Number(slider.value);
      tempoLabel.textContent = `♩ = ${tempo}`;
    });
    // Al soltar, vuelve a empezar a la velocidad nueva: así se nota que ha cambiado.
    slider.addEventListener('change', () => isPlaying && listen());
    const sound = button(withSound ? '🥁 Solo el pulso' : '🎵 Con la música', () => {
      withSound = !withSound;
      listen();
    }, 'fantasma peque');
    controls.replaceChildren(back(),
      isPlaying
        ? button('■ Parar', () => {
            stopAll();
            mode = null;
            view.setCursor(-1);
            listenControls(false);
          }, 'claro peque sonando')
        : button('▶ Otra vez', listen, 'claro peque'),
      sound, h('label', { class: 'deslizador' }, '🐢', slider, '🐇', tempoLabel));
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
          complete('pistones');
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
    controls.replaceChildren(valves.el, blow, back());
    paint();
  }

  // Con la trompeta: el micrófono escucha y el cursor avanza cuando suena la nota. Nunca cuenta fallos.
  async function stepTrumpet() {
    let micOn = false;
    stopAll();
    mode = 'trompeta';
    step = 0;
    const target = () => sounding[step];
    const skip = () => {
      step++;
      if (step >= sounding.length) {
        complete('trompeta');
      } else paint();
    };
    const paint = () => {
      follow(target().index);
      const n = target().ev.note!;
      status.replaceChildren(...(micOn ? [h('span', { class: 'punto' })] : []), h('span', {}, `Toca ${displayName(n)} · pistones ${valvesLabel(valvesFor(n))}`));
    };
    controls.replaceChildren(button('Ya la toqué', skip, 'peque'), back());
    tell('escucha', 'Encendiendo el micrófono…');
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
      if (mode !== 'trompeta') return stopListening(); // ha vuelto atrás mientras se pedía permiso
      micOn = true;
      paint();
    } catch {
      if (mode !== 'trompeta') return;
      status.replaceChildren(h('span', {}, 'No puedo usar el micrófono. Puedes tocar y pulsar «Ya la toqué».'));
    }
  }

  choose();
}
