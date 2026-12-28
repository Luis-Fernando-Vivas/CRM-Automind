# Automind CRM

CRM para Automind: prospección de negocios canadienses con webs con fallos de privacidad, caídas o inexistentes.
Next.js 15 · TypeScript estricto · PostgreSQL 17 · Drizzle ORM.

> **Estado:** las 5 fases están completas: base de datos e importador, Leads, Seguimiento, Dashboard y mapa, y pulido final (paleta de comandos, atajos, importación desde la interfaz, accesibilidad WCAG 2.1 AA).

## Requisitos

- Node.js ≥ 20 (probado con 24)
- Docker Desktop (para PostgreSQL), o un PostgreSQL ≥ 15 propio con las extensiones `pg_trgm` y `unaccent`

## Puesta en marcha

```bash
# 1. Dependencias
npm install

# 2. Variables de entorno
cp .env.example .env          # ajusta SEED_XLSX_PATH si el Excel está en otra ruta

# 3. Base de datos (contenedor en el puerto 5434 para no chocar con otros Postgres/Supabase locales)
npm run db:up

# 4. Seed completo: migraciones + usuarios + etapas del pipeline + ajustes + importación del Excel
npm run db:seed               # ~1,5 min para 141.974 filas

# 5. App
npm run dev                   # desarrollo: http://localhost:3000
# o en producción:
npm run build && npm start
```

Usuarios creados por el seed:

| Rol | Email | Contraseña |
|---|---|---|
| Admin | `admin@automind.ca` (o `SEED_ADMIN_EMAIL`) | `automind123` (o `SEED_ADMIN_PASSWORD`) |
| Vendedor | `vendedor@automind.ca` | `automind123` |
| Solo lectura | `lectura@automind.ca` | `automind123` |

## Despliegue en Supabase + Vercel

1. **Base de datos:** en Supabase, abre SQL Editor, pega [`supabase/schema.sql`](supabase/schema.sql), cambia la contraseña del administrador y ejecútalo. Crea tablas, índices, Row Level Security, etapas, pesos del score y el usuario admin.
2. **Leads:** en tu `.env` local pon en `DIRECT_URL` la conexión de Supabase del puerto 5432 y ejecuta `npm run import`. Al terminar, vacía `DIRECT_URL` para que los scripts vuelvan al Docker local.
3. **Vercel:** en Settings → Environment Variables configura:
   - `DATABASE_URL`: el valor de `SUPABASE_DATABASE_URL` (Transaction pooler, puerto 6543);
   - `DATABASE_PREPARE=false`;
   - `DATABASE_POOL_SIZE=3`;
   - `AUTH_SECRET`: un secreto nuevo.

   No hacen falta `SEED_XLSX_PATH` ni `SEED_ADMIN_*`.
4. **Importaciones grandes:** hazlas desde tu PC con `npm run import`. Vercel limita las subidas a unos 4,5 MB y no mantiene tareas en segundo plano.

## Variables de entorno

| Variable | Descripción |
|---|---|
| `DATABASE_URL` | Cadena de conexión PostgreSQL |
| `SEED_XLSX_PATH` | Ruta al Excel que importa `npm run db:seed` |
| `AUTH_SECRET` | Secreto para firmar sesiones (`openssl rand -base64 32`) |
| `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` | Credenciales del admin inicial |
| `DATABASE_POOL_SIZE` | Conexiones del pool (10 en local, 3 en Vercel) |
| `DATABASE_PREPARE` | `false` con el Transaction pooler de Supabase; `true` en local |
| `DIRECT_URL` | Si tiene valor, los scripts (migrate, seed, import, refresh, bench) se conectan a ella en vez de a `DATABASE_URL` |
| `SUPABASE_DATABASE_URL` | Referencia: la URL del pooler que se copia como `DATABASE_URL` en Vercel |

## Scripts

| Comando | Qué hace |
|---|---|
| `npm run db:migrate` | Aplica las migraciones SQL pendientes de `drizzle/migrations` |
| `npm run db:seed` | Migraciones + datos base + importación (idempotente) |
| `npm run import -- "<archivo.xlsx\|.csv>"` | Importa/actualiza leads desde un archivo |
| `npm run db:refresh` | Recalcula ciudades inferidas, duplicados y lead score sobre toda la base (sin reimportar) |
| `npm run bench` | Verifica paridad del score SQL/TS, calidad de inferencia de ciudad y latencia de consultas |
| `npm test` | Tests de parsers, transformación y lead score |
| `npm run typecheck` | Comprobación de tipos |

