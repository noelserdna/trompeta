// Una sesión de juego: 10–12 preguntas cortas, error que enseña, y al final «ahora tócalo».
import { h, tap, wait } from '../ui/dom';
import { pet, hornIcon, button, cat, confetti, pickOne, roundButton, screen, show, speaker, confettiBurst, coin } from '../ui/common';
import { renderNotes } from '../ui/staff';
import { createValves } from '../ui/valves';
import { nameKeyboard } from '../games/keyboard';
import { tocar } from '../games/tocar';
import { fullName, midiOf, nameOf, noteOf, placeWords, spokenFull, teacherLabel, valvesTag, valvesText } from '../games/words';
import { buildSession, easyQuestion, type Question, type Target } from '../engine';
import { store, uid } from '../store';
import { dayOf, getItem, levelDone, rewardNow } from '../state';
import { playable, type Skill } from '../music/curriculum';
import { displayName, fromMidi, fromShown, LETTER_NAMES, midi, note as mkNote, noteAtStep, parseNote, noteId, shown, staffStep, type Accidental, type Note } from '../music/notes';
import { byHorn, instrumentNow, ofTeacher, theHorn } from '../music/instrumento';
import { sameValveNotes, sameValves, soundingWith, valvesFor, valvesLabel, type Valves } from '../music/fingerings';
import { chime, playWritten, sfx } from '../audio/player';
import { stopListening } from '../audio/listen';
import { say, afterSpeech } from '../speech';

export interface SessionOptions extends Target {
  title: string;
  refuerzo?: string; // clave del refuerzo del gato que se está haciendo
  onExit: () => void;
}

// Solo para las pruebas automáticas: deja a la vista qué pregunta hay en pantalla.
const debug = () => localStorage.getItem('trompeta.debug') === '1';

/** ¿Sube de `a` a `b`? Si comparten sitio en el papel (Mi♭ y Mi), decide la alteración. */
const goesUp = (a: string, b: string) => (staffStep(noteOf(b)) - staffStep(noteOf(a)) || midiOf(b) - midiOf(a)) > 0;

const PRAISE = ['¡Eso es!', '¡La tienes!', '¡Muy bien pensado!', '¡Así se hace!', '¡Qué oído!'];
const PRAISE_RETRY = ['¡Ahora sí! La has sacado.', '¡Bien! A la segunda también vale.', '¡Eso! Lo has pensado mejor.'];

