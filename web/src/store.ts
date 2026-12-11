// Guardado local-primero: cada respuesta es un evento con identificador propio. Se guarda en el
// dispositivo al instante y se envía en cola; el servidor los acepta repetidos sin problema.
import { api } from './api';
import { apply, derive, emptyState, type GameEvent, type State } from './state';

export interface Profile {
  id: string;
  nick: string;
  avatar: string;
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

  async profiles(): Promise<Profile[]> {
    try {
      const { profiles } = await api<{ profiles: Profile[] }>('/profiles');
      // Perfiles creados sin conexión que aún no han subido.
      const local = this.cachedProfiles().filter((p) => !profiles.some((r) => r.id === p.id));
      for (const p of local) await api('/profiles', { method: 'POST', body: JSON.stringify(p) }).catch(() => undefined);
      const all = [...profiles, ...local];
      write(K.profiles, all);
      this.online = true;
      return all;
    } catch (err) {
      this.online = false;
      if ((err as { status?: number }).status === 401) throw err;
      return this.cachedProfiles();
    }
  }

  async createProfile(nick: string, avatar: string): Promise<Profile> {
    const p: Profile = { id: uid(), nick: nick.trim().slice(0, 20), avatar };
    write(K.profiles, [...this.cachedProfiles(), p]);
    await api('/profiles', { method: 'POST', body: JSON.stringify(p) }).catch(() => undefined);
    return p;
  }

  async deleteProfile(id: string): Promise<void> {
    await api(`/profiles/${id}`, { method: 'DELETE' });
    write(K.profiles, this.cachedProfiles().filter((p) => p.id !== id));
    localStorage.removeItem(K.events(id));
    localStorage.removeItem(K.seq(id));
  }

  lastProfileId(): string {
    return localStorage.getItem(K.current) ?? '';
  }

  /** Entra en un perfil: carga lo local al instante y luego trae del servidor lo que falte. */
  async select(p: Profile): Promise<void> {
    this.profile = p;
    localStorage.setItem(K.current, p.id);
    this.events = read<GameEvent[]>(K.events(p.id), []);
    this.state = derive(this.events);
    await this.pull();
  }

  leave(): void {
    this.profile = null;
    localStorage.removeItem(K.current);
  }

  async pull(): Promise<void> {
    const p = this.profile;
    if (!p) return;
    try {
      const after = Number(localStorage.getItem(K.seq(p.id)) ?? 0);
      const { events } = await api<{ events: (GameEvent & { seq: number })[] }>(`/events?profile=${p.id}&after=${after}`);
      if (events.length && this.profile?.id === p.id) {
        const have = new Set(this.events.map((e) => e.id));
        const fresh = events.filter((e) => !have.has(e.id)).map(({ id, ts, type, data }) => ({ id, profile: p.id, ts, type, data }));
        if (fresh.length) {
          this.events.push(...fresh);
          this.state = derive(this.events);
          write(K.events(p.id), this.events);
        }
        localStorage.setItem(K.seq(p.id), String(events[events.length - 1].seq));
      }
      this.online = true;
      void this.flush();
    } catch {
      this.online = false;
    }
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
    const queue = read<GameEvent[]>(K.queue, []);
    if (!queue.length) return;
    try {
      const { ids } = await api<{ ids: string[] }>('/events', { method: 'POST', body: JSON.stringify({ events: queue.slice(0, 400) }) });
      const sent = new Set(ids);
      write(K.queue, read<GameEvent[]>(K.queue, []).filter((e) => !sent.has(e.id)));
      this.online = true;
    } catch {
      this.online = false;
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
