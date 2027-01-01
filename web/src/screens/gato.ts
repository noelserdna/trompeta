// La casa del gato: gastar lo ganado practicando. Darle de comer arrastrando la comida hasta él,
// ponerle disfraces, cambiarle la trompeta, jugar con él (juego.ts) y acariciarlo dormido.
// Nunca pasa hambre ni se pone triste si no se juega: cuidar es un regalo, no una obligación.
import { music } from '../audio/musica';
import { h, tap } from '../ui/dom';
import { art, catImg, hornIcon, aviso, follow, button, cat, catSrc, coin, confettiBurst, isDog, pet, purse, screen, show, topBar, type Pose } from '../ui/common';
import { coins, dayOf } from '../state';
import { byHorn } from '../music/instrumento';
import { store, type Fur } from '../store';
import { afterSpeech, say } from '../speech';
import { loadCat, meow, purr } from '../audio/player';
import { inicio } from './inicio';
import { jugar, toyPic, TOYS, type Toy } from './juego';
import { friendSrc, loadFriends, loadGifts, visita, type Friend, type Gift } from './visita';
import { sfx } from '../audio/player';

interface Food { id: string; icon: string; name: string; price: number; yum: string }
export const FOODS: Food[] = [
  { id: 'pienso', icon: '🥣', name: 'Pienso', price: 0, yum: '¡Ñam! Crujiente.' },
  { id: 'leche', icon: '🥛', name: 'Leche', price: 2, yum: '¡Qué fresquita!' },
  { id: 'pescado', icon: '🐟', name: 'Pescado', price: 3, yum: '¡Pescado! Mi favorito.' },
  { id: 'gamba', icon: '🍤', name: 'Gamba', price: 4, yum: '¡Ñam, ñam! Gambita.' },
  { id: 'pollo', icon: '🍗', name: 'Pollo', price: 4, yum: '¡Qué rico el pollo!' },
  { id: 'sushi', icon: '🍣', name: 'Sushi', price: 5, yum: '¡Qué fino soy!' },
  { id: 'helado', icon: '🍦', name: 'Helado', price: 6, yum: '¡Brrr! ¡Qué frío y qué rico!' },
  { id: 'tarta', icon: '🍰', name: 'Tarta', price: 8, yum: '¡Una fiesta en mi barriga!' },
];
interface Thing { id: string; name: string; price: number; him?: string }
export const SUITS: Thing[] = [{ id: 'esmoquin', name: 'Esmoquin', price: 60 }, { id: 'abejita', name: 'Abejita', price: 60 }, { id: 'pirata', name: 'Pirata', price: 60 }, { id: 'astronauta', name: 'Astronauta', price: 60 }];
export const HORNS: Thing[] = [
  { id: 'negra', name: 'Negra', him: 'Negro', price: 40 },
  { id: 'plata', name: 'Plata', price: 40 },
  { id: 'azul', name: 'Azul', price: 40 },
  { id: 'rosa', name: 'Rosa', price: 40 },
  { id: 'roja', name: 'Roja', him: 'Rojo', price: 40 },
  { id: 'arcoiris', name: 'Arcoíris', price: 100 },
];
const FULL = 6; // comidas al día: después, tripa llena hasta mañana

function heart(box: HTMLElement, x: number, y: number, icon = '💚'): void {
  const el = h('span', { class: 'corazon' }, icon);
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  box.append(el);
  setTimeout(() => el.remove(), 1300);
}

/** Acariciar al gato dormido: al pasar el dedo salen corazones y ronronea. */
export function caricias(box: HTMLElement, img: HTMLElement): void {
  void loadCat();
  box.classList.add('mimos');
  let run = 0;
  let last: { x: number; y: number } | null = null;
  const at = (ev: PointerEvent) => {
    const r = box.getBoundingClientRect();
    return { x: ev.clientX - r.left, y: ev.clientY - r.top };
  };
  const pet = (p: { x: number; y: number }) => {
    heart(box, p.x, p.y, Math.random() < 0.25 ? '💤' : '💚');
    img.classList.add('gustito');
    purr();
  };
  img.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    img.setPointerCapture(ev.pointerId);
    last = at(ev);
    run = 0;
    pet(last);
  });
  img.addEventListener('pointermove', (ev) => {
    if (!last) return;
    const p = at(ev);
    run += Math.hypot(p.x - last.x, p.y - last.y);
    last = p;
    if (run > 45) {
      run = 0;
      pet(p);
    }
  });
  const end = () => {
    last = null;
    setTimeout(() => img.classList.remove('gustito'), 500);
  };
  img.addEventListener('pointerup', end);
  img.addEventListener('pointercancel', end);
}

