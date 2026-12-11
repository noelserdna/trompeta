-- Perfiles: solo apodo y avatar, sin nombres reales ni totales comparables.
CREATE TABLE profiles (
  id TEXT PRIMARY KEY,
  nick TEXT NOT NULL,
  avatar TEXT NOT NULL DEFAULT 'gato',
  created_at INTEGER NOT NULL
);

-- Registro de eventos solo-añadir. El id lo pone el cliente (UUID), así reenviar es inofensivo
-- y dos dispositivos nunca se pisan: el estado se deriva siempre de los eventos.
CREATE TABLE events (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  profile_id TEXT NOT NULL,
  ts INTEGER NOT NULL,
  type TEXT NOT NULL,
  data TEXT NOT NULL
);
CREATE INDEX events_profile ON events (profile_id, seq);

-- Deberes de la semana, uno por perfil.
CREATE TABLE homework (
  profile_id TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

-- Informes de la página de prueba (micrófono, sonido, pistones) para ajustar el iPad.
CREATE TABLE diag (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts INTEGER NOT NULL,
  ua TEXT,
  data TEXT NOT NULL
);
