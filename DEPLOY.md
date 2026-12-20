# Quintaval · Despliegue a producción (Supabase + Vercel)

Tiempo estimado: 60–90 minutos. Al terminar tendrás acceso real por Magic Link, verificación con IA y ranking en vivo.

## 0. Antes de empezar

Necesitas:

- **Node.js 20 o superior** y el proyecto descomprimido. En la carpeta del proyecto, ejecuta `npm install`.
- Una cuenta en [supabase.com](https://supabase.com) y otra en [vercel.com](https://vercel.com).
- Una **API key de Anthropic** ([console.anthropic.com](https://console.anthropic.com)) para el verificador con IA.
- Un **proveedor de email (SMTP)**, por ejemplo [Resend](https://resend.com). Es obligatorio: el servidor de correo que trae Supabase solo envía a los miembros de tu equipo y con un límite muy bajo, así que no sirve para usuarios reales.
- El dominio `quintaval.es` (o el que uses) con acceso a su DNS.

Abre una terminal en la carpeta del proyecto. Todos los comandos se ejecutan desde ahí.

---

## 1. Crear el proyecto en Supabase

1. En [supabase.com/dashboard](https://supabase.com/dashboard) pulsa **New project**.
2. Rellena:
   - **Name:** `quintaval`
   - **Database password:** genera una contraseña fuerte y **guárdala en tu gestor de contraseñas**.
   - **Region:** **Central EU (Frankfurt)**. Mantiene los datos en la UE (RGPD).
3. Pulsa **Create new project** y espera 1–2 minutos.
4. Entra en **Project Settings → General** y copia el **Reference ID** (algo como `abcdefghijklmnop`). Lo llamaremos `<REF>`.
5. Entra en **Project Settings → API** y copia:
   - **Project URL** → `https://<REF>.supabase.co`
   - **anon public key**
   - No copies la `service_role` en ningún sitio: la app no la necesita.

## 2. Exponer el esquema público de Quintaval

La base de datos tiene dos esquemas: `app` (agregados públicos) y `private` (votos y hashes, nunca expuestos).

1. Ve a **Project Settings → Data API** (en algunas versiones del panel: **API → Settings**).
2. En **Exposed schemas**, añade `app`. **No** añadas `private`.
3. En **Extra search path**, comprueba que figura `extensions`.
4. Guarda.

## 3. Conectar el proyecto local y aplicar la migración

```bash
npx supabase@latest login
npx supabase@latest link --project-ref <REF>
# Te pedirá la contraseña de la base de datos del paso 1
npx supabase@latest db push
```

`db push` aplica, en orden:

| Migración | Contenido |
|---|---|
| `0001_init.sql` | Esquema, RLS y funciones de voto |
| `0002_quintaval_launch.sql` | Estadísticas, posición en el ranking, Portugal y cierre de permisos |
| `0003_quintaval_v3.sql` | Empleadores por CCC, Give-to-Get, publicación por lotes (retirada en 0005), candidatas a desbloquearse |
| `0004_seed_companies_es.sql` | Directorio inicial: 44 empleadores reales en España con 0 votos |
| `0005_quintaval_v4.sql` | Voto visible desde el primero, ranking con 5 votos, tipo de prueba por voto, fichas desde enlaces |
| `0006_quintaval_v5.sql` | Nota ponderada (con prueba ×10), voto sin prueba con email verificado, tendencia a 7 días (foto diaria con pg_cron), campeonas por pilar |
| `0007_logo_empresa.sql` | Logo de empresa (lo sube la propia empresa al reclamar su ficha) en «Mejor posicionadas» |
| `0008_seo.sql` | Fichas indexables (con al menos un voto) para `sitemap.xml` |
| `0009_etiqueta.sql` | Etiqueta insertable: eventos (vista, clic, voto) por dominio de origen, sin datos personales |
| `0010_pg_cron_foto_diaria.sql` | Activa pg_cron y programa la foto diaria de la tendencia |
| `0011_busqueda_por_marca.sql` | El buscador encuentra por marca o alias (Zara → Inditex) |
| `0012_setting_search_path.sql` | Fija el search_path de private.setting (aviso de seguridad) |
| `0013_directorio_ampliado.sql` | 25 empleadores más (supermercados, hoteles, consultoría, servicios) con dominio corporativo |
| `0014_multinacionales_wikidata.sql` | 726 multinacionales desde Wikidata (pendiente de aplicar en producción) |
| `0015_sitemap_directorio.sql` | El sitemap incluye todo el directorio, también las fichas sin votos (no las provisionales) |

**Comprobación:** en el panel, **SQL Editor**, ejecuta:

```sql
select * from app.get_stats();              -- 0 | 0
select iso2 from app.countries order by 1;  -- AR CO DE ES GB MX PT US
select count(*) from app.companies;         -- 44
```

## 4. Generar los secretos

```bash
./scripts/gen-secrets.sh
```

Te mostrará `VERIFY_PEPPER` y `VOTE_TOKEN_SECRET`. **Guárdalos en tu gestor de contraseñas.** Si pierdes `VERIFY_PEPPER`, el sistema ya no reconocerá los votos anteriores y una misma persona podría volver a votar.

Crea el archivo de secretos de las funciones:

```bash
cp supabase/functions/.env.example supabase/functions/.env
```

Edita `supabase/functions/.env`:

```
ANTHROPIC_API_KEY=sk-ant-...
VERIFY_PEPPER=<el generado>
VOTE_TOKEN_SECRET=<el generado>
ALLOWED_ORIGINS=https://quintaval.es,https://www.quintaval.es,http://localhost:3000
```

Súbelos a Supabase:

```bash
npx supabase@latest secrets set --env-file supabase/functions/.env
npx supabase@latest secrets list   # deben aparecer los 4 nombres
```

`supabase/functions/.env` está ignorado por git. No lo subas nunca al repositorio.

## 5. Desplegar las Edge Functions

```bash
for fn in resolve-link verify-work-email verify-record verify-document submit-rating; do
  npx supabase@latest functions deploy $fn
done
```

| Función | Para qué | Sesión |
|---|---|---|
| `resolve-link` | Enlace compartido (Maps, LinkedIn, oferta, web) → ficha | No (anon key) |
| `verify-work-email` | Prueba por email del trabajo | Sí (código por email) |
| `verify-record` | Vida laboral leída en el móvil | Sí · solo con `ENABLE_DOCUMENT_PROOF=true` |
| `verify-document` | Lectura con IA (último recurso) | Sí · solo con `ENABLE_DOCUMENT_PROOF=true` |
| `submit-rating` | Guarda el voto (con prueba, o sin prueba con email verificado) | No lee la identidad |

`ENABLE_DOCUMENT_PROOF` queda en `false` hasta la consulta legal: las dos funciones de documento responden `403 proof_disabled` y la web no ofrece esas opciones. El email del trabajo funciona desde el primer día.

**Comprobación:** en **Edge Functions** del panel deben aparecer las cinco en estado *Active*.

## 6. Activar el Magic Link

### 6.1 URLs permitidas

**Authentication → URL Configuration**:

- **Site URL:** `https://quintaval.es`
- **Redirect URLs**, añade las tres:
  - `https://quintaval.es/auth/callback`
  - `https://www.quintaval.es/auth/callback`
  - `http://localhost:3000/auth/callback`

### 6.2 Proveedor de email

**Authentication → Sign In / Providers → Email**: actívalo. Deja **Confirm email** activado.

### 6.3 SMTP propio (ejemplo con Resend)

1. En Resend, añade el dominio `quintaval.es` y crea en tu DNS los registros que te indique (SPF, DKIM). Espera a que aparezca como *Verified*.
2. Crea una API key en Resend.
3. En Supabase, **Authentication → Emails → SMTP Settings**, activa **Enable custom SMTP**:
   - **Sender email:** `hola@quintaval.es`
   - **Sender name:** `Quintaval`
   - **Host:** `smtp.resend.com` · **Port:** `465`
   - **Username:** `resend` · **Password:** la API key de Resend
4. En **Authentication → Rate Limits**, sube **emails por hora** a un valor acorde a tu lanzamiento (por ejemplo, 100).

### 6.4 Plantilla de email con la marca

**Authentication → Emails → Templates → Magic Link**:

- **Subject:** `Quintaval · Tu enlace de acceso / Your sign-in link`
- **Body:** pega el contenido completo de `supabase/templates/magic_link.html`.

La plantilla elige el idioma automáticamente según el idioma en que la persona usa la web.

## 7. Probar en local contra Supabase

Crea `.env.local` en la raíz del proyecto:

```
NEXT_PUBLIC_SITE_URL=http://localhost:3000
NEXT_PUBLIC_SUPABASE_URL=https://<REF>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon public key>
```

```bash
npm run dev
```

Recorrido de prueba:

1. Abre `http://localhost:3000`. El ranking aparece vacío, con el mensaje de lanzamiento (aún no hay votos reales).
2. Pulsa **Valorar mi empresa**, introduce tu email y abre el enlace **en el mismo navegador**.
3. Volverás con la sesión iniciada y el flujo abierto en el paso del documento.
4. Sube tu propio Informe de Vida Laboral en PDF (descárgalo de la sede de la Seguridad Social).
5. Elige un empleo, vota los 5 pilares y envía.
6. Sube el mismo PDF otra vez: ese empleo debe aparecer como **Ya valorado**.

La empresa no aparecerá en el ranking hasta tener 5 votos. Es el umbral de anonimato.

## 8. Desplegar en Vercel

1. Sube el proyecto a un repositorio privado de GitHub.
2. En Vercel: **Add New → Project** → importa el repositorio. Vercel detecta Next.js solo.
3. En **Environment Variables** añade (para *Production* y *Preview*):

   | Variable | Valor |
   |---|---|
   | `NEXT_PUBLIC_SITE_URL` | `https://quintaval.es` (obligatoria: canónicas, hreflang, sitemap y robots dependen de ella; se fija al compilar, así que tras cambiarla hay que volver a desplegar) |
   | `NEXT_PUBLIC_SUPABASE_URL` | `https://<REF>.supabase.co` |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon public key (clave antigua; Supabase la retira en 2027) |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | clave nueva `sb_publishable_…` (API Keys → Publishable key). Si existe, se usa en lugar de la antigua |

   No añadas `VERIFY_PEPPER`, `VOTE_TOKEN_SECRET` ni la `service_role`: con Supabase activo, esos secretos viven solo en las Edge Functions.
4. **Deploy**.
5. **Settings → Domains**: añade `quintaval.es` y `www.quintaval.es` y crea los registros DNS que indique Vercel.

## 9. Fase 4: voto visible, prueba por email y fichas desde enlaces

La migración `0005_quintaval_v4.sql` (la aplica `db push`):

- Retira la publicación por lotes: la nota se ve desde el primer voto con prueba y se actualiza al momento. Si tenías programada la tarea `quintaval-publicacion`, la migración la elimina.
- El ranking general solo incluye empresas con 5 votos o más.
- Cada voto guarda su tipo de prueba. Los votos sin prueba se guardan, no cuentan, y pasan a contar si la persona añade la prueba desde el mismo dispositivo.
- Crea fichas a partir de enlaces y nunca publica personas físicas.

**Dominios para la prueba por email.** Un dominio solo sirve para votar con el email del trabajo cuando está verificado. Los que llegan en enlaces compartidos quedan pendientes, porque un enlace puede ser de un tercero. Revísalos cada semana:

```sql
select * from private.pending_domains order by created_on desc;

-- Dominio comprobado (web oficial de la empresa, aviso legal con su NIF):
update private.company_identifiers set verified = true
 where kind = 'DOMAIN' and value = '<dominio>';

-- Alta directa del dominio de una empresa del directorio:
insert into private.company_identifiers(country_iso2, kind, value, company_id, verified)
select 'ES', 'DOMAIN', '<dominio>', id, true from app.companies where slug = '<slug>';
```

**Plantilla de email.** La prueba por email usa el código de 6 cifras de Supabase Auth. Copia de nuevo `supabase/templates/magic_link.html` en la plantilla *Magic Link*: ahora incluye `{{ .Token }}`.

**Vercel.** Añade `NEXT_PUBLIC_ENABLE_DOCUMENT_PROOF=false` (o `true` cuando lo actives también en las funciones).

**Pruebas locales.** `npm run test:db` aplica todas las migraciones en un PostgreSQL 16 local y comprueba los casos de la fase 4; `npm run test:parser` prueba el lector de vida laboral con un PDF sintético (`tests/fixtures`, sin datos reales) y el reconocimiento de enlaces.

## 9 bis. Revisión semanal de empresas provisionales

Cuando el verificador encuentra un empleador que no reconoce, o alguien comparte un enlace de una empresa nueva, se crea una ficha provisional que queda en revisión. Las provisionales sin votos no se indexan en Google. Una vez por semana:

```sql
-- Fichas pendientes y la empresa conocida más parecida
select m.raw_name, m.similarity, c.display_name as candidata, m.company_id, m.best_candidate
from private.pending_company_matches m left join app.companies c on c.id = m.best_candidate;

-- Si la provisional es en realidad una empresa conocida: fusionar (mueve votos e identificadores)
select private.merge_companies('<company_id provisional>', '<company_id destino>');

-- Si es una empresa nueva y correcta: quitarla de la cola
update app.companies set is_provisional = false where id = '<company_id>';
delete from private.pending_company_matches where company_id = '<company_id>';
```

Para que una filial cuente en su grupo (por ejemplo, otra marca de Inditex), añade su nombre como alias en `supabase/seed/companies_es.csv`.

## 9 ter. Ampliar el directorio

1. Añade filas a `supabase/seed/companies_es.csv`, con el NIF y la razón social copiados de una fuente oficial y su URL en `source_url`.
2. `python3 scripts/validate-cif.py supabase/seed/companies_es.csv`: comprueba los dígitos de control.
3. `python3 scripts/build-seed-sql.py`: regenera el SQL.
4. Ejecuta el contenido de `supabase/migrations/0004_seed_companies_es.sql` en el SQL Editor. Es idempotente: no duplica empresas.

## 10. Comprobaciones de seguridad tras el despliegue

Desde cualquier terminal, con tu URL y anon key:

```bash
URL=https://<REF>.supabase.co; KEY=<anon key>

# Debe responder con datos (lectura pública permitida)
curl -s "$URL/rest/v1/rpc/get_stats" -H "apikey: $KEY" -H "Content-Profile: app" -H "Content-Type: application/json" -d '{}'

# Debe FALLAR: los votos individuales no son accesibles
curl -s "$URL/rest/v1/ratings" -H "apikey: $KEY" -H "Accept-Profile: private"

# Debe FALLAR: el recálculo no es público
curl -s "$URL/rest/v1/rpc/refresh_global_mean" -H "apikey: $KEY" -H "Content-Profile: app" -H "Content-Type: application/json" -d '{}'

# Debe devolver {"locked": true, ...}: sin sesión no hay desglose por aspectos
curl -s "$URL/rest/v1/rpc/get_company_detail" -H "apikey: $KEY" -H "Content-Profile: app" -H "Content-Type: application/json" -d '{"p_slug":"es-inditex"}'

# Las rutas de demo deben estar apagadas (404)
curl -s -o /dev/null -w "%{http_code}\n" https://quintaval.es/api/companies
```

## 11. Pendiente antes de abrir al público

- **Consulta legal antes de activar `ENABLE_DOCUMENT_PROOF`:** las nóminas y la vida laboral contienen datos personales. La lectura en el móvil reduce lo que llega al servidor (número de afiliación, CCC, razones sociales y fechas), pero el número de afiliación sigue siendo un dato personal.
- **Límite de la lectura en el móvil:** el servidor recibe datos ya extraídos y no puede comprobar que vengan de un PDF auténtico. Hasta contrastar el código CSV con la Seguridad Social, un voto con vida laboral vale lo que vale el dato enviado.
- **Retención de datos del proveedor de IA:** solicita a Anthropic el acuerdo de retención cero (*Zero Data Retention*). Sin él, el documento podría conservarse temporalmente en sus sistemas.
- **Protección de datos:** evaluación de impacto (EIPD), registro de actividades de tratamiento y política de privacidad. Tratáis documentos oficiales con datos personales, aunque sea durante segundos.
- **Antifraude documental:** el Informe de Vida Laboral incluye un código de verificación (CSV) que se puede validar en la sede de la Seguridad Social. Integrarlo es la siguiente mejora del verificador.
- **Copias de seguridad:** el plan gratuito de Supabase no incluye restauración a un momento concreto. Activa el plan Pro antes de recibir votos reales.

## Solución de problemas

| Síntoma | Causa probable | Solución |
|---|---|---|
| El ranking muestra «Algo ha fallado» | El esquema `app` no está expuesto | Paso 2 |
| El email no llega | SMTP por defecto o dominio sin verificar | Paso 6.3 |
| El enlace del email lleva a un error | Falta la URL en Redirect URLs, o se abrió en otro navegador | Paso 6.1 y abrirlo en el mismo navegador |
| «Tu sesión ha caducado» al subir el documento | La sesión no se guardó tras el enlace | Revisar que `/auth/callback` está en Redirect URLs |
| Error de CORS en la consola | El dominio no figura en `ALLOWED_ORIGINS` | Paso 4 y volver a ejecutar `secrets set` |
| «No reconocemos un informe laboral oficial» | Documento escaneado ilegible o no oficial | Usar el PDF original descargado de la sede |
