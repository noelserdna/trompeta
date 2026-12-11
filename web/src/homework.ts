// Deberes de la semana: lo que manda Daniel, puesto por la familia. Van por encima del mapa.
import { api } from './api';

export interface Homework {
  text: string; // lo que ha mandado el profesor, con sus palabras
  notes: string[]; // notas a practicar (puede ir vacío)
  piece?: string; // ejercicio o pieza
  from?: number;
  to?: number;
  tempo?: number;
}

const key = (p: string) => `trompeta.deberes.${p}`;

export function cachedHomework(profile: string): Homework | null {
  try {
    return JSON.parse(localStorage.getItem(key(profile)) ?? 'null') as Homework | null;
  } catch {
    return null;
  }
}

export async function loadHomework(profile: string): Promise<Homework | null> {
  try {
    const { homework } = await api<{ homework: Homework | null }>(`/homework?profile=${profile}`);
    localStorage.setItem(key(profile), JSON.stringify(homework));
    return homework;
  } catch {
    return cachedHomework(profile);
  }
}

export async function saveHomework(profile: string, hw: Homework | null): Promise<void> {
  localStorage.setItem(key(profile), JSON.stringify(hw));
  if (hw) await api(`/homework?profile=${profile}`, { method: 'PUT', body: JSON.stringify(hw) });
  else await api(`/homework?profile=${profile}`, { method: 'DELETE' });
}
