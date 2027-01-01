// Pantalla de inicio: el gato, los deberes de la semana arriba del todo, y el mapa de mundos.
import { h, tap } from '../ui/dom';
import { pet, art, button, hornIcon, cat, follow, locked, roundButton, screen, show, purse } from '../ui/common';
import { caricias, gato } from './gato';
import { store } from '../store';
import { WORLDS, type Level } from '../music/curriculum';
import { currentLevel, dayOf, dueItems, levelDone, levelOpen, levelProgress } from '../state';
import { currentRefuerzo, type Refuerzo } from '../analisis/refuerzo';
import { cachedIa, iaChoice, loadIa, maybeQueue } from '../analisis/ia';
import { cachedHomework, loadHomework, type Homework } from '../homework';
import { excerpt } from '../music/score';
import { loadPieces, pieceById } from '../pieces';
import { say } from '../speech';
import { loadCat, meow, unlockAudio } from '../audio/player';
import { nameOf } from '../games/words';
import { avatar, perfiles } from './perfiles';
import { sesion } from './sesion';
import { pieza } from './pieza';
import { cuaderno } from './cuaderno';
import { escalera } from './escalera';
import { ritmo } from './ritmo';
import { misAjustes } from './ajustes';
import { pendingVisits, visita } from './visita';

export async function openLevel(level: Level): Promise<void> {
  const back = () => void inicio();
  if (level.kind === 'notas') return sesion({ level, title: level.title, onExit: back });
  if (level.kind === 'escalera') return escalera(back);
  const score = await pieceById(level.piece!.id);
  if (!score) return back();
  const part = excerpt(score, level.piece!.from, level.piece!.to);
  if (level.intro) say(level.intro);
  pieza({ score: part, title: level.title, doneKey: part.id, onExit: back });
}

export async function openHomework(hw: Homework): Promise<void> {
  const back = () => void inicio();
  if (hw.notes.length) return sesion({ notes: hw.notes, title: 'Deberes de esta semana', onExit: () => (hw.piece ? void openHomeworkPiece(hw, back) : back()) });
  if (hw.piece) return openHomeworkPiece(hw, back);
  back();
}

export function openRefuerzo(r: Refuerzo): void {
  sesion({ notes: r.notes ?? [], contrast: r.contrast, refuerzo: r.key, title: `Refuerzo del ${pet()}`, onExit: () => void inicio() });
}

async function openHomeworkPiece(hw: Homework, back: () => void): Promise<void> {
  const score = await pieceById(hw.piece!);
  if (!score) return back();
  const part = hw.from !== undefined && hw.to !== undefined ? excerpt(score, hw.from, hw.to) : score;
  pieza({ score: part, title: `Deberes · ${score.title}`, tempo: hw.tempo, doneKey: part.id, onExit: back });
}

