-- Refuerzo con IA: interruptor por cuenta, clave de Anthropic cifrada por cuenta, PIN de mayores y cola de análisis.
ALTER TABLE profiles ADD COLUMN ai INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS ia_claves (
  profile_id TEXT PRIMARY KEY,
  cifrada TEXT NOT NULL,
  iv TEXT NOT NULL,
  ultimos4 TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ajustes (
  clave TEXT PRIMARY KEY,
  valor TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS analisis (
  id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  estado TEXT NOT NULL, -- pendiente | en_curso | hecho | error
  manual INTEGER NOT NULL DEFAULT 0,
  resumen TEXT NOT NULL,
  plan TEXT,
  error TEXT,
  started_at INTEGER,
  finished_at INTEGER
);
CREATE INDEX IF NOT EXISTS analisis_perfil ON analisis (profile_id, created_at);
-- Como mucho un análisis esperando o en marcha por cuenta: dos disparos a la vez no crean dos planes.
CREATE UNIQUE INDEX IF NOT EXISTS analisis_uno ON analisis (profile_id) WHERE estado IN ('pendiente', 'en_curso');
