// Zona del tutor: una guía para acompañar, no un panel de vigilancia. Aquí se ponen los deberes que
// manda el profesor, se ve qué celebrar y qué practicar juntos, y se lleva la familia: enlace, cuentas
// y código. Se entra con el código del tutor, desde su cuenta o desde la tablet del alumno.
import { h, tap } from '../ui/dom';
import { pedirNumero } from '../ui/numpad';
import { aviso, button, cat, screen, show, topBar } from '../ui/common';
import { currentRefuerzo } from '../analisis/refuerzo';
import { cachedIa, iaChoice, IA_ERRORS, loadIa, maybeQueue, putKey, removeKey, setActive, type IaStatus } from '../analisis/ia';
import { isTutorAccount, store, type Profile } from '../store';
import { api, clearTutor, familyCode, isTutor, replaceFamilyCode, setTutor, tutorExpires } from '../api';
import { SKILLS, itemKey, LEVELS } from '../music/curriculum';
import { dayOf, getItem, mastered, currentLevel, type State } from '../state';
import { cachedHomework, loadHomework, saveHomework, type Homework } from '../homework';
import { loadPieces } from '../pieces';
import { renderScore } from '../ui/staff';
import { fullName, nameOf, teacherLabel, valvesTag } from '../games/words';
import { displayName, midi, noteId, parseNote } from '../music/notes';
import { clefLabel, clefNow, concertNames, isEuph, teacher, theHorn, type Clef, type Instrument } from '../music/instrumento';
import { family, HOME_FAMILY, loadFamily, setFamily, type FamilyInfo } from '../familia-info';

const CLEF_HELP: Record<Clef, string> = {
  fa: 'Se escribe la nota que suena: sin pistones es Si♭ o Fa.',
  faSib: 'Clave de fa, pero se nombra como la trompeta: sin pistones es Do o Sol.',
  sol: 'Se lee como la trompeta, en clave de sol.',
};
import { a4, setA4 } from '../audio/listen';
import { inicio } from './inicio';
import { perfiles } from './perfiles';
import { setSkipped, skipped } from '../pin';

const CHROMATIC_UP = 'Do4 Do#4 Re4 Re#4 Mi4 Fa4 Fa#4 Sol4 Sol#4 La4 La#4 Si4 Do5'.split(' ');
const CHROMATIC_DOWN = 'Sib4 Lab4 Solb4 Mib4 Reb4'.split(' ');
const LOW = 'Si3 Sib3 La3 Lab3 Sol3 Fa#3'.split(' ');

/** La cuenta de este dispositivo (la elegida en «¿Quién toca hoy?»), aunque el tutor esté mirando otra. */
const homeProfile = (): Profile | undefined => store.cachedProfiles().find((p) => p.id === store.lastProfileId());
/** En su propio dispositivo el permiso dura un mes; en la tablet del alumno, unos minutos. */
const longPermit = () => tutorExpires() - Date.now() > 3600_000;

async function errorOf(p: Promise<unknown>): Promise<string | null> {
  try {
    await p;
    return null;
  } catch (e) {
    const st = (e as { status?: number }).status;
    if (!st) return 'sin_conexion';
    try {
      return (JSON.parse((e as Error).message.replace(/^API \d+: /, '')) as { error?: string }).error ?? 'error';
    } catch {
      return 'error';
    }
  }
}
const sayError = (err: string) => aviso(err === 'pin' ? 'Ese no es el código del tutor' : IA_ERRORS[err] ?? `No ha ido bien (${err})`);

/**
 * Entrada a la Zona del tutor: con permiso, directa; si no, pide el código (o lo crea la primera vez,
 * solo desde la cuenta del tutor). `back` es adónde volver sin entrar.
 */
export async function familia(back: () => void = () => void inicio()): Promise<void> {
  if (isTutor()) return zonaTutor();
  const fam = family() ?? (await loadFamily());
  const home = homeProfile();
  const mine = isTutorAccount(home);
  const create = !fam?.tieneCodigo;
  const remember = h('input', { type: 'checkbox', checked: mine }) as HTMLInputElement;
  const rememberRow = h('label', { class: 'recordar' }, remember, ' Este dispositivo es mío: no pedir el código en 30 días');
  const send = async (v: string): Promise<string | null> => {
    try {
      const r = await api<{ token: string; expires: number }>(create ? '/familia/pin' : '/familia/tutor', { method: 'POST', body: JSON.stringify(create ? { nuevo: v, recordar: remember.checked } : { pin: v, recordar: remember.checked }) });
      setTutor(r.token, r.expires);
      if (fam) setFamily({ ...fam, tieneCodigo: true });
      void loadFamily();
      return null;
    } catch (e) {
      const st = (e as { status?: number }).status;
      if (st === 409 && fam) setFamily({ ...fam, tieneCodigo: false });
      return st === 403 ? 'Ese no es el código del tutor' : st === 429 ? 'Demasiados intentos. Espera un minuto.' : st === 409 ? 'Aún no hay código: vuelve y créalo' : 'Hace falta conexión';
    }
  };
  /** El código en el teclado de la pantalla (y, si es nuevo, dos veces). */
  const ask = async () => {
    if (create) {
      const first = await pedirNumero({ title: 'Elige el código del tutor', sub: 'De 4 a 6 cifras. No se lo digas a los niños.', ok: 'Seguir', extra: rememberRow });
      if (first === null) return;
      const again = await pedirNumero({ title: 'Repítelo', sub: 'Para comprobar que es el que querías.', ok: 'Crear el código', check: async (v) => (v !== first ? 'No es igual. Vuelve a escribirlo.' : send(v)) });
      if (again === null) return;
    } else {
      const ok = await pedirNumero({ title: 'Código del tutor', sub: 'Escribe el código para entrar.', ok: 'Entrar', check: send, extra: rememberRow });
      if (ok === null) return;
    }
    await zonaTutor();
  };
  const col = h('div', { class: 'centro-col zona-codigo' }, cat('saluda', 120));
  if (create && !mine) {
    col.append(h('h1', {}, 'Zona del tutor'), h('p', {}, 'Esta familia aún no tiene código del tutor. Lo crea el tutor desde su propia cuenta: en «¿Quién toca hoy?», el botón pequeño con 👪 y su nombre.'));
  } else if (create) {
    col.append(h('h1', {}, 'Crea el código del tutor'),
      h('p', {}, 'De 4 a 6 cifras, distinto del enlace de la familia. Con él se entra aquí desde tu cuenta o desde la tablet de un alumno.'),
      button('Escribir el código', ask));
  } else {
    col.append(h('h1', {}, 'Zona del tutor'), h('p', {}, 'Deberes, informes y ajustes de la familia. Hace falta el código del tutor.'), button('Escribir el código', ask));
  }
  show(screen(topBar('Zona del tutor', back), col));
  if (!create || mine) void ask();
}

