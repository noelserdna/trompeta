-- Clave secreta opcional de cada cuenta (4 dibujos = 4 cifras del 1 al 9), guardada como {salt, hash}.
ALTER TABLE profiles ADD COLUMN pin TEXT;
