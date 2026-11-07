-- Row Level Security en todas las tablas, sin políticas.
-- Supabase expone el esquema public por su API REST (roles anon / authenticated).
-- Sin políticas, esa API no puede leer ni escribir nada. La app se conecta como
-- dueña de las tablas (postgres), a la que RLS no le aplica, así que no cambia nada.
-- En PostgreSQL local también es inofensivo por la misma razón.
ALTER TABLE users            ENABLE ROW LEVEL SECURITY;
ALTER TABLE pipeline_stages  ENABLE ROW LEVEL SECURITY;
ALTER TABLE leads            ENABLE ROW LEVEL SECURITY;
ALTER TABLE duplicate_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE lead_duplicates  ENABLE ROW LEVEL SECURITY;
ALTER TABLE tags             ENABLE ROW LEVEL SECURITY;
ALTER TABLE lead_tags        ENABLE ROW LEVEL SECURITY;
ALTER TABLE activities       ENABLE ROW LEVEL SECURITY;
ALTER TABLE saved_views      ENABLE ROW LEVEL SECURITY;
ALTER TABLE settings         ENABLE ROW LEVEL SECURITY;
ALTER TABLE import_runs      ENABLE ROW LEVEL SECURITY;
ALTER TABLE import_errors    ENABLE ROW LEVEL SECURITY;
ALTER TABLE import_mappings  ENABLE ROW LEVEL SECURITY;
ALTER TABLE _migrations      ENABLE ROW LEVEL SECURITY;