let zoneTimer = 0;

/** Sale de la zona: en la tablet de un alumno se cierra el permiso y vuelve su cuenta. */
async function leaveZone(): Promise<void> {
  clearTimeout(zoneTimer);
  const home = homeProfile();
  if (!longPermit() && isTutor()) {
    void api('/familia/tutor', { method: 'DELETE' }).catch(() => undefined);
    clearTutor();
  }
  if (!home || isTutorAccount(home)) {
    store.leave();
    return perfiles();
  }
  if (store.profile?.id !== home.id) await store.select(home);
  return inicio();
}

/**
 * La zona, con una pestaña por alumno y otra para la familia. `tab` es el id del alumno o «familia».
 * Sin permiso (caducado), vuelve a pedir el código.
 */
export async function zonaTutor(tab?: string): Promise<void> {
  if (!isTutor()) return familia(() => void leaveZone());
  const all = await store.profiles().catch(() => store.cachedProfiles());
  const kids = all.filter((p) => !isTutorAccount(p));
  const home = all.find((p) => p.id === store.lastProfileId());
  const current = tab ?? (store.profile && !isTutorAccount(store.profile) ? store.profile.id : home && !isTutorAccount(home) ? home.id : kids[0]?.id) ?? 'familia';
  const sel = current === 'familia' || !kids.some((k) => k.id === current) ? 'familia' : current;
  const tabs = h('div', { class: 'pestanas-tutor', role: 'tablist' },
    ...kids.map((k) => tabButton(k.nick, k.id === sel, () => void zonaTutor(k.id))),
    tabButton('👪 Familia', sel === 'familia', () => void zonaTutor('familia')));
  const body = h('div', { class: 'mayores', style: 'flex:1;min-height:0;padding:4px' });
  dragScroll(body);
  const mine = !home || isTutorAccount(home);
  show(screen(topBar(mine ? 'Zona del tutor' : 'Zona del tutor · sale sola en 10 min', () => void leaveZone(),
    ...(mine && home ? [button('🎺 Probar como alumno', () => asStudent(home, all), 'claro peque')] : []),
    mine ? button('Salir', () => void leaveZone(), 'fantasma peque') : button('Cerrar', () => void leaveZone(), 'fantasma peque')), tabs, body));
  // En la tablet del alumno, la zona se cierra sola cuando caduca el permiso.
  clearTimeout(zoneTimer);
  const left = tutorExpires() - Date.now();
  if (left > 0 && left < 3600_000) {
    zoneTimer = window.setTimeout(() => {
      if (!body.isConnected) return;
      aviso('La Zona del tutor se ha cerrado sola');
      void leaveZone();
    }, left);
  }
  if (sel === 'familia') {
    if (store.profile && !isTutorAccount(store.profile) && home && isTutorAccount(home)) await store.select(home);
    return familyTab(body, all);
  }
  const kid = kids.find((k) => k.id === sel)!;
  if (store.profile?.id !== kid.id) await store.peek(kid);
  else await store.pull();
  if (!body.isConnected) return;
  return childPanel(body);
}

/**
 * El tutor prueba la app como un alumno más: entra en su cuenta de pruebas («Nombre (pruebas)»), que se
 * crea la primera vez. Para volver, se toca su nombre arriba y luego su cuenta de tutor.
 */
async function asStudent(tutor: Profile, all: Profile[]): Promise<void> {
  const nick = `${tutor.nick.slice(0, 11)} (pruebas)`;
  let p = all.find((x) => !isTutorAccount(x) && x.nick === nick);
  if (!p) {
    try {
      p = await store.createProfile(nick, tutor.avatar || 'luna', 'trompeta', 'sol', 'negro', 'alumno');
    } catch (e) {
      return sayError((await errorOf(Promise.reject(e))) ?? 'error');
    }
  }
  clearTimeout(zoneTimer);
  await store.select(p);
  aviso('Ahora eres alumno. Para volver: toca tu nombre arriba y luego «👪 ' + tutor.nick + '»');
  return inicio();
}

function tabButton(label: string, on: boolean, fn: () => void): HTMLElement {
  const b = h('button', { class: `pestana-tutor${on ? ' sel' : ''}`, role: 'tab', 'aria-selected': String(on) }, label);
  tap(b, fn);
  return b;
}

/** Vuelve a pintar la pestaña del alumno que se está mirando. */
export const panel = (): Promise<void> => zonaTutor(store.profile?.id);

// ───────── Pestaña de la familia ─────────

const AVATARS = ['luna', 'turquesa', 'rosa', 'lila', 'naranja', 'verde'];