## Módulo Leads (fase 2)

- Tabla virtualizada con scroll infinito (100 filas por página, filtrado y orden en servidor): columnas reordenables (arrastrar cabecera), redimensionables, ocultables y fijables; orden múltiple con Mayús+clic; tres densidades. Las preferencias se guardan por usuario.
- Filtros combinables Y/O sobre 24 campos (provincia, ciudad, macro/categoría, tipo, canales disponibles, nº legales, score, problemas, rastreadores, idioma, velocidad, estado, vendedor, etiquetas, último contacto, duplicados, No contactar).
- Búsqueda instantánea sin acentos con resaltado (nombre, email, ciudad, problemas, postal, web, teléfono).
- Vistas guardadas privadas o compartidas con el equipo.
- Selección (clic, Mayús+clic para rangos, «seleccionar todos los que cumplen el filtro») y acciones masivas: enviar al tablero, cambiar estado, asignar, etiquetar, No contactar, exportar a Excel/CSV. Las acciones se pueden deshacer desde el aviso.
- Ficha lateral (`?lead=<id>` en la URL): acciones de contacto en un clic, seguimiento editable, CASL, diagnóstico legal (PIPEDA / Ley 25), contacto con copiar, mini-mapa, duplicados, línea de tiempo con @menciones.
- Atajos: `/` buscar · `↑↓`/`j k` moverse · `Enter` abrir · `x` seleccionar · `Esc` cerrar o limpiar la selección · `Alt+↑↓` lead anterior/siguiente en la ficha · `[` contraer la barra lateral.
- Roles: **Admin** (todo + Ajustes e Importar), **Vendedor** (editar leads), **Solo lectura** (consultar y exportar). Se aplican en el middleware y en cada endpoint.

## Módulo Seguimiento (fase 3)

Leads enviados al pipeline desde el explorador (`Enviar al tablero`). Cuatro vistas, con la vista activa en la URL (`?view=`):

- **Kanban**: arrastrar y soltar entre etapas y dentro de cada una (ratón, táctil y teclado, con anuncios en español para lectores de pantalla). El orden se guarda con posiciones fraccionales, así que mover una tarjeta no reescribe la columna entera. Cada columna muestra su recuento y la suma del valor en CAD.
- **Tabla**: grupos por etapa que se pueden contraer, celdas editables en línea (estado, responsable, próximo seguimiento, prioridad, valor en CAD, canal) y una fila de resumen por grupo (recuento, vencidos, valor).
- **Calendario**: mes con los próximos seguimientos de las etapas abiertas.
- **Hoy**: lo vencido y lo que toca hoy, con «Registrar» y «Posponer».
- Tarjeta: nombre, categoría, ciudad/provincia, score, responsable, días sin contacto, próximo seguimiento, prioridad y valor. Las tarjetas vencidas llevan borde rojo y la barra lateral muestra el contador de vencidos.
- Registro de contacto en un clic (tipo, resultado, nota, próximo seguimiento): actualiza la fecha de último contacto.
- Al mover a una etapa «perdida» se pide el motivo (el servidor lo exige). Los leads con «No contactar» (CASL) no admiten registros de contacto.
- Etapas editables por Admin: nombre, color, tipo (abierta / ganada / perdida), reordenar arrastrando, añadir y eliminar moviendo sus leads a otra etapa.

## Dashboard y mapa (fase 4)

