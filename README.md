# Quintaval · Rankings de empleo verificados

Valoraciones de empresas en 5 pilares (1.0–5.0) emitidas solo por personas con historial laboral verificado documentalmente. Sin texto libre. El documento se destruye tras la verificación.

- Bilingüe desde la base: `/es` y `/en` (negociación por `Accept-Language` + cookie).
- Global: multi-país (ISO 3166) y multi-sector (ISIC Rev.4). Semilla de demo centrada en España.
- Dos modos con el mismo código:
  - **Demo** (sin variables de Supabase): API routes de Next.js, datos en memoria, verificador simulado.
  - **Producción** (con `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY`): Magic Link real, Edge Functions con IA, Realtime. Las rutas `/api/*` de demo se apagan solas.

## Arranque en modo demo

```bash
npm install
npm run dev            # http://localhost:3000 → redirige a /es o /en
```

**Valorar mi empresa** → email → **Probar con un documento de ejemplo**. Subir dos veces el mismo archivo demuestra el bloqueo de duplicados.

## Paso a producción

Guía completa paso a paso: **[DEPLOY.md](./DEPLOY.md)**.

## Estructura

```
quintaval/
├── app/
│   ├── [locale]/layout.tsx · page.tsx    /es y /en, metadatos y hreflang por idioma
│   ├── [locale]/empresa/[slug]           ficha compartible (Open Graph), desbloqueo y Give-to-Get
│   ├── [locale]/comparar                 Versus: dos empresas lado a lado
│   ├── auth/callback/route.ts            destino del Magic Link (PKCE → cookie de sesión)
│   ├── api/ (companies, verify, ratings, stream)   backend de DEMO
│   ├── icon.svg · globals.css
├── middleware.ts                         redirección de idioma
├── components/
│   ├── brand.tsx                         logotipo, isotipo y sello «Verificado Quintaval»
│   ├── i18n-provider.tsx                 diccionario + Intl (países, números, fechas)
│   ├── home.tsx · ranking-panel.tsx · company-row.tsx · verify-flow.tsx
│   ├── radar-chart.tsx · pillar-bars.tsx · stars.tsx · ui/
├── hooks/ (use-ranking, use-debounced)
├── lib/
│   ├── client/backend.ts                 capa de datos: demo ↔ Supabase
│   ├── i18n/ (config, dictionaries/es.ts, dictionaries/en.ts)
│   ├── domain.ts · utils.ts · data/ (catalog, seed ficticia)
│   └── server/                           solo demo: store, verificador mock, crypto, rate-limit
├── scripts/gen-secrets.sh
└── supabase/
    ├── migrations/ 0001_init.sql · 0002_quintaval_launch.sql
    ├── functions/ verify-document · submit-rating · _shared
    ├── templates/magic_link.html         email bilingüe con la marca
    └── config.toml
```

## Sistema visual (v2)

| Token | Hex | Uso |
|---|---|---|
| `background` | `#FFFFFF` | Fondo principal |
| `surface` | `#F7F7F4` | Superficies secundarias (gris crema) |
| `ink` | `#182018` | Texto principal (16,7:1) |
| `brand` | `#3B4D3B` | Verde militar: estructura, sello, estrellas, notas altas, botón secundario. Texto válido (9,1:1) |
| `brand-50…900` | `#F0F3EE` → `#222D22` | Fondos del sello, bordes, barras de nota media (`brand-300`) |
| `accent` | `#FF4FA3` | Rosa chicle: CTA, insignias, paso activo, notas bajas (rellenos) |
| `accent-ink` | `#B0175F` | Rosa para texto: alertas de nota baja (6,7:1) |

Reglas:
- El CTA rosa lleva **texto `ink`** (5,5:1). El texto blanco sobre `#FF4FA3` no alcanza AA (3,0:1).
- El rosa no se usa como color de texto. Para texto rosa, `accent-ink`.
- Un solo CTA rosa por pantalla. El resto de acciones, en verde o en contorno.
- Tipografía: titulares y marca en **Newsreader** (fallback a New Century Schoolbook / Century Schoolbook). Interfaz y datos en **Inter**, con cifras tabulares. Ambas autoalojadas (`@fontsource`), sin llamadas a Google Fonts.
- El isotipo se mantiene intacto (`components/brand.tsx`, `app/icon.svg`).