async function familyTab(body: HTMLElement, all: Profile[]): Promise<void> {
  const fam: FamilyInfo | null = (await loadFamily()) ?? family();
  if (!body.isConnected) return;
  const home = fam?.id === HOME_FAMILY;
  const link = `${location.origin}/#k=${familyCode()}`;
  const input = (ph: string, value = '', max = 40) => h('input', { class: 'campo', style: 'width:100%;text-align:left;font-size:20px', placeholder: ph, value, maxlength: String(max) }) as HTMLInputElement;

  // ── Enlace ──
  const share = h('section', { class: 'tarjeta' },
    h('h2', {}, '🔗 Enlace de la familia'),
    h('p', {}, 'Con este enlace, cada alumno (o cada hijo) abre la app en su tablet y elige o crea su cuenta. Compártelo solo con ellos: quien lo tenga puede entrar en la familia.'),
    h('pre', { class: 'enlace-familia' }, link),
    h('div', { class: 'chips', style: 'align-items:center' },
      button('Copiar el enlace', async () => {
        await navigator.clipboard.writeText(link).then(() => aviso('Enlace copiado ✓'), () => aviso('No se ha podido copiar'));
      }, 'peque'),
      button('Cambiar el enlace', async () => {
        if (!confirm('¿Hacer un enlace nuevo? El de ahora dejará de valer y habrá que abrir el nuevo una vez en cada tablet.')) return;
        try {
          const r = await api<{ codigo: string }>('/familia/codigo', { method: 'POST' });
          replaceFamilyCode(r.codigo);
          aviso('Enlace nuevo listo ✓');
        } catch (e) {
          sayError((await errorOf(Promise.reject(e))) ?? 'error');
        }
        void zonaTutor('familia');
      }, 'fantasma peque'),
    ),
    h('p', { style: 'opacity:.8;margin-top:10px' }, 'Consejo: en el iPad, activa Acceso Guiado (Ajustes → Accesibilidad) para que no se salga de la app sin querer.'),
  );

  // ── Cuentas ──
  const nick = input('Nombre del alumno', '', 20);
  let inst: Instrument = 'trompeta';
  const instBtn = button('Trompeta', () => {
    inst = inst === 'trompeta' ? 'bombardino' : 'trompeta';
    instBtn.textContent = inst === 'trompeta' ? 'Trompeta' : 'Bombardino';
  }, 'claro peque');
  const create = async (role: 'alumno' | 'tutor') => {
    const n = nick.value.trim();
    if (!n) return aviso('Escribe el nombre');
    const err = await errorOf(store.createProfile(n, AVATARS[all.length % AVATARS.length], inst, inst === 'bombardino' ? 'fa' : 'sol', 'negro', role));
    if (err) return sayError(err);
    aviso(role === 'tutor' ? `Cuenta de tutor de ${n} creada ✓` : `Cuenta de ${n} creada ✓`);
    void zonaTutor('familia');
  };
  const kids = all.filter((p) => !isTutorAccount(p));
  const tutors = all.filter(isTutorAccount);
  const accounts = h('section', { class: 'tarjeta' },
    h('h2', {}, '👥 Cuentas'),
    h('p', {}, kids.length ? `Alumnos: ${kids.map((k) => k.nick).join(', ')}.` : 'Aún no hay ningún alumno.', ' ', tutors.length ? `Tutores: ${tutors.map((k) => k.nick).join(', ')}.` : ''),
    h('p', {}, 'Crear una cuenta de alumno desde aquí (cada uno puede ponerse luego su clave y elegir su gato):'),
    nick,
    h('div', { class: 'chips', style: 'align-items:center;margin-top:10px' }, 'Toca: ', instBtn,
      button('Crear cuenta de alumno', () => create('alumno'), 'peque'),
      button('Crear cuenta de tutor', () => create('tutor'), 'fantasma peque')),
    h('div', { class: 'chips', style: 'align-items:center;margin-top:14px' },
      button(fam?.altaLibre === false ? 'Los alumnos se crean la cuenta con el enlace: no' : 'Los alumnos se crean la cuenta con el enlace: sí', async () => {
        const err = await errorOf(api('/familia', { method: 'PUT', body: JSON.stringify({ altaLibre: fam?.altaLibre === false }) }));
        if (err) sayError(err);
        void zonaTutor('familia');
      }, 'claro peque')),
  );

  // ── Datos de la familia ──
  const name = input('Nombre de la familia o del grupo', fam?.nombre ?? '');
  const prof = input('Nombre del profesor (aparece en los textos: «lo que manda …»)', fam?.profesor ?? '');
  const data = h('section', { class: 'tarjeta' },
    h('h2', {}, '🏠 La familia'),
    name,
    home ? null : h('div', { style: 'margin-top:10px' }, prof),
    h('div', { class: 'chips', style: 'margin-top:10px' }, button('Guardar', async () => {
      const err = await errorOf(api('/familia', { method: 'PUT', body: JSON.stringify({ nombre: name.value, ...(home ? {} : { profesor: prof.value }) }) }));
      if (err) return sayError(err);
      await loadFamily();
      aviso('Guardado ✓');
    }, 'claro peque')),
  );

  // ── Código del tutor ──
  const code = h('section', { class: 'tarjeta' },
    h('h2', {}, '🔑 Código del tutor'),
    h('p', {}, `Con él se entra aquí. ${longPermit() ? 'En este dispositivo no se pide durante 30 días.' : 'En esta tablet la zona se cierra sola a los 10 minutos o al salir.'} Al cambiarlo, se cierra en todos los dispositivos.`),
    h('div', { class: 'chips', style: 'align-items:center' }, button('Cambiar el código', async () => {
      const first = await pedirNumero({ title: 'Código nuevo', sub: 'De 4 a 6 cifras.', ok: 'Seguir' });
      if (first === null) return;
      const again = await pedirNumero({
        title: 'Repítelo', ok: 'Cambiar el código',
        check: async (v) => {
          if (v !== first) return 'No es igual. Vuelve a escribirlo.';
          try {
            const r = await api<{ token: string; expires: number }>('/familia/pin', { method: 'POST', body: JSON.stringify({ nuevo: v, recordar: longPermit() }) });
            setTutor(r.token, r.expires);
            return null;
          } catch (e) {
            const err = (await errorOf(Promise.reject(e))) ?? 'error';
            return err === 'pin' ? 'Ese no es el código del tutor' : IA_ERRORS[err] ?? 'No ha ido bien';
          }
        },
      });
      if (again !== null) aviso('Código cambiado ✓');
    }, 'claro peque')),
    h('div', { class: 'chips', style: 'margin-top:10px' }, button('Cerrar la zona en este dispositivo', async () => {
      await api('/familia/tutor', { method: 'DELETE' }).catch(() => undefined);
      clearTutor();
      void leaveZone();
    }, 'fantasma peque')),
  );

  // ── Clave de Anthropic de la familia ──
  const iaFam = h('section', { class: 'tarjeta' }, h('h2', {}, '🐾 Clave de Anthropic (refuerzo con IA)'), h('p', {}, 'Mirando…'));
  const paintIaFam = async () => {
    let st: { cifrado: boolean; app: { ultimos4: string; desde: number } | null; servidor: { ultimos4: string } | null };
    try {
      st = await api('/ia/familia');
    } catch (e) {
      const err = (await errorOf(Promise.reject(e))) ?? 'error';
      iaFam.replaceChildren(h('h2', {}, '🐾 Clave de Anthropic (refuerzo con IA)'), h('p', {}, IA_ERRORS[err] ?? 'Hace falta conexión para ver la clave.'));
      return;
    }
    if (!iaFam.isConnected) return;
    const field = h('input', { class: 'campo-ia', type: 'password', autocomplete: 'off', placeholder: 'sk-ant-…', style: 'flex:1;min-width:260px' }) as HTMLInputElement;
    const now = st.app
      ? `Puesta desde la app · termina en …${st.app.ultimos4} · desde el ${new Date(st.app.desde).toLocaleDateString('es-ES')}.`
      : st.servidor
        ? `Se usa la guardada en el servidor (termina en …${st.servidor.ultimos4}). Si pegas otra aquí, se usará esa en su lugar.`
        : 'No hay ninguna: la IA solo funciona en las cuentas que tengan clave propia.';
    iaFam.replaceChildren(
      h('h2', {}, '🐾 Clave de Anthropic (refuerzo con IA)'),
      h('p', {}, 'La usan todas las cuentas de la familia que tengan la IA activa, salvo las que tengan una clave propia (se pone en la pestaña de cada alumno). Se guarda cifrada y no se vuelve a mostrar; se crea en console.anthropic.com.'),
      h('p', {}, h('b', {}, 'Ahora: '), now),
      st.cifrado
        ? h('div', { class: 'chips', style: 'align-items:center' }, field, button(st.app || st.servidor ? 'Cambiar la clave' : 'Guardar la clave', async () => {
            const err = await errorOf(api('/ia/familia', { method: 'PUT', body: JSON.stringify({ clave: field.value }) }));
            field.value = '';
            if (err) return sayError(err);
            aviso('Clave guardada y comprobada ✓');
            void paintIaFam();
          }, 'claro peque'))
        : h('p', {}, 'Falta preparar el cifrado en el servidor.'),
      st.app ? h('div', { class: 'chips', style: 'margin-top:10px' }, button('Quitar la clave de la app', async () => {
        if (!confirm(st.servidor ? '¿Quitar esta clave? Se volverá a usar la del servidor.' : '¿Quitar la clave? La IA se parará en las cuentas sin clave propia.')) return;
        const err = await errorOf(api('/ia/familia', { method: 'DELETE' }));
        if (err) return sayError(err);
        aviso('Clave quitada');
        void paintIaFam();
      }, 'fantasma peque')) : '',
    );
  };
  void paintIaFam();

  body.replaceChildren(share, accounts, iaFam, data, code);
}

