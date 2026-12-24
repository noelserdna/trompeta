import { describe, expect, it } from 'vitest';
import { backoff, hashPin } from '../web/src/music/clave';
// El módulo del servidor se carga sin tipos: su tsconfig es otro (el del worker).
const server = (): Promise<{ b64(u: Uint8Array): string; pinHash(pin: string, salt: Uint8Array): Promise<string> }> => import('../src/' + 'ia');

describe('clave secreta', () => {
  it('el dispositivo calcula lo mismo que el servidor', async () => {
    const { b64, pinHash } = await server();
    const salt = crypto.getRandomValues(new Uint8Array(16));
    expect(await hashPin('3719', b64(salt))).toBe(await pinHash('3719', salt));
    expect(await hashPin('3718', b64(salt))).not.toBe(await pinHash('3719', salt));
  });
  it('espera tras cinco fallos, doblando hasta 5 minutos', () => {
    expect(backoff(4)).toBe(0);
    expect(backoff(5)).toBe(30_000);
    expect(backoff(6)).toBe(60_000);
    expect(backoff(9)).toBe(300_000);
    expect(backoff(20)).toBe(300_000);
  });
});
