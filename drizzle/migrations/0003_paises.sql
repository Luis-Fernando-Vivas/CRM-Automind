-- Varios países en la misma tabla de leads (Canadá + Colombia).
--  · pais: país del lead. Los existentes son todos de Canadá.
--  · provincia pasa de char(2) a varchar(3): los departamentos colombianos usan
--    el código ISO 3166-2 sin prefijo ("ANT", "VAC", "DC").
ALTER TABLE leads ADD COLUMN IF NOT EXISTS pais char(2) NOT NULL DEFAULT 'CA';
ALTER TABLE leads DROP CONSTRAINT IF EXISTS leads_pais_check;
ALTER TABLE leads ADD CONSTRAINT leads_pais_check CHECK (pais IN ('CA', 'CO'));
ALTER TABLE leads ALTER COLUMN provincia TYPE varchar(3);

-- Todas las consultas filtran por país: orden por score y facetas por provincia dentro del país.
CREATE INDEX IF NOT EXISTS leads_pais_score_idx     ON leads (pais, score DESC, id);
CREATE INDEX IF NOT EXISTS leads_pais_provincia_idx ON leads (pais, provincia);
CREATE INDEX IF NOT EXISTS leads_pais_stage_idx     ON leads (pais, stage_id) WHERE stage_id IS NOT NULL;
