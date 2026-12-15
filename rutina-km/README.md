# Rutina de km — app de partes Talleres Servera

Servicio pequeño (función serverless de Vercel) que convierte el enlace corto
de Google Maps que manda el taller en km automáticos para el parte.

## Qué hace

1. La app de partes le manda el enlace corto pegado (`maps.app.goo.gl` o `goo.gl/maps`).
2. La rutina sigue la redirección en servidor, solo dentro de dominios de Google Maps.
3. Extrae las coordenadas del destino y calcula la ruta por carretera con OSRM
   desde Talleres Servera, Ronda Ponent 9, 07620 Llucmajor.
4. Devuelve solo `{ "ok": true, "kmIda": ..., "kmIdaVuelta": ... }`.

## Privacidad y seguridad

- No guarda ubicaciones, nombres de clientes ni enlaces. Solo calcula y responde.
- La respuesta lleva solo los km: ni coordenadas ni enlace del cliente.
- Solo acepta enlaces https de Google Maps; no sigue redirecciones a otros dominios.
- Máximo 5 redirecciones, 8 s por petición, 200 KB de HTML como último recurso.
- CORS solo para `https://alfonsomollgrimalt-del.github.io` (la app de partes).
- En el parte enviado siguen saliendo solo los km.

## Archivos

- `api/km.js` — la función (POST /api/km).
- `vercel.json` — duración máxima 15 s.
- `test/km.test.js` — pruebas locales: `node --test test/km.test.js`.

## Despliegue desde la app de Vercel (móvil)

Esta carpeta contiene solo la rutina: sin datos de clientes, sin claves
y sin contraseñas. Vive en el repositorio público
`alfonsomollgrimalt-del/alfonsomollgrimalt-del.github.io`, carpeta
`rutina-km`, para poder importarla desde la app de Vercel sin conectar
GitHub en el navegador. La integración de GitHub de Muse no puede crear
repositorios nuevos (403), por eso va como carpeta del repositorio existente.

1. En la app de Vercel: **Add New… → Project**.
2. **Import Git Repository** y pegar:
   `https://github.com/alfonsomollgrimalt-del/alfonsomollgrimalt-del.github.io`
3. Nombre del proyecto: `rutina-km-parte-servera`.
4. Framework Preset: **Other**. **Root Directory: `rutina-km`**. Sin comandos
   de build y sin variables de entorno.
5. **Deploy**. Al terminar, copiar la URL `https://….vercel.app` del proyecto
   y pasársela a Faraday.
6. Faraday conecta la app de partes: al pegar un enlace corto, «Calcular km»
   llama a `https://<proyecto>.vercel.app/api/km` y rellena ida e ida y vuelta.
   La guía de 2 toques queda como respaldo si la rutina falla.
