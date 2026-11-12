-- Repara valores jsonb guardados como texto JSON ("{\"a\":1}" en vez de {"a":1}).
--
-- Al pasar JSON.stringify(x) con un cast ::jsonb, postgres.js volvía a serializar el texto
-- cuando la conexión usaba sentencias preparadas, y la base guardaba una cadena. El código ya
-- envía ::text::jsonb; esto desenvuelve los valores afectados. Idempotente: solo toca cadenas.
--
-- Efecto visible: los pesos del score guardados en Ajustes se ignoraban (se usaban los de
-- defecto) y el informe de importación no se podía leer.

UPDATE settings     SET value  = (value  #>> '{}')::jsonb WHERE jsonb_typeof(value)  = 'string';
UPDATE lead_stats   SET data   = (data   #>> '{}')::jsonb WHERE jsonb_typeof(data)   = 'string';
UPDATE import_runs  SET report = (report #>> '{}')::jsonb WHERE jsonb_typeof(report) = 'string';
UPDATE import_runs  SET mapping = (mapping #>> '{}')::jsonb WHERE jsonb_typeof(mapping) = 'string';
UPDATE import_mappings SET mapping = (mapping #>> '{}')::jsonb WHERE jsonb_typeof(mapping) = 'string';
UPDATE saved_views  SET state  = (state  #>> '{}')::jsonb WHERE jsonb_typeof(state)  = 'string';
UPDATE activities   SET meta   = (meta   #>> '{}')::jsonb WHERE jsonb_typeof(meta)   = 'string';