/**
 * Desplazamiento con el dedo hecho a mano, con inercia. Solo actúa si Safari deja cancelar el gesto
 * (es decir, si no lo está desplazando él): así la pantalla baja aunque el desplazamiento nativo falle.
 */
export function dragScroll(el: HTMLElement): void {
  let y = 0;
  let moved = false;
  let v = 0;
  let last = 0;
  let raf = 0;
  el.addEventListener('touchstart', (e) => {
    cancelAnimationFrame(raf);
    if (e.touches.length !== 1) return;
    y = e.touches[0].clientY;
    moved = false;
    v = 0;
    last = performance.now();
  }, { passive: true });
  el.addEventListener('touchmove', (e) => {
    if (e.touches.length !== 1 || !e.cancelable) return;
    const ny = e.touches[0].clientY;
    const dy = y - ny;
    if (!moved && Math.abs(dy) < 8) return;
    moved = true;
    e.preventDefault();
    const now = performance.now();
    v = dy / Math.max(1, now - last);
    last = now;
    y = ny;
    el.scrollTop += dy;
  }, { passive: false });
  el.addEventListener('touchend', () => {
    if (!moved || Math.abs(v) < 0.2) return;
    let prev = performance.now();
    const glide = (now: number) => {
      el.scrollTop += v * (now - prev);
      prev = now;
      v *= 0.94;
      if (Math.abs(v) > 0.03) raf = requestAnimationFrame(glide);
    };
    raf = requestAnimationFrame(glide);
  }, { passive: true });
}

const weekDays = () => Array.from({ length: 7 }, (_, i) => dayOf(Date.now() - i * 86400000));

function summary(st: State) {
  const days = weekDays();
  const sessions = days.reduce((s, d) => s + (st.sessionsByDay[d] ?? 0), 0);
  const minutes = Math.round(days.reduce((s, d) => s + (st.secondsByDay[d] ?? 0), 0) / 60);
  const activeDays = days.filter((d) => st.sessionsByDay[d]).length;
  const weekAgo = Date.now() - 7 * 86400000;
  const entries = Object.entries(st.items).filter(([k]) => SKILLS.some((s) => k.endsWith('|' + s)));
  const celebrate = entries.filter(([k, it]) => it.lastTs > weekAgo && (mastered(st, k) || it.streak >= 3)).map(([k]) => k.split('|')[0]);
  const practise = entries
    .filter(([, it]) => it.lastTs > weekAgo - 7 * 86400000 && it.wrong > 0 && it.streak < 2)
    .sort((a, b) => b[1].wrong / (b[1].right + 1) - a[1].wrong / (a[1].right + 1))
    .slice(0, 6);
  return { sessions, minutes, activeDays, celebrate: [...new Set(celebrate)], practise };
}

const SKILL_WORD: Record<string, string> = { leer: 'leerla', pistones: 'sus pistones', colocar: 'escribirla' };

