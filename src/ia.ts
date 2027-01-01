// Refuerzo con IA: código del tutor, clave de Anthropic cifrada por cuenta, cola de análisis y la llamada a Claude.
// La clave nunca sale del servidor. La IA solo elige entre los candidatos que le manda la app y explica a los mayores.
import Anthropic from '@anthropic-ai/sdk';
import { validatePlan, type IaPlan } from './ia-validar';

export interface IaEnv {
  DB: D1Database;
  IA_CIFRADO?: string; // 32 bytes en base64: cifra las claves guardadas
  ANTHROPIC_API_KEY?: string; // clave de la familia «casa» (secreto del Worker): solo para sus cuentas sin clave propia
  LIMITER?: { limit(opts: { key: string }): Promise<{ success: boolean }> };
}

const MODEL = 'claude-opus-5-6';
const MANUAL_GAP = 20 * 3600_000; // «Analizar ahora»: como mucho una vez al día
const AUTO_GAP = 3 * 86400_000; // automático: como mucho cada 3 días
const MONTH_CAP = 15; // tope de análisis al mes por cuenta
const STUCK_MS = 15 * 60_000; // un análisis «en curso» más tiempo que esto se da por perdido

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

export const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
export const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

// ───────── Código del tutor (uno por familia) ─────────

/** La familia original es la única que puede usar la clave de Anthropic guardada en el Worker. */
export const HOME = 'casa';
/** Dónde va la clave de Anthropic de una familia, puesta desde la app (cifrada como las de las cuentas). */
const famSlot = (fam: string) => `familia:${fam}`;
/**
 * La clave común de una familia: la que puso el tutor en la app o, si no hay, en la familia original,
 * el secreto del Worker. Las cuentas con clave propia usan la suya.
 */
async function familyKey(env: IaEnv, fam: string): Promise<string | null> {
  return (await loadKey(env, famSlot(fam))) ?? (fam === HOME ? env.ANTHROPIC_API_KEY ?? null : null);
}

export async function pinHash(pin: string, salt: Uint8Array): Promise<string> {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100_000 }, base, 256);
  return b64(new Uint8Array(bits));
}

export async function pinStored(env: IaEnv, fam: string): Promise<{ salt: string; hash: string } | null> {
  const row = await env.DB.prepare('SELECT pin FROM familias WHERE id = ?').bind(fam).first<{ pin: string | null }>();
  return row?.pin ? (JSON.parse(row.pin) as { salt: string; hash: string }) : null;
}

/** Guarda un código de tutor nuevo para la familia. */
export async function savePin(env: IaEnv, fam: string, pin: string): Promise<void> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  await env.DB.prepare('UPDATE familias SET pin = ? WHERE id = ?').bind(JSON.stringify({ salt: b64(salt), hash: await pinHash(pin, salt) }), fam).run();
}

/** Comprueba el código del tutor. Los intentos fallidos gastan el mismo límite que el código de familia. */
export async function checkPin(env: IaEnv, fam: string, pin: unknown, ip: string): Promise<'ok' | 'sin_pin' | 'pin' | 'demasiados_intentos'> {
  const stored = await pinStored(env, fam);
  if (!stored) return 'sin_pin';
  if (typeof pin !== 'string' || !/^\d{4,6}$/.test(pin)) return 'pin';
  const given = await pinHash(pin, unb64(stored.salt));
  let diff = given.length ^ stored.hash.length;
  for (let i = 0; i < Math.min(given.length, stored.hash.length); i++) diff |= given.charCodeAt(i) ^ stored.hash.charCodeAt(i);
  if (diff === 0) return 'ok';
  if (env.LIMITER && !(await env.LIMITER.limit({ key: `pin:${ip}` })).success) return 'demasiados_intentos';
  return 'pin';
}

// ───────── Clave cifrada ─────────