**Dashboard** (`/`): filtros en una sola fila (periodo de 7 días a 12 meses y vendedor) que afectan a todo.
- **KPIs:** leads en la base, contactados, tasa de respuesta, reuniones, tratos ganados y valor del pipeline. Las variaciones son frente al periodo anterior de la misma duración y cada cifra explica qué mide en su icono de información.
- **Gráfico principal:** evolución semanal de contactos y entradas al pipeline, en forma de énfasis (una serie en acento y la otra en gris), con cruz de lectura y tooltip, también con teclado.
- **Embudo de conversión** de la cohorte que entró al pipeline en el periodo, según el historial de etapas de cada lead.
- **Mapa coroplético de Canadá** (d3-geo, proyección cónica conforme de Lambert, límites de [Natural Earth](https://www.naturalearthdata.com/), dominio público) con cuatro métricas. Al pulsar una provincia se abre `/leads?provincia=XX`.
- **Listas ordenadas:** provincias, problemas, tipos de lead, categorías y motivos de pérdida, más una tabla de actividad por vendedor.
- Cada gráfico tiene su vista de tabla equivalente. Los gráficos son SVG propios en lugar de Recharts, para cumplir las especificaciones de marcas, tooltip y accesibilidad de la guía de visualización.
- La rampa secuencial y los pares de series se validaron con el validador de paleta (CVD, visión normal, contraste) sobre las superficies reales, en claro y en oscuro.

**Mapa** (`/mapa`, y el conmutador Tabla/Mapa del explorador): MapLibre con los mismos filtros y la misma búsqueda que la tabla. Los filtros se comparten entre Leads y Mapa durante la sesión.
- Por debajo del zoom 14, el servidor agrupa por celdas de rejilla (`/api/leads/geo`): unas 50 agrupaciones en lugar de 141.000 puntos. Desde el zoom 14 envía puntos individuales (máximo 3.000) en un formato compacto de tuplas.
- Los leads calientes van en acento y el resto en gris. Al pulsar un punto se abre su ficha.
- El mapa base (OpenFreeMap) necesita conexión a internet.

## Pulido final (fase 5)

- **Paleta de comandos** (Ctrl/⌘ K, o «Buscar» en la barra lateral): busca leads en el servidor mientras escribes y salta a vistas, filtros rápidos (calientes con teléfono, rastreadores sin aviso, Quebec y Ley 25, duplicados) y acciones (tema, atajos, cerrar sesión).
- **Atajos de teclado:** `?` abre la ayuda, `G` + letra navega (D, L, S, H, M, I, A) y `T` cambia el tema. Los de cada módulo están documentados en esa misma ayuda.
- **Secciones Canadá / Otros / Todos:** en Otros se elige el país (catálogo en `src/lib/country.ts`); el selector lista solo los que tienen leads. **Todos** junta esos países en tabla, mapa, tablero y dashboard; los importes se muestran separados por moneda. Canadá y Colombia tienen catálogo de regiones, mapa del dashboard y textos legales propios; en el resto la región es texto libre.
- **Editar datos:** botón en la ficha del lead (admin y vendedor). Los campos editados se anotan en `leads.manual_fields` y una reimportación no los sobrescribe.
- **Enlaces profundos al explorador:** `/leads?f=<filtro JSON>`, `?q=<búsqueda>`, `?provincia=ON`, `?vista=mapa` y `?lead=<id>`.
- **Importar desde la interfaz** (Admin, `/importar`):
  1. Subir un .xlsx o .csv de hasta 60 MB. La previsualización solo lee las primeras filas.
  2. Asignar cada columna, con autodetección de cabeceras en es/en/fr y un valor de ejemplo por campo. Los campos ausentes (provincia, tipo, idioma) admiten un valor fijo, y se pueden elegir las hojas a ignorar.
  3. Guardar el mapeo para reutilizarlo, si se quiere.
  4. La importación corre en segundo plano con progreso en vivo, y al terminar muestra el resumen y el log de incidencias.
- **Accesibilidad:** auditoría automática con axe-core (WCAG 2.1 A/AA) en todas las pantallas, en claro y en oscuro, también con el tablero lleno, la paleta, la ayuda de atajos y el asistente abiertos: 0 incumplimientos. Además: enlace para saltar al contenido, foco visible, Kanban operable con teclado y anuncios en español, tablas ARIA correctas, avatares con tinta elegida por contraste y vista de tabla en todos los gráficos.

## Dirección de diseño

La interfaz sigue la skill [unslop](https://github.com/heydamir/unslop) de Damir Sokolovsky ([@heydamir](https://x.com/heydamir)), CC BY 4.0:

- **Carácter:** preciso, sereno, de auditor. **Mundo:** el informe de inspección.
- Superficies en escala neutra grafito y un único acento **azul tinta**, usado con moderación. El rojo se reserva para lo negativo de verdad (vencido, riesgo alto, perdido).
- **Firma:** citas legales en monoespaciada junto a cada hallazgo del diagnóstico (`PIPEDA 4.8`, `Ley 25 art. 3.1`).
- Sin degradados, brillos ni glassmorphism. Una sola curva de movimiento (`cubic-bezier(0.22, 1, 0.36, 1)`), sin rebotes; solo se animan transform y opacity.
- Tokens en `src/app/globals.css` y movimiento en `src/lib/motion.ts`.

## Importador

`src/server/import/` — usado por el CLI y (en la fase de UI) por el endpoint de importación con mapeo de columnas.

- **Streaming + lotes de 1.000**: memoria constante; no carga el Excel completo.
- **Idempotente**: upsert por `fuente` (ID de OpenStreetMap). Re-ejecutarlo actualiza los datos de origen
  sin tocar nunca los campos del CRM (etapa, vendedor, notas, consentimiento…).
- **Log por fila** en `import_errors`: `error` = fila descartada, `warning` = campo no normalizable (se guarda el valor crudo).
- **Reporte final** (`import-reports/import-<id>.md|json` y `import_runs.report`) que compara RESUMEN ↔ archivo ↔ base de datos
  por provincia: leads, cada tipo de lead, con email y con teléfono.
- **Mapeo de columnas** (`mapping.ts`): autodetección por sinónimos (es/en/fr), constantes para campos ausentes,
  hojas a ignorar. Si falta `fuente` se genera una clave estable (`gen:<hash>`); si falta `tipo_lead` se infiere.

### Limpieza y normalización

| Campo | Tratamiento |
|---|---|
| `telefono` | E.164 con libphonenumber; varios números (`;`) → principal + `telefonos_extra`; extensiones (`x15`, `ext. 102`) aparte; original en `telefono_raw` |
| `facebook` / `instagram` | URL canónica desde URL, handle, ID numérico, `share/…`, `people/…`, `p/…`, slugs `Nombre-1000…`; desenrolla redirecciones (Yellowpages, Google, l.facebook.com); reubica enlaces de IG en la columna FB y viceversa |
| `problemas` | Array de etiquetas canónicas (`sin_politica_privacidad`, `rastreadores_sin_aviso`, `lenta`…), rastreadores sin aviso y tiempo de carga numérico |
| `rastreadores` | Array |
| `categoria` | Valor crudo + clave/valor OSM + etiqueta en español + macro-categoría (13 macros) |
| `email` / `otros_emails` | Minúsculas, limpia restos HTML (`u003e`), descarta emails de plantilla (`your@email.com`, `jane@gmail.com`) |
| `postal` | Formato `A1A 1A1`, corrige O/0, prefijos de provincia, postales dentro de texto; guarda el FSA |
| `ciudad` | Si viene vacía (75 % de las filas) se infiere aprendiendo de las filas que sí la tienen: FSA urbano → celda geográfica de ~5 km → vecindario de ~15 km. `ciudad_origen` indica `original` / `postal` / `geo` |

### Duplicados probables

Se marcan (nunca se borran) en `duplicate_groups` + `leads.duplicate_group_id` por mismo email, mismo teléfono
o mismo nombre+dirección normalizados. Grupos de más de 6 coincidencias se consideran cadenas/franquicias y no se marcan.
Las decisiones de revisión (`confirmado` / `descartado`) se conservan entre importaciones.

### Lead score (0–100)

`src/lib/scoring.ts`. Factores con tope configurable: nº de problemas legales, nº de problemas, rastreadores sin aviso,
lentitud por encima de un umbral, tiene email, tiene teléfono y tipo de lead. La suma se normaliza contra el máximo
posible, así cualquier configuración de pesos produce 0–100. La misma definición genera la función TS y la
expresión SQL que recalcula toda la tabla en una sola `UPDATE` (paridad verificada con `npm run bench`).

## Base de datos

Migraciones SQL explícitas en `drizzle/migrations` (fuente de verdad del DDL) y esquema Drizzle tipado en
`src/server/db/schema.ts`.

- `leads` con columnas generadas (`has_email`, `has_phone`, `has_web`, `has_facebook`, `has_instagram`, `search_text`)
- Índices B-tree en provincia, tipo_lead, categoría, macro, etapa, n_legales, score, vendedor, ciudad, seguimiento
- GIN sobre `problemas` y `rastreadores`; GIN trigram (`pg_trgm`) sobre `search_text` (nombre, email, ciudad,
  problemas, postal, web — sin acentos) y sobre el nombre
- `users` (roles admin / vendedor / lectura), `pipeline_stages`, `activities`, `tags`, `saved_views`, `settings`,
  `import_runs`, `import_errors`, `import_mappings`, `duplicate_groups`
