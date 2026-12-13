import { describe, expect, it } from 'vitest';
import { ClapDetector } from '../web/src/audio/claps';

const SR = 48000;
/** Una habitación con ruido y palmadas (ruido fuerte que decae en ~40 ms) en esos instantes. */
function room(seconds: number, claps: number[], noise = 0.01, loud = 0.6): Float32Array {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const out = new Float32Array(Math.round(seconds * SR));
  for (let i = 0; i < out.length; i++) out[i] = rnd() * noise;
  for (const c of claps) {
    const s = Math.round(c * SR);
    for (let k = 0; k < SR * 0.08 && s + k < out.length; k++) out[s + k] += rnd() * loud * Math.exp(-k / (SR * 0.012));
  }
  return out;
}
/** Lo que haría la app: leer los últimos 2048 valores unas 60 veces por segundo. */
function listen(signal: Float32Array, det = new ClapDetector()): number[] {
  const found: number[] = [];
  for (let end = 2048; end <= signal.length; end += 800) {
    found.push(...det.push(signal.subarray(end - 2048, end), SR, (end - 1) / SR));
  }
  return found;
}

describe('palmadas', () => {
  it('encuentra cada palmada a su tiempo', () => {
    const claps = [0.5, 1.33, 2.16, 2.58, 3.0];
    const got = listen(room(3.5, claps));
    expect(got).toHaveLength(claps.length);
    got.forEach((t, i) => expect(Math.abs(t - claps[i])).toBeLessThan(0.01));
  });
  it('no cuenta el eco ni el ruido de fondo', () => {
    expect(listen(room(2, []))).toHaveLength(0);
    expect(listen(room(2, [], 0.04))).toHaveLength(0);
    expect(listen(room(2, [0.5, 0.56]))).toHaveLength(1);
  });
  it('oye palmadas flojas en una habitación tranquila', () => {
    expect(listen(room(2, [0.4, 1.0, 1.6], 0.003, 0.12))).toHaveLength(3);
  });
});