async function cipherKey(env: IaEnv): Promise<CryptoKey | null> {
  if (!env.IA_CIFRADO) return null;
  const raw = unb64(env.IA_CIFRADO);
  if (raw.length !== 32) return null;
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

async function saveKey(env: IaEnv, profile: string, apiKey: string): Promise<void> {
  const k = (await cipherKey(env))!;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(profile) }, k, new TextEncoder().encode(apiKey)));
  await env.DB.prepare('INSERT INTO ia_claves (profile_id, cifrada, iv, ultimos4, updated_at) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(profile_id) DO UPDATE SET cifrada = ?2, iv = ?3, ultimos4 = ?4, updated_at = ?5')
    .bind(profile, b64(data), b64(iv), apiKey.slice(-4), Date.now())
    .run();
}

async function loadKey(env: IaEnv, profile: string): Promise<string | null> {
  const row = await env.DB.prepare('SELECT cifrada, iv FROM ia_claves WHERE profile_id = ?').bind(profile).first<{ cifrada: string; iv: string }>();
  const k = await cipherKey(env);
  if (!row || !k) return null;
  try {
    const out = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(row.iv), additionalData: new TextEncoder().encode(profile) }, k, unb64(row.cifrada));
    return new TextDecoder().decode(out);
  } catch {
    return null;
  }
}

/** Una llamada gratuita para saber si la clave sirve. */
async function keyWorks(apiKey: string): Promise<boolean> {
  try {
    await new Anthropic({ apiKey, maxRetries: 1, timeout: 20_000 }).models.retrieve(MODEL);
    return true;
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError || err instanceof Anthropic.NotFoundError) return false;
    throw err;
  }
}

// ───────── Rutas /api/ia/* ─────────

const ID = /^[A-Za-z0-9_-]{6,64}$/;

