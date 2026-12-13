// Carril de ritmo. Cada ritmo se trabaja en tres pasos: escuchar y repetir con las sílabas,
// palmear sin ayuda y adivinar uno que suena. Lo hecho se recuerda aunque se salga a mitad.
import { h, pressable, tap, wait } from '../ui/dom';
import { aviso, button, cat, coin, confetti, locked, screen, show, topBar, confettiBurst } from '../ui/common';
import { micSupported, startClaps, stopClaps } from '../audio/listen';
import { renderScore, type ScoreView } from '../ui/staff';
import { parseScore, type Score } from '../music/score';
import { CELLS, RHYTHM_LEVELS, judgeTaps, onMiddleLine, patternOnsets, patternTokens, plainKey, type RhythmLevel } from '../music/rhythm';
import { audio, chime, click, playSounding, resumeAudio } from '../audio/player';
import { byHorn } from '../music/instrumento';
import { rewardNow } from '../state';
import { store } from '../store';
import { hush, say } from '../speech';
import { inicio } from './inicio';

const TEMPO = 72;
const BEAT = 60 / TEMPO;

const STEPS = [
  { icon: '👂', name: 'Escucha', title: 'Escucha y repite', help: 'Primero lo toca el gato. Después cuento 4 y palmeas tú, diciendo las sílabas.' },
  { icon: '👏', name: 'Tú solo', title: 'Tú solo', help: 'Ahora sin las sílabas ni el gato. Cuento 4 y palmeas.' },
  { icon: '🔊', name: '¿Qué suena?', title: '¿Qué suena?', help: 'Escucha y ponlo con las tarjetas.' },
];

/** Por dónde va cada ritmo en este dispositivo, para seguir donde se dejó. */
interface Place {
  pi: number;
  phase: number;
}
const placeKey = (level: string) => `trompeta.ritmo.${store.profile?.id ?? ''}.${level}`;
const readPlace = (level: string): Place | null => {
  try {
    return JSON.parse(localStorage.getItem(placeKey(level)) ?? 'null');
  } catch {
    return null;
  }
};
const savePlace = (level: string, p: Place | null) => (p ? localStorage.setItem(placeKey(level), JSON.stringify(p)) : localStorage.removeItem(placeKey(level)));

/** Palmas de verdad (micrófono) o en la pantalla. Se recuerda en el dispositivo. */
const MIC_KEY = 'trompeta.ritmo.micro';
let useMic = micSupported() && localStorage.getItem(MIC_KEY) === '1';
const setMic = (on: boolean) => {
  useMic = on;
  localStorage.setItem(MIC_KEY, on ? '1' : '0');
};

const scoreOf = (p: string[]): Score => parseScore({ id: 'r', title: 'Ritmo', subtitle: '', group: 'ritmo', key: plainKey(), time: [4, 4], tempo: TEMPO, score: patternTokens(p) });

/** Una sola figura, rellenada con silencios hasta el compás, para las tarjetas. */
function miniCell(c: string, width = 300, size = 8): SVGSVGElement {
  const pad = 4 - CELLS[c].beats;
  const tokens = CELLS[c].tokens + (pad === 3 ? ' r:h.' : pad === 2 ? ' r:h' : pad === 1 ? ' r:q' : '');
  return renderScore(parseScore({ id: 'c', title: '', subtitle: '', group: 'ritmo', key: plainKey(), time: [4, 4], tempo: TEMPO, score: onMiddleLine(tokens) }), { width, s: size, showTime: false }).el;
}

