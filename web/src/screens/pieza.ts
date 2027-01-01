// Partitura en tres pasos: 1 escucharla, 2 hacerla con los pistones, 3 tocarla. Siempre hay uno
// recomendado, pero se puede entrar en cualquiera. Tocando una nota se oye y se ve cómo se hace.
import { h, tap } from '../ui/dom';
import { pet, hornIcon, button, cat, coin, confetti, follow as whilePlaying, screen, show, topBar, type Pose } from '../ui/common';
import { renderScore, type ScoreView } from '../ui/staff';
import { createValves } from '../ui/valves';
import { beatsAt, timeAt, timeline, type Score, type TimedEv } from '../music/score';
import { instrumentNow } from '../music/instrumento';
import { displayName, midi, soundingMidi } from '../music/notes';
import { sameValves, soundingWith, valvesFor, valvesLabel } from '../music/fingerings';
import { playSequence, playWritten, resumeAudio, unlockAudio, type Playing, type SeqItem } from '../audio/player';
import { startListening, stopListening } from '../audio/listen';
import { createAfinador } from '../ui/afinador';
import { oido, type Oido } from '../ui/oido';
import { advice, classify } from '../music/afinacion';
import { MAX_PLAY_MIDI } from '../music/curriculum';
import { PIECE_NUMBERING, rewardNow, type PieceStep } from '../state';
import { store } from '../store';
import { hush, say } from '../speech';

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
  // Una nota ligada se ataca una vez y dura lo que suman las dos.
  const sounding = events.filter((e) => e.ev.note && !e.tiedOn);
  const lengthOf = (e: TimedEv) => {
    let beats = e.ev.beats;
    for (let k = events.indexOf(e) + 1; k < events.length && events[k].tiedOn; k++) beats += events[k].ev.beats;
    return beats;
  };
  /** Al volver atrás en una repetición, la segunda vuelta empieza limpia. */
  const rewind = (from: TimedEv | undefined, to: TimedEv | undefined) => {
    if (!from || !to || to.index > from.index) return;
    for (const e of events) if (e.index >= to.index && e.index <= from.index) view.mark(e.index, '');
  };
  let resumePos = 0; // compás (en el orden de tocar) donde seguir tras «Parar»
  let runId = 0; // cada escucha nueva invalida la anterior mientras se prepara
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

  let earNow: Oido | null = null;
  let tunerNow: { destroy(): void } | null = null;
  const stopAll = () => {
    runId++;
    earNow?.destroy();
    tunerNow?.destroy();
    earNow = tunerNow = null;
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

  // Solo se mueve la partitura cuando la nota se sale de la zona central: así no baila en cada nota.
  // En un salto atrás (repetición, D.S. al Fine) o hacia una nota fuera de la pantalla, se mueve al
  // instante: el desplazamiento suave tardaba y la música seguía sonando.
  let shown = -1;
  const reveal = (index: number, instant = false) => {
    const g = view.el.querySelector(`[data-i="${index}"]`);
    if (!g) return;
    const r = g.getBoundingClientRect();
    const vh = window.innerHeight || 800;
    const jump = index < shown || r.bottom < 0 || r.top > vh;
    if (instant || r.top < vh * 0.12 || r.bottom > vh * 0.62) g.scrollIntoView({ block: 'center', behavior: instant || jump ? 'auto' : 'smooth' });
  };
  const follow = (index: number, instant = false, scroll = true) => {
    view.setCursor(index);
    if (scroll) reveal(index, instant);
    shown = index;
  };
  /** Espera a que la página deje de moverse (como mucho 1,2 s). */
  const settle = () =>
    new Promise<void>((done) => {
      let last = -1;
      let still = 0;
      const t0 = performance.now();
      const check = () => {
        const y = window.scrollY + (paper.closest('.pantalla')?.scrollTop ?? 0);
        still = y === last ? still + 1 : 0;
        last = y;
        if (still >= 6 || performance.now() - t0 > 1200) done();
        else requestAnimationFrame(check);
      };
      requestAnimationFrame(check);
    });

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
      if (step === 'oir') store.emit('heard', { piece: key, secs, nb: PIECE_NUMBERING });
      else {
        won = rewardNow(store.state, 'piece');
        store.emit('piece', { piece: key, mode: step, secs, nb: PIECE_NUMBERING });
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
    else if (step !== 'oir' && finishedNow) status.append(h('div', { class: 'hucha-llena' }, `🐷 La hucha del ${pet()} está llena por hoy. ¡Mañana vuelve a dar monedas!`));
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

  // Escuchar a tempo: primero se coloca la partitura, luego un compás de claqueta y la pieza, todo en
  // una sola secuencia (en el iPad, un único audio: así el pulso no baila). Se puede parar y seguir.
  async function listen(fromPos = 0) {
    stopAll();
    const run = runId;
    mode = 'oir';
    const evs = timeline(score, fromPos);
    if (!evs.length) return;
    const heard = withSound;
    listenControls(true);
    follow(evs[0].index, true);
    view.setCursor(-1);
    hush(); // la voz del gato acapara el audio del iPad
    await Promise.all([settle(), resumeAudio()]);
    if (run !== runId) return;
    const beat = 60 / tempo;
    const lead = timeAt(score, evs[0].measure)[0];
    const total = evs[evs.length - 1].start + evs[evs.length - 1].ev.beats;
    const items: SeqItem[] = [];
    for (let b = 0; b < lead; b++) items.push({ at: b * beat, click: b === 0 ? 'fuerte' : 'flojo' });
    if (heard) {
      for (const e of evs) if (e.ev.note && !e.tiedOn) items.push({ at: (lead + e.start) * beat, midi: soundingMidiOf(e), dur: Math.max(0.12, lengthOf(e) * beat * 0.92) });
    } else {
      // Solo el pulso: un clic en cada tiempo, con el primero de cada compás más fuerte.
      const seen = new Set<number>();
      for (const e of evs) {
        if (seen.has(e.pos)) continue;
        seen.add(e.pos);
        const inBar = evs.filter((x) => x.pos === e.pos).reduce((sum, x) => sum + x.ev.beats, 0);
        const full = beatsAt(score, e.measure);
        const offset = Math.max(0, full - inBar); // anacrusa: empieza a mitad de compás
        for (let b = Math.ceil(offset - 1e-6); b < full - 1e-6; b++) items.push({ at: (lead + e.start + b - offset) * beat, click: b === 0 ? 'fuerte' : 'flojo' });
      }
    }
    const seq = await playSequence(items, 0.2);
    if (run !== runId) return seq.stop();
    playing.push({ stop: seq.stop, ended: Promise.resolve() });
    const startAt = seq.start + lead * beat; // cuándo suena la primera nota (reloj de performance.now, s)
    let lastBeat = -99;
    let pos = fromPos;
    let ahead = -1;
    const tick = () => {
      if (run !== runId) return;
      const now = (performance.now() / 1000 - startAt) / beat;
      const b = Math.floor(now + lead + 1e-3);
      if (b !== lastBeat) {
        lastBeat = b;
        pulse.querySelectorAll('i').forEach((i, k) => i.classList.toggle('on', k === ((b % lead) + lead) % lead));
        count.textContent = b < lead ? String(lead - Math.max(0, b)) : '';
      }
      if (now >= 0) {
        let cur: TimedEv | undefined;
        for (const e of evs) if (e.start <= now + 1e-3) cur = e;
        if (cur) {
          if (cur.pos !== pos) pos = cur.pos;
          resumePos = pos;
          if (cur.index === ahead) ahead = -1; // ya ha llegado al bloque que se enseñó antes
          follow(cur.index, false, ahead < 0); // mientras, la pantalla se queda en el bloque siguiente
          // Un tiempo antes de volver atrás, ya se enseña el bloque al que se vuelve.
          const next = evs[evs.indexOf(cur) + 1];
          if (next && next.index < cur.index && next.start - now < 1 && next.index !== ahead) {
            ahead = next.index;
            reveal(next.index, true);
          }
        }
      }
      if (now < total + 0.3) timer = window.setTimeout(tick, 30);
      else {
        resumePos = 0;
        if (heard) complete('oir');
        else {
          view.setCursor(-1);
          stopAll();
          mode = null;
          listenControls(false);
        }
      }
    };
    tick();
  }
  const soundingMidiOf = (e: TimedEv) => soundingMidi(midi(e.ev.note!));

  function listenControls(isPlaying: boolean) {
    tell('escucha', withSound ? 'Síguela con los ojos' : 'Solo el pulso: cántala tú', isPlaying ? 'Cuenta hasta que empiece y sigue la nota naranja.' : resumePos > 0 ? 'Puedes seguir donde lo has dejado.' : '');
    const tempoLabel = h('span', {}, `♩ = ${tempo}`);
    const slider = h('input', { type: 'range', min: 40, max: 120, step: 2, value: tempo, 'aria-label': 'Velocidad' });
    slider.addEventListener('input', () => {
      tempo = Number(slider.value);
      tempoLabel.textContent = `♩ = ${tempo}`;
    });
    // Al soltar, sigue desde el compás donde iba, a la velocidad nueva.
    slider.addEventListener('change', () => mode === 'oir' && void listen(resumePos));
    const sound = button(withSound ? '🥁 Solo el pulso' : '🎵 Con la música', () => {
      withSound = !withSound;
      void listen(mode === 'oir' ? resumePos : 0);
    }, 'fantasma peque');
    const buttons = isPlaying
      ? [button('■ Parar', () => {
          const at = resumePos;
          stopAll();
          mode = null;
          resumePos = at;
          listenControls(false);
        }, 'claro peque sonando')]
      : resumePos > 0
        ? [button('▶ Seguir desde aquí', () => void listen(resumePos), 'claro peque'), button('⟲ Desde el principio', () => {
            resumePos = 0;
            void listen(0);
          }, 'fantasma peque')]
        : [button('▶ Otra vez', () => void listen(0), 'claro peque')];
    controls.replaceChildren(back(), ...buttons, sound, h('label', { class: 'deslizador' }, '🐢', slider, '🐇', tempoLabel));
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
        rewind(t, sounding[step]);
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

  // Con el instrumento: el micrófono escucha, el afinador enseña lo lejos que está, el texto dice qué
  // cambiar, y al acertar avanza solo. Nunca cuenta fallos. Las notas repetidas se cuentan al picarlas.
  async function stepTrumpet() {
    stopAll();
    mode = 'trompeta';
    step = 0;
    const run = runId;
    const target = () => sounding[step];
    const tuner = createAfinador();
    const ear = oido();
    earNow = ear;
    tunerNow = tuner;
    const catSlot = h('span', {}, cat('escucha', 56));
    const line = h('span', {});
    const tip = h('small', { class: 'pista-mic' });
    const box = h('div', { class: 'enunciado guia tocala' }, tuner.el, catSlot, h('div', {}, ear.el, line, tip));
    let praise = 0;
    const paint = (msg?: string) => {
      follow(target().index);
      const n = target().ev.note!;
      tuner.set(midi(n));
      line.textContent = `Toca ${displayName(n)} · pistones ${valvesLabel(valvesFor(n))} · ${step + 1} de ${sounding.length}`;
      tip.textContent = msg ?? '';
      catSlot.replaceChildren(cat(msg?.startsWith('✓') ? 'celebra' : 'escucha', 56));
      if (!box.isConnected) status.replaceChildren(box);
    };
    const next = (msg?: string) => {
      step++;
      rewind(sounding[step - 1], sounding[step]);
      if (step >= sounding.length) {
        complete('trompeta');
      } else paint(msg);
    };
    controls.replaceChildren(button('Ya la toqué ⏭', () => next(), 'peque'), back());
    paint();
    tip.textContent = 'Encendiendo el micrófono…';
    try {
      await startListening((hd) => {
        if (mode !== 'trompeta' || run !== runId || step >= sounding.length) return;
        const want = midi(target().ev.note!);
        const c = classify(hd.written, want, hd.cents);
        if (hd.written === want) {
          view.mark(target().index, 'bien');
          tuner.flash();
          const tune = c === 'alta' ? ' Un pelín alta.' : c === 'baja' ? ' Un pelín baja.' : '';
          next(`✓ ¡Bien! ${['Esa es.', 'Perfecta.', '¡Muy bien!'][praise++ % 3]}${tune}`);
        } else if (hd.written >= 40 && hd.written <= 90) {
          view.mark(target().index, 'casi');
          tip.textContent = advice(c, hd.written, want);
        }
      }, undefined, { repeat: true, onPitch: (f) => mode === 'trompeta' && run === runId && tuner.push(f) });
      if (mode !== 'trompeta' || run !== runId) return stopListening(); // ha vuelto atrás mientras se pedía permiso
      tip.textContent = `Te escucho. Toca la nota del centro: el ${pet()} sube si va aguda y baja si va grave.`;
    } catch {
      if (mode !== 'trompeta') return;
      tip.textContent = 'No puedo usar el micrófono. Puedes tocar y pulsar «Ya la toqué».';
    }
  }

  choose();
}
