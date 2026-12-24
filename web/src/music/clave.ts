// Cálculos de la clave secreta sin DOM (se prueban junto al servidor).
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** El mismo cálculo que hace el servidor (PBKDF2-SHA256, 100 000 vueltas). */
export async function hashPin(pin: string, salt: string): Promise<string> {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(salt), iterations: 100_000 }, base, 256);
  return b64(new Uint8Array(bits));
}

/** Tras 5 fallos, una espera de 30 s que se dobla con cada fallo más, hasta 5 min. */
export function backoff(fails: number): number {
  return fails < 5 ? 0 : Math.min(300_000, 30_000 * 2 ** (fails - 5));
}
