// Carril de ritmo. Cada patrón se trabaja en cuatro pasos: eco, lectura con sílabas,
// palmear sin ayuda y dictado ordenando tarjetas. La corrección dice si se adelantó o se atrasó.
import { h, pressable, tap, wait } from '../ui/dom';
import { button, cat, confetti, locked, screen, show, topBar, confettiBurst } from '../ui/common';
import { renderScore } from '../ui/staff';
import { parseScore } from '../music/score';
import { CELLS, RHYTHM_LEVELS, judgeTaps, onMiddleLine, patternOnsets, patternTokens, plainKey, type RhythmLevel } from '../music/rhythm';
import { audio, chime, click, playSounding } from '../audio/player';
import { byHorn } from '../music/instrumento';
import { store } from '../store';
import { say } from '../speech';
import { inicio } from './inicio';

const TEMPO = 72;

export function ritmo(): void {
  const done = store.state.rhythmDone;
  const firstOpen = RHYTHM_LEVELS.findIndex((l) => !done[l.id]);
  const list = h('div', { class: 'lista-scroll' }, ...RHYTHM_LEVELS.map((l, i) => {
    const open = firstOpen === -1 || i <= firstOpen;
    const b = h('button', { class: 'tarjeta fila-pieza' }, h('span', { class: 'icono' }, done[l.id] ? '⭐' : open ? '🥁' : '🔒'), h('div', {}, h('b', {}, l.title), h('span', {}, l.fresh.map((c) => `${CELLS[c].name}: ${CELLS[c].syll}`).join(' · '))));
    if (!open) {
      b.style.opacity = '0.5';
      locked(b, `Primero termina «${RHYTHM_LEVELS[firstOpen].title}»`);
    } else tap(b, () => nivelRitmo(l));
    return b;
  }));
  show(screen(topBar('Ritmo', () => void inicio(), cat('toca', 60)), list));
}

const scoreOf = (p: string[]) => parseScore({ id: 'r', title: 'Ritmo', subtitle: '', group: 'ritmo', key: plainKey(), time: [4, 4], tempo: TEMPO, score: patternTokens(p) });

