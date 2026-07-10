-- ============================================================
-- 0011_liga_xp — Fase 4B: eventos de XP para la clasificación semanal
-- (DDL idempotente: seguro de re-aplicar)
-- ============================================================

-- ------------------------------------------------------------
-- Eventos de XP, append-only (nunca se actualiza una fila, solo se inserta).
-- El total semanal se calcula agregando por week_start_date, igual que
-- weekly_contracts se evalúa comparando con getMondayOf() — sin cron.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS weekly_xp_events (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  week_start_date DATE NOT NULL,     -- lunes de la semana (getWeekStartDate())
  event_date      DATE NOT NULL,     -- día concreto que generó el XP
  xp_type         TEXT NOT NULL,     -- 'workout' | 'macros' | 'water' | 'streak_bonus'
  xp_amount       INTEGER NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- Cada tipo de evento cuenta 1 sola vez por día por usuario (evita XP duplicado
  -- si el usuario actualiza el mismo dato varias veces, ej. reescribe el agua).
  UNIQUE (user_id, event_date, xp_type)
);
CREATE INDEX IF NOT EXISTS idx_xp_events_week ON weekly_xp_events (user_id, week_start_date);
