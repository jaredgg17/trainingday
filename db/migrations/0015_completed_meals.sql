-- ============================================================
-- 0015_completed_meals — Qué comidas se marcaron hoy (no solo cuántas)
-- (DDL idempotente: seguro de re-aplicar)
--
-- `daily_logs.meals_completed` (INTEGER) solo guardaba el CONTEO de comidas
-- marcadas, nunca CUÁLES. Como el usuario puede marcar/desmarcar cualquier
-- combinación de las 4 comidas (no en orden fijo), reconstruir "qué comió" como
-- "las primeras N" daba macros incorrectos al recargar y evaluaba mal el XP de
-- macros de la Liga. Guardamos el arreglo real de slots marcados como fuente de
-- verdad. `meals_completed` se conserva como conteo derivado — lo siguen usando
-- contracts.ts (umbral de 4) y computeStreak (¿hubo actividad?), que solo
-- necesitan el número, no cuáles.
-- ============================================================

ALTER TABLE daily_logs ADD COLUMN IF NOT EXISTS completed_meals JSONB NOT NULL DEFAULT '[]';
