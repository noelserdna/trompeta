// Cliente de la API. El código de familia llega una vez en el enlace (#k=...) y se guarda en el dispositivo.
const KEY = 'trompeta.codigo';

export function captureCodeFromUrl(): void {
  const m = /[#&]k=([A-Za-z0-9_-]+)/.exec(location.hash);
  if (m) {
    if (m[1] !== familyCode()) setFamilyCode(m[1]);
    history.replaceState(null, '', location.pathname + location.search);
  }
}

export function familyCode(): string {
  return localStorage.getItem(KEY) ?? '';
}

export function setFamilyCode(code: string): void {
  localStorage.setItem(KEY, code.trim());
  clearTutor(); // el permiso de tutor era de la otra familia
}

// Permiso de tutor: lo da el servidor al escribir el código del tutor y caduca solo (10 minutos en la
// tablet del alumno, un mes en el dispositivo del tutor si lo pide).
const TUTOR = 'trompeta.tutor';
export function tutorToken(): string {
  try {
    const t = JSON.parse(localStorage.getItem(TUTOR) ?? 'null') as { token: string; expires: number } | null;
    return t && t.expires > Date.now() ? t.token : '';
  } catch {
    return '';
  }
}
export const isTutor = (): boolean => !!tutorToken();
/** Cuándo caduca el permiso de tutor (0 si no hay). */
export function tutorExpires(): number {
  try {
    const t = JSON.parse(localStorage.getItem(TUTOR) ?? 'null') as { expires: number } | null;
    return t && t.expires > Date.now() ? t.expires : 0;
  } catch {
    return 0;
  }
}
/** Cambia el código del enlace sin perder el permiso de tutor (el tutor acaba de pedir uno nuevo). */
export function replaceFamilyCode(code: string): void {
  localStorage.setItem(KEY, code.trim());
}
export function setTutor(token: string, expires: number): void {
  localStorage.setItem(TUTOR, JSON.stringify({ token, expires }));
}
export function clearTutor(): void {
  localStorage.removeItem(TUTOR);
}

export async function api<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch('/api' + path, {
    // Con mala conexión no se queda esperando: a los 12 s se sigue con la copia del dispositivo.
    signal: init.method || !('timeout' in AbortSignal) ? undefined : AbortSignal.timeout(12000),
    ...init,
    headers: { 'x-familia': familyCode(), ...(tutorToken() ? { 'x-tutor': tutorToken() } : {}), ...(init.body && typeof init.body === 'string' ? { 'content-type': 'application/json' } : {}), ...init.headers },
  });
  if (!res.ok) throw new ApiError(res.status, await res.text().catch(() => ''));
  return (await res.json()) as T;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    body: string,
  ) {
    super(`API ${status}: ${body}`);
  }
}
