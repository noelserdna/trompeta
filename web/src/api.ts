// Cliente de la API. El código de familia llega una vez en el enlace (#k=...) y se guarda en el dispositivo.
const KEY = 'trompeta.codigo';

export function captureCodeFromUrl(): void {
  const m = /[#&]k=([A-Za-z0-9_-]+)/.exec(location.hash);
  if (m) {
    localStorage.setItem(KEY, m[1]);
    history.replaceState(null, '', location.pathname + location.search);
  }
}

export function familyCode(): string {
  return localStorage.getItem(KEY) ?? '';
}

export function setFamilyCode(code: string): void {
  localStorage.setItem(KEY, code.trim());
}

export async function api<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch('/api' + path, {
    ...init,
    headers: { 'x-familia': familyCode(), ...(init.body && typeof init.body === 'string' ? { 'content-type': 'application/json' } : {}), ...init.headers },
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
