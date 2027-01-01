// API de la app de trompeta. Todo lo estático lo sirve Cloudflare directamente; aquí solo llega /api/*.
// Cada petición lleva el código de su familia (x-familia) y, si es cosa del tutor, su permiso (x-tutor).
import { PIECES } from './pieces';
import { b64, checkPin, handleIa, HOME, pinHash, pinStored, runQueue, savePin, unb64 } from './ia';

interface Env {
  DB: D1Database;
  GRABACIONES: R2Bucket;
  FAMILY_CODE: string;
  IA_CIFRADO?: string;
  ANTHROPIC_API_KEY?: string;
  LIMITER?: { limit(opts: { key: string }): Promise<{ success: boolean }> };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

async function sha256(text: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
}
const hex = (u: Uint8Array) => [...u].map((b) => b.toString(16).padStart(2, '0')).join('');
const randomCode = (bytes: number) => b64(crypto.getRandomValues(new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** Comparación en tiempo constante (sobre los resúmenes, para no filtrar ni la longitud). */
async function sameCode(given: string, expected: string): Promise<boolean> {
  const [a, b] = await Promise.all([sha256(given), sha256(expected)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

const ID = /^[A-Za-z0-9_-]{6,64}$/;
/** En la tablet del alumno el permiso dura poco; en el dispositivo del tutor, un mes. */
const TUTOR_SHORT = 10 * 60_000;
const TUTOR_LONG = 30 * 86400_000;
/** Familias nuevas al día como mucho (entre todas): la app es pública y no debe poder llenarse. */
const NEW_FAMILIES_PER_DAY = 30;

/** ¿De qué familia es este código? La original («casa») se da de alta sola la primera vez. */
async function familyOf(env: Env, given: string): Promise<string | null> {
  if (!given || given.length > 100) return null;
  const hash = hex(await sha256(given));
  const row = await env.DB.prepare('SELECT id FROM familias WHERE codigo_hash = ?').bind(hash).first<{ id: string }>();
  if (row) return row.id;
  if (env.FAMILY_CODE && (await sameCode(given, env.FAMILY_CODE))) {
    if (await env.DB.prepare('SELECT 1 AS x FROM familias WHERE id = ?').bind(HOME).first()) return null; // su código ya se cambió
    // Se lleva el PIN de mayores de antes, si lo había, como código del tutor.
    const old = await env.DB.prepare("SELECT valor FROM ajustes WHERE clave = 'pin'").first<{ valor: string }>().catch(() => null);
    await env.DB.prepare("INSERT OR IGNORE INTO familias (id, nombre, codigo_hash, pin, profesor, alta_libre, created_at) VALUES (?, 'Familia', ?, ?, '', 1, ?)")
      .bind(HOME, hash, old?.valor ?? null, Date.now())
      .run();
    return HOME;
  }
  return null;
}

async function tutorOk(env: Env, fam: string, request: Request): Promise<boolean> {
  const token = request.headers.get('x-tutor') ?? '';
  if (!token || token.length > 100) return false;
  const row = await env.DB.prepare('SELECT family_id, expires FROM tutor_sesiones WHERE token_hash = ?').bind(hex(await sha256(token))).first<{ family_id: string; expires: number }>();
  return !!row && row.family_id === fam && row.expires > Date.now();
}

async function newSession(env: Env, fam: string, long: boolean): Promise<{ token: string; expires: number }> {
  const token = randomCode(32);
  const expires = Date.now() + (long ? TUTOR_LONG : TUTOR_SHORT);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM tutor_sesiones WHERE expires < ?').bind(Date.now()),
    env.DB.prepare('INSERT INTO tutor_sesiones (token_hash, family_id, expires) VALUES (?, ?, ?)').bind(hex(await sha256(token)), fam, expires),
  ]);
  return { token, expires };
}

const familyInfo = async (env: Env, fam: string) => {
  const f = await env.DB.prepare('SELECT id, nombre, profesor, alta_libre, pin FROM familias WHERE id = ?').bind(fam).first<{ id: string; nombre: string; profesor: string; alta_libre: number; pin: string | null }>();
  return f ? { id: f.id, nombre: f.nombre, profesor: f.profesor, altaLibre: !!f.alta_libre, tieneCodigo: !!f.pin } : null;
};

const cleanName = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '');
const PIN_OK = (v: unknown): v is string => typeof v === 'string' && /^\d{4,6}$/.test(v);

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname.replace(/^\/api/, '');
    const method = request.method;
    const ip = request.headers.get('cf-connecting-ip') ?? 'desconocida';

    try {
      // Crear una familia nueva: lo único que no pide código. Da el enlace y entra ya como tutor.
      if (path === '/familias' && method === 'POST') {
        if (env.LIMITER && !(await env.LIMITER.limit({ key: `alta:${ip}` })).success) return json({ error: 'demasiados_intentos' }, 429);
        const b = (await request.json().catch(() => ({}))) as { nombre?: string; profesor?: string; pin?: string; tutor?: { id?: string; nick?: string; avatar?: string } };
        const nombre = cleanName(b.nombre, 40);
        const nick = cleanName(b.tutor?.nick, 20);
        if (!nombre || !nick || !b.tutor?.id || !ID.test(b.tutor.id) || !PIN_OK(b.pin)) return json({ error: 'datos' }, 400);
        const today = await env.DB.prepare('SELECT COUNT(*) AS n FROM familias WHERE created_at > ?').bind(Date.now() - 86400_000).first<{ n: number }>();
        if ((today?.n ?? 0) >= NEW_FAMILIES_PER_DAY) return json({ error: 'cupo' }, 429);
        if (await env.DB.prepare('SELECT 1 AS x FROM profiles WHERE id = ?').bind(b.tutor.id).first()) return json({ error: 'datos' }, 409);
        const fam = randomCode(12);
        const codigo = randomCode(18);
        const salt = crypto.getRandomValues(new Uint8Array(16));
        const pin = JSON.stringify({ salt: b64(salt), hash: await pinHash(b.pin, salt) });
        await env.DB.batch([
          env.DB.prepare('INSERT INTO familias (id, nombre, codigo_hash, pin, profesor, alta_libre, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)').bind(fam, nombre, hex(await sha256(codigo)), pin, cleanName(b.profesor, 40), Date.now()),
          env.DB.prepare("INSERT INTO profiles (id, nick, avatar, created_at, instrument, clef, fur, family_id, role) VALUES (?, ?, ?, ?, 'trompeta', 'sol', 'negro', ?, 'tutor')").bind(b.tutor.id, nick, cleanName(b.tutor.avatar, 20) || 'luna', Date.now(), fam),
        ]);
        return json({ ok: true, codigo, familia: await familyInfo(env, fam), ...(await newSession(env, fam, true)) });
      }

      const fam = await familyOf(env, request.headers.get('x-familia') ?? '');
      if (!fam) {
        if (!env.FAMILY_CODE) return json({ error: 'sin_configurar' }, 500);
        // Solo los intentos fallidos consumen el límite, así jugar nunca se frena.
        if (env.LIMITER && !(await env.LIMITER.limit({ key: ip })).success) return json({ error: 'demasiados_intentos' }, 429);
        return json({ error: 'codigo' }, 401);
      }
      const tutor = await tutorOk(env, fam, request);
      const needTutor = () => json({ error: 'tutor' }, 403);
      const inFamily = async (id: string) => ID.test(id) && !!(await env.DB.prepare('SELECT 1 AS x FROM profiles WHERE id = ? AND family_id = ?').bind(id, fam).first());

      if (path === '/ping') return json({ ok: true, familia: fam });

      // ───────── La familia y el tutor ─────────
      if (path === '/familia' && method === 'GET') return json({ ...(await familyInfo(env, fam)), tutor });
      if (path === '/familia' && method === 'PUT') {
        if (!tutor) return needTutor();
        const b = (await request.json().catch(() => ({}))) as { nombre?: string; profesor?: string; altaLibre?: boolean };
        const nombre = cleanName(b.nombre, 40);
        await env.DB.prepare('UPDATE familias SET nombre = COALESCE(?, nombre), profesor = COALESCE(?, profesor), alta_libre = COALESCE(?, alta_libre) WHERE id = ?')
          .bind(nombre || null, typeof b.profesor === 'string' ? cleanName(b.profesor, 40) : null, typeof b.altaLibre === 'boolean' ? (b.altaLibre ? 1 : 0) : null, fam)
          .run();
        return json({ ok: true, familia: await familyInfo(env, fam) });
      }
      // Escribir el código del tutor: da un permiso temporal (o de un mes en su propio dispositivo).
      if (path === '/familia/tutor' && method === 'POST') {
        const b = (await request.json().catch(() => ({}))) as { pin?: string; recordar?: boolean };
        const r = await checkPin(env, fam, b.pin, ip);
        if (r !== 'ok') return json({ error: r }, r === 'demasiados_intentos' ? 429 : r === 'sin_pin' ? 409 : 403);
        return json({ ok: true, ...(await newSession(env, fam, !!b.recordar)) });
      }
      if (path === '/familia/tutor' && method === 'DELETE') {
        const token = request.headers.get('x-tutor') ?? '';
        if (token) await env.DB.prepare('DELETE FROM tutor_sesiones WHERE token_hash = ?').bind(hex(await sha256(token))).run();
        return json({ ok: true });
      }
      // Crear el código del tutor (si la familia aún no tiene) o cambiarlo (con permiso o sabiendo el actual).
      // Al cambiarlo se cierran todos los permisos dados con el anterior.
      if (path === '/familia/pin' && method === 'POST') {
        const b = (await request.json().catch(() => ({}))) as { pin?: string; nuevo?: string; recordar?: boolean };
        if (!PIN_OK(b.nuevo)) return json({ error: 'pin_formato' }, 400);
        if (!tutor && (await pinStored(env, fam))) {
          const r = await checkPin(env, fam, b.pin, ip);
          if (r !== 'ok') return json({ error: r }, r === 'demasiados_intentos' ? 429 : 403);
        }
        await savePin(env, fam, b.nuevo);
        await env.DB.prepare('DELETE FROM tutor_sesiones WHERE family_id = ?').bind(fam).run();
        return json({ ok: true, ...(await newSession(env, fam, !!b.recordar)) });
      }
      // Enlace nuevo: el anterior deja de valer en todos los dispositivos.
      if (path === '/familia/codigo' && method === 'POST') {
        if (!tutor) return needTutor();
        const codigo = randomCode(18);
        await env.DB.prepare('UPDATE familias SET codigo_hash = ? WHERE id = ?').bind(hex(await sha256(codigo)), fam).run();
        return json({ ok: true, codigo });
      }

      const ia = await handleIa(path, request, env, fam, tutor);
      if (ia) return ia;

      // ───────── Cuentas ─────────
      if (path === '/profiles' && method === 'GET') {
        const { results } = await env.DB.prepare('SELECT id, nick, avatar, instrument, clef, fur, ai, pin, role FROM profiles WHERE family_id = ? ORDER BY created_at').bind(fam).all();
        return json({ profiles: results });
      }
      if (path === '/profiles' && method === 'POST') {
        const b = (await request.json()) as { id?: string; nick?: string; avatar?: string; instrument?: string; clef?: string; fur?: string; role?: string };
        const nick = (b.nick ?? '').trim().slice(0, 20);
        if (!b.id || !ID.test(b.id) || !nick) return json({ error: 'datos' }, 400);
        // Una versión antigua de la app no los manda: entonces no se tocan.
        const instrument = b.instrument === 'bombardino' || b.instrument === 'trompeta' ? b.instrument : null;
        const clef = b.clef === 'fa' || b.clef === 'faSib' || b.clef === 'sol' ? b.clef : null;
        const fur = b.fur === 'naranja' || b.fur === 'negro' || b.fur === 'yorkshire' ? b.fur : null;
        const old = await env.DB.prepare('SELECT family_id, instrument, clef FROM profiles WHERE id = ?').bind(b.id).first<{ family_id: string; instrument: string; clef: string }>();
        if (old && old.family_id !== fam) return json({ error: 'datos' }, 409);
        if (!old) {
          // Cuenta nueva: la de tutor la crea solo un tutor; la de alumno, también el alumno si la familia lo permite.
          const role = b.role === 'tutor' ? 'tutor' : 'alumno';
          if (role === 'tutor' && !tutor) return needTutor();
          if (role === 'alumno' && !tutor && !(await familyInfo(env, fam))?.altaLibre) return json({ error: 'alta_cerrada' }, 403);
          await env.DB.prepare("INSERT INTO profiles (id, nick, avatar, created_at, instrument, clef, fur, family_id, role) VALUES (?, ?, ?, ?, COALESCE(?, 'trompeta'), COALESCE(?, 'sol'), COALESCE(?, 'negro'), ?, ?)")
            .bind(b.id, nick, (b.avatar ?? 'gato').slice(0, 20), Date.now(), instrument, clef, fur, fam, role)
            .run();
          return json({ ok: true });
        }
        // El instrumento y la clave de lectura son cosa del tutor; el nombre y el color del gato, del alumno.
        if (((instrument && instrument !== old.instrument) || (clef && clef !== old.clef)) && !tutor) return needTutor();
        await env.DB.prepare('UPDATE profiles SET nick = ?, avatar = ?, instrument = COALESCE(?, instrument), clef = COALESCE(?, clef), fur = COALESCE(?, fur) WHERE id = ?')
          .bind(nick, (b.avatar ?? 'gato').slice(0, 20), instrument, clef, fur, b.id)
          .run();
        return json({ ok: true });
      }
      // Clave secreta de la cuenta. Cambiarla pide la actual; quitarla, la actual o el tutor.
      const pinRoute = /^\/profiles\/([^/]+)\/pin$/.exec(path);
      if (pinRoute && (method === 'PUT' || method === 'DELETE')) {
        const id = pinRoute[1];
        if (!(await inFamily(id))) return json({ error: 'datos' }, 404);
        const b = (await request.json().catch(() => ({}))) as { nuevo?: string; actual?: string; mayores?: string };
        const row = await env.DB.prepare('SELECT pin FROM profiles WHERE id = ?').bind(id).first<{ pin: string | null }>();
        if (row?.pin) {
          const stored = JSON.parse(row.pin) as { salt: string; hash: string };
          const own = typeof b.actual === 'string' && /^[1-9]{4}$/.test(b.actual) && (await pinHash(b.actual, unb64(stored.salt))) === stored.hash;
          const adult = !own && (tutor || (b.mayores ? (await checkPin(env, fam, b.mayores, ip)) === 'ok' : false));
          if (!own && !adult) {
            if (env.LIMITER && !(await env.LIMITER.limit({ key: `pin:${ip}` })).success) return json({ error: 'demasiados_intentos' }, 429);
            return json({ error: b.mayores ? 'pin' : 'clave' }, 403);
          }
        }
        if (method === 'DELETE') {
          await env.DB.prepare('UPDATE profiles SET pin = NULL WHERE id = ?').bind(id).run();
          return json({ ok: true, pin: null });
        }
        if (typeof b.nuevo !== 'string' || !/^[1-9]{4}$/.test(b.nuevo)) return json({ error: 'datos' }, 400);
        const salt = crypto.getRandomValues(new Uint8Array(16));
        const pin = JSON.stringify({ salt: b64(salt), hash: await pinHash(b.nuevo, salt) });
        await env.DB.prepare('UPDATE profiles SET pin = ? WHERE id = ?').bind(pin, id).run();
        return json({ ok: true, pin });
      }
      if (path.startsWith('/profiles/') && method === 'DELETE') {
        const id = path.slice('/profiles/'.length);
        if (!tutor) return needTutor();
        const row = await env.DB.prepare('SELECT role FROM profiles WHERE id = ? AND family_id = ?').bind(id, fam).first<{ role: string }>();
        if (!row) return json({ ok: true });
        if (row.role === 'tutor') {
          const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM profiles WHERE family_id = ? AND role = 'tutor'").bind(fam).first<{ n: number }>();
          if ((n?.n ?? 0) <= 1) return json({ error: 'ultimo_tutor' }, 409);
        }
        await env.DB.batch([
          env.DB.prepare('DELETE FROM events WHERE profile_id = ?').bind(id),
          env.DB.prepare('DELETE FROM homework WHERE profile_id = ?').bind(id),
          env.DB.prepare('DELETE FROM ia_claves WHERE profile_id = ?').bind(id),
          env.DB.prepare('DELETE FROM analisis WHERE profile_id = ?').bind(id),
          env.DB.prepare('DELETE FROM visitas WHERE from_id = ?1 OR to_id = ?1').bind(id),
          env.DB.prepare('DELETE FROM profiles WHERE id = ?').bind(id),
        ]);
        return json({ ok: true });
      }

      // ───────── Progreso ─────────
      if (path === '/events' && method === 'POST') {
        const b = (await request.json()) as { events?: { id: string; profile: string; ts: number; type: string; data: unknown }[] };
        const list = (b.events ?? []).filter((e) => ID.test(e.id) && ID.test(e.profile) && typeof e.type === 'string').slice(0, 500);
        if (list.length) {
          // Lo que llegue de una cuenta ya borrada (o de otra familia) se acepta para vaciar la cola, pero no se guarda.
          const stmt = env.DB.prepare('INSERT OR IGNORE INTO events (id, profile_id, ts, type, data) SELECT ?1, ?2, ?3, ?4, ?5 WHERE EXISTS (SELECT 1 FROM profiles WHERE id = ?2 AND family_id = ?6)');
          await env.DB.batch(list.map((e) => stmt.bind(e.id, e.profile, Number(e.ts) || Date.now(), e.type.slice(0, 30), JSON.stringify(e.data ?? {}), fam)));
        }
        return json({ ok: true, ids: list.map((e) => e.id) });
      }
      if (path === '/events' && method === 'GET') {
        const profile = url.searchParams.get('profile') ?? '';
        const after = Number(url.searchParams.get('after') ?? 0) || 0;
        if (!(await inFamily(profile))) return json({ total: 0, events: [] });
        const { results } = await env.DB.prepare('SELECT seq, id, ts, type, data FROM events WHERE profile_id = ? AND seq > ? ORDER BY seq LIMIT 5000')
          .bind(profile, after)
          .all<{ seq: number; id: string; ts: number; type: string; data: string }>();
        const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM events WHERE profile_id = ?').bind(profile).first<{ n: number }>();
        return json({ total: count?.n ?? 0, events: results.map((r) => ({ ...r, profile, data: JSON.parse(r.data) })) });
      }

      // Deberes: los lee el alumno; los pone y los quita el tutor.
      if (path === '/homework') {
        const profile = url.searchParams.get('profile') ?? '';
        if (!(await inFamily(profile))) return json({ error: 'datos' }, 400);
        if (method === 'GET') {
          const row = await env.DB.prepare('SELECT data, updated_at FROM homework WHERE profile_id = ?').bind(profile).first<{ data: string; updated_at: number }>();
          return json({ homework: row ? JSON.parse(row.data) : null, updatedAt: row?.updated_at ?? 0 });
        }
        if (!tutor) return needTutor();
        if (method === 'PUT') {
          const data = JSON.stringify(await request.json());
          if (data.length > 20000) return json({ error: 'grande' }, 413);
          await env.DB.prepare('INSERT INTO homework (profile_id, data, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(profile_id) DO UPDATE SET data = ?2, updated_at = ?3')
            .bind(profile, data, Date.now())
            .run();
          return json({ ok: true });
        }
        if (method === 'DELETE') {
          await env.DB.prepare('DELETE FROM homework WHERE profile_id = ?').bind(profile).run();
          return json({ ok: true });
        }
      }

      // Los gatos de la familia: cómo va vestido cada uno, para que se puedan visitar. El tutor no tiene gato.
      if (path === '/gatos' && method === 'GET') {
        const { results: profs } = await env.DB.prepare("SELECT id, nick, instrument, fur FROM profiles WHERE family_id = ? AND role = 'alumno' ORDER BY created_at").bind(fam).all<{ id: string; nick: string; instrument: string; fur: string }>();
        const { results: wears } = await env.DB.prepare("SELECT e.profile_id, e.data FROM events e JOIN profiles p ON p.id = e.profile_id WHERE e.type = 'wear' AND p.family_id = ? ORDER BY e.ts").bind(fam).all<{ profile_id: string; data: string }>();
        const look = new Map<string, { suit: string; horn: string }>();
        for (const w of wears) {
          const d = JSON.parse(w.data) as { slot?: string; id?: string };
          const l = look.get(w.profile_id) ?? { suit: '', horn: '' };
          if (d.slot === 'suit') l.suit = String(d.id ?? '');
          if (d.slot === 'horn') l.horn = String(d.id ?? '');
          look.set(w.profile_id, l);
        }
        return json({ gatos: profs.map((p) => ({ ...p, ...(look.get(p.id) ?? { suit: '', horn: '' }) })) });
      }
      if (path === '/visitas' && method === 'POST') {
        const b = (await request.json()) as { id?: string; from?: string; to?: string; accion?: string };
        if (!b.id || !ID.test(b.id) || !b.from || !b.to || b.from === b.to || !/^[a-z]{2,20}(-[a-z]{2,20})?$/.test(b.accion ?? '')) return json({ error: 'datos' }, 400);
        if (!(await inFamily(b.from)) || !(await inFamily(b.to))) return json({ ok: true });
        await env.DB.prepare('INSERT OR IGNORE INTO visitas (id, from_id, to_id, ts, accion) VALUES (?1, ?2, ?3, ?4, ?5)').bind(b.id, b.from, b.to, Date.now(), b.accion).run();
        return json({ ok: true });
      }
      if (path === '/visitas' && method === 'GET') {
        const to = url.searchParams.get('to') ?? '';
        const after = Number(url.searchParams.get('after') ?? 0) || 0;
        if (!(await inFamily(to))) return json({ visitas: [] });
        const { results } = await env.DB.prepare('SELECT id, from_id AS "from", ts, accion FROM visitas WHERE to_id = ? AND ts > ? ORDER BY ts DESC LIMIT 40').bind(to, after).all();
        return json({ visitas: results });
      }

      // Las partituras del profesor no van en el paquete público y son solo de la familia original.
      // Las escalas son ejercicios genéricos: las tienen todas.
      if (path === '/pieces' && method === 'GET') return json({ pieces: fam === HOME ? PIECES : PIECES.filter((p) => p.group === 'escala') });

      if (path === '/diag' && method === 'POST') {
        const data = await request.text();
        if (data.length > 200000) return json({ error: 'grande' }, 413);
        await env.DB.prepare('INSERT INTO diag (ts, ua, data, family_id) VALUES (?, ?, ?, ?)').bind(Date.now(), request.headers.get('user-agent'), data, fam).run();
        return json({ ok: true });
      }
      if (path === '/diag' && method === 'GET') {
        if (!tutor) return needTutor();
        const { results } = await env.DB.prepare('SELECT id, ts, ua, data FROM diag WHERE family_id = ? OR (family_id IS NULL AND ? = ?) ORDER BY id DESC LIMIT 20').bind(fam, fam, HOME).all();
        return json({ diag: results });
      }

      // Grabaciones (página de pruebas): cada familia en su carpeta; la original, donde siempre.
      const box = (key: string) => (fam === HOME ? key : `${fam}/${key}`);
      if (path.startsWith('/recordings/')) {
        const key = decodeURIComponent(path.slice('/recordings/'.length));
        if (!/^[A-Za-z0-9_\-./#]{3,120}$/.test(key) || key.includes('..')) return json({ error: 'datos' }, 400);
        if (method === 'PUT') {
          const body = await request.arrayBuffer();
          if (body.byteLength > 8_000_000) return json({ error: 'grande' }, 413);
          await env.GRABACIONES.put(box(key), body, { httpMetadata: { contentType: request.headers.get('content-type') ?? 'application/octet-stream' } });
          return json({ ok: true, key });
        }
        if (method === 'GET') {
          const obj = await env.GRABACIONES.get(box(key));
          if (!obj) return json({ error: 'no_existe' }, 404);
          return new Response(obj.body, { headers: { 'content-type': obj.httpMetadata?.contentType ?? 'application/octet-stream', 'cache-control': 'private, max-age=3600' } });
        }
        if (method === 'DELETE') {
          await env.GRABACIONES.delete(box(key));
          return json({ ok: true });
        }
      }
      if (path === '/recordings' && method === 'GET') {
        const prefix = url.searchParams.get('prefix') ?? '';
        const list = await env.GRABACIONES.list({ prefix: box(prefix), limit: 200 });
        const strip = fam === HOME ? 0 : fam.length + 1;
        return json({ recordings: list.objects.filter((o) => fam !== HOME || !/^[A-Za-z0-9_-]{16}\//.test(o.key)).map((o) => ({ key: o.key.slice(strip), size: o.size, uploaded: o.uploaded })) });
      }

      return json({ error: 'no_existe' }, 404);
    } catch (err) {
      console.error(err);
      return json({ error: 'interno' }, 500);
    }
  },

  // Cada media hora: hace los análisis con IA que estén en cola.
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(runQueue(env));
  },
} satisfies ExportedHandler<Env>;
