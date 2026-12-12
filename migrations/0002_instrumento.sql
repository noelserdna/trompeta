-- Qué toca cada cuenta y en qué clave lee. Las que ya existen son de trompeta.
ALTER TABLE profiles ADD COLUMN instrument TEXT NOT NULL DEFAULT 'trompeta';
ALTER TABLE profiles ADD COLUMN clef TEXT NOT NULL DEFAULT 'sol';
