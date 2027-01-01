// Manda la nube: las cuentas y su progreso son los de la base de datos. El dispositivo solo guarda una
// copia para poder tocar sin conexión y una cola con lo que aún no ha subido. Cada respuesta es un
// evento con identificador propio; el servidor los acepta repetidos sin problema.
import { api } from './api';
import { setInstrument, type Clef, type Instrument } from './music/instrumento';
import { tuneLevels } from './music/curriculum';
import { petVoice } from './audio/player';
import { apply, derive, emptyState, type GameEvent, type State } from './state';

/** Cómo es el animal de la cuenta: gato negro, gato naranja o perro yorkshire. */
export type Fur = 'negro' | 'naranja' | 'yorkshire';
export interface Profile {
  id: string;
  nick: string;
  avatar: string;
  instrument?: Instrument; // sin valor = trompeta (cuentas guardadas antes de que hubiera elección)
  clef?: Clef;
  fur?: Fur; // sin valor = negro
  pin?: string | null; // clave secreta: {salt, hash} en JSON (se comprueba en el dispositivo)
  role?: 'tutor' | 'alumno'; // sin valor = alumno
}

export const isTutorAccount = (p: Profile | null | undefined): boolean => p?.role === 'tutor';

/** Pone la app entera en el instrumento y la clave de la cuenta. */
function tune(p: Profile | null): void {
  setInstrument(p?.instrument, p?.clef);
  petVoice(p?.fur === 'yorkshire');
  tuneLevels();
}

const K = {
  profiles: 'trompeta.perfiles',
  current: 'trompeta.perfil',
  events: (p: string) => `trompeta.eventos.${p}`,
  queue: 'trompeta.cola',
  seq: (p: string) => `trompeta.seq.${p}`,
};