/** La pestaña de un alumno: su semana, deberes, informe, IA y lo que solo cambia el tutor. */
async function childPanel(body: HTMLElement): Promise<void> {
  const p = store.profile!;
  const st = store.state;
  const sum = summary(st);
  const known = st.introduced;

  // ── Esta semana ──
  const twoToPractise = [...new Set(sum.practise.map(([k]) => k.split('|')[0]))].slice(0, 2);
  const confusion = sum.practise.map(([k, it]) => {
    const worst = Object.entries(it.confusedWith).sort((a, b) => b[1] - a[1])[0];
    return worst ? `${nameOf(k.split('|')[0])} (${SKILL_WORD[k.split('|')[1]]}): suele responder «${worst[0]}»` : '';
  }).filter(Boolean).slice(0, 3);
  const week = h('section', { class: 'tarjeta' },
    h('h2', {}, 'Esta semana'),
    h('p', {}, sum.sessions ? `${sum.sessions} ${sum.sessions === 1 ? 'sesión' : 'sesiones'} en ${sum.activeDays} ${sum.activeDays === 1 ? 'día' : 'días'}, unos ${sum.minutes} minutos. Ha tocado con ${theHorn()} al terminar ${st.played} ${st.played === 1 ? 'vez' : 'veces'} en total.` : 'Todavía no ha jugado esta semana.'),
    h('p', {}, h('b', {}, 'Para celebrar: '), sum.celebrate.length ? `ya se sabe ${sum.celebrate.map(nameOf).join(', ')}. Díselo con detalle: «te he visto sacar ${nameOf(sum.celebrate[0])} a la primera».` : 'el simple hecho de ponerse. Elogia el esfuerzo, no el resultado.'),
    h('p', {}, h('b', {}, `Para practicar juntos (2 minutos, con ${theHorn()}): `), twoToPractise.length ? `${twoToPractise.map((n) => `${fullName(n, known)} (pistones ${valvesTag(n)})`).join(' y ')}. Que la diga, ponga los dedos sin soplar y luego la toque.` : `va por «${currentLevel(st).title}». Pídele que te enseñe las notas que ya conoce.`),
    confusion.length ? h('p', {}, h('b', {}, 'Dónde se lía: '), confusion.join('; ') + '.') : null,
    (() => {
      const ia = cachedIa(p.id);
      const chosen = iaChoice(ia);
      const r = currentRefuerzo(store.allEvents(), st, chosen);
      const motive = r && chosen === r.key && ia?.plan?.motivo ? ia.plan.motivo : r?.motive;
      return h('p', {}, h('b', {}, '🐾 Lo que ha visto el gato: '), r ? `${motive} Le ha puesto un refuerzo en la portada («${r.line}»), que se quita solo cuando lo hace.` : 'nada que reforzar ahora mismo.');
    })(),
    h('p', { style: 'opacity:.75' }, `La app no corrige embocadura, respiración ni sonido: eso es cosa de ${teacher()}. Diez minutos con ${theHorn()} valen más que veinte de pantalla.`),
  );

  // ── Deberes ──
  const hw: Homework = (await loadHomework(p.id)) ?? cachedHomework(p.id) ?? { text: '', notes: [] };
  const selected = new Set(hw.notes);
  const text = h('input', { class: 'campo', style: 'width:100%;text-align:left;font-size:20px', placeholder: `Lo que ha mandado ${teacher()} (p. ej. «Escala cromática en blancas»)`, value: hw.text ?? '' });
  const chips = (ids: string[]) => h('div', { class: 'chips' }, ...ids.map((id) => {
    const b = h('button', { class: `nota-chip${selected.has(id) ? ' sel' : ''}` }, fullName(id, [...CHROMATIC_UP, ...LOW]));
    tap(b, () => {
      if (selected.has(id)) selected.delete(id);
      else selected.add(id);
      b.classList.toggle('sel', selected.has(id));
    });
    return b;
  }));
  // En clave de fa, alguna nota «con bemol» se escribe igual que una de las de subir: no se repite.
  const down = CHROMATIC_DOWN.filter((id) => !CHROMATIC_UP.some((u) => displayName(parseNote(u)) === displayName(parseNote(id))));
  const pieces = await loadPieces();
  const pieceSel = h('select', { class: 'campo', style: 'width:100%;font-size:20px;text-align:left' }, h('option', { value: '' }, 'Sin partitura'));
  for (const pc of pieces) {
    pieceSel.append(h('option', { value: pc.id, selected: hw.piece === pc.id && hw.from === undefined }, `${pc.title} — ${pc.subtitle}`));
    for (const s of pc.sections ?? []) pieceSel.append(h('option', { value: `${pc.id}|${s.from}|${s.to}`, selected: hw.piece === pc.id && hw.from === s.from }, `${pc.title} · ${s.name}`));
  }
  const tempo = h('input', { type: 'number', class: 'campo', style: 'width:130px;font-size:20px', min: 40, max: 120, value: hw.tempo ?? 60 });
  const preset = (label: string, ids: string[]) => button(label, async () => {
    ids.forEach((i) => selected.add(i));
    const ok = await saveHomework(p.id, collect()).then(() => true, () => false);
    await panel();
    aviso(ok ? 'Notas añadidas a los deberes ✓' : 'Sin conexión: guardado solo en este dispositivo');
  }, 'claro peque');
  const collect = (): Homework => {
    const [piece, from, to] = pieceSel.value.split('|');
    const order = [...LOW].reverse().concat(CHROMATIC_UP, CHROMATIC_DOWN);
    return {
      text: text.value.trim(),
      notes: [...selected].sort((a, b) => order.indexOf(a) - order.indexOf(b)),
      ...(piece ? { piece, tempo: Number(tempo.value) || 60 } : {}),
      ...(from !== undefined ? { from: Number(from), to: Number(to) } : {}),
    };
  };
  const homework = h('section', { class: 'tarjeta' },
    h('h2', {}, 'Deberes de esta semana'),
    h('p', {}, 'Aparecen arriba del todo en su pantalla y no dependen del mapa. Si eliges notas que aún no conoce, el gato se las presenta de tres en tres.'),
    text,
    h('p', { style: 'margin-top:12px' }, h('b', {}, 'Notas (subiendo, con sostenidos)')), chips(CHROMATIC_UP),
    h('p', {}, h('b', {}, 'Bajando, con bemoles')), chips(down),
    h('p', {}, h('b', {}, 'Graves')), chips(LOW),
    h('div', { class: 'chips' }, preset('+ Cromática subiendo', CHROMATIC_UP), preset('+ Cromática bajando', down)),
    h('p', {}, h('b', {}, 'Partitura para seguir y tocar')), pieceSel,
    h('p', { style: 'margin-top:10px' }, 'Velocidad (negras por minuto): ', tempo),
    h('div', { class: 'chips', style: 'margin-top:14px;align-items:center' },
      button('Guardar deberes', async () => {
        const err = await errorOf(saveHomework(p.id, collect()));
        aviso(!err ? 'Deberes guardados ✓' : err === 'sin_conexion' ? 'Sin conexión: guardados solo en este dispositivo' : IA_ERRORS[err] ?? 'No se han podido guardar');
      }, 'peque'),
      button('Quitar deberes', async () => {
        const ok = await saveHomework(p.id, null).then(() => true, () => false);
        await panel();
        aviso(ok ? 'Deberes quitados ✓' : 'Sin conexión: quitados solo en este dispositivo');
      }, 'claro peque'),
    ),
  );

  // ── Nota por nota ──
  const rows = known
    .slice()
    .sort((a, b) => midi(parseNote(a)) - midi(parseNote(b)))
    .map((n) => h('tr', {}, h('td', {}, `${fullName(n, known)} `, h('span', { style: 'opacity:.6;font-weight:600' }, teacherLabel(n))), ...SKILLS.map((sk) => {
      const key = itemKey(n, sk);
      const it = getItem(st, key);
      const level = mastered(st, key) ? 3 : it.streak >= 2 || it.box >= 3 ? 2 : it.right + it.wrong > 0 ? 1 : 0;
      return h('td', {}, h('span', { class: `estado-chip e${level}`, title: `${it.right} aciertos, ${it.wrong} fallos` }, ['–', 'aprendiendo', 'la saca', 'dominada'][level]));
    })));
  const table = h('section', { class: 'tarjeta' },
    h('h2', {}, 'Nota por nota'),
    known.length
      ? h('table', {}, h('tr', {}, h('th', {}, 'Nota'), h('th', {}, 'Leerla'), h('th', {}, 'Pistones'), h('th', {}, 'Escribirla')), ...rows)
      : h('p', {}, 'Aún no ha empezado.'),
    h('p', { style: 'opacity:.75;margin-top:10px' }, '«Dominada» = acertada a la primera, sin ayudas y con soltura, en dos días distintos. Es más exigente que acertar dentro de una sesión.'),
  );

  // ── Hoja escrita y concierto ──
  const sheet = h('section', { class: 'tarjeta' },
    h('h2', {}, 'Hoja para escribir y concierto'),
    h('p', {}, `Lo que pide ${teacher()} es escribir la escala a lápiz, de memoria, con los pistones debajo. Imprime la hoja para rellenarla y corrígela con la solución.`),
    h('div', { class: 'chips' }, button('Abrir hoja para imprimir', () => void hoja(), 'peque')),
    st.sheets.length ? h('p', {}, 'Hojas corregidas: ' + st.sheets.slice(-4).map((s) => `${new Date(s.ts).toLocaleDateString('es-ES')}: ${s.ok}/${s.total}`).join(' · ')) : null,
    h('p', { style: 'margin-top:12px' }, 'Cada tres o cuatro semanas, un «concierto»: ocho notas que tú señalas en la partitura y hay que tocar. Apunta cuántas salen.'),
    concert(st),
  );

  // ── Para Daniel ──
  const reportText = report(st, p.nick);
  const forTeacher = h('section', { class: 'tarjeta' },
    h('h2', {}, `Informe para ${teacher().startsWith('su ') ? 'el profesor' : teacher()}`),
    h('pre', { style: 'white-space:pre-wrap;font:inherit;font-size:17px;background:var(--crema-2);padding:14px;border-radius:14px;margin:0 0 12px' }, reportText),
    h('div', { class: 'chips', style: 'align-items:center' }, button('Copiar', async () => {
      await navigator.clipboard.writeText(reportText).then(() => aviso('Informe copiado ✓'), () => aviso('No se ha podido copiar'));
    }, 'claro peque')),
  );

  // ── Instrumento, clave de lectura, afinación y borrar la cuenta ──
  const inst: Instrument = p.instrument ?? 'trompeta';
  const settings = h('section', { class: 'tarjeta' },
    h('h2', {}, `🎺 Instrumento y cuenta de ${p.nick}`),
    h('div', { class: 'chips', style: 'align-items:center' },
      button(`Toca: ${inst === 'bombardino' ? 'bombardino' : 'trompeta'}`, async () => {
        const to: Instrument = inst === 'bombardino' ? 'trompeta' : 'bombardino';
        if (!confirm(`¿Cambiar a ${to}? Las notas y los pistones se leerán como en ${to === 'bombardino' ? 'el bombardino (clave de fa)' : 'la trompeta (clave de sol)'}. Leer y escribir las notas empezará de nuevo; las monedas se conservan.`)) return;
        const err = await errorOf(store.update({ instrument: to, clef: to === 'bombardino' ? 'fa' : 'sol' }).then(() => store.emit('clef', { clef: to === 'bombardino' ? 'fa' : 'sol' })));
        if (err) sayError(err);
        else aviso(`Ahora toca ${to} ✓`);
        void panel();
      }, 'claro peque'),
      isEuph()
        ? button(`Partituras en ${clefLabel()}`, async () => {
            // Va pasando por las tres: clave de fa → clave de fa en Si♭ → clave de sol → …
            const to: Clef = clefNow() === 'fa' ? 'faSib' : clefNow() === 'faSib' ? 'sol' : 'fa';
            if (!confirm(`¿Cambiar a ${clefLabel(to)}? ${CLEF_HELP[to]} Leer y escribir las notas empezará de nuevo. Los pistones y las monedas se conservan.`)) return;
            const err = await errorOf(store.changeClef(to));
            await panel();
            if (err) sayError(err);
            else aviso(`Ahora lee en ${clefLabel(to)} ✓`);
          }, 'claro peque')
        : null,
      button(`Afinación en este dispositivo: La = ${a4()}`, () => {
        setA4(a4() === 440 ? 442 : 440);
        void panel();
      }, 'claro peque'),
    ),
    h('div', { class: 'chips', style: 'margin-top:16px' }, button(`Borrar la cuenta de ${p.nick}`, async () => {
      if (!confirm(`¿Borrar la cuenta de ${p.nick} y todo su progreso? No se puede deshacer.`)) return;
      const err = await errorOf(store.deleteProfile(p.id));
      if (err) return sayError(err);
      aviso(`Cuenta de ${p.nick} borrada`);
      if (store.lastProfileId() === p.id || !store.lastProfileId()) {
        store.leave();
        return leaveZone();
      }
      const home = homeProfile();
      if (home) await store.select(home);
      void zonaTutor('familia');
    }, 'fantasma peque borrar')),
  );

  const iaBox = h('section', { class: 'tarjeta' });
  const paintIa = (s: IaStatus | null) => iaBox.replaceChildren(...iaSection(p.id, s, () => void loadIa(p.id).then(paintIa)));
  paintIa(cachedIa(p.id));
  void loadIa(p.id).then(paintIa);

  const lock = h('section', { class: 'tarjeta' });
  const paintLock = () => {
    const cur = store.profile!;
    lock.replaceChildren(h('h2', {}, `🔒 Clave secreta de ${cur.nick}`),
      h('p', {}, cur.pin
        ? 'Tiene clave: se pide al elegir la cuenta, al volver a la app tras 5 minutos fuera y tras 15 minutos sin tocarla (nunca a mitad de una lección). La pone y la cambia el alumno en «Mis ajustes»; si se le olvida, aquí se quita.'
        : 'Sin clave: cualquiera con el enlace puede entrar en esta cuenta. El alumno se la pone en «Mis ajustes» (⚙️), con cuatro dibujos.'),
      cur.pin ? h('div', { class: 'chips', style: 'align-items:center' },
        button('Quitar la clave', async () => {
          if (!confirm(`¿Quitar la clave de ${cur.nick}? Podrá ponerse otra en «Mis ajustes».`)) return;
          const err = await errorOf(api(`/profiles/${cur.id}/pin`, { method: 'DELETE', body: '{}' }));
          if (err) return sayError(err);
          store.setPinLocal(cur.id, null);
          aviso('Clave quitada');
          paintLock();
        }, 'fantasma peque'),
        button(skipped(cur.id) ? 'En este dispositivo: no se pide' : 'En este dispositivo: se pide', () => {
          setSkipped(cur.id, !skipped(cur.id));
          paintLock();
        }, 'claro peque'),
      ) : '');
  };
  paintLock();

  body.replaceChildren(week, homework, table, sheet, forTeacher, iaBox, lock, settings);
}

