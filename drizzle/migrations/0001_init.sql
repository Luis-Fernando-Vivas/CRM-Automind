-- Automind CRM — esquema inicial
-- Extensiones -------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;

-- unaccent() no es IMMUTABLE; este wrapper sí, para poder usarlo en columnas generadas e índices.
CREATE OR REPLACE FUNCTION f_unaccent(text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
  AS $$ SELECT public.unaccent('public.unaccent'::regdictionary, $1) $$;

-- Tipos -------------------------------------------------------------------
CREATE TYPE user_role       AS ENUM ('admin', 'vendedor', 'lectura');
CREATE TYPE lead_type       AS ENUM ('fallo_privacidad', 'web_caida', 'solo_red_social', 'sin_web');
CREATE TYPE city_source     AS ENUM ('original', 'postal', 'geo');
CREATE TYPE stage_kind      AS ENUM ('open', 'won', 'lost');
CREATE TYPE priority_level  AS ENUM ('baja', 'media', 'alta', 'urgente');
CREATE TYPE contact_channel AS ENUM ('email', 'llamada', 'linkedin', 'facebook', 'instagram', 'visita', 'otro');
CREATE TYPE consent_status  AS ENUM ('desconocido', 'implicito', 'expreso', 'retirado');
CREATE TYPE activity_type   AS ENUM ('llamada', 'email', 'nota', 'reunion', 'visita', 'mensaje', 'cambio_estado', 'asignacion', 'sistema');
CREATE TYPE duplicate_status AS ENUM ('pendiente', 'confirmado', 'descartado');
CREATE TYPE import_status   AS ENUM ('running', 'completed', 'failed');

-- Usuarios ----------------------------------------------------------------
CREATE TABLE users (
  id            serial PRIMARY KEY,
  email         text NOT NULL UNIQUE,
  name          text NOT NULL,
  password_hash text NOT NULL,
  role          user_role NOT NULL DEFAULT 'vendedor',
  avatar_color  text NOT NULL DEFAULT '#6366f1',
  active        boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- Etapas del pipeline (editables, reordenables, con color) -----------------
CREATE TABLE pipeline_stages (
  id         serial PRIMARY KEY,
  name       text NOT NULL,
  color      text NOT NULL,
  position   integer NOT NULL,
  kind       stage_kind NOT NULL DEFAULT 'open',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Leads -------------------------------------------------------------------
CREATE TABLE leads (
  id                     serial PRIMARY KEY,
  fuente                 text NOT NULL UNIQUE,           -- "OSM node/13639844979" (clave de upsert)

  -- Ubicación
  provincia              char(2) NOT NULL,
  region                 text NOT NULL,
  ciudad                 text,
  ciudad_origen          city_source,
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
  tipo_lead              lead_type NOT NULL,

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

  -- Derivados (columnas generadas: siempre coherentes, indexables)
  has_email     boolean GENERATED ALWAYS AS (email IS NOT NULL) STORED,
  has_phone     boolean GENERATED ALWAYS AS (telefono_e164 IS NOT NULL) STORED,
  has_web       boolean GENERATED ALWAYS AS (web IS NOT NULL) STORED,
  has_facebook  boolean GENERATED ALWAYS AS (facebook_url IS NOT NULL) STORED,
  has_instagram boolean GENERATED ALWAYS AS (instagram_url IS NOT NULL) STORED,
  search_text   text GENERATED ALWAYS AS (
    lower(f_unaccent(
      nombre || ' ' || coalesce(email, '') || ' ' || coalesce(ciudad, '') || ' ' ||
      coalesce(problemas_raw, '') || ' ' || coalesce(postal, '') || ' ' || coalesce(web, '')
    ))
  ) STORED,
  score         smallint NOT NULL DEFAULT 0,

  -- CRM
  stage_id          integer REFERENCES pipeline_stages(id) ON DELETE SET NULL,
  assigned_to       integer REFERENCES users(id) ON DELETE SET NULL,
  last_contact_at   timestamptz,
  next_follow_up_at timestamptz,
  priority          priority_level,
  deal_value        numeric(12, 2),
  contact_channel   contact_channel,
  lost_reason       text,
  consent           consent_status NOT NULL DEFAULT 'desconocido',
  do_not_contact    boolean NOT NULL DEFAULT false,
  stage_changed_at  timestamptz,
  board_position    double precision,                     -- orden dentro de la columna del Kanban

  -- Duplicados probables
  duplicate_group_id integer,
  duplicate_status   duplicate_status,

  -- Auditoría de importación
  import_run_id  integer,
  imported_at    timestamptz NOT NULL DEFAULT now(),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

-- Índices de filtrado/orden (B-tree)
CREATE INDEX leads_provincia_idx      ON leads (provincia);
CREATE INDEX leads_tipo_lead_idx      ON leads (tipo_lead);
CREATE INDEX leads_categoria_idx      ON leads (categoria_valor);
CREATE INDEX leads_macro_idx          ON leads (macro_categoria);
CREATE INDEX leads_stage_idx          ON leads (stage_id);
CREATE INDEX leads_n_legales_idx      ON leads (n_legales);
CREATE INDEX leads_score_idx          ON leads (score DESC, id);
CREATE INDEX leads_assigned_idx       ON leads (assigned_to);
CREATE INDEX leads_ciudad_idx         ON leads (ciudad);
CREATE INDEX leads_next_follow_idx    ON leads (next_follow_up_at) WHERE stage_id IS NOT NULL;
CREATE INDEX leads_last_contact_idx   ON leads (last_contact_at);
CREATE INDEX leads_dup_group_idx      ON leads (duplicate_group_id) WHERE duplicate_group_id IS NOT NULL;
CREATE INDEX leads_email_idx          ON leads (email) WHERE email IS NOT NULL;
CREATE INDEX leads_phone_idx          ON leads (telefono_e164) WHERE telefono_e164 IS NOT NULL;
CREATE INDEX leads_geo_idx            ON leads (lat, lon) WHERE lat IS NOT NULL;
-- Arrays (GIN) para filtros "contiene"
CREATE INDEX leads_problemas_gin      ON leads USING gin (problemas);
CREATE INDEX leads_rastreadores_gin   ON leads USING gin (rastreadores);
-- Búsqueda de texto (trigram) — nombre, email, ciudad, problemas…
CREATE INDEX leads_search_trgm        ON leads USING gin (search_text gin_trgm_ops);
CREATE INDEX leads_nombre_trgm        ON leads USING gin (lower(f_unaccent(nombre)) gin_trgm_ops);

-- Duplicados probables -----------------------------------------------------
CREATE TABLE duplicate_groups (
  id         serial PRIMARY KEY,
  reason     text NOT NULL,        -- 'email' | 'telefono' | 'nombre_direccion'
  match_key  text NOT NULL,
  size       integer NOT NULL,
  status     duplicate_status NOT NULL DEFAULT 'pendiente',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (reason, match_key)
);

CREATE TABLE lead_duplicates (
  group_id integer NOT NULL REFERENCES duplicate_groups(id) ON DELETE CASCADE,
  lead_id  integer NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  PRIMARY KEY (group_id, lead_id)
);
CREATE INDEX lead_duplicates_lead_idx ON lead_duplicates (lead_id);

-- Etiquetas propias ---------------------------------------------------------
CREATE TABLE tags (
  id         serial PRIMARY KEY,
  name       text NOT NULL UNIQUE,
  color      text NOT NULL DEFAULT '#64748b',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE lead_tags (
  lead_id integer NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  tag_id  integer NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (lead_id, tag_id)
);
CREATE INDEX lead_tags_tag_idx ON lead_tags (tag_id);

-- Actividad (timeline) ------------------------------------------------------
CREATE TABLE activities (
  id         serial PRIMARY KEY,
  lead_id    integer NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  user_id    integer REFERENCES users(id) ON DELETE SET NULL,
  type       activity_type NOT NULL,
  outcome    text,
  body       text,
  mentions   integer[] NOT NULL DEFAULT '{}',
  meta       jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX activities_lead_idx    ON activities (lead_id, created_at DESC);
CREATE INDEX activities_user_idx    ON activities (user_id, created_at DESC);
CREATE INDEX activities_created_idx ON activities (created_at);
CREATE INDEX activities_mentions_gin ON activities USING gin (mentions);

-- Vistas guardadas ----------------------------------------------------------
CREATE TABLE saved_views (
  id         serial PRIMARY KEY,
  name       text NOT NULL,
  module     text NOT NULL DEFAULT 'leads',
  owner_id   integer REFERENCES users(id) ON DELETE CASCADE,
  shared     boolean NOT NULL DEFAULT false,
  state      jsonb NOT NULL,       -- filtros, columnas, orden, densidad
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Ajustes (pesos del score, etc.) ---------------------------------------------
CREATE TABLE settings (
  key        text PRIMARY KEY,
  value      jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Importaciones ---------------------------------------------------------------
CREATE TABLE import_runs (
  id           serial PRIMARY KEY,
  file_name    text NOT NULL,
  status       import_status NOT NULL DEFAULT 'running',
  started_by   integer REFERENCES users(id) ON DELETE SET NULL,
  mapping      jsonb,
  total_rows   integer NOT NULL DEFAULT 0,
  inserted     integer NOT NULL DEFAULT 0,
  updated      integer NOT NULL DEFAULT 0,
  failed       integer NOT NULL DEFAULT 0,
  report       jsonb,
  started_at   timestamptz NOT NULL DEFAULT now(),
  finished_at  timestamptz
);

CREATE TABLE import_errors (
  id         serial PRIMARY KEY,
  run_id     integer NOT NULL REFERENCES import_runs(id) ON DELETE CASCADE,
  level      text NOT NULL DEFAULT 'error',   -- 'error' (fila descartada) | 'warning' (campo no normalizable)
  sheet      text,
  row_number integer,
  field      text,
  message    text NOT NULL,
  raw        jsonb
);
CREATE INDEX import_errors_run_idx ON import_errors (run_id);

CREATE TABLE import_mappings (
  id         serial PRIMARY KEY,
  name       text NOT NULL UNIQUE,
  mapping    jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- updated_at automático
CREATE OR REPLACE FUNCTION touch_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END $$;
CREATE TRIGGER leads_touch BEFORE UPDATE ON leads FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER saved_views_touch BEFORE UPDATE ON saved_views FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