export function ritmo(): void {
  const done = store.state.rhythmDone;
  const firstOpen = RHYTHM_LEVELS.findIndex((l) => !done[l.id]);
  const isOpen = (i: number) => firstOpen === -1 || i <= firstOpen;
  const card = (l: RhythmLevel, i: number, cls = '') => {
    const place = readPlace(l.id);
    const open = isOpen(i);
    const figures = l.fresh.map((c) => `${CELLS[c].name}: ${CELLS[c].syll}`).join(' · ');
    const state = done[l.id] ? h('span', { class: 'cuantas' }, '⭐ Ya lo tienes') : place ? h('span', { class: 'cuantas' }, `Vas por el ritmo ${place.pi + 1} de ${l.patterns.length}`) : h('span', { class: 'cuantas' }, `${l.patterns.length} ${l.patterns.length === 1 ? 'ritmo' : 'ritmos'}`);
    const b = h('button', { class: `tarjeta pieza-card ${cls} ${open ? '' : 'cerrada'}`, 'data-ritmo': l.id },
      h('div', { class: 'muestra' }, renderScore(scoreOf(l.patterns[0]), { width: 420, s: 10 }).el),
      h('div', { class: 'datos' }, h('b', {}, l.title), h('span', {}, figures), state),
      h('span', { class: 'abrir' }, !open ? '🔒' : done[l.id] ? 'Repetir ▶' : place ? 'Seguir ▶' : 'Empezar ▶'));
    if (!open) locked(b, `Primero termina «${RHYTHM_LEVELS[firstOpen].title}»`);
    else tap(b, () => nivelRitmo(l));
    return b;
  };
  const next = firstOpen === -1 ? null : RHYTHM_LEVELS[firstOpen];
  const list = h('div', { class: 'lista-scroll cuaderno' },
    ...(next ? [h('h2', {}, '👉 Sigue por aquí', h('small', {}, readPlace(next.id) ? 'Lo dejaste a medias' : done.r1 ? 'El siguiente ritmo' : 'Para empezar')), card(next, firstOpen, 'ahora')] : [h('h2', {}, '⭐ ¡Has terminado todos los ritmos!', h('small', {}, 'Puedes repetir el que quieras'))]),
    h('h2', {}, '🥁 Todos los ritmos'),
    ...RHYTHM_LEVELS.map((l, i) => card(l, i)));
  show(screen(topBar('Ritmo', () => void inicio(), cat('toca', 60)), list));
}

