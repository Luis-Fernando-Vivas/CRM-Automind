-- =============================================================================
-- Automind CRM — esquema completo para Supabase
--
-- Cómo usarlo:
--   1. Supabase → SQL Editor → New query → pega este archivo entero.
--   2. Cambia la contraseña del administrador (busca CAMBIA-ESTA-CONTRASEÑA, al final).
--   3. Run. Es una única transacción: si algo falla, no se aplica nada.
--
-- Después, para cargar los leads (141.974 de Canadá y 75.956 de Colombia) desde tu PC:
--   pon la conexión de Supabase (puerto 5432) en DIRECT_URL del .env y ejecuta
--   `npm run import`. No hace falta `npm run db:migrate`: este script ya marca la
--   migración 0001 como aplicada.
--
-- Equivale a drizzle/migrations/0001_init.sql + datos base, con tres ajustes:
--   · extensiones en el esquema `extensions` (convención de Supabase),
--   · Row Level Security activado en todas las tablas (ver nota al final),
--   · usuario administrador creado con pgcrypto (bcrypt, compatible con la app).
-- =============================================================================

BEGIN;

-- Extensiones -----------------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pg_trgm  WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS unaccent WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- unaccent() no es IMMUTABLE; este envoltorio sí, para usarlo en columnas generadas e índices.
CREATE OR REPLACE FUNCTION public.f_unaccent(text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
  AS $$ SELECT extensions.unaccent('extensions.unaccent'::regdictionary, $1) $$;

-- Tipos -------------------------------------------------------------------------
CREATE TYPE public.user_role        AS ENUM ('admin', 'vendedor', 'lectura');
CREATE TYPE public.lead_type        AS ENUM ('fallo_privacidad', 'web_caida', 'solo_red_social', 'sin_web');
CREATE TYPE public.city_source      AS ENUM ('original', 'postal', 'geo');
CREATE TYPE public.stage_kind       AS ENUM ('open', 'won', 'lost');
CREATE TYPE public.priority_level   AS ENUM ('baja', 'media', 'alta', 'urgente');
CREATE TYPE public.contact_channel  AS ENUM ('email', 'llamada', 'linkedin', 'facebook', 'instagram', 'visita', 'otro');
CREATE TYPE public.consent_status   AS ENUM ('desconocido', 'implicito', 'expreso', 'retirado');
CREATE TYPE public.activity_type    AS ENUM ('llamada', 'email', 'nota', 'reunion', 'visita', 'mensaje', 'cambio_estado', 'asignacion', 'sistema');
CREATE TYPE public.duplicate_status AS ENUM ('pendiente', 'confirmado', 'descartado');
CREATE TYPE public.import_status    AS ENUM ('running', 'completed', 'failed');

-- Usuarios ----------------------------------------------------------------------
CREATE TABLE public.users (
  id            serial PRIMARY KEY,
  email         text NOT NULL UNIQUE,
  name          text NOT NULL,
  password_hash text NOT NULL,
  role          public.user_role NOT NULL DEFAULT 'vendedor',
  avatar_color  text NOT NULL DEFAULT '#3f5fc4',
  active        boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- Etapas del pipeline -------------------------------------------------------------
CREATE TABLE public.pipeline_stages (
  id         serial PRIMARY KEY,
  name       text NOT NULL,
  color      text NOT NULL,
  position   integer NOT NULL,
  kind       public.stage_kind NOT NULL DEFAULT 'open',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Leads ---------------------------------------------------------------------------
CREATE TABLE public.leads (
  id                     serial PRIMARY KEY,
  fuente                 text NOT NULL UNIQUE,           -- "OSM node/13639844979" (clave de upsert)

  -- Ubicación
  pais                   char(2) NOT NULL DEFAULT 'CA' CONSTRAINT leads_pais_check CHECK (pais ~ '^[A-Z]{2}$'),
  provincia              varchar(80) NOT NULL,
  region                 text NOT NULL,
  ciudad                 text,
  ciudad_origen          public.city_source,
  direccion              text,
  postal_raw             text,
  postal                 text,
  fsa                    char(3),
  lat                    double precision,
  lon                    double precision,

  -- Negocio
  nombre                 text NOT NULL,
  categoria_raw          text,
  categoria_clave        text,
  categoria_valor        text,
  categoria_label        text NOT NULL DEFAULT 'Sin categoría',
  macro_categoria        text NOT NULL DEFAULT 'Otros',
  tipo_lead              public.lead_type NOT NULL,

  -- Contacto
  web                    text,
  email                  text,
  otros_emails           text[] NOT NULL DEFAULT '{}',
  telefono_raw           text,
  telefono_e164          text,
  telefono_ext           text,
  telefonos_extra        text[] NOT NULL DEFAULT '{}',
  facebook_raw           text,
  facebook_url           text,
  instagram_raw          text,
  instagram_url          text,

  -- Diagnóstico
  n_legales              smallint,
  problemas_raw          text,
  problemas              text[] NOT NULL DEFAULT '{}',
  rastreadores           text[] NOT NULL DEFAULT '{}',
  rastreadores_sin_aviso text[] NOT NULL DEFAULT '{}',
  tiempo_carga           double precision,
  idioma_web             text,

  -- Derivados (columnas generadas)
  has_email     boolean GENERATED ALWAYS AS (email IS NOT NULL) STORED,
  has_phone     boolean GENERATED ALWAYS AS (telefono_e164 IS NOT NULL) STORED,
  has_web       boolean GENERATED ALWAYS AS (web IS NOT NULL) STORED,
  has_facebook  boolean GENERATED ALWAYS AS (facebook_url IS NOT NULL) STORED,
  has_instagram boolean GENERATED ALWAYS AS (instagram_url IS NOT NULL) STORED,
  search_text   text GENERATED ALWAYS AS (
    lower(public.f_unaccent(
      nombre || ' ' || coalesce(email, '') || ' ' || coalesce(ciudad, '') || ' ' ||
      coalesce(problemas_raw, '') || ' ' || coalesce(postal, '') || ' ' || coalesce(web, '')
    ))
  ) STORED,
  score         smallint NOT NULL DEFAULT 0,

  -- CRM
  stage_id          integer REFERENCES public.pipeline_stages(id) ON DELETE SET NULL,
  assigned_to       integer REFERENCES public.users(id) ON DELETE SET NULL,
  last_contact_at   timestamptz,
  next_follow_up_at timestamptz,
  priority          public.priority_level,
  deal_value        numeric(12, 2),
  contact_channel   public.contact_channel,
  lost_reason       text,
  consent           public.consent_status NOT NULL DEFAULT 'desconocido',
  do_not_contact    boolean NOT NULL DEFAULT false,
  stage_changed_at  timestamptz,
  board_position    double precision,

  -- Duplicados probables
  duplicate_group_id integer,
  duplicate_status   public.duplicate_status,

  -- Auditoría de importación
  manual_fields          text[] NOT NULL DEFAULT '{}',
  import_run_id  integer,
  imported_at    timestamptz NOT NULL DEFAULT now(),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

-- Índices de filtrado y orden
CREATE INDEX leads_provincia_idx      ON public.leads (provincia);
CREATE INDEX leads_pais_score_idx     ON public.leads (pais, score DESC NULLS LAST, id);
CREATE INDEX leads_pais_provincia_idx ON public.leads (pais, provincia);
CREATE INDEX leads_pais_stage_idx     ON public.leads (pais, stage_id) WHERE stage_id IS NOT NULL;
CREATE INDEX leads_tipo_lead_idx      ON public.leads (tipo_lead);
CREATE INDEX leads_categoria_idx      ON public.leads (categoria_valor);
CREATE INDEX leads_macro_idx          ON public.leads (macro_categoria);
CREATE INDEX leads_stage_idx          ON public.leads (stage_id);
CREATE INDEX leads_n_legales_idx      ON public.leads (n_legales);
CREATE INDEX leads_score_idx          ON public.leads (score DESC, id);
CREATE INDEX leads_assigned_idx       ON public.leads (assigned_to);
CREATE INDEX leads_ciudad_idx         ON public.leads (ciudad);
CREATE INDEX leads_next_follow_idx    ON public.leads (next_follow_up_at) WHERE stage_id IS NOT NULL;
CREATE INDEX leads_last_contact_idx   ON public.leads (last_contact_at);
CREATE INDEX leads_dup_group_idx      ON public.leads (duplicate_group_id) WHERE duplicate_group_id IS NOT NULL;
CREATE INDEX leads_email_idx          ON public.leads (email) WHERE email IS NOT NULL;
CREATE INDEX leads_phone_idx          ON public.leads (telefono_e164) WHERE telefono_e164 IS NOT NULL;
CREATE INDEX leads_geo_idx            ON public.leads (lat, lon) WHERE lat IS NOT NULL;
-- Arrays (GIN)
CREATE INDEX leads_problemas_gin      ON public.leads USING gin (problemas);
CREATE INDEX leads_rastreadores_gin   ON public.leads USING gin (rastreadores);
-- Búsqueda de texto (trigram)
CREATE INDEX leads_search_trgm        ON public.leads USING gin (search_text extensions.gin_trgm_ops);
CREATE INDEX leads_nombre_trgm        ON public.leads USING gin (lower(public.f_unaccent(nombre)) extensions.gin_trgm_ops);

-- Duplicados probables ------------------------------------------------------------
CREATE TABLE public.duplicate_groups (
  id         serial PRIMARY KEY,
  reason     text NOT NULL,        -- 'email' | 'telefono' | 'nombre_direccion'
  match_key  text NOT NULL,
  size       integer NOT NULL,
  status     public.duplicate_status NOT NULL DEFAULT 'pendiente',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (reason, match_key)
);

CREATE TABLE public.lead_duplicates (
  group_id integer NOT NULL REFERENCES public.duplicate_groups(id) ON DELETE CASCADE,
  lead_id  integer NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  PRIMARY KEY (group_id, lead_id)
);
CREATE INDEX lead_duplicates_lead_idx ON public.lead_duplicates (lead_id);

-- Etiquetas -------------------------------------------------------------------------
CREATE TABLE public.tags (
  id         serial PRIMARY KEY,
  name       text NOT NULL UNIQUE,
  color      text NOT NULL DEFAULT '#64748b',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.lead_tags (
  lead_id integer NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  tag_id  integer NOT NULL REFERENCES public.tags(id) ON DELETE CASCADE,
  PRIMARY KEY (lead_id, tag_id)
);
CREATE INDEX lead_tags_tag_idx ON public.lead_tags (tag_id);

-- Actividad (línea de tiempo) ---------------------------------------------------------
CREATE TABLE public.activities (
  id         serial PRIMARY KEY,
  lead_id    integer NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  user_id    integer REFERENCES public.users(id) ON DELETE SET NULL,
  type       public.activity_type NOT NULL,
  outcome    text,
  body       text,
  mentions   integer[] NOT NULL DEFAULT '{}',
  meta       jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX activities_lead_idx     ON public.activities (lead_id, created_at DESC);
CREATE INDEX activities_user_idx     ON public.activities (user_id, created_at DESC);
CREATE INDEX activities_created_idx  ON public.activities (created_at);
CREATE INDEX activities_mentions_gin ON public.activities USING gin (mentions);

-- Vistas guardadas --------------------------------------------------------------------
CREATE TABLE public.saved_views (
  id         serial PRIMARY KEY,
  name       text NOT NULL,
  module     text NOT NULL DEFAULT 'leads',
  owner_id   integer REFERENCES public.users(id) ON DELETE CASCADE,
  shared     boolean NOT NULL DEFAULT false,
  state      jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Ajustes -----------------------------------------------------------------------------
CREATE TABLE public.settings (
  key        text PRIMARY KEY,
  value      jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Importaciones -------------------------------------------------------------------------
CREATE TABLE public.import_runs (
  id           serial PRIMARY KEY,
  file_name    text NOT NULL,
  status       public.import_status NOT NULL DEFAULT 'running',
  started_by   integer REFERENCES public.users(id) ON DELETE SET NULL,
  mapping      jsonb,
  total_rows   integer NOT NULL DEFAULT 0,
  inserted     integer NOT NULL DEFAULT 0,
  updated      integer NOT NULL DEFAULT 0,
  failed       integer NOT NULL DEFAULT 0,
  report       jsonb,
  started_at   timestamptz NOT NULL DEFAULT now(),
  finished_at  timestamptz
);

CREATE TABLE public.import_errors (
  id         serial PRIMARY KEY,
  run_id     integer NOT NULL REFERENCES public.import_runs(id) ON DELETE CASCADE,
  level      text NOT NULL DEFAULT 'error',   -- 'error' (fila descartada) | 'warning' (campo no normalizable)
  sheet      text,
  row_number integer,
  field      text,
  message    text NOT NULL,
  raw        jsonb
);
CREATE INDEX import_errors_run_idx ON public.import_errors (run_id);

CREATE TABLE public.import_mappings (
  id         serial PRIMARY KEY,
  name       text NOT NULL UNIQUE,
  mapping    jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- updated_at automático
CREATE OR REPLACE FUNCTION public.touch_updated_at() RETURNS trigger
  LANGUAGE plpgsql SET search_path = public
  AS $$ BEGIN NEW.updated_at = now(); RETURN NEW; END $$;
CREATE TRIGGER leads_touch BEFORE UPDATE ON public.leads FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER saved_views_touch BEFORE UPDATE ON public.saved_views FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- Agregados precalculados por país (los recalcula cada importación) ----------
CREATE TABLE public.lead_stats (
  pais        char(2) PRIMARY KEY,
  data        jsonb NOT NULL,
  computed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.lead_stats ENABLE ROW LEVEL SECURITY;

-- Registro de migraciones (así `npm run db:migrate` no vuelve a aplicar la 0001) ----------
CREATE TABLE IF NOT EXISTS public._migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());
INSERT INTO public._migrations (name) VALUES ('0001_init.sql'), ('0002_enable_rls.sql'), ('0003_paises.sql'), ('0004_rendimiento.sql'), ('0005_jsonb_doble_codificado.sql'), ('0006_otros_paises.sql') ON CONFLICT DO NOTHING;

-- =============================================================================
-- Seguridad: Row Level Security
-- Supabase publica el esquema `public` en su API REST (claves anon/authenticated).
-- La app NO usa esa API: se conecta por Postgres como propietaria de las tablas,
-- y el propietario no está sujeto a RLS. Activar RLS sin políticas cierra por
-- completo el acceso por la API pública, incluidos emails, teléfonos y hashes.
-- =============================================================================
ALTER TABLE public.users            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pipeline_stages  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leads            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.duplicate_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_duplicates  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tags             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_tags        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activities       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_views      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settings         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.import_runs      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.import_errors    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.import_mappings  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public._migrations      ENABLE ROW LEVEL SECURITY;

-- =============================================================================
-- Datos base
-- =============================================================================

-- Etapas: las abiertas avanzan de gris a azul tinta; verde/rojo solo para el resultado
INSERT INTO public.pipeline_stages (name, color, position, kind) VALUES
  ('Contactado',        '#8a93a6', 0, 'open'),
  ('Respondió',         '#6f83b8', 1, 'open'),
  ('Reunión agendada',  '#5671c2', 2, 'open'),
  ('Propuesta enviada', '#3f5fc4', 3, 'open'),
  ('Negociación',       '#2b4fc4', 4, 'open'),
  ('Ganado',            '#16a34a', 5, 'won'),
  ('Perdido',           '#dc2626', 6, 'lost'),
  ('No interesado',     '#737373', 7, 'lost');

-- Pesos del lead score (DEFAULT_SCORE_WEIGHTS de src/lib/scoring.ts)
INSERT INTO public.settings (key, value) VALUES
  ('score_weights', '{"nLegales":{"perUnit":12,"max":30},"problems":{"perUnit":5,"max":20},"trackersWithoutNotice":{"perUnit":6,"max":18},"slowness":{"thresholdSec":3,"perSecond":2,"max":10},"hasEmail":12,"hasPhone":8,"leadType":{"fallo_privacidad":15,"web_caida":12,"solo_red_social":8,"sin_web":4},"presence":{"hasPhone":30,"hasEmail":25,"hasSocial":15,"hasAddress":5,"soloRedSocialBonus":5,"highValueMacros":["Salud","Servicios profesionales","Finanzas e inmobiliaria","Belleza y bienestar","Turismo","Automoción"],"highValueMacroPoints":20}}'::jsonb),
  ('lost_reasons',  '["Precio","Ya tiene proveedor","No responde","No ve el riesgo","Momento inadecuado","Otro"]'::jsonb);

-- Administrador inicial. CAMBIA la contraseña antes de ejecutar.
-- bcrypt de pgcrypto ($2a$, coste 10), compatible con bcryptjs de la app.
INSERT INTO public.users (email, name, role, avatar_color, password_hash) VALUES
  ('admin@automindco.com', 'Admin Automind', 'admin', '#3f5fc4',
   extensions.crypt('CAMBIA-ESTA-CONTRASEÑA', extensions.gen_salt('bf', 10)));

-- Más usuarios (opcional): copia la línea anterior cambiando email, nombre y rol
-- ('vendedor' o 'lectura').

COMMIT;