/** Ajustes del refuerzo con IA de una cuenta. La clave se escribe aquí y no vuelve nunca del servidor. */
function iaSection(profile: string, s: IaStatus | null, reload: () => void): Node[] {
  const out: Node[] = [h('h2', {}, '🐾 Refuerzo con IA')];
  if (!s) return [...out, h('p', {}, 'Hace falta conexión para ver estos ajustes.')];
  out.push(h('p', {}, 'Sin IA, el gato ya pone un refuerzo cuando ve dos notas que se cruzan. Con la IA activa, Claude (de Anthropic) elige el más útil entre los que detecta la app, lo explica aquí y propone lecciones nuevas. Solo se le envían las notas y cómo le van: ni el nombre, ni los deberes escritos, ni fechas. Cada análisis cuesta unos céntimos en la cuenta de Anthropic de esa clave.'));
  if (!s.cifrado) return [...out, h('p', {}, 'Falta preparar el cifrado en el servidor; mientras tanto no se puede guardar ninguna clave.')];
  const say = (err: string | null, ok: string) => {
    aviso(err ? IA_ERRORS[err] ?? `No ha ido bien (${err})` : ok);
    if (!err) reload();
  };
  const pin = () => ''; // con el permiso del tutor no hace falta volver a escribir el código
  const rows: Node[] = [];
  if (s.clave) {
    rows.push(h('p', {}, s.clave.familia ? `Usa la clave de Anthropic de la familia (se cambia en la pestaña «Familia») · termina en …${s.clave.ultimos4}` : `Clave puesta · termina en …${s.clave.ultimos4} · ✓ funciona`),
      h('div', { class: 'chips', style: 'align-items:center' },
        button(s.activa ? 'IA en esta cuenta: sí' : 'IA en esta cuenta: no', async () => say(await setActive(profile, pin(), !s.activa), s.activa ? 'IA desactivada' : 'IA activada ✓'), 'claro peque'),
        s.clave.familia ? null : button('Quitar la clave', async () => {
          if (!confirm('¿Quitar la clave de Anthropic de esta cuenta? La IA se apagará.')) return;
          say(await removeKey(profile, pin()), 'Clave quitada');
        }, 'fantasma peque'),
      ));
  } else {
    const keyField = h('input', { class: 'campo-ia', type: 'password', autocomplete: 'off', placeholder: 'sk-ant-…', style: 'flex:1;min-width:260px' }) as HTMLInputElement;
    rows.push(h('p', {}, 'Pega la clave de la API de Anthropic para esta cuenta (se crea en console.anthropic.com). Se guarda cifrada y no se vuelve a mostrar.'),
      h('div', { class: 'chips', style: 'align-items:center' }, h('span', { class: 'etiqueta-ia' }, 'Clave:'), keyField, button('Guardar clave', async () => {
        const err = await putKey(profile, pin(), keyField.value);
        keyField.value = '';
        say(err, 'Clave guardada y comprobada ✓');
      }, 'claro peque')));
  }
  out.push(...rows);
  if (s.activa && s.clave) {
    out.push(h('div', { class: 'chips', style: 'align-items:center;margin-top:8px' }, button('Analizar ahora', async () => {
      const r = await maybeQueue(profile, store.allEvents(), store.state, cachedHomework(profile), true);
      say(r === 'encolado' ? null : r, 'En cola: el gato lo mirará en menos de media hora ✓');
    }, 'peque')));
    if (s.enCola) out.push(h('p', {}, s.enCola === 'en_curso' ? 'Analizando ahora mismo…' : 'Hay un análisis en cola: estará en menos de media hora.'));
    else if (s.ultimoError) out.push(h('p', { style: 'opacity:.8' }, `Último intento: ${IA_ERRORS[s.ultimoError] ?? s.ultimoError}`));
  }
  if (s.plan) {
    const pl = s.plan;
    out.push(h('h3', { style: 'margin:16px 0 6px' }, `Último análisis · ${new Date(pl.fecha).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })}`), h('p', {}, pl.resumen));
    if (pl.motivo) out.push(h('p', {}, h('b', {}, 'Refuerzo elegido: '), pl.elegido ? pl.motivo : `ninguno. ${pl.motivo}`));
    if (pl.ideas.length) out.push(h('div', {}, h('b', {}, 'Ideas de lecciones nuevas para la app:'), h('ul', {}, ...pl.ideas.map((i) => h('li', {}, `${i.idea} — ${i.porque}`)))));
  }
  return out.filter(Boolean) as Node[];
}

