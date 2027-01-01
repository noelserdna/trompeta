// La puerta de la app: entrar en una familia con su enlace (o su código), o crear una familia nueva.
// Quien crea la familia es su tutor: un padre o una madre con sus hijos, o un profe con sus alumnos.
import { autofocus, h } from '../ui/dom';
import { pedirNumero } from '../ui/numpad';
import { aviso, button, cat, screen, show } from '../ui/common';
import { setFamilyCode, setTutor } from '../api';
import { setFamily, type FamilyInfo } from '../familia-info';
import { forgetPieces } from '../pieces';
import { store, uid } from '../store';

/** Comprueba un código con el servidor sin quitar el que ya hubiera. */
async function tryCode(code: string): Promise<'ok' | 'no' | 'espera' | 'red'> {
  try {
    const r = await fetch('/api/ping', { headers: { 'x-familia': code } });
    return r.ok ? 'ok' : r.status === 429 ? 'espera' : r.status === 401 ? 'no' : 'red';
  } catch {
    return 'red';
  }
}

/** Pide el código de la familia. `next` sigue con la app; `back`, si lo hay, vuelve sin cambiar nada. */
export function askCode(message: string, next: () => void, back?: () => void): void {
  const input = h('input', { class: 'campo', placeholder: 'Código de la familia', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' }) as HTMLInputElement;
  const go = async () => {
    const code = input.value.trim().replace(/^.*#k=/, ''); // también vale pegar el enlace entero
    if (!code) return aviso('Escribe el código o pega el enlace');
    const r = await tryCode(code);
    if (r === 'no') return askCode('Ese código no es el de ninguna familia. Prueba otra vez.', next, back);
    if (r === 'espera') return askCode('Demasiados intentos. Espera un minuto.', next, back);
    await store.flush().catch(() => undefined); // lo jugado aquí sube antes de cambiar de familia
    setFamilyCode(code);
    forgetPieces();
    setFamily(null);
    next();
  };
  input.addEventListener('keydown', (e) => e.key === 'Enter' && void go());
  show(screen(h('div', { class: 'perfiles' }, cat('saluda', 150), h('h1', {}, 'Trompeta'),
    h('p', { style: 'font-size:22px;font-weight:700;max-width:560px;text-align:center' }, message || 'Abre el enlace que te ha pasado tu tutor (tu padre, tu madre o tu profe), o escribe aquí el código.'),
    input,
    h('div', { class: 'opciones' }, back ? button('Volver', back, 'fantasma peque') : null, button('Entrar', go)),
    h('p', { class: 'aviso-nube', style: 'margin-top:18px' }, '¿Eres padre, madre o profe y aún no tienes familia?'),
    button('👪 Crear una familia nueva', () => crearFamilia(next, () => askCode(message, next, back)), 'claro'))));
}

/** Alta de una familia: su nombre, el del tutor y el código del tutor. El tutor entra ya en su zona. */
export function crearFamilia(next: () => void, back: () => void): void {
  const field = (ph: string, attrs: Record<string, string> = {}) => h('input', { class: 'campo', placeholder: ph, autocomplete: 'off', style: 'width:min(520px,90vw)', ...attrs }) as HTMLInputElement;
  const name = field('Nombre de la familia o del grupo (p. ej. «Alumnos de Marta»)', { maxlength: '40' });
  const nick = field('Tu nombre', { maxlength: '20', autocapitalize: 'words' });
  const prof = field('Nombre del profesor (opcional)', { maxlength: '40', autocapitalize: 'words' });
  let busy = false;
  const tutorId = uid();
  const go = async () => {
    if (busy) return;
    if (!name.value.trim()) return aviso('Pon un nombre a la familia o al grupo');
    if (!nick.value.trim()) return aviso('Escribe tu nombre');
    // El código del tutor, en el teclado de la pantalla (el del iPad a veces no sale en estos campos).
    const pin = await pedirNumero({ title: 'Elige el código del tutor', sub: 'De 4 a 6 cifras. Con él entrarás en tu zona. No se lo digas a los niños.', ok: 'Seguir' });
    if (pin === null) return;
    const again = await pedirNumero({ title: 'Repítelo', ok: 'Crear la familia', check: async (v) => (v === pin ? null : 'No es igual. Vuelve a escribirlo.') });
    if (again === null) return;
    busy = true;
    try {
      const res = await fetch('/api/familias', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ nombre: name.value, profesor: prof.value, pin, tutor: { id: tutorId, nick: nick.value, avatar: 'luna' } }),
      });
      const r = (await res.json()) as { codigo?: string; token?: string; expires?: number; familia?: FamilyInfo; error?: string };
      if (!res.ok || !r.codigo || !r.token) {
        busy = false;
        return aviso(r.error === 'demasiados_intentos' || r.error === 'cupo' ? 'Hoy ya se han creado muchas familias. Prueba mañana.' : 'No se ha podido crear. Prueba otra vez.');
      }
      await store.flush().catch(() => undefined);
      setFamilyCode(r.codigo);
      setTutor(r.token, r.expires ?? 0);
      forgetPieces();
      setFamily(r.familia ?? null);
      store.leave();
      localStorage.setItem('trompeta.perfil', tutorId); // entra ya en su cuenta de tutor
      next();
    } catch {
      busy = false;
      aviso('Hace falta conexión para crear la familia');
    }
  };
  show(screen(h('div', { class: 'perfiles crear-familia' }, h('h1', {}, 'Crear una familia'),
    h('p', { class: 'aviso-nube' }, 'Serás su tutor: tendrás el enlace para tus hijos o tus alumnos, y un código para ver cómo van, ponerles deberes y cambiar sus ajustes.'),
    name, nick, prof,
    h('div', { class: 'opciones' }, button('Volver', back, 'fantasma peque'), button('Crear la familia', go)))));
  autofocus(name);
}
