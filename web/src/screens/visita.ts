// Los gatos de la familia se visitan: olerse la nariz, jugar al ovillo, pillarse, merendar,
// echarse la siesta juntos o tocar a dúo. El otro gato se entera la próxima vez que abra la app.
import { music } from '../audio/musica';
import { h, tap } from '../ui/dom';
import { art, aviso, button, catSrc, pet, screen, show, topBar, type Pose } from '../ui/common';
import { api } from '../api';
import { store, uid, type Fur } from '../store';
import type { Instrument } from '../music/instrumento';
import { say } from '../speech';
import { loadCat, meow, playWritten, purr, sfx } from '../audio/player';
import { micSupported, startListening, stopListening } from '../audio/listen';
import { oido } from '../ui/oido';
import { advice, classify } from '../music/afinacion';
import { displayName, fromMidi, midi, parseNote } from '../music/notes';
import { coins } from '../state';
import { FOODS } from './gato';

export interface Friend {
  id: string;
  nick: string;
  instrument: Instrument;
  fur: Fur;
  suit: string;
  horn: string;
}

const FRIENDS_KEY = 'trompeta.gatos';

export async function loadFriends(): Promise<Friend[]> {
  const me = store.profile?.id;
  try {
    const r = await api<{ gatos: Friend[] }>('/gatos');
    localStorage.setItem(FRIENDS_KEY, JSON.stringify(r.gatos));
    return r.gatos.filter((g) => g.id !== me);
  } catch {
    try {
      return (JSON.parse(localStorage.getItem(FRIENDS_KEY) ?? '[]') as Friend[]).filter((g) => g.id !== me);
    } catch {
      return [];
    }
  }
}

export const friendSrc = (f: Friend, pose: Pose) => catSrc(pose, f.suit, f.horn, f.instrument, f.fur);

interface Game {
  id: string;
  icon: string;
  name: string;
  run: (s: Stage) => Promise<void>;
  told: (who: string) => string; // lo que le cuentan al otro: «El gato de Laura vino…»
}

