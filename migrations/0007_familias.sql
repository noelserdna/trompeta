-- Varias familias (o grupos de alumnos) en la misma app. Cada una tiene su propio código de enlace,
-- su código de tutor y sus cuentas. La familia que ya existía es «casa»: su fila la crea el Worker la
-- primera vez, con el código de siempre (FAMILY_CODE) y el PIN de mayores si lo había.
CREATE TABLE IF NOT EXISTS familias (
  id TEXT PRIMARY KEY,
  nombre TEXT NOT NULL,
  codigo_hash TEXT NOT NULL UNIQUE, -- SHA-256 en hex del código del enlace
  pin TEXT, -- código del tutor: {salt, hash}
  profesor TEXT NOT NULL DEFAULT '',
  alta_libre INTEGER NOT NULL DEFAULT 1, -- ¿puede un alumno crearse la cuenta con el enlace?
  created_at INTEGER NOT NULL
);

-- Cuentas: de qué familia son y si son de alumno o de tutor.
ALTER TABLE profiles ADD COLUMN family_id TEXT NOT NULL DEFAULT 'casa';
ALTER TABLE profiles ADD COLUMN role TEXT NOT NULL DEFAULT 'alumno';
CREATE INDEX IF NOT EXISTS profiles_familia ON profiles (family_id, created_at);

-- Permisos de tutor: se dan al escribir el código y caducan solos.
CREATE TABLE IF NOT EXISTS tutor_sesiones (
  token_hash TEXT PRIMARY KEY,
  family_id TEXT NOT NULL,
  expires INTEGER NOT NULL
);

ALTER TABLE diag ADD COLUMN family_id TEXT;