function concert(st: State): HTMLElement {
  const okInput = h('input', { type: 'number', class: 'campo', style: 'width:110px;font-size:20px', min: 0, max: 8, placeholder: '0–8' });
  return h('div', { class: 'chips', style: 'align-items:center' },
    'Notas que han salido de 8: ', okInput,
    button('Apuntar concierto', () => {
      const ok = Math.max(0, Math.min(8, Number(okInput.value)));
      if (okInput.value === '') return aviso('Escribe cuántas notas han salido');
      store.emit('concert', { ok, total: 8 });
      okInput.value = '';
      aviso(`Concierto apuntado: ${ok} de 8 ✓`);
    }, 'claro peque'),
    st.concerts.length ? h('span', {}, ' Anteriores: ' + st.concerts.slice(-4).map((c) => `${new Date(c.ts).toLocaleDateString('es-ES')}: ${c.ok}/${c.total}`).join(' · ')) : '',
  );
}

function report(st: State, nick: string): string {
  const sum = summary(st);
  const known = st.introduced;
  const solid = known.filter((n) => getItem(st, itemKey(n, 'leer')).streak >= 2 && getItem(st, itemKey(n, 'pistones')).streak >= 2);
  const shaky = [...new Set(sum.practise.map(([k]) => k.split('|')[0]))];
  const lastSheet = st.sheets[st.sheets.length - 1];
  const lastConcert = st.concerts[st.concerts.length - 1];
  return [
    `${nick} — semana del ${new Date(Date.now() - 6 * 86400000).toLocaleDateString('es-ES')} al ${new Date().toLocaleDateString('es-ES')}`,
    `Práctica con la app: ${sum.sessions} sesiones en ${sum.activeDays} días (unos ${sum.minutes} min).`,
    `Va por: ${currentLevel(st).title} (${LEVELS.filter((l) => l.notes.every((n) => known.includes(n)) && l.notes.length).length} niveles de notas vistos).`,
    `Lee y digita con seguridad: ${solid.length ? solid.map(nameOf).join(', ') : 'todavía ninguna'}.`,
    `Le cuestan: ${shaky.length ? shaky.map(nameOf).join(', ') : 'nada destacable esta semana'}.`,
    lastSheet ? `Última escala escrita a mano: ${lastSheet.ok}/${lastSheet.total}.` : 'Aún no ha hecho la escala escrita a mano.',
    lastConcert ? `Último concierto en casa: ${lastConcert.ok}/${lastConcert.total} notas.` : '',
  ].filter(Boolean).join('\n');
}

