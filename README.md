# Trompeta

Webapp-juego para aprender la **escala cromática de la trompeta en Si♭**: leer las notas en el
pentagrama, colocarlas, saber qué pistones llevan y, por un carril aparte, las figuras rítmicas.
Pensada para una niña de 8 años en un iPad, con un gato negro trompetista como guía.

## Ideas pedagógicas

- Primero se enseña y después se pregunta; el sonido va antes que el signo.
- Recordar, no elegir: teclado completo con los siete nombres de nota.
- Repaso espaciado contado en sesiones jugadas, no en días.
- El error enseña: «Casi. Tú dijiste Sol; esta es Fa», se oyen las dos y se repite con ayuda.
- Sin rojo, sin porcentajes, sin rachas y sin comparar perfiles entre hermanos.
- Cada sesión acaba con la trompeta de verdad. El micrófono es opcional y nunca cuenta un fallo.
- Una zona de mayores para poner los deberes de la semana que manda el profesor.

## Cómo está hecha

- Vite + TypeScript sin framework; pentagrama en SVG propio.
- Cloudflare Workers con ficheros estáticos, D1 (perfiles y registro de eventos) y R2.
- Las notas se guardan como altura escrita; el sonido real es un tono más grave.
- Detector de tono propio (método de McLeod) con Web Audio.
- El progreso se deriva de un registro de eventos que solo crece; primero se guarda en el dispositivo.

## Ponerla en marcha

```sh
npm install                      # crea src/pieces.ts a partir del ejemplo
echo 'FAMILY_CODE=un-codigo-largo' > .dev.vars
npx wrangler d1 migrations apply trompeta --local
npx wrangler dev --port 8787     # servidor
npm run dev                      # web, en otra terminal
npm test
```

Se entra abriendo `/#k=<código de familia>`. Para desplegar hace falta crear la base de datos D1 y
el almacén R2 propios, poner sus identificadores en `wrangler.jsonc` y guardar el secreto
`FAMILY_CODE` con `wrangler secret put`.

## Partituras

Las partituras del profesor no están en este repositorio. `src/pieces.example.ts` trae un ejemplo
con la notación (`Nota:duración`, compases separados por `|`); las propias van en `src/pieces.ts`,
que git ignora.

## Créditos

- Glifos musicales de [Bravura](https://github.com/steinbergmedia/bravura) (SIL Open Font License).
- Muestras de trompeta de [VSCO 2 Community Edition](https://vis.versilstudios.com/vsco-community.html) (CC0).
- El bombardino usa las de trombón de la misma colección (CC0), suavizadas con `scripts/sonidos-bombardino.sh`.
- Voz del gato: [NoTrip.ogg](https://commons.wikimedia.org/wiki/File:NoTrip.ogg) y [Purring_cat.oga](https://commons.wikimedia.org/wiki/File:Purring_cat.oga), de Wikimedia Commons (dominio público).
