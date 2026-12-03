# Quintaval · Fase 4 — Compartir con Quintaval y valorar en un minuto

> **Estado: ejecutada en la v0.5 (3 de diciembre de 2026).** Diferencias con el encargo:
> - Un dominio solo sirve para la prueba por email cuando está verificado (`private.pending_domains`): uno llegado en un enlace podría ser de un tercero.
> - La lectura con IA tapa el PDF antes de enviarlo; las fotos se envían tal cual, con aviso.
> - El servidor no puede comprobar que los datos de la vida laboral leída en el móvil vengan de un PDF auténtico hasta integrar el código CSV.

## Alcance (seis cambios)
1. «Compartir con Quintaval» en Android: `share_target` en el manifiesto y ruta `/compartir`, más una invitación discreta a instalar la web.
2. Ficha universal a partir de un enlace (Google Maps, LinkedIn, InfoJobs, Indeed, web corporativa), identificadores `DOMAIN`, `LINKEDIN` y `GMAPS`, nunca personas físicas, fichas generadas en el servidor con schema.org y un párrafo con cifras.
3. Voto visible desde el primero; ranking con 5 votos o más; retirada de la publicación por lotes.
4. Prueba proporcional por voto (`proof_kind`): email del trabajo con código de 6 cifras, vida laboral leída en el móvil (pdf.js, sin IA), PDF con contraseña descifrado en el móvil, IA como último recurso, voto sin prueba que pasa a contar al llegar la prueba. Pruebas con documento detrás de `ENABLE_DOCUMENT_PROOF`. Cualquier prueba desbloquea el desglose 12 meses.
5. Trayectoria: cola con los empleos de los últimos 10 años, opción de saltar, resumen y aviso a excompañeros.
6. Textos honestos: «Tu voto no lleva tu nombre ni tu email» y aviso antes de votar en empresas con menos de 5 votos.

## Pruebas
- `npm run test:db`: migraciones 0001 a 0005 en PostgreSQL 16 local (enlaces → misma ficha, personas físicas fuera, voto sin prueba, email único, Give-to-Get, primer voto visible, ranking desde 5, permisos).
- `npm run test:parser`: lector de vida laboral con un PDF sintético (también cifrado) y reconocimiento de enlaces.
