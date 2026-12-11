// Crea src/pieces.ts a partir del ejemplo si no existe (las partituras reales no están en el repositorio).
import { copyFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const src = join(import.meta.dirname, '..', 'src');
if (!existsSync(join(src, 'pieces.ts'))) {
  copyFileSync(join(src, 'pieces.example.ts'), join(src, 'pieces.ts'));
  console.log('src/pieces.ts creado desde el ejemplo.');
}