const read = <T>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};
const write = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* almacenamiento lleno o bloqueado: el servidor sigue siendo la copia buena */
  }
};

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`).replace(/[^A-Za-z0-9_-]/g, '');

class Store {
  profile: Profile | null = null;
  state: State = emptyState();
  private events: GameEvent[] = [];
  private flushing: Promise<void> | null = null;
  private timer = 0;
  private pulledAt = 0;
  online = true;

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', () => this.flushNow(true));
      document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && this.flushNow(true));
      window.addEventListener('online', () => void this.flush());
    }
  }

  cachedProfiles(): Profile[] {
    return read<Profile[]>(K.profiles, []);
  }

  /** Las cuentas de la nube. Sin conexión, la última copia que se trajo de ella (`online` = false). */
  async profiles(): Promise<Profile[]> {
    try {
      const { profiles } = await api<{ profiles: Profile[] }>('/profiles');
      const alive = new Set(profiles.map((p) => p.id));
      // Lo que ya no está en la nube se borró desde otro dispositivo: fuera también de aquí.
      for (const p of this.cachedProfiles()) if (!alive.has(p.id)) this.forget(p.id);
      write(K.profiles, profiles);
      this.online = true;
      return profiles;
    } catch (err) {
      this.online = false;
      if ((err as { status?: number }).status === 401) throw err;
      return this.cachedProfiles();
    }
  }

  private forget(id: string): void {
    localStorage.removeItem(K.events(id));
    localStorage.removeItem(K.seq(id));
    localStorage.removeItem(`trompeta.resubido2.${id}`);
    write(K.queue, read<GameEvent[]>(K.queue, []).filter((e) => e.profile !== id));
    if (this.lastProfileId() === id) localStorage.removeItem(K.current);
  }

  /** Crea la cuenta en la nube; si no se puede, falla y no queda nada a medias en el dispositivo. */
  async createProfile(nick: string, avatar: string, instrument: Instrument = 'trompeta', clef: Clef = 'sol', fur: Fur = 'negro', role: Profile['role'] = 'alumno'): Promise<Profile> {
    const p: Profile = { id: uid(), nick: nick.trim().slice(0, 20), avatar, instrument, clef, fur, role };
    await api('/profiles', { method: 'POST', body: JSON.stringify(p) });
    write(K.profiles, [...this.cachedProfiles(), p]);
    return p;
  }

  /** Cambia la clave en que lee. Leer y escribir notas empieza de nuevo; pistones y monedas siguen. */
  async changeClef(clef: Clef): Promise<void> {
    if (!this.profile) return;
    await this.update({ clef });
    this.emit('clef', { clef });
  }

  /** Cambia algo de la cuenta en la nube; sin conexión, falla y todo queda como estaba. */
  async update(change: Partial<Pick<Profile, 'clef' | 'fur' | 'instrument'>>): Promise<void> {
    const p = this.profile;
    if (!p) return;
    const next = { ...p, ...change };
    await api('/profiles', { method: 'POST', body: JSON.stringify(next) });
    write(K.profiles, this.cachedProfiles().map((x) => (x.id === p.id ? next : x)));
    this.profile = next;
    tune(next);
  }

  /** Guarda en el dispositivo la clave nueva (o ninguna) de una cuenta. */
  setPinLocal(id: string, pin: string | null): void {
    write(K.profiles, this.cachedProfiles().map((x) => (x.id === id ? { ...x, pin } : x)));
    if (this.profile?.id === id) this.profile = { ...this.profile, pin };
  }

  async deleteProfile(id: string): Promise<void> {
    await api(`/profiles/${id}`, { method: 'DELETE' });
    write(K.profiles, this.cachedProfiles().filter((p) => p.id !== id));
    this.forget(id);
  }

  lastProfileId(): string {
    return localStorage.getItem(K.current) ?? '';
  }

  /**
   * Mira una cuenta sin entrar en ella (el tutor, desde la suya o desde la tablet de otro alumno): carga
   * su progreso, pero el dispositivo sigue siendo de quien era. Se vuelve con `select` o `leave`.
   */
  async peek(p: Profile): Promise<void> {
    this.profile = p;
    tune(p);
    this.events = read<GameEvent[]>(K.events(p.id), []);
    this.state = derive(this.events);
    await this.pull();
  }

  /** Entra en un perfil: sube lo pendiente y se queda con el progreso que hay en la nube. */
  async select(p: Profile): Promise<void> {
    this.profile = p;
    tune(p);
    localStorage.setItem(K.current, p.id);
    this.events = read<GameEvent[]>(K.events(p.id), []);
    this.state = derive(this.events);
    this.reupload(p);
    await this.pull();
  }

  /**
   * Una vez por perfil y dispositivo: vuelve a encolar todo lo guardado aquí. El servidor ignora lo
   * que ya tiene, así que solo entra lo que le falte (por ejemplo, tras borrar y recrear un perfil).
   */
  private reupload(p: Profile): void {
    const flag = `trompeta.resubido2.${p.id}`;
    if (localStorage.getItem(flag) || !this.events.length) return;
    const queue = read<GameEvent[]>(K.queue, []);
    const queued = new Set(queue.map((e) => e.id));
    write(K.queue, [...queue, ...this.events.filter((e) => !queued.has(e.id)).map((e) => ({ ...e, profile: p.id }))]);
    localStorage.setItem(flag, '1');
  }

  leave(): void {
    if (this.profile) localStorage.removeItem(`trompeta.abierto.${this.profile.id}`); // la próxima vez, la clave
    this.profile = null;
    tune(null);
    this.state = emptyState(); // el gato del siguiente jugador no lleva la ropa del anterior
    localStorage.removeItem(K.current);
  }

  /**
   * Iguala la copia del dispositivo con la nube. Normalmente basta con traer lo nuevo; si al contar no
   * salen los mismos eventos que en el servidor, se descarta la copia y se baja entera.
   */
  async pull(): Promise<void> {
    const p = this.profile;
    if (!p) return;
    this.pulledAt = Date.now();
    try {
      await this.flush();
      const mine = () => read<GameEvent[]>(K.queue, []).filter((e) => e.profile === p.id);
      const before = mine(); // por si terminan de subir mientras llega la respuesta
      const from = this.events.length;
      let seq = Number(localStorage.getItem(K.seq(p.id)) ?? 0);
      let cloud = new Map(this.events.slice(0, from).map((e) => [e.id, e]));
      for (const e of before) cloud.delete(e.id);
      const load = async () => {
        for (;;) {
          const { events, total } = await api<{ events: (GameEvent & { seq: number })[]; total: number }>(`/events?profile=${p.id}&after=${seq}`);
          for (const { id, ts, type, data } of events) cloud.set(id, { id, profile: p.id, ts, type, data });
          if (events.length) seq = events[events.length - 1].seq;
          if (events.length < 5000) return total;
        }
      };
      const total = await load();
      if (cloud.size !== total) {
        seq = 0;
        cloud = new Map();
        await load();
      }
      if (this.profile?.id !== p.id) return;
      // Lo de la nube, más lo que está por subir y lo que se haya jugado mientras tanto.
      for (const e of [...before, ...mine(), ...this.events.slice(from)]) if (!cloud.has(e.id)) cloud.set(e.id, e);
      this.events = [...cloud.values()];
      this.state = derive(this.events);
      write(K.events(p.id), this.events);
      localStorage.setItem(K.seq(p.id), String(seq));
      this.online = true;
    } catch {
      this.online = false;
    }
  }

  /** Para la pantalla de inicio: dice si se ha jugado en otro dispositivo desde la última vez. */
  async refresh(): Promise<boolean> {
    if (Date.now() - this.pulledAt < 15000) return false;
    const n = this.events.length;
    await this.pull();
    return this.events.length !== n;
  }

  emit(type: GameEvent['type'], data: Record<string, unknown>): void {
    if (!this.profile) return;
    const e: GameEvent = { id: uid(), profile: this.profile.id, ts: Date.now(), type, data };
    this.events.push(e);
    apply(this.state, e);
    write(K.events(this.profile.id), this.events);
    write(K.queue, [...read<GameEvent[]>(K.queue, []), e]);
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.flush(), 2500);
  }

  pending(): number {
    return read<GameEvent[]>(K.queue, []).length;
  }

  flush(): Promise<void> {
    this.flushing ??= this.doFlush().finally(() => (this.flushing = null));
    return this.flushing;
  }

  private async doFlush(): Promise<void> {
    for (let round = 0; round < 20; round++) {
      const queue = read<GameEvent[]>(K.queue, []);
      if (!queue.length) return;
      try {
        const { ids } = await api<{ ids: string[] }>('/events', { method: 'POST', body: JSON.stringify({ events: queue.slice(0, 400) }) });
        if (!ids.length) return;
        const sent = new Set(ids);
        write(K.queue, read<GameEvent[]>(K.queue, []).filter((e) => !sent.has(e.id)));
        this.online = true;
      } catch {
        this.online = false;
        return;
      }
    }
  }

  /** Al cerrar o cambiar de app: envío que sobrevive al cierre de la página. */
  private flushNow(keepalive: boolean): void {
    const queue = read<GameEvent[]>(K.queue, []);
    if (!queue.length) return;
    void api('/events', { method: 'POST', body: JSON.stringify({ events: queue.slice(0, 100) }), keepalive }).then(
      (r) => {
        const sent = new Set((r as { ids: string[] }).ids);
        write(K.queue, read<GameEvent[]>(K.queue, []).filter((e) => !sent.has(e.id)));
      },
      () => undefined,
    );
  }

  allEvents(): GameEvent[] {
    return this.events;
  }
}

export const store = new Store();