export async function inicio(): Promise<void> {
  const p = store.profile;
  if (!p) return perfiles();
  const st = store.state;
  const cur = currentLevel(st);
  const today = st.sessionsByDay[dayOf(Date.now())] ?? 0;
  const due = dueItems(st).length;
  void loadPieces();

  const greeting = st.sessions === 0 ? `¡Hola, ${p.nick}! Soy tu ${pet()} músico. ¿Empezamos?` : today >= 2 ? `¡Cuánto has practicado hoy, ${p.nick}!` : `¡Hola, ${p.nick}! ¿Seguimos?`;
  const bubble = h('div', { class: 'bocadillo' }, greeting, h('small', {}, `Vas por «${cur.title}».`));
  const hwSlot = h('div');
  const go = (fn: () => void) => () => {
    void unlockAudio();
    fn();
  };

  const worlds = WORLDS.map((w) => {
    const open = w.levels.some((l) => levelOpen(st, l));
    return h('div', { class: `mundo${open ? '' : ' cerrado'}`, style: `--fondo:url(/arte/fondos/${w.place}.webp)` },
      h('h2', {}, `${w.n} · ${w.name}`),
      h('div', { class: 'niveles' }, ...w.levels.map((l) => {
        const done = levelDone(st, l);
        const isOpen = levelOpen(st, l);
        const b = h('button', { class: `nivel${done ? ' hecho' : ''}${l.id === cur.id ? ' actual' : ''}${isOpen ? '' : ' cerrado'}` },
          h('span', {}, done ? '★ ' : '', isOpen ? null : art('candado', 'icono-candado'), l.kind === 'notas' ? l.notes.map(nameOf).join(' · ') : l.title),
          h('div', { class: 'avance' }, (() => {
            const i = h('i');
            i.style.width = `${Math.round(levelProgress(st, l) * 100)}%`;
            return i;
          })()),
        );
        if (isOpen) tap(b, go(() => follow(b, openLevel(l))));
        else locked(b, `Primero termina «${cur.title}»`);
        return b;
      })),
    );
  });

  const shortcut = (icon: string | Node, label: string, fn: () => void) => {
    const b = h('button', { class: 'atajo' }, h('span', {}, icon), label);
    tap(b, go(fn));
    return b;
  };
  const main = h('button', { class: 'btn', style: 'font-size:32px;min-height:88px' }, `▶ ${st.sessions === 0 ? 'Empezar' : 'Seguir'}`);
  tap(main, go(() => follow(main, openLevel(cur))));

  const sleeping = today >= 2;
  const pic = cat(sleeping ? 'duerme' : 'saluda', 300);
  const moon = h('div', { class: 'luna' }, sleeping ? art('cojin', 'cojin') : null, pic);
  // Dormido se le acaricia; despierto, al tocarlo se va a su casa.
  void loadCat();
  if (sleeping) caricias(moon, pic);
  else pic.classList.add('tocable');
  if (!sleeping) tap(pic, go(() => {
    gato();
    meow();
  }));

  const root = screen(
    h('div', { class: 'barra-sup' },
      (() => {
        const b = h('button', { style: 'display:flex;align-items:center;gap:12px;font-size:24px;font-weight:900', 'aria-label': 'Cambiar de jugador' }, avatar(p, 'peque'), p.nick);
        tap(b, () => {
          store.leave();
          void perfiles();
        });
        return b;
      })(),
      h('div', { class: 'hueco-barra' }),
      purse(),
      roundButton('⚙️', 'Mis ajustes', () => misAjustes()),
    ),
    h('div', { class: 'inicio' },
      h('div', { class: 'lado' }, bubble, moon, main),
      h('div', { class: 'centro' },
        hwSlot,
        h('div', { class: 'atajos' },
          shortcut(art('casa', 'icono-atajo'), `Mi ${pet()}`, () => gato()),
          shortcut(art('cuaderno', 'icono-atajo'), 'Mi cuaderno', () => void cuaderno()),
          shortcut(art('tambor', 'icono-atajo'), 'Ritmo', () => ritmo()),
          shortcut(hornIcon(), 'Toco libre', () => void import('./libre').then((m) => m.libre())),
        ),
        ...worlds,
      ),
    ),
  );
  const refresh = () => void store.refresh().then((changed) => changed && root.isConnected && void inicio());
  const onBack = () => document.visibilityState === 'visible' && refresh();
  document.addEventListener('visibilitychange', onBack);
  show(root, () => document.removeEventListener('visibilitychange', onBack));
  refresh();
  setTimeout(() => root.querySelector('.nivel.actual')?.scrollIntoView({ block: 'center' }), 60);

  // «Hoy»: una sola propuesta. Mandan los deberes; si no hay, el refuerzo del gato; si no, el repaso.
  const card = (icon: string, title: string, text: string, open: () => Promise<void> | void, cls = '') => {
    const b = h('button', { class: `tarjeta deberes ${cls}` }, h('span', { class: 'icono' }, icon), h('div', {}, h('b', {}, title), h('span', {}, text)));
    tap(b, go(() => follow(b, Promise.resolve(open()))));
    return b;
  };
  const paintHomework = (hw: Homework | null) => {
    if (hw && (hw.notes.length || hw.piece)) return hwSlot.replaceChildren(card('📌', 'Deberes de esta semana', hw.text || hw.notes.map(nameOf).join(' · '), () => openHomework(hw)));
    const r = currentRefuerzo(store.allEvents(), st, iaChoice(cachedIa(p.id)));
    if (r) return hwSlot.replaceChildren(card('🐾', `El ${pet()} ha visto algo`, r.line, () => openRefuerzo(r), 'refuerzo'));
    if (due) return hwSlot.replaceChildren(card('🔁', 'Repaso', 'Las notas que toca recordar hoy', () => sesion({ review: true, notes: [], title: 'Repaso', onExit: () => void inicio() })));
    hwSlot.replaceChildren();
  };
  paintHomework(cachedHomework(p.id));
  const hw = await loadHomework(p.id);
  paintHomework(hw);
  // Si un gato de la familia vino de visita, el gato lo cuenta una vez.
  void pendingVisits(p.id).then((v) => {
    if (!v || !root.isConnected) return;
    bubble.replaceChildren(v.msg, h('div', { class: 'opciones', style: 'margin-top:8px' }, button('🐾 Devolverle la visita', () => visita(v.friend, () => void inicio()), 'peque')));
    say(v.msg);
  });
  // Refuerzo con IA: se recoge el último plan y, si toca, se deja un análisis en cola (lo hace el servidor).
  void loadIa(p.id).then((s) => {
    if (!s?.activa || !root.isConnected) return;
    paintHomework(hw);
    void maybeQueue(p.id, store.allEvents(), store.state, hw);
  });
}