interface Stage {
  friend: Friend;
  tell: (text: string, small?: string) => void;
  controls: (...nodes: (Node | null)[]) => void;
  box: HTMLElement;
  mine: HTMLImageElement;
  theirs: HTMLImageElement;
  pose: (me: Pose, them: Pose) => void;
  float: (icon: string | Node, x: number, y: number, cls?: string) => void;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const GAMES: Game[] = [
  {
    id: 'narices', icon: '👃', name: 'Olerse la nariz',
    told: (w) => `${w} vino a darte un besito de nariz.`,
    run: async (s) => {
      s.pose('saluda', 'saluda');
      s.box.classList.add('juntos');
      await sleep(700);
      meow();
      s.float('💚', 50, 30);
      await sleep(900);
      s.float('💚', 45, 25);
      purr();
      await sleep(900);
      s.box.classList.remove('juntos');
    },
  },
  {
    id: 'ovillo', icon: '🧶', name: 'Jugar al ovillo',
    told: (w) => `${w} vino a jugar al ovillo contigo.`,
    run: async (s) => {
      const ball = h('span', { class: 'ovillo-visita' }, '🧶');
      s.box.append(ball);
      for (let i = 0; i < 4; i++) {
        const toMe = i % 2 === 1;
        s.pose(toMe ? 'acecha' : 'atrapa', toMe ? 'atrapa' : 'acecha');
        ball.style.left = toMe ? '22%' : '78%';
        await sleep(850);
      }
      s.pose('celebra', 'celebra');
      ball.remove();
      meow();
    },
  },
  {
    id: 'pillar', icon: '🏃', name: 'Jugar a pillar',
    told: (w) => `${w} vino a jugar a pillar.`,
    run: async (s) => {
      s.pose('corre', 'corre');
      s.box.classList.add('pillar');
      await sleep(2600);
      s.box.classList.remove('pillar');
      s.pose('celebra', 'animo');
      meow();
    },
  },
  {
    id: 'merienda', icon: '🐟', name: 'Merendar juntos',
    told: (w) => `${w} vino a merendar contigo.`,
    run: async (s) => {
      s.pose('come', 'come');
      for (let i = 0; i < 4; i++) {
        s.float(art(i % 2 ? 'pescado' : 'leche', 'flota-img'), i % 2 ? 70 : 30, 45);
        await sleep(500);
      }
      purr();
      await sleep(600);
    },
  },
  {
    id: 'siesta', icon: '💤', name: 'Siesta juntos',
    told: (w) => `${w} vino a echarse la siesta a tu lado.`,
    run: async (s) => {
      s.pose('duerme', 'duerme');
      purr();
      for (let i = 0; i < 5; i++) {
        s.float('💤', i % 2 ? 72 : 28, 25);
        await sleep(600);
      }
    },
  },
  {
    id: 'duo', icon: '🎵', name: 'Tocar a dúo',
    told: (w) => `${w} vino a tocar a dúo contigo.`,
    run: async (s) => {
      const mine = duoPhrase();
      if (mine && micSupported()) return playDuo(s, mine);
      // Pregunta y respuesta: uno toca, el otro contesta. (Notas escritas para el instrumento en Si♭.)
      const phrase = [67, 69, 71, 72];
      const answer = [72, 71, 69, 67];
      s.pose('toca', 'escucha');
      for (const m of phrase) {
        playWritten(m, 0.45);
        s.float('🎵', 30, 30);
        await sleep(480);
      }
      s.pose('escucha', 'toca');
      for (const m of answer) {
        playWritten(m - 12, 0.45);
        s.float('🎶', 70, 30);
        await sleep(480);
      }
      s.pose('celebra', 'celebra');
      await sleep(400);
    },
  },
];

/** Tres o cuatro notas que ya conoce, seguidas por grados (sin repetir la misma). */
function duoPhrase(): number[] | null {
  const known = [...new Set(store.state.introduced.map((id) => midi(parseNote(id))))].sort((a, b) => a - b);
  if (known.length < 2) return null;
  const len = known.length >= 5 ? 4 : 3;
  let i = Math.floor(Math.random() * known.length);
  const out: number[] = [];
  for (let k = 0; k < len; k++) {
    out.push(known[i]);
    const up = i + 1 < known.length;
    const down = i > 0;
    i += up && (!down || Math.random() < 0.5) ? 1 : -1;
  }
  return out;
}

/** Dúo de verdad: el otro gato toca unas notas y el niño las repite con su instrumento. */
async function playDuo(s: Stage, phrase: number[]): Promise<void> {
  music(null); // en el dúo solo suenan los instrumentos
  let i = 0;
  let over = false;
  let done!: () => void;
  const finished = new Promise<void>((r) => (done = r));
  const dots = h('div', { class: 'duo-notas' }, ...phrase.map((m) => h('span', {}, displayName(fromMidi(m)))));
  const tip = h('small', { class: 'pista-mic' });
  const ear = oido();
  const listenNow = async () => {
    tip.textContent = 'Ahora tú: toca las mismas notas.';
    try {
      await startListening((hd) => {
        if (over) return;
        const want = phrase[i];
        if (hd.written === want) {
          dots.children[i].classList.add('bien');
          s.float('🎵', 30, 30);
          i++;
          tip.textContent = i < phrase.length ? '¡Esa! Sigue.' : '';
          if (i >= phrase.length) void finish(true);
        } else if (hd.written >= 40 && hd.written <= 90) {
          tip.textContent = advice(classify(hd.written, want, hd.cents), hd.written, want);
        }
      }, undefined, { repeat: true });
    } catch {
      tip.textContent = 'No puedo usar el micrófono. Toca igualmente y pulsa «Terminar».';
    }
  };
  const play = async () => {
    stopListening(); // que no se oiga a sí mismo
    i = 0;
    [...dots.children].forEach((d) => d.classList.remove('bien'));
    tip.textContent = `Escucha al ${pet(s.friend.fur)} de ${s.friend.nick}…`;
    s.pose('escucha', 'toca');
    for (const m of phrase) {
      if (over) return;
      playWritten(m, 0.5);
      s.float('🎶', 70, 30);
      await sleep(560);
    }
    if (over) return;
    s.pose('toca', 'escucha');
    await listenNow();
  };
  const finish = async (ok: boolean) => {
    if (over) return;
    over = true;
    stopListening();
    ear.destroy();
    s.controls();
    music('nana');
    if (ok) {
      s.pose('celebra', 'celebra');
      sfx('acierto');
      meow();
      s.tell('¡Qué dúo tan bonito!', 'Habéis tocado a la vez, como una orquesta.');
      for (let k = 0; k < 4; k++) s.float(k % 2 ? '🎵' : '💚', 30 + k * 12, 30);
      await sleep(1600);
    }
    done();
  };
  s.tell('Escucha y repite', `El ${pet(s.friend.fur)} de ${s.friend.nick} toca ${phrase.length} notas. Luego las tocas tú.`);
  s.controls(dots, ear.el, tip, h('div', { class: 'opciones' }, button('🔊 Otra vez', () => void play(), 'claro peque'), button('Terminar', () => void finish(false), 'fantasma peque')));
  void play();
  await finished;
}

export interface Gift {
  id: string;
  from: string;
  nick: string;
  food: string;
}

/** Regalos que otros gatos han traído y aún no se ha comido (se guardan para usarlos sin conexión). */
export async function loadGifts(profile: string): Promise<Gift[]> {
  const key = `trompeta.regalos.${profile}`;
  let list: Gift[] = [];
  try {
    const [r, friends] = await Promise.all([api<{ visitas: { id: string; from: string; accion: string }[] }>(`/visitas?to=${profile}&after=${Date.now() - 30 * 86400000}`), loadFriends()]);
    list = r.visitas.filter((v) => v.accion.startsWith('regalo-')).map((v) => ({ id: v.id, from: v.from, nick: friends.find((f) => f.id === v.from)?.nick ?? 'la familia', food: v.accion.slice(7) }));
    localStorage.setItem(key, JSON.stringify(list));
  } catch {
    try {
      list = JSON.parse(localStorage.getItem(key) ?? '[]') as Gift[];
    } catch {
      list = [];
    }
  }
  return list.filter((g) => !store.state.giftsEaten.includes(g.id));
}

/** La casa con visita: los dos gatos, uno frente al otro, y a qué juegan. */
export function visita(friend: Friend, onExit: () => void): void {
  void loadCat();
  const me = store.profile!;
  const mine = h('img', { class: 'gato-visita mio', src: catSrc('saluda'), alt: '', draggable: 'false' }) as HTMLImageElement;
  const theirs = h('img', { class: 'gato-visita suyo', src: friendSrc(friend, 'saluda'), alt: '', draggable: 'false' }) as HTMLImageElement;
  theirs.addEventListener('error', () => (theirs.src = catSrc('saluda', '', '', friend.instrument, friend.fur)), { once: true });
  const box = h('div', { class: 'escenario-visita' }, mine, theirs);
  const extra = h('div', { class: 'visita-extra' });
  const note = h('div', { class: 'bocadillo' }, `¡Ha venido el ${pet(friend.fur)} de ${friend.nick}!`, h('small', {}, '¿A qué jugáis?'));
  const stage: Stage = {
    friend,
    tell: (text, small = '') => {
      note.replaceChildren(text, h('small', {}, small));
      say(text);
    },
    controls: (...nodes) => extra.replaceChildren(...nodes.filter((n): n is Node => !!n)),
    box,
    mine,
    theirs,
    pose: (a, b) => {
      mine.src = catSrc(a);
      theirs.src = friendSrc(friend, b);
    },
    float: (icon, x, y, cls = '') => {
      const el = h('span', { class: `corazon ${cls}` }, icon);
      el.style.left = `${x}%`;
      el.style.top = `${y}%`;
      box.append(el);
      setTimeout(() => el.remove(), 1300);
    },
  };
  sfx('timbre');
  say(`¡Ha venido el ${pet(friend.fur)} de ${friend.nick}! ¿A qué jugáis?`);
  let busy = false;
  const shelf = h('div', { class: 'estante' });
  const post = (accion: string) =>
    void api('/visitas', { method: 'POST', body: JSON.stringify({ id: uid(), from: me.id, to: friend.id, accion }) }).catch(() => aviso('Sin conexión: esta vez no se enterará'));
  /** Llevarle un regalo: se elige una comida y se paga con las monedas propias. */
  const giftButton = (() => {
    const b = h('button', { class: 'cosa' }, h('img', { class: 'icono-arte', src: '/arte/regalo.webp', alt: '', draggable: 'false' }), 'Llevar un regalo');
    tap(b, () => {
      if (busy) return;
      stage.tell(`¿Qué le regalamos al ${pet(friend.fur)} de ${friend.nick}?`, `Tienes ${coins(store.state)} monedas.`);
      shelf.replaceChildren(
        ...FOODS.filter((f) => f.price > 0).map((f) => {
          const c = h('button', { class: `cosa comida${coins(store.state) < f.price ? ' cara' : ''}` }, art(f.id), f.name, h('small', {}, `★ ${f.price}`));
          tap(c, async () => {
            if (busy) return;
            if (coins(store.state) < f.price) return stage.tell('Aún no llega.', `Faltan ${f.price - coins(store.state)} monedas: se ganan practicando.`);
            busy = true;
            store.emit('gift', { to: friend.id, id: f.id, price: f.price });
            paintShelf();
            document.querySelectorAll('.estante .cosa').forEach((x) => x.classList.add('apagada'));
            stage.pose('saluda', 'saluda');
            const parcel = h('img', { class: 'regalo-viaja', src: '/arte/regalo.webp', alt: '', draggable: 'false' });
            box.append(parcel);
            await sleep(50);
            parcel.classList.add('llega');
            await sleep(900);
            parcel.remove();
            sfx('regalo');
            stage.pose('celebra', 'celebra');
            meow();
            stage.float(art(f.id, 'flota-img'), 70, 30);
            stage.float('💚', 64, 22);
            await sleep(1400);
            stage.pose('saluda', 'saluda');
            stage.tell(`¡Le ha encantado ${f.name.toLowerCase() === 'leche' ? 'la leche' : `el regalo`}!`, `Se lo encontrará en su comida la próxima vez que abra la app.`);
            post(`regalo-${f.id}`);
            busy = false;
            document.querySelectorAll('.estante .cosa').forEach((x) => x.classList.remove('apagada'));
          });
          return c;
        }),
        button('Volver', () => {
          paintShelf();
          stage.tell('¿A qué jugáis?');
        }, 'fantasma peque'),
      );
    });
    return b;
  })();
  const buttons = GAMES.map((g) => {
    const b = h('button', { class: 'cosa' }, h('span', { class: 'icono' }, g.icon), g.name);
    tap(b, async () => {
      if (busy) return;
      busy = true;
      document.querySelectorAll('.estante .cosa').forEach((x) => x.classList.toggle('apagada', x !== b));
      note.replaceChildren(g.name, h('small', {}, ''));
      await g.run(stage);
      stage.pose('saluda', 'saluda');
      busy = false;
      document.querySelectorAll('.estante .cosa').forEach((x) => x.classList.remove('apagada'));
      note.replaceChildren('¡Qué bien lo hemos pasado!', h('small', {}, `Se lo contaremos al ${pet(friend.fur)} de ${friend.nick}.`));
      post(g.id);
    });
    return b;
  });
  const paintShelf = () => shelf.replaceChildren(...buttons, giftButton);
  paintShelf();
  show(screen(
    topBar(`De visita · ${friend.nick}`, onExit),
    h('div', { class: 'casa' },
      h('div', { class: 'lado' }, note, box, extra),
      h('div', { class: 'derecha' }, shelf, button('👋 Despedirse', () => {
        stopListening();
        onExit();
      }, 'claro peque')),
    ),
  ));
  music('nana');
}

/** Al abrir la app: si algún gato de la familia vino de visita, se cuenta una vez. */
export async function pendingVisits(profile: string): Promise<{ msg: string; friend: Friend } | null> {
  const key = `trompeta.visto-visitas.${profile}`;
  const after = Number(localStorage.getItem(key) ?? 0) || Date.now() - 7 * 86400000;
  try {
    const [r, friends] = await Promise.all([api<{ visitas: { from: string; ts: number; accion: string }[] }>(`/visitas?to=${profile}&after=${after}`), loadFriends()]);
    if (!r.visitas.length) return null;
    localStorage.setItem(key, String(r.visitas[0].ts));
    const v = r.visitas[0];
    const friend = friends.find((f) => f.id === v.from);
    if (!friend) return null;
    const food = v.accion.startsWith('regalo-') ? FOODS.find((f) => f.id === v.accion.slice(7)) : undefined;
    const g = GAMES.find((x) => x.id === v.accion);
    const told = food ? `El ${pet(friend.fur)} de ${friend.nick} te ha traído un regalo: ${food.name.toLowerCase()}. Está en «Mi ${pet()}», en la comida.` : g?.told(`El ${pet(friend.fur)} de ${friend.nick}`);
    if (!told) return null;
    return { msg: told + (r.visitas.length > 1 ? ' ¡Y alguna visita más!' : ''), friend };
  } catch {
    return null;
  }
}
