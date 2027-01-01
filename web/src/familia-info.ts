// La familia (o grupo de alumnos) de este dispositivo: nombre, profesor y si los alumnos pueden darse
// de alta solos. Se guarda una copia para usarla sin conexión.
import { api } from './api';

export interface FamilyInfo {
  id: string;
  nombre: string;
  profesor: string;
  altaLibre: boolean;
  tieneCodigo: boolean; // ¿tiene ya código de tutor?
  tutor?: boolean; // ¿este dispositivo tiene ahora permiso de tutor?
}

/** La familia de siempre, la que ya existía antes de poder crear otras. */
export const HOME_FAMILY = 'casa';
const KEY = 'trompeta.familia';
const canStore = typeof localStorage !== 'undefined';

let info: FamilyInfo | null = (() => {
  try {
    return canStore ? (JSON.parse(localStorage.getItem(KEY) ?? 'null') as FamilyInfo | null) : null;
  } catch {
    return null;
  }
})();

export const family = (): FamilyInfo | null => info;

export function setFamily(f: FamilyInfo | null): void {
  info = f;
  if (!canStore) return;
  if (f) localStorage.setItem(KEY, JSON.stringify(f));
  else localStorage.removeItem(KEY);
}

export async function loadFamily(): Promise<FamilyInfo | null> {
  try {
    setFamily(await api<FamilyInfo>('/familia'));
  } catch {
    /* sin conexión: la última copia */
  }
  return info;
}