export function nivelRitmo(level: RhythmLevel): void {
  const saved = readPlace(level.id);
  let pi = Math.min(saved?.pi ?? 0, level.patterns.length - 1);
  let phase = saved?.phase ?? 0; // 0 escucha y repite · 1 tú solo · 2 ¿qué suena?
  let tries = 0;
  let timers: number[] = [];
  let busy = false;
  const later = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms));
  const stopAll = () => {
    timers.forEach(clearTimeout);
    timers = [];
    count.textContent = '';
    stopClaps();
  };

  const counter = h('span', { class: 'ritmo-cuenta' });
  const paper = h('div', { class: 'tarjeta papel' });
  const steps = h('div', { class: 'controles ritmo-pasos' });
  const msg = h('div', { class: 'enunciado guia' });
  const area = h('div', { class: 'manos' });
  const count = h('div', { class: 'cuenta-atras' });
  const root = screen(topBar(level.title, () => ritmo(), counter), h('div', { class: 'ritmo' }, paper, steps, msg, area), count);
  show(root, stopAll);

  // El reloj de la pantalla no depende del audio: si el iPad tiene el sonido dormido, las luces y
  // las palmadas siguen midiéndose bien. Los sonidos se programan traduciendo a su reloj.
  const now = () => performance.now() / 1000;
  const toAudio = (t: number) => audio().currentTime + Math.max(0, t - now());
  const latency = () => (audio().baseLatency || 0) + ((audio() as AudioContext & { outputLatency?: number }).outputLatency || 0);

  const pattern = () => level.patterns[pi];
  /** Cada «ta» dura lo que su figura (un poco menos, para que se separen), y nunca es un chasquido. */
  const playRhythm = (p: string[], t0: number) => {
    let beat = 0;
    for (const e of scoreOf(p).measures.flat()) {
      if (e.note) playSounding(byHorn(69, 57), Math.max(0.22, Math.min(1.2, e.beats * BEAT * 0.8)), toAudio(t0 + beat * BEAT), 0.9);
      beat += e.beats;
    }
  };
  /** La voz del gato acapara el audio del iPad: se calla y se despierta el sonido antes de tocar. */
  const ready = async () => {
    hush();
    await resumeAudio();
  };
  const remember = () => savePlace(level.id, { pi, phase });

  let view: ScoreView | null = null;
  let sylls: HTMLElement[] = [];
  let lights: HTMLElement[] = [];
  /** Índice de cada figura que suena (sin silencios) dentro de la partitura, y su pulso. */
  let noteAt: { index: number; beat: number }[] = [];

  function drawPaper(withSyll: boolean) {
    const sc = scoreOf(pattern());
    view = renderScore(sc, { width: 640, s: 15 });
    let beat = 0;
    noteAt = [];
    sc.measures.flat().forEach((e, index) => {
      if (e.note) noteAt.push({ index, beat });
      beat += e.beats;
    });
    sylls = pattern().map((c) => h('span', { class: 'silaba', style: `flex:${CELLS[c].beats}` }, CELLS[c].syll));
    lights = [0, 1, 2, 3].map((n) => h('i', {}, String(n + 1)));
    paper.replaceChildren(view.el, h('div', { class: 'silabas', hidden: !withSyll }, ...sylls), h('div', { class: 'pulso grande' }, ...lights));
  }

  function paintSteps() {
    counter.textContent = level.patterns.length > 1 ? `Ritmo ${pi + 1} de ${level.patterns.length}` : '';
    steps.replaceChildren(...STEPS.map((s, i) => h('div', { class: `paso ${i === phase ? 'actual' : i < phase ? 'hecho' : ''}` },
      h('span', { class: 'num' }, i < phase ? '✓' : String(i + 1)), h('span', { class: 'icono' }, s.icon), h('div', {}, h('b', {}, s.name)))));
  }
  const tell = (pose: Parameters<typeof cat>[0], big: string, small = '') => msg.replaceChildren(cat(pose, 80), h('div', {}, big, small ? h('small', {}, small) : null));

  /** Luces del pulso y cuenta atrás grande. `start` es cuándo empieza el compás que se palmea. */
  function lightsFrom(t0: number, beats: number, countIn: boolean) {
    for (let b = 0; b < beats; b++) {
      later((t0 + b * BEAT - now()) * 1000, () => {
        lights.forEach((l, k) => l.classList.toggle('on', k === b % 4));
        if (countIn) count.textContent = b < 4 ? String(4 - b) : '';
      });
    }
    later((t0 + beats * BEAT - now()) * 1000, () => {
      lights.forEach((l) => l.classList.remove('on'));
      count.textContent = '';
    });
  }
  /** Que lo toque el gato, con la figura y su sílaba encendidas mientras suenan. */
  function catPlays(t0: number) {
    playRhythm(pattern(), t0);
    noteAt.forEach(({ index, beat }) => later((t0 + beat * BEAT - now()) * 1000, () => view?.setCursor(index)));
    let at = 0;
    pattern().forEach((c, k) => {
      later((t0 + at * BEAT - now()) * 1000, () => sylls.forEach((s, j) => s.classList.toggle('on', j === k)));
      at += CELLS[c].beats;
    });
    later((t0 + 4 * BEAT - now()) * 1000, () => {
      view?.setCursor(-1);
      sylls.forEach((s) => s.classList.remove('on'));
    });
    lightsFrom(t0, 4, false);
  }

  function clapStep() {
    stopAll();
    paintSteps();
    drawPaper(phase === 0);
    tell(phase === 0 ? 'senala' : 'escucha', STEPS[phase].title, phase === 0 && pi === 0 ? `${level.intro} ${STEPS[0].help}` : STEPS[phase].help);
    const idleLabel = () => (useMic ? 'Palmea con las manos' : 'Aquí palmeas');
    const pad = h('button', { class: 'palmas apagada', 'aria-label': 'Palmea aquí' }, '👏', h('span', {}, idleLabel()));
    const micBtn = micSupported() ? button('', () => {
      if (busy) return;
      setMic(!useMic);
      paintMic();
    }, 'fantasma peque') : null;
    const paintMic = () => {
      micBtn?.replaceChildren(useMic ? '👆 Mejor en la pantalla' : '🎤 Palmas de verdad');
      pad.querySelector('span')!.textContent = idleLabel();
      pad.firstChild!.textContent = useMic ? '🎤' : '👏';
    };
    const startBtn = button('▶ Empezar', () => void run());
    const hearBtn = button('🔊 Oírlo', async () => {
      if (busy) return;
      await ready();
      catPlays(now() + 0.15);
    }, 'claro peque');
    const skip = h('div', { class: 'opciones' });
    area.replaceChildren(pad, h('div', { class: 'opciones' }, startBtn, phase === 1 ? hearBtn : null), skip, ...(micBtn ? [micBtn] : []));
    paintMic();
    const taps: number[] = [];
    let recording = false;
    pressable(pad);
    const heard = (t: number) => {
      if (!recording) return;
      taps.push(t - latency());
      pad.classList.remove('golpe');
      void pad.offsetWidth;
      pad.classList.add('golpe');
    };
    pad.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      heard(now());
    });

    async function run() {
      if (busy) return;
      busy = true;
      startBtn.setAttribute('disabled', '');
      taps.length = 0;
      noteAt.forEach(({ index }) => view?.mark(index, ''));
      await ready();
      let t = now() + 0.25;
      if (phase === 0) {
        tell('toca', 'Escucha', 'Así suena. Dilo con las sílabas.');
        catPlays(t);
        t += 4 * BEAT + 0.6;
        await wait((t - now() - 0.1) * 1000);
      }
      // El micrófono se abre después de que toque el gato: en el iPad abrirlo baja el volumen.
      if (useMic) {
        try {
          await startClaps(heard);
        } catch {
          setMic(false);
          paintMic();
          aviso('No he podido abrir el micrófono. Palmea en la pantalla.');
        }
      }
      t = Math.max(t, now() + 0.25);
      // Cuenta de 4 y, sin parar, el compás que palmea.
      tell('senala', '¡Prepárate!', 'Cuento 4 y palmeas tú.');
      // Con el micrófono, durante el compás solo hay luces: si no, oiría la claqueta como palmadas.
      for (let b = 0; b < (useMic ? 4 : 8); b++) click(toAudio(t + b * BEAT), b % 4 === 0);
      lightsFrom(t, 8, true);
      const start = t + 4 * BEAT;
      // Para las pruebas automáticas: cuándo toca cada palmada (reloj de la pantalla, en segundos).
      document.body.dataset.palmas = JSON.stringify(patternOnsets(pattern()).map((o) => start + o * BEAT + latency()));
      later((start - now()) * 1000 - 120, () => {
        recording = true;
        pad.classList.remove('apagada');
        pad.querySelector('span')!.textContent = useMic ? '¡Te escucho!' : '¡Palmea!';
        tell('escucha', '¡Ahora tú!', useMic ? 'Te escucho: palmea con las manos siguiendo las luces.' : phase === 0 ? 'Di las sílabas mientras palmeas.' : 'Mira las figuras.');
      });
      await wait((start + 4 * BEAT + 0.35 - now()) * 1000);
      if (!root.isConnected) return;
      recording = false;
      busy = false;
      stopClaps();
      pad.classList.add('apagada');
      pad.querySelector('span')!.textContent = idleLabel();
      startBtn.removeAttribute('disabled');
      judge(start);
    }

    function judge(start: number) {
      const expected = patternOnsets(pattern()).map((o) => start + o * BEAT);
      const res = judgeTaps(expected, taps);
      // Se encienden las figuras que han entrado; las demás se quedan como estaban.
      expected.forEach((e, k) => {
        const hit = taps.some((t) => Math.abs(t - e) <= 0.19);
        if (hit && noteAt[k]) view?.mark(noteAt[k].index, 'bien');
      });
      if (res.ok) {
        confettiBurst();
        chime('ok');
        say('¡Muy bien!');
        tell('celebra', '¡Muy bien!', phase === 0 ? 'Ahora, sin ayuda.' : 'Ahora, a adivinar uno.');
        startBtn.setAttribute('disabled', '');
        phase++;
        tries = 0;
        remember();
        later(1600, () => (phase === 2 ? dictado() : clapStep()));
        return;
      }
      if (useMic && taps.length === 0) {
        // El micrófono puede no oír: eso no cuenta como intento.
        tell('animo', 'No te he oído', 'Palmea más fuerte o más cerca del iPad. También puedes palmear en la pantalla.');
        startBtn.replaceChildren('↻ Otra vez');
        return;
      }
      tries++;
      const why = taps.length === 0 ? 'No he oído palmadas. Palmea en el botón grande cuando acabe la cuenta.'
        : res.meanOffset < -0.09 ? 'Vas un poco deprisa. Espera a cada luz.'
        : res.meanOffset > 0.09 ? 'Vas un poco tarde. Palmea justo con la luz.'
        : res.extra > 1 ? 'Ha habido palmadas de más. Mira cuántas figuras hay.'
        : `Han entrado ${res.hits} de ${res.total}: las que se han puesto verdes.`;
      say(`Casi. ${why}`);
      tell('animo', 'Casi', why);
      drawSyllablesIfStuck();
      startBtn.replaceChildren('↻ Otra vez');
      if (tries >= 3) skip.replaceChildren(button('Pasar al siguiente paso', () => {
        phase++;
        tries = 0;
        remember();
        phase === 2 ? dictado() : clapStep();
      }, 'fantasma peque'));
    }
    /** Si cuesta sin ayuda, vuelven las sílabas para apoyarse. */
    function drawSyllablesIfStuck() {
      if (phase === 1 && tries >= 2) paper.querySelector<HTMLElement>('.silabas')!.hidden = false;
    }
  }

  function dictado() {
    stopAll();
    phase = 2;
    paintSteps();
    tell('escucha', '¿Qué suena?', 'Escucha y elige las tarjetas en orden. Puedes oírlo las veces que quieras.');
    const answer = pattern();
    const pool = [...new Set([...answer, ...level.fresh, 'q', 'ee'].filter((c) => CELLS[c].beats <= 4))];
    const chosen: string[] = [];
    const slots = h('div', { class: 'huecos' });
    paper.replaceChildren(h('div', { class: 'nombre-nota', style: 'font-size:30px;padding:8px' }, '🔊 ¿Qué ritmo suena?'), slots);
    const hear = async () => {
      if (busy) return;
      busy = true;
      await ready();
      playRhythm(answer, now() + 0.15);
      later((4 * BEAT + 0.3) * 1000, () => (busy = false));
    };
    const filled = () => chosen.reduce((s, c) => s + CELLS[c].beats, 0);
    const paint = () => {
      const empty = Array.from({ length: 4 - filled() }, () => h('div', { class: 'hueco vacio', style: 'flex:1' }));
      slots.replaceChildren(...chosen.map((c) => h('div', { class: 'hueco', style: `flex:${CELLS[c].beats}` }, miniCell(c, 200, 8), h('span', {}, CELLS[c].syll))), ...empty);
      if (filled() >= 4) check();
    };
    const check = () => {
      if (chosen.join(',') === answer.join(',')) {
        chime('win');
        confettiBurst();
        say('¡Lo has oído bien!');
        tries = 0;
        pi++;
        phase = 0;
        if (pi >= level.patterns.length) return finish();
        remember();
        tell('celebra', '¡Lo has oído bien!', `Ahora el ritmo ${pi + 1} de ${level.patterns.length}.`);
        area.replaceChildren(button('Siguiente ritmo ▶', clapStep));
        return;
      }
      // Se quedan las tarjetas que ya estaban bien; se quitan desde la primera distinta.
      let keep = 0;
      while (keep < chosen.length && chosen[keep] === answer[keep]) keep++;
      chosen.length = keep;
      say('Casi. Escúchalo otra vez.');
      tell('animo', 'Casi', keep ? `Las ${keep === 1 ? 'primera está bien' : `${keep} primeras están bien`}. Escucha el resto.` : 'Escúchalo otra vez y prueba de nuevo.');
      later(600, () => {
        paint();
        void hear();
      });
    };
    const cards = h('div', { class: 'opciones tarjetas-ritmo' }, ...pool.map((c) => {
      const b = h('button', { class: 'tecla tarjeta-ritmo' }, miniCell(c, 160, 7), h('span', {}, CELLS[c].syll));
      tap(b, () => {
        if (filled() + CELLS[c].beats > 4) {
          tell('animo', 'No cabe', `Esa dura ${CELLS[c].beats} pulsos y quedan ${4 - filled()}.`);
          return;
        }
        chosen.push(c);
        paint();
      });
      return b;
    }));
    area.replaceChildren(cards, h('div', { class: 'opciones' }, button('🔊 Oírlo otra vez', hear), button('Borrar', () => {
      chosen.length = 0;
      paint();
    }, 'fantasma peque')));
    paint();
    later(400, () => void hear());
  }

  function finish() {
    stopAll();
    const won = rewardNow(store.state, 'rhythm');
    store.emit('rhythm', { level: level.id });
    savePlace(level.id, null);
    void store.flush();
    confetti(root);
    say('¡Ritmo terminado!');
    const idx = RHYTHM_LEVELS.indexOf(level);
    const next = RHYTHM_LEVELS[idx + 1];
    steps.replaceChildren();
    msg.replaceChildren();
    paper.replaceChildren(h('div', { class: 'centro-col' }, cat('celebra', 150), h('h1', {}, '¡Lo tienes!'),
      won ? h('p', { class: 'premio chico' }, coin(), ` +${won}`) : null));
    area.replaceChildren(h('div', { class: 'opciones' }, ...(next ? [button(`${next.title} ▶`, () => nivelRitmo(next))] : []), button('Ver todos los ritmos', () => ritmo(), 'claro')));
  }

  say(level.intro);
  if (phase === 2) dictado();
  else clapStep();
}