/** `tutor`: la petición lleva un permiso de tutor válido para esta familia. */
export async function handleIa(path: string, request: Request, env: IaEnv, fam: string, tutor: boolean): Promise<Response | null> {
  if (!path.startsWith('/ia')) return null;
  const method = request.method;
  const ip = request.headers.get('cf-connecting-ip') ?? 'desconocida';

  // Versiones antiguas de la app: crear o cambiar el código del tutor desde aquí.
  if (path === '/ia/pin' && method === 'POST') {
    const b = (await request.json()) as { pin?: string; nuevo?: string };
    if (typeof b.nuevo !== 'string' || !/^\d{4,6}$/.test(b.nuevo)) return json({ error: 'pin_formato' }, 400);
    if (!tutor && (await pinStored(env, fam))) {
      const r = await checkPin(env, fam, b.pin, ip);
      if (r !== 'ok') return json({ error: r }, r === 'demasiados_intentos' ? 429 : 403);
    }
    await savePin(env, fam, b.nuevo);
    return json({ ok: true });
  }

  // Clave de Anthropic de la familia: la ve, la pone y la quita el tutor.
  if (path === '/ia/familia') {
    if (!tutor) return json({ error: 'tutor' }, 403);
    if (method === 'GET') {
      const own = await env.DB.prepare('SELECT ultimos4, updated_at FROM ia_claves WHERE profile_id = ?').bind(famSlot(fam)).first<{ ultimos4: string; updated_at: number }>();
      const server = fam === HOME && env.ANTHROPIC_API_KEY ? env.ANTHROPIC_API_KEY.slice(-4) : null;
      return json({ cifrado: !!(await cipherKey(env)), app: own ? { ultimos4: own.ultimos4, desde: own.updated_at } : null, servidor: server ? { ultimos4: server } : null });
    }
    if (method === 'DELETE') {
      await env.DB.prepare('DELETE FROM ia_claves WHERE profile_id = ?').bind(famSlot(fam)).run();
      return json({ ok: true });
    }
    if (method === 'PUT') {
      const b = (await request.json().catch(() => ({}))) as { clave?: string };
      const apiKey = (b.clave ?? '').trim();
      if (!/^sk-ant-[A-Za-z0-9_-]{20,300}$/.test(apiKey)) return json({ error: 'clave_formato' }, 400);
      if (!(await cipherKey(env))) return json({ error: 'sin_cifrado' }, 500);
      let works: boolean;
      try {
        works = await keyWorks(apiKey);
      } catch {
        return json({ error: 'sin_conexion' }, 502);
      }
      if (!works) return json({ error: 'clave_no_vale' }, 400);
      await saveKey(env, famSlot(fam), apiKey);
      return json({ ok: true, ultimos4: apiKey.slice(-4) });
    }
  }

  const m = /^\/ia\/([A-Za-z0-9_-]{6,64})(\/[a-z]+)?$/.exec(path);
  if (!m || !ID.test(m[1])) return json({ error: 'no_existe' }, 404);
  const profile = m[1];
  const sub = m[2] ?? '';
  const exists = await env.DB.prepare('SELECT ai FROM profiles WHERE id = ? AND family_id = ?').bind(profile, fam).first<{ ai: number }>();
  if (!exists) return json({ error: 'no_existe' }, 404);

  // Estado: si está activa, si hay clave (solo los 4 últimos caracteres) y el último plan.
  if (sub === '' && method === 'GET') {
    const own = await env.DB.prepare('SELECT ultimos4, updated_at FROM ia_claves WHERE profile_id = ?').bind(profile).first<{ ultimos4: string; updated_at: number }>();
    const shared = await familyKey(env, fam);
    const key = own ? { ...own, familia: false } : shared ? { ultimos4: shared.slice(-4), updated_at: 0, familia: true } : null;
    const last = await env.DB.prepare("SELECT id, created_at, finished_at, plan FROM analisis WHERE profile_id = ? AND estado = 'hecho' ORDER BY created_at DESC LIMIT 1").bind(profile).first<{ id: string; created_at: number; finished_at: number; plan: string }>();
    const queued = await env.DB.prepare("SELECT estado, created_at FROM analisis WHERE profile_id = ? AND estado IN ('pendiente', 'en_curso') LIMIT 1").bind(profile).first<{ estado: string; created_at: number }>();
    const failed = await env.DB.prepare("SELECT error, finished_at FROM analisis WHERE profile_id = ? ORDER BY created_at DESC LIMIT 1").bind(profile).first<{ error: string | null; finished_at: number | null }>();
    return json({
      activa: !!exists.ai,
      pin: !!(await pinStored(env, fam)),
      cifrado: !!(await cipherKey(env)),
      clave: key ? { ultimos4: key.ultimos4, desde: key.updated_at, familia: key.familia } : null,
      plan: last ? { id: last.id, fecha: last.finished_at ?? last.created_at, ...(JSON.parse(last.plan) as object) } : null,
      enCola: queued ? queued.estado : null,
      ultimoError: failed?.error ?? null,
    });
  }

  // Cambiar clave, activar o desactivar: siempre con PIN.
  if ((sub === '/clave' || sub === '/activa') && (method === 'PUT' || method === 'DELETE')) {
    const b = (await request.json().catch(() => ({}))) as { pin?: string; clave?: string; activa?: boolean };
    const r = tutor ? 'ok' : await checkPin(env, fam, b.pin, ip);
    if (r !== 'ok') return json({ error: r }, r === 'demasiados_intentos' ? 429 : 403);
    if (sub === '/activa') {
      await env.DB.prepare('UPDATE profiles SET ai = ? WHERE id = ?').bind(method === 'PUT' && b.activa ? 1 : 0, profile).run();
      return json({ ok: true });
    }
    if (method === 'DELETE') {
      await env.DB.batch([env.DB.prepare('DELETE FROM ia_claves WHERE profile_id = ?').bind(profile), env.DB.prepare('UPDATE profiles SET ai = 0 WHERE id = ?').bind(profile)]);
      return json({ ok: true });
    }
    const apiKey = (b.clave ?? '').trim();
    if (!/^sk-ant-[A-Za-z0-9_-]{20,300}$/.test(apiKey)) return json({ error: 'clave_formato' }, 400);
    if (!(await cipherKey(env))) return json({ error: 'sin_cifrado' }, 500);
    let works: boolean;
    try {
      works = await keyWorks(apiKey);
    } catch {
      return json({ error: 'sin_conexion' }, 502);
    }
    if (!works) return json({ error: 'clave_no_vale' }, 400);
    await saveKey(env, profile, apiKey);
    return json({ ok: true, ultimos4: apiKey.slice(-4) });
  }

  // Encolar un análisis con el resumen que calcula la app. Lo ejecuta el cron, nunca esta petición.
  if (sub === '/analizar' && method === 'POST') {
    const b = (await request.json()) as { resumen?: unknown; manual?: boolean };
    const resumen = JSON.stringify(b.resumen ?? null);
    if (resumen.length < 10 || resumen.length > 30_000) return json({ error: 'datos' }, 400);
    if (!exists.ai) return json({ error: 'apagada' }, 409);
    if (!(await familyKey(env, fam)) && !(await env.DB.prepare('SELECT 1 AS x FROM ia_claves WHERE profile_id = ?').bind(profile).first())) return json({ error: 'sin_clave' }, 409);
    const now = Date.now();
    const lastOf = async (manual: boolean | null) =>
      (await env.DB.prepare(`SELECT MAX(created_at) AS t FROM analisis WHERE profile_id = ? AND estado != 'error'${manual === null ? '' : ` AND manual = ${manual ? 1 : 0}`}`).bind(profile).first<{ t: number | null }>())?.t ?? 0;
    const gap = b.manual ? MANUAL_GAP : AUTO_GAP;
    if (now - (await lastOf(b.manual ? true : null)) < gap) return json({ error: 'pronto' }, 429);
    const month = await env.DB.prepare("SELECT COUNT(*) AS n FROM analisis WHERE profile_id = ? AND created_at > ? AND estado != 'error'").bind(profile, now - 30 * 86400_000).first<{ n: number }>();
    if ((month?.n ?? 0) >= MONTH_CAP) return json({ error: 'tope' }, 429);
    const id = crypto.randomUUID();
    try {
      await env.DB.prepare("INSERT INTO analisis (id, profile_id, created_at, estado, manual, resumen) VALUES (?, ?, ?, 'pendiente', ?, ?)").bind(id, profile, now, b.manual ? 1 : 0, resumen).run();
    } catch {
      return json({ ok: true, yaEnCola: true }); // el índice único: ya había uno esperando
    }
    return json({ ok: true, id });
  }

  return json({ error: 'no_existe' }, 404);
}