/** Hoja imprimible: pentagramas en blanco y, aparte, la solución con los pistones. */
async function hoja(): Promise<void> {
  const pieces = await loadPieces();
  const scale = pieces.find((x) => x.id === 'cromatica-a');
  const blank = h('div', {});
  for (let i = 0; i < 4; i++) {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 1000 150');
    s.style.width = '100%';
    for (let l = 0; l < 5; l++) {
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line.setAttribute('x1', '10');
      line.setAttribute('x2', '990');
      line.setAttribute('y1', String(40 + l * 14));
      line.setAttribute('y2', String(40 + l * 14));
      line.setAttribute('stroke', '#1b1b2f');
      line.setAttribute('stroke-width', '1.2');
      s.append(line);
    }
    blank.append(s);
  }
  const solution = h('div', { style: 'display:none' });
  if (scale) {
    solution.append(h('h2', { style: 'margin-top:20px' }, 'Solución'), renderScore(scale, { width: 1000 }).el,
      h('p', {}, 'Pistones subiendo: ' + scale.measures.flat().slice(0, 13).map((e) => valvesTag(noteId(e.note!))).join(' · ')),
      h('p', {}, 'Bajando son los mismos, al revés.'));
  }
  const okInput = h('input', { type: 'number', class: 'campo', style: 'width:110px;font-size:20px', min: 0, max: 26, placeholder: '0–26' });
  const page = h('div', { class: 'mayores', style: 'flex:1;min-height:0' },
    h('section', { class: 'tarjeta' },
      h('h2', {}, concertNames() ? 'Escala cromática de Si♭ a Si♭' : 'Escala cromática de Do a Do'),
      h('p', {}, 'Escribe la escala subiendo (con sostenidos) y bajando (con bemoles). Debajo de cada nota, sus pistones. Nombre: ____________   Fecha: ________'),
      blank,
      solution,
    ),
    h('section', { class: 'tarjeta no-imprimir' },
      h('div', { class: 'chips', style: 'align-items:center' },
        button('Imprimir', () => window.print(), 'peque'),
        button('Ver solución', () => (solution.style.display = solution.style.display === 'none' ? 'block' : 'none'), 'claro peque'),
        'Notas bien escritas (de 26): ', okInput,
        button('Apuntar', () => {
          if (okInput.value === '') return aviso('Escribe cuántas notas están bien');
          store.emit('sheet', { ok: Math.max(0, Math.min(26, Number(okInput.value))), total: 26, piece: 'cromatica-a' });
          aviso(`Apuntado: ${okInput.value} de 26 ✓`);
          okInput.value = '';
        }, 'claro peque'),
      ),
    ),
  );
  dragScroll(page);
  const root = screen(h('div', { class: 'no-imprimir' }, topBar('Hoja para escribir', () => void panel())), page);
  show(root);
}
