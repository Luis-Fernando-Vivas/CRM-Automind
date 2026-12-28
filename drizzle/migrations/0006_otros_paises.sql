-- Sección "Otros": leads de cualquier país y edición manual de sus datos.
--  · pais admite cualquier código ISO 3166-1 alfa-2 (antes solo CA y CO).
--  · provincia guarda el nombre de la región en los países sin catálogo propio de códigos.
--  · manual_fields: columnas corregidas a mano; una reimportación no las sobrescribe.
ALTER TABLE leads DROP CONSTRAINT IF EXISTS leads_pais_check;
ALTER TABLE leads ADD CONSTRAINT leads_pais_check CHECK (pais ~ '^[A-Z]{2}$');
ALTER TABLE leads ALTER COLUMN provincia TYPE varchar(80);
ALTER TABLE leads ADD COLUMN IF NOT EXISTS manual_fields text[] NOT NULL DEFAULT '{}';