// ───────── La llamada a Claude ─────────

const SYSTEM = `Eres el asistente pedagógico de una app familiar con la que niños y niñas de primaria aprenden trompeta o bombardino (instrumentos de metal en Si♭) en una banda de música española.

La app ya ha detectado con reglas fijas unas dificultades concretas («candidatos»). Tu trabajo:
1. Elegir UN candidato para reforzar ahora (o "ninguno" si ninguno merece la pena), pensando en lo que más le ayudará a avanzar. Si hay deberes del profesor, prefiere candidatos con esas notas; si ninguno encaja con los deberes, elige "ninguno".
2. Escribir para los mayores de la familia el motivo de esa elección y un resumen breve de cómo va.
3. Proponer ideas de lecciones o ejercicios que le faltan a la app, apoyadas en los datos.

Principios que no se rompen nunca:
- Equivocarse no cuenta como fallo: se aprende. Escribe siempre en positivo («está afianzando Re frente a Do», nunca «falla mucho Re»).
- Nada de porcentajes, cifras de aciertos, rachas ni comparaciones con otros niños. No escribas números en el motivo.
- Los nombres de las notas son los que te da la app (pueden ser de clave de fa o de trompeta); úsalos tal cual, no los traduzcas.
- No te inventes digitaciones, notas ni datos que no estén en el resumen.
- Español de España, frases cortas y claras para un padre o una madre sin formación musical.

Formato: el motivo, como mucho dos frases; el resumen, de tres a cinco frases; de cero a tres ideas, cada una en una frase con su porqué.`;

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['elegido', 'motivo', 'resumen', 'ideas'],
  properties: {
    elegido: { type: 'string', description: 'La clave exacta de un candidato, o "ninguno".' },
    motivo: { type: 'string' },
    resumen: { type: 'string' },
    ideas: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: ['idea', 'porque'], properties: { idea: { type: 'string' }, porque: { type: 'string' } } },
    },
  },
} as const;

