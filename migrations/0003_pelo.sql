-- De qué color es el gato de cada cuenta. Las que ya existen tienen el negro de siempre.
ALTER TABLE profiles ADD COLUMN fur TEXT NOT NULL DEFAULT 'negro';