export function sesion(opts: SessionOptions): void {
  const sid = uid();
  const started = Date.now();
  const st = store.state;
  const queue: Question[] = buildSession(st, opts);
  const levelWasDone = opts.level ? levelDone(st, opts.level) : true;
  let idx = 0;
  let wrongStreak = 0;
  const practiced = new Set<string>();
  const struggled = new Set<string>();
  let current: { stop?: () => void } = {};
  let sayAgain = '';

  const bar = h('i');
  const body = h('div', { style: 'flex:1;display:flex;flex-direction:column;min-height:0' });
  const root = screen(
    h('div', { class: 'barra-sup' },
      roundButton('✕', 'Salir', () => {
        finishEvents();
        opts.onExit();
      }),
      h('div', { class: 'progreso' }, bar),
      speaker(() => sayAgain),
    ),
    body,
  );
  show(root, () => {
    current.stop?.();
    stopListening();
  });

  const known = () => store.state.introduced;
  const withAcc = (q?: string) => [...known(), ...(q ? [q] : [])].some((n) => shown(parseNote(n)).acc !== 0);

  let sessionLogged = false;
  let won = 0; // monedas ganadas en esta sesión, para enseñarlas al despedirse
  function finishEvents() {
    if (sessionLogged || idx === 0) return;
    sessionLogged = true;
    won += rewardNow(store.state, 'session');
    store.emit('session', { sid, title: opts.title, level: opts.level?.id ?? null, n: idx, planned: queue.length, secs: Math.round((Date.now() - started) / 1000), ...(opts.refuerzo ? { refuerzo: opts.refuerzo } : {}) });
  }

  function prompt(text: string, small = ''): HTMLElement {
    sayAgain = text;
    say(text);
    return h('div', { class: 'enunciado' }, h('div', {}, text, small ? h('small', {}, small) : null));
  }

  /** Hoja inferior: acierto (se va sola) o «casi» (explica y deja reintentar). */
  function sheet(kind: 'bien' | 'casi', text: string, small: string, actions: HTMLElement[]): HTMLElement {
    const el = h('div', { class: `hoja ${kind}` }, cat(kind === 'bien' ? 'celebra' : 'animo', 110), h('div', { class: 'texto' }, text, small ? h('small', {}, small) : null), h('div', { class: 'acciones' }, ...actions));
    root.append(el);
    return el;
  }

  function next() {
    idx++;
    bar.style.width = `${Math.min(100, (idx / Math.max(queue.length, 1)) * 100)}%`;
    if (idx >= queue.length) end();
    else render();
  }

  function record(q: Extract<Question, { item: string }>, ok: boolean, ms: number, gave?: string) {
    practiced.add(q.note);
    if (!ok) struggled.add(q.note);
    if (q.retry) return; // el reintento con ayuda es para aprender, no para puntuar
    const src = opts.refuerzo ? 'refuerzo' : opts.level ? 'nivel' : opts.review ? 'repaso' : 'deberes';
    store.emit('answer', { item: q.item, ok, ms: Math.round(ms), helped: q.help, gave: gave ?? null, sid, src, pos: idx, boxBefore: getItem(store.state, q.item).box });
  }

  /** Tras un fallo: la nota vuelve un poco después, y si van dos seguidos, entra una fácil. */
  function afterWrong(q: Extract<Question, { item: string }>) {
    wrongStreak++;
    const soon = queue.slice(idx + 1, idx + 5).some((x) => 'item' in x && x.item === q.item);
    if (!soon) queue.splice(Math.min(queue.length, idx + 3), 0, { ...q, help: false, retry: false });
    if (wrongStreak >= 2) {
      const easy = easyQuestion(store.state, q.item);
      if (easy) queue.splice(idx + 1, 0, easy);
      const following = queue[idx + (easy ? 2 : 1)];
      if (following && 'item' in following) following.help = true;
      wrongStreak = 0;
    }
  }

  function celebrate(q: Extract<Question, { item: string }> | null, after: () => void, ms = 1150) {
    wrongStreak = 0;
    confettiBurst(); // sin sonido: lo que tiene que oírse es la nota
    const s = sheet('bien', pickOne(q?.retry ? PRAISE_RETRY : PRAISE), '', []);
    setTimeout(() => {
      s.remove();
      after();
    }, ms);
  }

  function render() {
    current.stop?.();
    current = {};
    root.querySelectorAll('.hoja').forEach((x) => x.remove());
    const q = queue[idx];
    if (debug()) {
      document.body.dataset.q = JSON.stringify(q);
      if (q.kind === 'oido') document.body.dataset.a = midiOf(q.b) > midiOf(q.a) ? 'Sube' : 'Baja';
      if (q.kind === 'direccion') document.body.dataset.a = goesUp(q.a, q.b) ? 'Sube' : 'Baja';
    }
    body.replaceChildren(
      q.kind === 'aprende' ? aprende(q.note)
      : q.kind === 'leer' ? leer(q)
      : q.kind === 'pistones' ? pistones(q)
      : q.kind === 'colocar' ? colocar(q)
      : q.kind === 'oido' ? oido(q.a, q.b)
      : q.kind === 'direccion' ? direccion(q.a, q.b)
      : q.kind === 'compara' ? compara(q.a, q.b, q.skills)
      : seguido((q as { notes: string[] }).notes),
    );
  }

  // ───────── Aprende ─────────
  function aprende(id: string): HTMLElement {
    const n = parseNote(id);
    const valves = createValves();
    valves.set(valvesFor(n));
    valves.lock(true);
    const twins = sameValveNotes(midi(n)).map((m) => known().find((k) => midiOf(k) === m)).filter(Boolean) as string[];
    const levelIntro = opts.level?.notes[0] === id ? opts.level.intro : undefined;
    const text = `Esta es ${spokenFull(id, [...known(), id])}. Vive ${placeWords(id)}.`;
    const how = `Se toca ${valvesText(id)}.`;
    sayAgain = `${levelIntro ? levelIntro + ' ' : ''}${text} ${how}`;
    say(sayAgain);
    let alive = true;
    let sound: { stop(): void } | null = null;
    void afterSpeech().then(() => alive && (sound = playWritten(midi(n), 1.6)));
    current.stop = () => {
      alive = false;
      sound?.stop();
    };
    practiced.add(id);
    return h('div', { class: 'pregunta' },
      h('div', { class: 'tarjeta papel' },
        renderNotes({ notes: [n], labels: true, guides: true }).el,
        h('div', { class: 'nombre-nota' }, fullName(id, [...known(), id])),
        h('div', { class: 'etiqueta-hoja' }, `${byHorn(`En la hoja ${ofTeacher()}`, 'Posición')}: ${teacherLabel(id)}`),
      ),
      h('div', { class: 'manos' },
        h('div', { class: 'enunciado' }, cat('senala', 100), h('div', {}, `Vive ${placeWords(id)}`, h('small', {}, how + (twins.length ? ` Como ${nameOf(twins[0])}: cambia el aire.` : '')))),
        valves.el,
        h('div', { class: 'opciones' },
          button('🔊 Oírla', () => playWritten(midi(n), 1.6), 'claro peque'),
          button('Ya la tengo', () => {
            if (!known().includes(id)) store.emit('intro', { note: id });
            next();
          }),
        ),
        h('p', { style: 'font-size:20px;font-weight:700;opacity:.9;text-align:center' }, `Pon los dedos en tu ${instrumentNow()}, sin soplar.`),
      ),
    );
  }

  // ───────── Compara: dos notas que se cruzan ─────────
  function compara(a: string, b: string, skills: Skill[]): HTMLElement {
    const ks = [...known(), a, b];
    const A = fullName(a, ks);
    const B = fullName(b, ks);
    const lines: string[] = [];
    if (staffStep(parseNote(a)) === staffStep(parseNote(b))) {
      // Mismo sitio en el papel: lo que cambia es la alteración (Fa y Fa♯, Si y Si♭).
      const accWord = (id: string) => ({ 1: 'un sostenido (♯)', [-1]: 'un bemol (♭)', 0: '' } as Record<number, string>)[shown(parseNote(id)).acc];
      const withAcc = [a, b].find((id) => shown(parseNote(id)).acc !== 0);
      lines.push(`Las dos viven ${placeWords(a)}.`);
      if (withAcc) lines.push(`Mira bien si hay ${accWord(withAcc)} delante o en la armadura: entonces es ${fullName(withAcc, ks)}.`);
    } else lines.push(`${A} vive ${placeWords(a)}. ${B} vive ${placeWords(b)}.`);
    if (skills.includes('pistones')) lines.push(`${A} se toca ${valvesText(a)}; ${B}, ${valvesText(b)}.`);
    const text = `${A} y ${B} se parecen mucho. ¡Vamos a jugar a distinguirlas!`;
    sayAgain = `${text} ${lines.join(' ')}`;
    say(sayAgain);
    const card = (id: string, name: string) => h('div', { class: 'tarjeta papel', style: 'flex:1;min-width:0' },
      renderNotes({ notes: [parseNote(id)], labels: true, guides: true }).el,
      h('div', { class: 'nombre-nota' }, name),
      skills.includes('pistones') ? h('div', { class: 'etiqueta-hoja' }, `Pistones: ${valvesTag(id)}`) : null,
      button(`🔊 Oír ${name}`, () => playWritten(midiOf(id), 1.4), 'claro peque'));
    return h('div', { class: 'pregunta' },
      h('div', { style: 'display:flex;gap:16px;width:100%' }, card(a, A), card(b, B)),
      h('div', { class: 'manos' },
        h('div', { class: 'enunciado' }, cat('senala', 100), h('div', {}, text, h('small', {}, lines.join(' ')))),
        h('div', { class: 'opciones' }, button('¡Vamos!', next)),
      ),
    );
  }

  // ───────── ¿Qué nota es? ─────────
  function leer(q: Extract<Question, { kind: Skill }>): HTMLElement {
    const n = parseNote(q.note);
    const t0 = performance.now();
    const paper = h('div', { class: 'tarjeta papel' }, renderNotes({ notes: [n], labels: q.help, guides: q.help }).el);
    const seen = shown(n); // lo que se ve en el papel es lo que hay que nombrar
    const kb = nameKeyboard(withAcc(q.note), (letter, acc) => {
      kb.lock(true);
      const ok = letter === seen.letter && acc === seen.acc;
      const given = LETTER_NAMES[letter] + (acc === 1 ? '♯' : acc === -1 ? '♭' : '');
      record(q, ok, performance.now() - t0, given);
      if (ok) {
        kb.flash(letter, 'bien');
        playWritten(midi(n), 0.9);
        celebrate(q, next);
        return;
      }
      kb.flash(letter, 'casi');
      afterWrong(q);
      // Se enseñan las dos: la que dijo (naranja) y la que es (verde), y se pueden oír.
      const wrongNote = nearestWithName(letter, acc, n);
      paper.replaceChildren(renderNotes({ notes: [wrongNote, n], labels: true, colors: ['#e08a00', '#1f9e93'] }).el);
      const hear = async () => {
        playWritten(midi(wrongNote), 0.8);
        await wait(900);
        await playWritten(midi(n), 1.0).ended;
      };
      const text = `Casi. Tú dijiste ${given}; esta es ${displayName(n)}.`;
      sayAgain = text;
      say(text);
      sheet('casi', text, `${displayName(n)} vive ${placeWords(q.note)}.`, [
        button('🔊 Escucha las dos', () => ({ ended: hear() }), 'claro peque'),
        button('Otra vez', () => {
          queue[idx] = { ...q, help: true, retry: true };
          render();
        }),
      ]);
    });
    return h('div', { class: 'pregunta' }, paper, h('div', { class: 'manos' }, prompt('¿Qué nota es?'), kb.el));
  }

  /** La nota con ese nombre más cercana a la correcta, para dibujarla al lado. */
  function nearestWithName(letter: number, acc: Accidental, ref: Note): Note {
    const o = shown(ref).octave;
    const options = [o - 1, o, o + 1].map((x) => fromShown(mkNote(letter, x, acc)));
    return options.sort((a, b) => Math.abs(staffStep(a) - staffStep(ref)) - Math.abs(staffStep(b) - staffStep(ref)))[0];
  }

  // ───────── Pistones ─────────
  function pistones(q: Extract<Question, { kind: Skill }>): HTMLElement {
    const n = parseNote(q.note);
    const want = valvesFor(n);
    const t0 = performance.now();
    const valves = createValves();
    if (q.help) valves.hint(want.length ? want : null);
    const tip = h('p', { style: 'font-size:20px;font-weight:700;opacity:.9;text-align:center;min-height:26px' }, q.help ? `Pista: ${valvesText(q.note)}.` : `Primero en tu ${instrumentNow()}; luego aquí.`);
    const blow = button('💨 Soplar', () => {
      const got: Valves = valves.get();
      const ok = sameValves(got, want);
      blow.setAttribute('disabled', '');
      valves.lock(true);
      record(q, ok, performance.now() - t0, valvesLabel(got));
      if (ok) {
        playWritten(midi(n), 1.0);
        celebrate(q, next);
        return;
      }
      afterWrong(q);
      // Suena lo que sonaría de verdad con esos pistones (el «piso» más cercano).
      const sounded = soundingWith(got, midi(n));
      playWritten(sounded, 1.0);
      const text = `Casi. Con ${valvesLabel(got) === '0' ? 'el aire' : valvesLabel(got)} suena ${displayName(fromMidi(sounded))}.`;
      const fix = `${displayName(n)} se toca ${valvesText(q.note)}.`;
      sayAgain = `${text} ${fix}`;
      say(sayAgain);
      valves.set(want);
      sheet('casi', text, fix, [
        button('🔊 Oír ' + displayName(n), () => playWritten(midi(n), 1.0), 'claro peque'),
        button('Otra vez', () => {
          queue[idx] = { ...q, help: true, retry: true };
          render();
        }),
      ]);
    }, 'turquesa');
    return h('div', { class: 'pregunta' },
      h('div', { class: 'tarjeta papel' }, renderNotes({ notes: [n] }).el, h('div', { class: 'nombre-nota' }, fullName(q.note, known()))),
      h('div', { class: 'manos' }, prompt(`¿Qué pistones lleva ${fullName(q.note, known())}?`), valves.el, blow, tip),
    );
  }

  // ───────── Coloca la nota ─────────
  function colocar(q: Extract<Question, { kind: Skill }>): HTMLElement {
    const n = parseNote(q.note);
    const t0 = performance.now();
    let step: number | null = null;
    let acc: Accidental = 0;
    let done = false;
    const holder = h('div', { style: 'width:100%;touch-action:none' });
    const paper = h('div', { class: 'tarjeta papel' }, holder);
    const range = { minStep: Math.min(-2, staffStep(n) - 1), maxStep: Math.max(10, staffStep(n) + 1) };
    let staff = renderNotes({ ...range, labels: q.help });
    const placed = (): Note | null => (step === null ? null : noteAtStep(step, acc));
    const draw = (extra: Note[] = [], colors?: string[]) => {
      const p = placed();
      staff = renderNotes({ ...range, notes: [...(p ? [p] : []), ...extra], labels: q.help || extra.length > 0, colors });
      holder.replaceChildren(staff.el);
    };
    draw();
    if (debug()) {
      document.body.dataset.step = String(staffStep(n));
      (window as unknown as { __yFor: (s: number) => number }).__yFor = (s) => {
        const r = staff.el.getBoundingClientRect();
        return r.top + (staff.yOf(s) / staff.el.viewBox.baseVal.height) * r.height;
      };
    }
    const move = (ev: PointerEvent) => {
      if (done) return;
      ev.preventDefault();
      step = Math.max(range.minStep - 4, Math.min(range.maxStep + 2, staff.stepAt(ev.clientY)));
      draw();
      ready.removeAttribute('disabled');
    };
    holder.addEventListener('pointerdown', (ev) => {
      holder.setPointerCapture(ev.pointerId);
      move(ev);
    });
    holder.addEventListener('pointermove', (ev) => ev.buttons && move(ev));

    const accRow = h('div', { class: 'opciones' });
    if (withAcc(q.note)) {
      for (const [a, label] of [[-1, '♭'], [0, '♮'], [1, '♯']] as const) {
        const b = h('button', { class: `tecla alt${a === 0 ? ' sel' : ''}`, style: 'min-width:84px' }, label);
        tap(b, () => {
          if (done) return;
          acc = a;
          accRow.querySelectorAll('button').forEach((x) => x.classList.remove('sel'));
          b.classList.add('sel');
          draw();
        });
        accRow.append(b);
      }
    }
    const ready = button('¡Listo!', () => {
      const p = placed();
      if (!p || done) return;
      done = true;
      const ok = staffStep(p) === staffStep(n) && shown(p).acc === shown(n).acc;
      record(q, ok, performance.now() - t0, noteId(p));
      if (ok) {
        playWritten(midi(n), 1.0);
        celebrate(q, next);
        return;
      }
      afterWrong(q);
      draw([n], ['#e08a00', '#1f9e93']);
      const text = `Casi. Esa es ${displayName(p)}. ${displayName(n)} vive ${placeWords(q.note)}.`;
      sayAgain = text;
      say(text);
      sheet('casi', `Casi. Esa es ${displayName(p)}.`, `${displayName(n)} vive ${placeWords(q.note)}.`, [
        button('Otra vez', () => {
          queue[idx] = { ...q, help: true, retry: true };
          render();
        }),
      ]);
    }, 'turquesa');
    ready.setAttribute('disabled', '');
    return h('div', { class: 'pregunta' }, paper,
      h('div', { class: 'manos' }, prompt(`Pon ${fullName(q.note, known())} en el pentagrama`, 'Toca la línea o el espacio donde vive.'), accRow, ready),
    );
  }

  // ───────── Oído: ¿sube o baja? ─────────
  function oido(a: string, b: string): HTMLElement {
    const up = midiOf(b) > midiOf(a);
    let alive = true;
    current.stop = () => (alive = false);
    const play = async () => {
      await afterSpeech(); // si suenan a la vez que la frase, en el iPad no se oyen
      if (!alive) return;
      playWritten(midiOf(a), 0.9);
      await wait(1000);
      if (alive) await playWritten(midiOf(b), 1.1).ended;
    };
    const answer = (saidUp: boolean) => {
      if (saidUp === up) celebrate(null, next);
      else {
        void play();
        sheet('casi', `Casi. La segunda ${up ? 'sube: es más aguda' : 'baja: es más grave'}.`, 'Escúchalas otra vez.', [button('Seguir', next)]);
      }
    };
    const el = h('div', { class: 'pregunta una' },
      h('div', { class: 'manos' },
        cat('escucha', 190),
        prompt('Cierra los ojos y escucha. La segunda nota…'),
        h('div', { class: 'opciones' }, button('Sube ↗', () => answer(true), 'claro'), button('🔊 Otra vez', () => ({ ended: play() }), 'fantasma'), button('Baja ↘', () => answer(false), 'claro')),
      ),
    );
    void play(); // después de `prompt`, para que espere a esa frase
    return el;
  }

  // ───────── Dirección en el pentagrama ─────────
  function direccion(a: string, b: string): HTMLElement {
    const up = goesUp(a, b);
    const leap = Math.abs(staffStep(noteOf(b)) - staffStep(noteOf(a))) > 1;
    const answer = (saidUp: boolean) => {
      playWritten(midiOf(a), 0.7);
      setTimeout(() => playWritten(midiOf(b), 0.9), 750);
      if (saidUp === up) celebrate(null, next, 1750);
      else sheet('casi', `Casi. De la primera a la segunda, ${up ? 'sube' : 'baja'}.`, leap ? 'Da un salto.' : staffStep(noteOf(a)) === staffStep(noteOf(b)) ? 'Están en el mismo sitio: la diferencia la pone la alteración.' : 'Va al escalón de al lado.', [button('Seguir', next)]);
    };
    return h('div', { class: 'pregunta' },
      h('div', { class: 'tarjeta papel' }, renderNotes({ notes: [noteOf(a), noteOf(b)], showAccidentals: true }).el),
      h('div', { class: 'manos' }, prompt('Sin decir los nombres: ¿la música sube o baja?'), h('div', { class: 'opciones' }, button('Sube ↗', () => answer(true), 'claro'), button('Baja ↘', () => answer(false), 'claro'))),
    );
  }

  // ───────── Lee seguido ─────────
  function seguido(ids: string[]): HTMLElement {
    let pos = 0;
    let t0 = performance.now();
    const colors: (string | undefined)[] = [];
    const paper = h('div', { class: 'tarjeta papel' });
    const draw = () => paper.replaceChildren(renderNotes({ notes: ids.map(noteOf), highlight: pos < ids.length ? pos : undefined, colors }).el);
    draw();
    const kb = nameKeyboard(withAcc(), (letter, acc) => {
      const n = parseNote(ids[pos]);
      const ok = letter === shown(n).letter && acc === shown(n).acc;
      const item = `${ids[pos]}|leer`;
      practiced.add(ids[pos]);
      if (!ok) struggled.add(ids[pos]);
      store.emit('answer', { item, ok, ms: Math.round(performance.now() - t0), helped: false, gave: LETTER_NAMES[letter], sid, seguido: true });
      kb.flash(letter, ok ? 'bien' : 'casi');
      colors[pos] = ok ? '#1f9e93' : '#e08a00';
      playWritten(midi(n), 0.5);
      if (!ok) say(`Esa era ${displayName(n)}.`);
      pos++;
      t0 = performance.now();
      draw();
      if (pos >= ids.length) {
        kb.lock(true);
        setTimeout(next, ok ? 700 : 1500);
      }
    });
    return h('div', { class: 'pregunta' }, paper, h('div', { class: 'manos' }, prompt('Léelas seguidas, de izquierda a derecha'), kb.el));
  }

  // ───────── Final: «ahora tócalo» ─────────
  function end() {
    current.stop?.();
    current = {};
    finishEvents();
    root.querySelectorAll('.hoja').forEach((x) => x.remove());
    const notes = [...practiced];
    const toPlay = notes.filter(playable).sort((a, b) => Number(struggled.has(b)) - Number(struggled.has(a))).slice(0, 4);
    const levelNowDone = opts.level && !levelWasDone && levelDone(store.state, opts.level);
    if (levelNowDone) confetti(root);
    if (levelNowDone) sfx('fanfarria', 0.7);
    else chime('win');
    const text = levelNowDone ? `¡Has terminado «${opts.level!.title}»!` : '¡Buen trabajo!';
    say(`${text} Ahora, a tocarlo con ${theHorn()}.`);
    body.replaceChildren(
      h('div', { class: 'centro-col' },
        cat('celebra', 210, 'bota'),
        h('h1', {}, text),
        h('p', {}, 'Hoy has practicado:'),
        h('div', { class: 'fichas' }, ...notes.map((n) => h('div', { class: 'ficha' }, fullName(n, known())))),
        toPlay.length
          ? h('div', { class: 'opciones' }, button([hornIcon(), ' Ahora tócalo'], () => warmup(toPlay), 'turquesa'), button(`Hoy no tengo ${theHorn()}`, goodbye, 'fantasma peque'))
          : button('Seguir', goodbye),
      ),
    );
  }

  /** Antes de tocar: postura y aire, en tres dibujos. Una sola pantalla y sin sermón. */
  function warmup(toPlay: string[]) {
    say('Espalda recta, hombros flojos, y respira hondo.');
    body.replaceChildren(
      h('div', { class: 'centro-col' },
        cat('toca', 190),
        h('h1', {}, 'Antes de tocar'),
        h('div', { class: 'fichas' }, h('div', { class: 'ficha' }, '🧍 Espalda recta'), h('div', { class: 'ficha' }, '🤸 Hombros flojos'), h('div', { class: 'ficha' }, '🌬️ Respira hondo')),
        button('¡Vamos!', () => play(toPlay), 'turquesa'),
      ),
    );
  }

  function play(toPlay: string[]) {
    const game = tocar(toPlay, known(), (r) => {
      won += rewardNow(store.state, 'played');
      store.emit('played', { ...r, sid });
      current = {};
      goodbye(true);
    });
    current.stop = game.stop;
    body.replaceChildren(game.el);
  }

  function goodbye(played = false) {
    const today = store.state.sessionsByDay[dayOf(Date.now())] ?? 0;
    const tired = today >= 2;
    const text = played ? '¡Has tocado de verdad!' : '¡Hasta luego!';
    say(tired ? 'Ya está por hoy. Mañana más.' : text);
    if (played) confetti(root);
    body.replaceChildren(
      h('div', { class: 'centro-col' },
        cat(tired ? 'duerme' : 'saluda', 220),
        h('h1', {}, tired ? 'Ya está por hoy' : text),
        h('p', {}, tired ? 'Tu cabeza y tus labios aprenden mientras descansan. ¡Mañana más!' : played ? `Eso es lo que más enseña: ${theHorn()} en las manos.` : `La próxima vez, con ${theHorn()}.`),
        won ? h('div', { class: 'premio' }, h('img', { class: 'hucha-img', src: '/arte/hucha.webp', alt: '' }), h('div', {}, h('span', { class: 'premio-fila' }, `+${won} `, coin()), h('small', {}, 'para tu gato'))) : h('p', { class: 'hucha-llena' }, h('img', { class: 'hucha-img peque', src: '/arte/hucha.webp', alt: '' }), 'La hucha del gato está llena por hoy. ¡Mañana vuelve a dar monedas!'),
        h('div', { class: 'opciones' }, button('Terminar', opts.onExit), won ? button(`💚 Ir con mi ${pet()}`, () => void import('./gato').then((m) => m.gato()), 'claro') : null, tired ? null : button('Otra más', () => sesion(opts), 'fantasma peque')),
      ),
    );
    // Las monedas caen en la hucha: tantos «clinc» como monedas de cinco en cinco (hasta tres).
    if (won) for (let i = 0; i < Math.min(3, Math.ceil(won / 5)); i++) setTimeout(() => sfx('moneda', 0.6), 400 + i * 260);
    void store.flush();
  }

  if (!queue.length) {
    body.replaceChildren(h('div', { class: 'centro-col' }, cat('animo', 200), h('h1', {}, 'Aquí no hay nada todavía'), button('Volver', opts.onExit)));
    return;
  }
  render();
}