async function askClaude(apiKey: string, resumen: string, candidateKeys: string[]): Promise<IaPlan> {
  const client = new Anthropic({ apiKey, maxRetries: 2, timeout: 10 * 60_000 });
  let lastErr = 'sin_respuesta';
  for (let attempt = 0; attempt < 2; attempt++) {
    const stream = client.beta.messages.stream({
      model: MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA as unknown as Record<string, unknown> } },
      system: SYSTEM,
      messages: [{ role: 'user', content: `Resumen de la actividad (JSON):\n${resumen}` }],
    });
    const msg = await stream.finalMessage();
    if (msg.stop_reason === 'refusal') throw new Error('rechazada');
    if (msg.stop_reason !== 'end_turn') {
      lastErr = String(msg.stop_reason); // p. ej. schema_enforcement_failed: se reintenta una vez
      continue;
    }
    const text = msg.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      lastErr = 'json';
      continue;
    }
    const plan = validatePlan(parsed, candidateKeys);
    if (plan) return { ...plan, modelo: msg.model };
    lastErr = 'no_valida';
  }
  throw new Error(lastErr);
}

/** El cron: toma un análisis pendiente cada vez (como mucho dos por pasada) y lo hace. */
export async function runQueue(env: IaEnv): Promise<void> {
  const now = Date.now();
  await env.DB.prepare("UPDATE analisis SET estado = 'error', error = 'perdido', finished_at = ? WHERE estado = 'en_curso' AND started_at < ?").bind(now, now - STUCK_MS).run();
  for (let i = 0; i < 2; i++) {
    const job = await env.DB.prepare("SELECT id, profile_id, resumen FROM analisis WHERE estado = 'pendiente' ORDER BY created_at LIMIT 1").first<{ id: string; profile_id: string; resumen: string }>();
    if (!job) return;
    const took = await env.DB.prepare("UPDATE analisis SET estado = 'en_curso', started_at = ? WHERE id = ? AND estado = 'pendiente'").bind(Date.now(), job.id).run();
    if (!took.meta.changes) continue; // otro cron se lo llevó
    const finish = (estado: string, plan: string | null, error: string | null) =>
      env.DB.prepare('UPDATE analisis SET estado = ?, plan = ?, error = ?, finished_at = ? WHERE id = ?').bind(estado, plan, error, Date.now(), job.id).run();
    try {
      const on = await env.DB.prepare('SELECT ai, family_id FROM profiles WHERE id = ?').bind(job.profile_id).first<{ ai: number; family_id: string }>();
      const apiKey = on?.ai ? ((await loadKey(env, job.profile_id)) ?? (await familyKey(env, on.family_id))) : null;
      if (!apiKey) {
        await finish('error', null, 'sin_clave');
        continue;
      }
      const keys = ((JSON.parse(job.resumen) as { candidatos?: { key?: string }[] }).candidatos ?? []).map((c) => String(c.key ?? ''));
      const plan = await askClaude(apiKey, job.resumen, keys);
      await finish('hecho', JSON.stringify(plan), null);
    } catch (err) {
      const msg = err instanceof Anthropic.AuthenticationError ? 'clave_no_vale' : err instanceof Anthropic.RateLimitError ? 'limite' : err instanceof Anthropic.APIError ? `api_${err.status}` : err instanceof Error ? err.message.slice(0, 60) : 'desconocido';
      await finish('error', null, msg);
    }
  }
}
