// Los gatos de la familia se visitan: olerse la nariz, jugar al ovillo, pillarse, merendar,
// echarse la siesta juntos o tocar a dúo. El otro gato se entera la próxima vez que abra la app.
import { h, tap } from '../ui/dom';
import { aviso, button, catSrc, screen, show, topBar, type Pose } from '../ui/common';
import { api } from '../api';
import { store, uid, type Fur } from '../store';
import type { Instrument } from '../music/instrumento';
import { say } from '../speech';
import { loadCat, meow, playWritten, purr } from '../audio/player';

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
  told: (who: string) => string; // lo que le cuentan al otro gato
}

interface Stage {
  box: HTMLElement;
  mine: HTMLImageElement;
  theirs: HTMLImageElement;
  pose: (me: Pose, them: Pose) => void;
  float: (icon: string, x: number, y: number, cls?: string) => void;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const GAMES: Game[] = [
  {
    id: 'narices', icon: '👃', name: 'Olerse la nariz',
    told: (w) => `El gato de ${w} vino a darte un besito de nariz.`,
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
    told: (w) => `El gato de ${w} vino a jugar al ovillo contigo.`,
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
    told: (w) => `El gato de ${w} vino a jugar a pillar.`,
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
    told: (w) => `El gato de ${w} vino a merendar contigo.`,
    run: async (s) => {
      s.pose('come', 'come');
      for (let i = 0; i < 4; i++) {
        s.float(i % 2 ? '🐟' : '🥛', i % 2 ? 70 : 30, 45);
        await sleep(500);
      }
      purr();
      await sleep(600);
    },
  },
  {
    id: 'siesta', icon: '💤', name: 'Siesta juntos',
    told: (w) => `El gato de ${w} vino a echarse la siesta a tu lado.`,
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
    told: (w) => `El gato de ${w} vino a tocar a dúo contigo.`,
    run: async (s) => {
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

/** La casa con visita: los dos gatos, uno frente al otro, y a qué juegan. */
export function visita(friend: Friend, onExit: () => void): void {
  void loadCat();
  const me = store.profile!;
  const mine = h('img', { class: 'gato-visita mio', src: catSrc('saluda'), alt: '', draggable: 'false' }) as HTMLImageElement;
  const theirs = h('img', { class: 'gato-visita suyo', src: friendSrc(friend, 'saluda'), alt: '', draggable: 'false' }) as HTMLImageElement;
  theirs.addEventListener('error', () => (theirs.src = catSrc('saluda', '', '', friend.instrument, friend.fur)), { once: true });
  const box = h('div', { class: 'escenario-visita' }, mine, theirs);
  const stage: Stage = {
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
  const note = h('div', { class: 'bocadillo' }, `¡Ha venido el gato de ${friend.nick}!`, h('small', {}, '¿A qué jugáis?'));
  say(`¡Ha venido el gato de ${friend.nick}! ¿A qué jugáis?`);
  let busy = false;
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
      note.replaceChildren('¡Qué bien lo hemos pasado!', h('small', {}, `Se lo contaremos al gato de ${friend.nick}.`));
      void api('/visitas', { method: 'POST', body: JSON.stringify({ id: uid(), from: me.id, to: friend.id, accion: g.id }) }).catch(() => aviso('Sin conexión: esta vez no se enterará'));
    });
    return b;
  });
  show(screen(
    topBar(`De visita · ${friend.nick}`, onExit),
    h('div', { class: 'casa' },
      h('div', { class: 'lado' }, note, box),
      h('div', { class: 'derecha' }, h('div', { class: 'estante' }, ...buttons), button('👋 Despedirse', onExit, 'claro peque')),
    ),
  ));
}

/** Al abrir la app: si algún gato de la familia vino de visita, se cuenta una vez. */
export async function pendingVisits(profile: string): Promise<string | null> {
  const key = `trompeta.visto-visitas.${profile}`;
  const after = Number(localStorage.getItem(key) ?? 0) || Date.now() - 7 * 86400000;
  try {
    const [r, friends] = await Promise.all([api<{ visitas: { from: string; ts: number; accion: string }[] }>(`/visitas?to=${profile}&after=${after}`), loadFriends()]);
    if (!r.visitas.length) return null;
    localStorage.setItem(key, String(r.visitas[0].ts));
    const v = r.visitas[0];
    const who = friends.find((f) => f.id === v.from)?.nick;
    const g = GAMES.find((x) => x.id === v.accion);
    if (!who || !g) return null;
    return g.told(who) + (r.visitas.length > 1 ? ' ¡Y alguna visita más!' : '');
  } catch {
    return null;
  }
}