## Modelo de privacidad

| Dato | Dónde vive | Vínculo con el voto |
|---|---|---|
| Email | `auth.users` | Ninguno |
| Email del trabajo | Solo dentro del HMAC (`private.verified_hashes`) | Sin FK a ratings |
| Vida laboral (PDF) | Solo en el dispositivo (pdf.js) | Al servidor llegan NAF, CCC, razones sociales y fechas |
| Documento (vía IA, último recurso) | RAM de la función, segundos; si es PDF, tapado antes en el navegador | Sobrescrito con ceros en `finally` |
| Nº de afiliación / SSN | Solo dentro del HMAC | No se persiste ni se devuelve |
| Hash anti-duplicado | `private.verified_hashes` (fecha a nivel de día) | Sin FK a ratings |
| Voto | `private.ratings` (sin user_id, uuid aleatorio, fecha a nivel de día, tipo de prueba) | — |
| Token de mejora (voto sin prueba) | El dispositivo; en BD solo su sha256 | Solo con su propio voto |
| Agregados | `app.companies`, públicos desde el primer voto; ranking con ≥ 5 | — |

Decisiones vigentes (definición de producto, actualizada el 7 dic 2026): el voto cuenta y se ve desde el primero; la Bolsa QUIVEX5 exige 5 votos y usa media bayesiana; votar exige email verificado (un voto por email y empresa) y la nota es ponderada: un voto con prueba de empleo pesa 1 y uno sin prueba 0,1; hash = HMAC(pepper, identificador de la persona + identificador del empleador + periodo), con el pepper fuera de la BD. Promesa: «Tu voto no lleva tu nombre ni tu email».

Fase 4:
- **Compartir con Quintaval.** Web instalable con `share_target`: desde Maps, LinkedIn, una oferta o una web, `/compartir` abre la ficha de la empresa (`lib/link-parser.ts` + `private.resolve_company_from_link`). Nunca crea fichas de personas físicas.
- **Fichas en el servidor**, con un párrafo con cifras y `EmployerAggregateRating` de schema.org.
- **Prueba proporcional.** Email del trabajo (código de 6 cifras, solo dominios verificados), vida laboral leída en el móvil, IA como último recurso. Las pruebas con documento están detrás de `ENABLE_DOCUMENT_PROOF`.
- **Trayectoria.** Una vida laboral abre en cola los empleos de los últimos 10 años, con resumen final y aviso a excompañeros.

Fase 3:
- **Empleadores por CCC.** El Informe de Vida Laboral identifica a la empresa por el Código de Cuenta de Cotización y la razón social, no por el CIF. `private.resolve_employer` agrupa los CCC de una empresa en una sola ficha (identificador conocido → alias → similitud ≥ 0,85 → ficha provisional en revisión).
- **Publicación por lotes** (retirada en la fase 4).
- **Give-to-Get.** Ranking y nota global, públicos. El desglose por aspectos lo devuelve el servidor solo a quien ha verificado un documento en los últimos 12 meses (`private.contributors`, sin empresa y con el mes como máxima precisión).
- **Directorio real.** 44 empleadores con NIF de la relación oficial de la Agencia Tributaria (`supabase/seed/companies_es.csv`). El modo demo usa solo empresas ficticias y muestra un aviso.

Datos de demo: **empresas ficticias**. No usar nombres reales con votos simulados.

## Créditos

- Banderas: fuente «Twemoji Country Flags» (country-flag-emoji-polyfill, MIT), con dibujos de [Twemoji](https://github.com/twitter/twemoji) bajo licencia CC BY 4.0. Se sirve desde `public/fonts/`.
- Tipografías Newsreader e Inter, licencia SIL Open Font License.
