-- Rendimiento.
--
-- 1) El listado ordena por "score DESC NULLS LAST, id". El índice anterior (score DESC = NULLS FIRST)
--    no coincidía con ese orden, así que cada página recorría y ordenaba todo el país.
--    Con el orden exacto, las primeras 100 filas salen directamente del índice.
DROP INDEX IF EXISTS leads_pais_score_idx;
CREATE INDEX leads_pais_score_idx ON leads (pais, score DESC NULLS LAST, id);

-- 2) Agregados por país que solo cambian al importar (opciones de los filtros, totales y reparto
--    por provincia del dashboard). Se recalculan al final de cada importación; la app los lee de
--    aquí en vez de recorrer ~140.000 filas en cada visita.
CREATE TABLE IF NOT EXISTS lead_stats (
  pais        char(2) PRIMARY KEY,
  data        jsonb NOT NULL,
  computed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE lead_stats ENABLE ROW LEVEL SECURITY;
