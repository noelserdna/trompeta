// API de la app de trompeta. Todo lo estático lo sirve Cloudflare directamente; aquí solo llega /api/*.
import { PIECES } from './pieces';
import { b64, checkPin, handleIa, pinHash, runQueue, unb64 } from './ia';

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

/** Comparación en tiempo constante (sobre los resúmenes, para no filtrar ni la longitud). */
async function sameCode(given: string, expected: string): Promise<boolean> {
  const [a, b] = await Promise.all([sha256(given), sha256(expected)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

const ID = /^[A-Za-z0-9_-]{6,64}$/;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname.replace(/^\/api/, '');
    const method = request.method;

    if (!env.FAMILY_CODE) return json({ error: 'sin_configurar' }, 500);
    const given = request.headers.get('x-familia') ?? '';
    if (!(await sameCode(given, env.FAMILY_CODE))) {
      // Solo los intentos fallidos consumen el límite, así jugar nunca se frena.
      const ip = request.headers.get('cf-connecting-ip') ?? 'desconocida';
      if (env.LIMITER && !(await env.LIMITER.limit({ key: ip })).success) return json({ error: 'demasiados_intentos' }, 429);
      return json({ error: 'codigo' }, 401);
    }

    try {
      if (path === '/ping') return json({ ok: true });

      const ia = await handleIa(path, request, env);
      if (ia) return ia;

      if (path === '/profiles' && method === 'GET') {
        const { results } = await env.DB.prepare('SELECT id, nick, avatar, instrument, clef, fur, ai, pin FROM profiles ORDER BY created_at').all();
        return json({ profiles: results });
      }
      if (path === '/profiles' && method === 'POST') {
        const b = (await request.json()) as { id?: string; nick?: string; avatar?: string; instrument?: string; clef?: string; fur?: string };
        const nick = (b.nick ?? '').trim().slice(0, 20);
        if (!b.id || !ID.test(b.id) || !nick) return json({ error: 'datos' }, 400);
        // Una versión antigua de la app no los manda: entonces no se tocan.
        const instrument = b.instrument === 'bombardino' || b.instrument === 'trompeta' ? b.instrument : null;
        const clef = b.clef === 'fa' || b.clef === 'faSib' || b.clef === 'sol' ? b.clef : null;
        const fur = b.fur === 'naranja' || b.fur === 'negro' ? b.fur : null;
        await env.DB.prepare(
          `INSERT INTO profiles (id, nick, avatar, created_at, instrument, clef, fur) VALUES (?1, ?2, ?3, ?4, COALESCE(?5, 'trompeta'), COALESCE(?6, 'sol'), COALESCE(?7, 'negro'))
           ON CONFLICT(id) DO UPDATE SET nick = ?2, avatar = ?3, instrument = COALESCE(?5, instrument), clef = COALESCE(?6, clef), fur = COALESCE(?7, fur)`,
        )
          .bind(b.id, nick, (b.avatar ?? 'gato').slice(0, 20), Date.now(), instrument, clef, fur)
          .run();
        return json({ ok: true });
      }
      // Clave secreta de la cuenta. Cambiarla pide la actual; quitarla, la actual o el PIN de mayores.
      const pinRoute = /^\/profiles\/([^/]+)\/pin$/.exec(path);
      if (pinRoute && (method === 'PUT' || method === 'DELETE')) {
        const id = pinRoute[1];
        if (!ID.test(id)) return json({ error: 'datos' }, 400);
        const b = (await request.json().catch(() => ({}))) as { nuevo?: string; actual?: string; mayores?: string };
        const row = await env.DB.prepare('SELECT pin FROM profiles WHERE id = ?').bind(id).first<{ pin: string | null }>();
        if (!row) return json({ error: 'datos' }, 404);
        const ip = request.headers.get('cf-connecting-ip') ?? '';
        if (row.pin) {
          const stored = JSON.parse(row.pin) as { salt: string; hash: string };
          const own = typeof b.actual === 'string' && /^[1-9]{4}$/.test(b.actual) && (await pinHash(b.actual, unb64(stored.salt))) === stored.hash;
          const adult = !own && b.mayores ? (await checkPin(env, b.mayores, ip)) === 'ok' : false;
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
        if (!ID.test(id)) return json({ error: 'datos' }, 400);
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

      if (path === '/events' && method === 'POST') {
        const b = (await request.json()) as { events?: { id: string; profile: string; ts: number; type: string; data: unknown }[] };
        const list = (b.events ?? []).filter((e) => ID.test(e.id) && ID.test(e.profile) && typeof e.type === 'string').slice(0, 500);
        if (list.length) {
          // Lo que llegue de una cuenta ya borrada se acepta (para vaciar la cola) pero no se guarda.
          const stmt = env.DB.prepare('INSERT OR IGNORE INTO events (id, profile_id, ts, type, data) SELECT ?1, ?2, ?3, ?4, ?5 WHERE EXISTS (SELECT 1 FROM profiles WHERE id = ?2)');
          await env.DB.batch(list.map((e) => stmt.bind(e.id, e.profile, Number(e.ts) || Date.now(), e.type.slice(0, 30), JSON.stringify(e.data ?? {}))));
        }
        return json({ ok: true, ids: list.map((e) => e.id) });
      }
      if (path === '/events' && method === 'GET') {
        const profile = url.searchParams.get('profile') ?? '';
        const after = Number(url.searchParams.get('after') ?? 0) || 0;
        if (!ID.test(profile)) return json({ error: 'datos' }, 400);
        const { results } = await env.DB.prepare('SELECT seq, id, ts, type, data FROM events WHERE profile_id = ? AND seq > ? ORDER BY seq LIMIT 5000')
          .bind(profile, after)
          .all<{ seq: number; id: string; ts: number; type: string; data: string }>();
        const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM events WHERE profile_id = ?').bind(profile).first<{ n: number }>();
        return json({ total: count?.n ?? 0, events: results.map((r) => ({ ...r, profile, data: JSON.parse(r.data) })) });
      }

      if (path === '/homework') {
        const profile = url.searchParams.get('profile') ?? '';
        if (!ID.test(profile)) return json({ error: 'datos' }, 400);
        if (method === 'GET') {
          const row = await env.DB.prepare('SELECT data, updated_at FROM homework WHERE profile_id = ?').bind(profile).first<{ data: string; updated_at: number }>();
          return json({ homework: row ? JSON.parse(row.data) : null, updatedAt: row?.updated_at ?? 0 });
        }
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

      // Los gatos de la familia: cómo va vestido cada uno, para que se puedan visitar.
      if (path === '/gatos' && method === 'GET') {
        const { results: profs } = await env.DB.prepare('SELECT id, nick, instrument, fur FROM profiles ORDER BY created_at').all<{ id: string; nick: string; instrument: string; fur: string }>();
        const { results: wears } = await env.DB.prepare("SELECT profile_id, data FROM events WHERE type = 'wear' ORDER BY ts").all<{ profile_id: string; data: string }>();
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
        if (!b.id || !ID.test(b.id) || !b.from || !ID.test(b.from) || !b.to || !ID.test(b.to) || b.from === b.to || !/^[a-z]{2,20}(-[a-z]{2,20})?$/.test(b.accion ?? '')) return json({ error: 'datos' }, 400);
        await env.DB.prepare('INSERT OR IGNORE INTO visitas (id, from_id, to_id, ts, accion) SELECT ?1, ?2, ?3, ?4, ?5 WHERE EXISTS (SELECT 1 FROM profiles WHERE id = ?3)')
          .bind(b.id, b.from, b.to, Date.now(), b.accion)
          .run();
        return json({ ok: true });
      }
      if (path === '/visitas' && method === 'GET') {
        const to = url.searchParams.get('to') ?? '';
        const after = Number(url.searchParams.get('after') ?? 0) || 0;
        if (!ID.test(to)) return json({ error: 'datos' }, 400);
        const { results } = await env.DB.prepare('SELECT id, from_id AS "from", ts, accion FROM visitas WHERE to_id = ? AND ts > ? ORDER BY ts DESC LIMIT 40').bind(to, after).all();
        return json({ visitas: results });
      }

      // Las partituras del profesor no van en el paquete público: se piden aquí con el código.
      if (path === '/pieces' && method === 'GET') return json({ pieces: PIECES });

      if (path === '/diag' && method === 'POST') {
        const data = await request.text();
        if (data.length > 200000) return json({ error: 'grande' }, 413);
        await env.DB.prepare('INSERT INTO diag (ts, ua, data) VALUES (?, ?, ?)').bind(Date.now(), request.headers.get('user-agent'), data).run();
        return json({ ok: true });
      }
      if (path === '/diag' && method === 'GET') {
        const { results } = await env.DB.prepare('SELECT id, ts, ua, data FROM diag ORDER BY id DESC LIMIT 20').all();
        return json({ diag: results });
      }

      if (path.startsWith('/recordings/')) {
        const key = decodeURIComponent(path.slice('/recordings/'.length));
        if (!/^[A-Za-z0-9_\-./#]{3,120}$/.test(key) || key.includes('..')) return json({ error: 'datos' }, 400);
        if (method === 'PUT') {
          const body = await request.arrayBuffer();
          if (body.byteLength > 8_000_000) return json({ error: 'grande' }, 413);
          await env.GRABACIONES.put(key, body, { httpMetadata: { contentType: request.headers.get('content-type') ?? 'application/octet-stream' } });
          return json({ ok: true, key });
        }
        if (method === 'GET') {
          const obj = await env.GRABACIONES.get(key);
          if (!obj) return json({ error: 'no_existe' }, 404);
          return new Response(obj.body, { headers: { 'content-type': obj.httpMetadata?.contentType ?? 'application/octet-stream', 'cache-control': 'private, max-age=3600' } });
        }
        if (method === 'DELETE') {
          await env.GRABACIONES.delete(key);
          return json({ ok: true });
        }
      }
      if (path === '/recordings' && method === 'GET') {
        const prefix = url.searchParams.get('prefix') ?? '';
        const list = await env.GRABACIONES.list({ prefix, limit: 200 });
        return json({ recordings: list.objects.map((o) => ({ key: o.key, size: o.size, uploaded: o.uploaded })) });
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