function nivelRitmo(level: RhythmLevel): void {
  let pi = 0;
  let phase = 0; // 0 eco · 1 lectura · 2 sin ayuda · 3 dictado
  const PHASES = ['Eco: escucha y repite', 'Lee con las sílabas', 'Ahora sin ayuda', 'Dictado: ¿qué has oído?'];
  const paper = h('div', { class: 'tarjeta papel' });
  const msg = h('div', { class: 'enunciado' });
  const pulse = h('div', { class: 'pulso' }, h('i'), h('i'), h('i'), h('i'));
  const area = h('div', { class: 'manos' });
  let timer = 0;
  const root = screen(topBar(level.title, () => ritmo(), pulse), h('div', { class: 'ritmo' }, paper, area));
  show(root, () => clearTimeout(timer));
  const beat = 60 / TEMPO;
  const latency = () => (audio().baseLatency || 0) + ((audio() as AudioContext & { outputLatency?: number }).outputLatency || 0);

  const pattern = () => level.patterns[pi];
  const drawPattern = (withSyll: boolean) => {
    const cells = h('div', { style: 'display:flex;gap:10px;justify-content:center;flex-wrap:wrap' }, ...pattern().map((c) => h('div', { class: 'ficha', style: `flex:${CELLS[c].beats} 0 auto;font-size:22px;background:var(--crema-2)` }, CELLS[c].syll)));
    paper.replaceChildren(renderScore(scoreOf(pattern()), { width: 620, s: 15 }).el, ...(withSyll ? [cells] : []));
  };

  /** Claqueta de un compás; devuelve el instante (reloj de audio) en que empieza el patrón. */
  function countIn(): number {
    const t0 = audio().currentTime + 0.2;
    for (let b = 0; b < 8; b++) click(t0 + b * beat, b % 4 === 0);
    animatePulse(t0);
    return t0 + 4 * beat;
  }
  function animatePulse(t0: number) {
    const lights = pulse.querySelectorAll('i');
    const tick = () => {
      const b = Math.floor((audio().currentTime - t0) / beat);
      lights.forEach((l, k) => l.classList.toggle('on', b >= 0 && k === b % 4));
      if (b < 8) timer = window.setTimeout(tick, 40);
      else lights.forEach((l) => l.classList.remove('on'));
    };
    tick();
  }
  const playPattern = (at: number) => patternOnsets(pattern()).forEach((o) => playSounding(byHorn(69, 57), 0.16, at + o * beat, 0.9));

  function step() {
    clearTimeout(timer);
    msg.replaceChildren(cat(phase === 3 ? 'escucha' : 'senala', 90), h('div', {}, PHASES[phase], h('small', {}, `Patrón ${pi + 1} de ${level.patterns.length}`)));
    if (phase === 3) return dictado();
    drawPattern(phase < 2);
    const pad = h('button', { class: 'btn turquesa', style: 'width:min(420px,80%);min-height:150px;font-size:34px;border-radius:40px' }, '👏 Palmea aquí');
    const startBtn = button(phase === 0 ? '▶ Escuchar y repetir' : '▶ Empezar', () => void run(), 'peque');
    area.replaceChildren(msg, pad, startBtn);
    const taps: number[] = [];
    let recording = false;
    pressable(pad);
    pad.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      if (recording) taps.push(audio().currentTime - latency());
    });
    async function run() {
      startBtn.setAttribute('disabled', '');
      taps.length = 0;
      if (phase === 0) {
        // Primero lo toca el gato; después, claqueta y le toca a ella.
        const t = audio().currentTime + 0.2;
        playPattern(t);
        await wait(4 * beat * 1000 + 500);
      }
      const start = countIn();
      recording = true;
      await wait((start - audio().currentTime + 4 * beat + 0.35) * 1000);
      recording = false;
      const res = judgeTaps(patternOnsets(pattern()).map((o) => start + o * beat), taps);
      if (res.ok) {
        confettiBurst();
        phase++;
        say(phase === 3 ? 'Ahora, un dictado.' : '¡Bien!');
        step();
      } else {
        const why = taps.length === 0 ? 'Palmea cuando acabe la claqueta: son cuatro pulsos de aviso.'
          : res.meanOffset < -0.09 ? 'Vas un poco adelantada. Espera al pulso.'
          : res.meanOffset > 0.09 ? 'Vas un poco atrasada. Sigue las luces.'
          : res.extra > 1 ? 'Te han sobrado palmadas. Mira las figuras.'
          : `Han entrado ${res.hits} de ${res.total}. Dilo con las sílabas mientras palmeas.`;
        say(`Casi. ${why}`);
        msg.replaceChildren(cat('animo', 90), h('div', {}, 'Casi', h('small', {}, why)));
        drawPattern(true);
        startBtn.removeAttribute('disabled');
      }
    }
  }

  function dictado() {
    // Se oye el patrón y se reconstruye con tarjetas: las suyas más alguna de despiste.
    const answer = pattern();
    const pool = [...new Set([...answer, ...level.fresh, 'q', 'ee'].filter((c) => CELLS[c].beats <= 4))];
    const chosen: string[] = [];
    paper.replaceChildren(h('div', { class: 'nombre-nota', style: 'font-size:38px;padding:30px' }, '🔊 ¿Qué suena?'));
    const slots = h('div', { class: 'fichas' });
    const cards = h('div', { class: 'opciones' });
    const hear = () => {
      playPattern(audio().currentTime + 0.15);
      return { ended: wait((4 * beat + 0.15) * 1000) };
    };
    const paintSlots = () => {
      const filled = chosen.reduce((s, c) => s + CELLS[c].beats, 0);
      slots.replaceChildren(...chosen.map((c) => h('div', { class: 'ficha' }, CELLS[c].syll)), ...(filled < 4 ? [h('div', { class: 'ficha', style: 'opacity:.35' }, `faltan ${4 - filled}`)] : []));
      if (filled >= 4) check();
    };
    const check = () => {
      if (chosen.join(',') === answer.join(',')) {
        chime('win');
        drawPattern(true);
        pi++;
        phase = 0;
        if (pi >= level.patterns.length) return finish();
        area.replaceChildren(msg, button('Siguiente patrón', step));
        msg.replaceChildren(cat('celebra', 90), h('div', {}, '¡Lo has oído bien!'));
      } else {
        say('Casi. Escúchalo otra vez.');
        msg.replaceChildren(cat('animo', 90), h('div', {}, 'Casi', h('small', {}, 'Escúchalo otra vez y prueba de nuevo.')));
        chosen.length = 0;
        paintSlots();
        hear();
      }
    };
    for (const c of pool) {
      const b = h('button', { class: 'tecla', style: 'padding:6px 16px;min-width:130px;font-size:22px' }, CELLS[c].syll);
      b.prepend(h('div', { style: 'width:110px;margin:0 auto' }, miniCell(c)));
      tap(b, () => {
        if (chosen.reduce((s, x) => s + CELLS[x].beats, 0) + CELLS[c].beats > 4) return;
        chosen.push(c);
        paintSlots();
      });
      cards.append(b);
    }
    area.replaceChildren(msg, slots, cards, h('div', { class: 'opciones' }, button('🔊 Otra vez', hear, 'claro peque'), button('Borrar', () => {
      chosen.length = 0;
      paintSlots();
    }, 'fantasma peque')));
    paintSlots();
    hear();
  }

  function miniCell(c: string): SVGSVGElement {
    const pad = 4 - CELLS[c].beats;
    const tokens = CELLS[c].tokens + (pad > 0 ? ' ' + (pad === 3 ? 'r:h. '.trim() : pad === 2 ? 'r:h' : 'r:q') : '');
    const view = renderScore(parseScore({ id: 'c', title: '', subtitle: '', group: 'ritmo', key: plainKey(), time: [4, 4], tempo: TEMPO, score: onMiddleLine(tokens) }), { width: 300, s: 12, showTime: false });
    return view.el;
  }

  function finish() {
    store.emit('rhythm', { level: level.id });
    confetti(root);
    say('¡Nivel de ritmo terminado!');
    area.replaceChildren(h('div', { class: 'centro-col' }, cat('celebra', 150, 'bota'), h('h1', {}, '¡Lo tienes!'), button('Seguir', () => ritmo())));
    void store.flush();
  }

  say(level.intro);
  step();
}