type Tab = 'comida' | 'juguetes' | 'disfraces' | 'trompetas' | 'amigos';

export function gato(tab: Tab = 'comida', asleep = false): void {
  const st = store.state;
  const pic = cat(asleep ? 'duerme' : 'saluda', 420);
  const stage = h('div', { class: 'luna escenario' }, asleep ? art('cojin', 'cojin') : null, pic);
  const note = h('div', { class: 'bocadillo' }, asleep ? 'Shhh… está dormido.' : '¿Qué hacemos?', h('small', {}, asleep ? 'Acarícialo con el dedo.' : 'Las monedas se ganan practicando y, sobre todo, tocando.'));
  const tell = (text: string, small = '') => {
    note.replaceChildren(text, h('small', {}, small));
    say(text);
  };
  const face = (pose: Pose) => (pic.src = catSrc(pose));
  void loadCat();
  if (asleep) caricias(stage, pic);
  else {
    // Despierto, al tocarlo contesta.
    pic.classList.add('tocable');
    tap(pic, () => {
      meow();
      const r = stage.getBoundingClientRect();
      heart(stage, r.width / 2, r.height * 0.3);
      pic.classList.remove('bota');
      void pic.offsetWidth;
      pic.classList.add('bota');
    });
  }

  const tabs = h('div', { class: 'pestanas' }, ...([['comida', [art('pienso', 'icono-tab'), ' Comida']], ['juguetes', [art('ovillo', 'icono-tab'), ' Juguetes']], ['disfraces', [art('pajarita', 'icono-tab'), ' Disfraces']], ['trompetas', [hornIcon(), ` ${byHorn('Trompetas', 'Bombardinos')}`]], ['amigos', [h('img', { class: 'icono-tab', src: '/arte/confeti-huella.webp', alt: '' }), ' Amigos']]] as [Tab, string | (string | Node)[]][]).map(([id, label]) => {
    const b = h('button', { class: `pestana${id === tab ? ' sel' : ''}` }, ...[label].flat());
    tap(b, () => {
      if (id !== tab) sfx('pestana', 0.6);
      gato(id);
    });
    return b;
  }));
  const money = purse();
  const panel = h('div', { class: 'estante' });

  // ───────── Comida ─────────
  let busy = false;
  function eat(f: Food, gift?: Gift): void {
    if (busy) return;
    const day = dayOf(Date.now());
    face('saluda');
    if ((store.state.fedByDay[day] ?? 0) >= FULL) return tell('¡Uf, tripa llena!', 'Mañana tendré hambre otra vez.');
    if (!gift && coins(store.state) < f.price) return tell('Aún no llega.', `Faltan ${f.price - coins(store.state)} monedas: se ganan practicando.`);
    busy = true;
    face('come');
    sfx('comer', 0.8);
    store.emit('feed', gift ? { id: f.id, price: 0, gift: gift.id } : { id: f.id, price: f.price });
    if (gift) setTimeout(() => gato('comida'), 1400);
    money.replaceChildren(coin(), String(coins(store.state)));
    pic.classList.add('mastica');
    tell(f.yum);
    void afterSpeech(3000).then(purr);
    const r = stage.getBoundingClientRect();
    for (let i = 0; i < 5; i++) setTimeout(() => heart(stage, r.width * (0.3 + Math.random() * 0.4), r.height * (0.2 + Math.random() * 0.3)), i * 130);
    setTimeout(() => {
      pic.classList.remove('mastica');
      face('saluda');
      busy = false;
    }, 1300);
  }
  function foodItem(f: Food, gift?: Gift): HTMLElement {
    const el = gift
      ? h('button', { class: 'cosa comida regalo', 'aria-label': `${f.name}, regalo de ${gift.nick}` }, art(f.id), f.name, h('small', {}, `🎁 de ${gift.nick}`))
      : h('button', { class: `cosa comida${coins(st) < f.price ? ' cara' : ''}`, 'aria-label': `${f.name}, ${f.price} monedas` }, art(f.id), f.name, f.price ? h('small', {}, coin(), String(f.price)) : h('small', {}, 'gratis'));
    let ghost: HTMLElement | null = null;
    let from = { x: 0, y: 0 };
    let dragged = false;
    const place = (x: number, y: number) => ghost && (ghost.style.transform = `translate(${x}px, ${y}px) translate(-50%, -60%)`);
    const drop = (ev: PointerEvent, cancelled: boolean) => {
      if (!ghost) return;
      const g = ghost;
      ghost = null;
      el.classList.remove('cogida');
      const r = pic.getBoundingClientRect();
      const over = ev.clientX > r.left - 30 && ev.clientX < r.right + 30 && ev.clientY > r.top - 30 && ev.clientY < r.bottom + 30;
      if (!cancelled && (over || !dragged)) {
        // Soltada sobre el gato, o un simple toque: la comida va sola hasta la boca.
        g.style.transition = 'transform 0.28s ease-in, opacity 0.28s ease-in';
        g.style.transform = `translate(${r.left + r.width * 0.55}px, ${r.top + r.height * 0.4}px) translate(-50%, -50%) scale(0.3)`;
        g.style.opacity = '0.2';
        setTimeout(() => {
          g.remove();
          eat(f, gift);
        }, 280);
      } else {
        g.remove();
        if (!busy) face('saluda');
      }
    };
    el.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      if (ghost || busy) return;
      el.setPointerCapture(ev.pointerId);
      from = { x: ev.clientX, y: ev.clientY };
      dragged = false;
      ghost = h('div', { class: 'bocado' }, art(f.id, 'bocado-img'));
      document.getElementById('app')!.append(ghost);
      place(ev.clientX, ev.clientY);
      el.classList.add('cogida');
      face('come'); // abre la boca en cuanto ve la comida
    });
    el.addEventListener('pointermove', (ev) => {
      if (!ghost) return;
      if (Math.hypot(ev.clientX - from.x, ev.clientY - from.y) > 12) dragged = true;
      place(ev.clientX, ev.clientY);
    });
    el.addEventListener('pointerup', (ev) => drop(ev, false));
    el.addEventListener('pointercancel', (ev) => drop(ev, true));
    return el;
  }

  // ───────── Comprar ─────────
  function ask(t: Thing, key: string, thanks: string, then?: () => void): void {
    tell('¿Lo compramos?', `${t.name}: ${t.price} monedas. Te quedarán ${coins(store.state) - t.price}.`);
    note.append(h('div', { class: 'opciones' }, button('¡Sí!', () => {
      store.emit('buy', { id: key, price: t.price });
      sfx('moneda', 0.6);
      then?.();
      gato(tab);
      confettiBurst();
      say(thanks);
      void store.flush();
    }, 'turquesa peque'), button('No', () => gato(tab), 'peque')));
  }

  // ───────── Juguetes ─────────
  function toyItem(t: Toy): HTMLElement {
    const key = `toy:${t.id}`;
    const owned = !t.price || st.owned.includes(key);
    const b = h('button', { class: `cosa${owned ? ' puesta' : coins(st) < t.price ? ' cara' : ''}` }, toyPic(t), t.name,
      owned ? h('small', {}, '▶ Jugar') : h('small', {}, coin(), String(t.price)));
    tap(b, () => {
      if (owned) return jugar(t, () => gato('juguetes'), () => gato('juguetes', true));
      if (coins(store.state) < t.price) return tell('Aún no llega.', `Faltan ${t.price - coins(store.state)} monedas: se ganan practicando.`);
      ask(t, key, '¡Un juguete nuevo!', meow);
    });
    return b;
  }

  // ───────── Disfraces y trompetas ─────────
  function wearable(slot: 'suit' | 'horn', t: Thing | null): HTMLElement {
    const id = t?.id ?? '';
    const key = `${slot}:${id}`;
    const worn = (slot === 'suit' ? st.suit : st.horn) === id;
    const owned = !t || st.owned.includes(key);
    const img = slot === 'suit' ? catImg(catSrc('saluda', id, st.horn), catSrc('saluda', id, '')) : catImg(catSrc('toca', '', id), catSrc('toca', '', ''));
    const b = h('button', { class: `cosa${worn ? ' puesta' : ''}${!owned && coins(st) < t!.price ? ' cara' : ''}` }, img,
      (slot === 'horn' && t ? byHorn(t.name, t.him ?? t.name) : t?.name) ?? (slot === 'suit' ? 'Sin disfraz' : byHorn('Dorada', 'Dorado')),
      worn || owned ? h('small', {}, worn ? (slot === 'suit' ? '✓ Puesto' : byHorn('✓ Puesta', '✓ Puesto')) : 'Poner') : h('small', {}, coin(), String(t!.price)));
    tap(b, () => {
      if (worn) return tell(slot === 'suit' ? 'Ya voy así.' : byHorn('Ya la llevo.', 'Ya lo llevo.'), '¿Probamos otra cosa?');
      if (owned) {
        store.emit('wear', { slot, id });
        sfx('disfraz', 0.6);
        return gato(tab);
      }
      if (coins(store.state) < t!.price) return tell('Aún no llega.', `Faltan ${t!.price - coins(store.state)} monedas: se ganan practicando.`);
      // Antes de gastar se prueba y se pregunta: sin compras por un toque sin querer.
      pic.src = slot === 'suit' ? catSrc('saluda', id) : catSrc('saluda', st.suit, id);
      ask(t!, key, '¡Qué guapo estoy!', () => {
        store.emit('wear', { slot, id });
        setTimeout(() => sfx('disfraz', 0.6), 300);
      });
    });
    return b;
  }

  // El color del gato es gratis y es de la cuenta: también cambia la cara en «¿Quién toca hoy?».
  function furItem(id: Fur, label: string): HTMLElement {
    const worn = (store.profile?.fur ?? 'negro') === id;
    const b = h('button', { class: `cosa${worn ? ' puesta' : ''}`, 'data-gato': id }, h('img', { src: catSrc('cara', '', '', undefined, id), alt: '', draggable: 'false' }), label, h('small', {}, worn ? '✓ Soy yo' : 'Elegir'));
    tap(b, () => {
      if (worn) return tell('Este soy yo.', '¿Probamos otra cosa?');
      follow(b, store.update({ fur: id }).then(() => {
        if (!b.isConnected) return;
        gato(tab);
        confettiBurst();
        say('¡Qué guapo estoy!');
      }, () => aviso('Hace falta conexión para cambiarlo')));
    });
    return b;
  }

  if (tab === 'comida') {
    panel.append(...FOODS.map((f) => foodItem(f)));
    void loadGifts(store.profile!.id).then((gifts) => {
      if (!panel.isConnected || !gifts.length) return;
      const items = gifts.flatMap((g) => {
        const f = FOODS.find((x) => x.id === g.food);
        return f ? [foodItem(f, g)] : [];
      });
      panel.prepend(...items);
      if (items.length) {
        sfx('regalo');
        tell(gifts.length > 1 ? '¡Tengo regalos!' : `¡${gifts[0].nick} me ha mandado un regalo!`, 'Dámelo: no gasta monedas.');
      }
    });
  }
  else if (tab === 'juguetes') panel.append(...TOYS.map(toyItem));
  else if (tab === 'disfraces') {
    const furs = [furItem('negro', 'Gato negro'), furItem('naranja', 'Gato naranja'), furItem('yorkshire', 'Perro yorkshire')];
    // El perro aún no tiene disfraces dibujados: solo se puede cambiar de animal.
    if (isDog()) panel.append(h('div', { class: 'estante vacio' }, 'El perro todavía no tiene disfraces. ¡Pronto!'), ...furs);
    else panel.append(wearable('suit', null), ...SUITS.map((s) => wearable('suit', s)), ...furs);
  }
  else if (tab === 'trompetas') panel.append(...(isDog() ? [h('div', { class: 'estante vacio' }, `El perro todavía no tiene ${byHorn('trompetas', 'bombardinos')} de colores. ¡Pronto!`)] : [wearable('horn', null), ...HORNS.map((t) => wearable('horn', t))]));
  else {
    // Los gatos de las otras cuentas de la familia: tocar uno lo invita a casa.
    panel.append(h('div', { class: 'estante vacio' }, 'Buscando a los amigos de la familia…'));
    void loadFriends().then((friends: Friend[]) => {
      if (!panel.isConnected) return;
      if (!friends.length) return panel.replaceChildren(h('div', { class: 'estante vacio' }, 'Aún no hay más amigos en la familia. Cuando alguien más tenga su cuenta, podréis visitaros.'));
      panel.replaceChildren(...friends.map((f) => {
        const b = h('button', { class: 'cosa' }, catImg(friendSrc(f, 'saluda'), catSrc('saluda', '', '', f.instrument, f.fur)), `${f.fur === 'yorkshire' ? 'Perro' : 'Gato'} de ${f.nick}`, h('small', {}, '🐾 Invitar'));
        tap(b, () => visita(f, () => gato('amigos')));
        return b;
      }));
    });
  }

  show(screen(
    topBar(`Mi ${pet()}`, () => void inicio(), money),
    h('div', { class: 'casa' },
      h('div', { class: 'lado' }, note, stage, button(asleep ? '☀️ Despertar' : '💤 A dormir', () => gato(tab, !asleep), 'claro peque')),
      h('div', { class: 'derecha' }, tabs, asleep ? h('div', { class: 'estante vacio' }, 'Ahora duerme. Despiértalo para darle de comer o cambiarlo.') : panel),
    ),
  ));
  music(asleep ? 'nana' : 'gato');
}
