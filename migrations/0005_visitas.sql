-- Los gatos de la familia se visitan: quién fue a ver a quién y a qué jugaron.
CREATE TABLE IF NOT EXISTS visitas (
  id TEXT PRIMARY KEY,
  from_id TEXT NOT NULL,
  to_id TEXT NOT NULL,
  ts INTEGER NOT NULL,
  accion TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS visitas_a ON visitas (to_id, ts);
